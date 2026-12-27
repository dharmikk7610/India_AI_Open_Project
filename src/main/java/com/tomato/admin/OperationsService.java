package com.tomato.admin;

import com.tomato.common.ApiException;
import com.tomato.common.Sql;
import com.tomato.supportai.DelayClassifier;
import com.tomato.supportai.DelayClassifier.Delay;
import com.tomato.tracking.TrackingService;
import com.tomato.tracking.TrackingView;
import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Read models for the operations dashboard, computed from recorded data. */
@Service
@RequiredArgsConstructor
public class OperationsService {
    /** Rider counts and open work describe this moment; the rest covers orders since the requested time. */
    public record Overview(long orders, long completed, long cancelled, BigDecimal revenue, Double averageDispatchMs,
                           long activeDeliveries, long awaitingDispatch, long failedAssignments, long availableRiders,
                           long busyRiders, long onBreakRiders, long offlineRiders) {}

    public record HourCount(Instant hour, long orders, long delivered) {}

    public record HourLatency(Instant hour, double p50Ms, double p95Ms) {}

    public record DayRevenue(LocalDate day, BigDecimal revenue, long orders) {}

    /** @param sampled how many orders were examined, the latest ones, at most 100 */
    public record DelayDistribution(int sampled, Map<String, Integer> reasons) {}

    public record Analytics(List<HourCount> ordersPerHour, List<HourLatency> dispatchLatency, long usedCapacity,
                            long onlineCapacity, DelayDistribution delays, List<DayRevenue> dailyRevenue) {}

    public record OfferRow(UUID id, UUID riderId, String riderName, String status, Double distanceMeters,
                           Instant createdAt, Instant expiresAt, Instant respondedAt) {}

    public record AttemptRow(String outcome, int radiusMeters, int candidates, Instant createdAt) {}

    public record OrderDispatch(TrackingView tracking, List<OfferRow> offers, List<AttemptRow> attempts) {}

    public record RestaurantRow(UUID id, String name, String cuisine, String address, boolean open, Double rating,
                                long menuItems, long openOrders, long orders, BigDecimal revenue) {}

    private static final int DELAY_SAMPLE = 100;

    private final JdbcClient jdbc;
    private final TrackingService tracking;
    private final DelayClassifier delays;

    public Overview overview(Instant since) {
        return jdbc.sql("""
                select o.*, r.* from
                  (select count(*) filter (where created_at >= :since) total,
                          count(*) filter (where created_at >= :since and status = 'DELIVERED') completed,
                          count(*) filter (where created_at >= :since and status = 'CANCELLED') cancelled,
                          coalesce(sum(total) filter (where created_at >= :since and status = 'DELIVERED'), 0) revenue,
                          count(*) filter (where status in ('READY', 'PICKED_UP') and dispatch_status = 'ASSIGNED') active,
                          count(*) filter (where status = 'READY' and dispatch_status = 'SEARCHING') awaiting,
                          count(*) filter (where status = 'READY' and dispatch_status = 'FAILED') failed
                   from orders) o,
                  (select count(*) filter (where availability_status = 'ONLINE' and active_load < capacity) available,
                          count(*) filter (where availability_status = 'ONLINE' and active_load >= capacity) busy,
                          count(*) filter (where availability_status = 'ON_BREAK') on_break,
                          count(*) filter (where availability_status = 'OFFLINE') offline,
                          (select avg(extract(epoch from a.assigned_at - x.ready_at)) * 1000 from orders x
                           join rider_assignments a on a.order_id = x.id where x.ready_at >= :since) dispatch_ms
                   from riders) r""").param("since", Sql.ts(since))
                .query((rs, i) -> new Overview(rs.getLong("total"), rs.getLong("completed"), rs.getLong("cancelled"),
                        rs.getBigDecimal("revenue"), rs.getObject("dispatch_ms") == null ? null : rs.getDouble("dispatch_ms"),
                        rs.getLong("active"), rs.getLong("awaiting"), rs.getLong("failed"), rs.getLong("available"),
                        rs.getLong("busy"), rs.getLong("on_break"), rs.getLong("offline"))).single();
    }

    public Analytics analytics(Instant since, String timeZone) {
        String zone;
        try {
            zone = ZoneId.of(timeZone).getId();
        } catch (DateTimeException e) {
            throw ApiException.badRequest("VALIDATION_ERROR", "Unknown time zone");
        }
        List<HourCount> perHour = jdbc.sql("""
                select date_trunc('hour', created_at, :tz) as hour, count(*),
                       count(*) filter (where status = 'DELIVERED')
                from orders where created_at >= :since group by 1 order by 1""")
                .param("tz", zone).param("since", Sql.ts(since))
                .query((rs, i) -> new HourCount(Sql.instant(rs, "hour"), rs.getLong(2), rs.getLong(3))).list();
        List<HourLatency> latency = jdbc.sql("""
                select hour, percentile_cont(0.5) within group (order by ms), percentile_cont(0.95) within group (order by ms)
                from (select date_trunc('hour', o.ready_at, :tz) as hour,
                             extract(epoch from a.assigned_at - o.ready_at) * 1000 as ms
                      from orders o join rider_assignments a on a.order_id = o.id where o.ready_at >= :since) s
                group by hour order by hour""").param("tz", zone).param("since", Sql.ts(since))
                .query((rs, i) -> new HourLatency(Sql.instant(rs, "hour"), rs.getDouble(2), rs.getDouble(3))).list();
        long[] capacity = jdbc.sql("""
                select coalesce(sum(active_load), 0), coalesce(sum(capacity), 0) from riders
                where availability_status = 'ONLINE'""")
                .query((rs, i) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
        List<DayRevenue> revenue = jdbc.sql("""
                select d::date as day, coalesce(sum(o.total), 0), count(o.id)
                from generate_series(cast(:now as timestamptz) at time zone :tz - interval '6 days',
                                     cast(:now as timestamptz) at time zone :tz, interval '1 day') d
                left join orders o on o.status = 'DELIVERED' and o.created_at >= :week
                     and (o.created_at at time zone :tz)::date = d::date
                group by 1 order by 1""").param("tz", zone).param("now", Sql.ts(Instant.now()))
                .param("week", Sql.ts(Instant.now().minus(Duration.ofDays(8))))
                .query((rs, i) -> new DayRevenue(rs.getObject(1, LocalDate.class), rs.getBigDecimal(2), rs.getLong(3)))
                .list();
        return new Analytics(perHour, latency, capacity[0], capacity[1], delayDistribution(since), revenue);
    }

    private DelayDistribution delayDistribution(Instant since) {
        List<UUID> sample = jdbc.sql("select id from orders where created_at >= :since order by created_at desc limit :n")
                .param("since", Sql.ts(since)).param("n", DELAY_SAMPLE).query(UUID.class).list();
        Map<String, Integer> reasons = new TreeMap<>();
        for (UUID id : sample) {
            Delay d = delays.classify(id);
            reasons.merge(d.delayed() ? d.reason().name() : "ON_TIME", 1, Integer::sum);
        }
        return new DelayDistribution(sample.size(), reasons);
    }

    public OrderDispatch dispatch(UUID orderId) {
        TrackingView view = tracking.view(orderId);
        List<OfferRow> offers = jdbc.sql("""
                select f.id, f.rider_id, r.name, f.status, f.distance_m, f.created_at, f.expires_at, f.responded_at
                from rider_offers f join riders r on r.id = f.rider_id where f.order_id = :o order by f.created_at""")
                .param("o", orderId).query((rs, i) -> new OfferRow(rs.getObject(1, UUID.class),
                        rs.getObject(2, UUID.class), rs.getString(3), rs.getString(4), rs.getObject(5, Double.class),
                        Sql.instant(rs, "created_at"), Sql.instant(rs, "expires_at"), Sql.instant(rs, "responded_at")))
                .list();
        List<AttemptRow> attempts = jdbc.sql("""
                select outcome, radius_m, candidates, created_at from dispatch_attempts where order_id = :o order by id""")
                .param("o", orderId).query((rs, i) -> new AttemptRow(rs.getString(1), rs.getInt(2), rs.getInt(3),
                        Sql.instant(rs, "created_at"))).list();
        return new OrderDispatch(view, offers, attempts);
    }

    public List<RestaurantRow> restaurants(Instant since) {
        return jdbc.sql("""
                select r.id, r.name, r.cuisine, r.address, r.open,
                       (select avg(stars) from order_ratings x where x.restaurant_id = r.id) rating,
                       (select count(*) from menu_items m where m.restaurant_id = r.id and not m.archived) menu_items,
                       count(o.id) filter (where o.status not in ('DELIVERED', 'CANCELLED')) open_orders,
                       count(o.id) filter (where o.created_at >= :since) orders,
                       coalesce(sum(o.total) filter (where o.created_at >= :since and o.status = 'DELIVERED'), 0) revenue
                from restaurants r left join orders o on o.restaurant_id = r.id
                group by r.id order by orders desc, r.name, r.id limit 200""").param("since", Sql.ts(since))
                .query((rs, i) -> new RestaurantRow(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getString("cuisine"), rs.getString("address"), rs.getBoolean("open"),
                        rs.getObject("rating") == null ? null : Math.round(rs.getDouble("rating") * 10) / 10.0,
                        rs.getLong("menu_items"), rs.getLong("open_orders"), rs.getLong("orders"),
                        rs.getBigDecimal("revenue"))).list();
    }
}

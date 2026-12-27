package com.tomato.admin;

import com.tomato.common.Sql;
import com.tomato.infrastructure.RabbitConfig;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.amqp.core.QueueInformation;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AdminService {
    /** Milliseconds; null when there is nothing to measure. */
    public record Latency(long samples, Double p50, Double p95, Double p99, Double max) {}

    public record DispatchMetrics(int windowMinutes, Latency readyToFirstOffer, Latency readyToAssigned,
                                  Map<String, Long> readyOrders, Map<String, Long> offers) {}

    /** All three must always be zero. */
    public record Invariants(long ordersWithTwoRiders, long ridersOverCapacity, long ridersWithWrongLoad) {}

    public record RiderPerformance(UUID riderId, String name, long offers, long accepted, long rejected, long expired,
                                   long delivered, Double averageDeliveryMinutes) {}

    private final JdbcClient jdbc;
    private final AmqpAdmin rabbit;

    public DispatchMetrics dispatchMetrics(int windowMinutes) {
        Instant since = Instant.now().minus(Duration.ofMinutes(windowMinutes));
        return new DispatchMetrics(windowMinutes,
                latency("""
                        select extract(epoch from min(f.created_at) - o.ready_at) * 1000 as ms
                        from orders o join rider_offers f on f.order_id = o.id
                        where o.ready_at >= :since group by o.id""", since),
                latency("""
                        select extract(epoch from a.assigned_at - o.ready_at) * 1000 as ms
                        from orders o join rider_assignments a on a.order_id = o.id
                        where o.ready_at >= :since""", since),
                counts("select dispatch_status, count(*) from orders where ready_at >= :since group by 1", since),
                counts("select status, count(*) from rider_offers where created_at >= :since group by 1", since));
    }

    private Latency latency(String samples, Instant since) {
        return jdbc.sql("""
                select count(*), percentile_cont(0.5) within group (order by ms),
                       percentile_cont(0.95) within group (order by ms),
                       percentile_cont(0.99) within group (order by ms), max(ms) from (""" + samples + ") s")
                .param("since", Sql.ts(since))
                .query((rs, i) -> new Latency(rs.getLong(1), round(rs.getObject(2)), round(rs.getObject(3)),
                        round(rs.getObject(4)), round(rs.getObject(5)))).single();
    }

    private static Double round(Object v) {
        return v == null ? null : Math.round(((Number) v).doubleValue() * 10) / 10.0;
    }

    private Map<String, Long> counts(String sql, Instant since) {
        Map<String, Long> out = new LinkedHashMap<>();
        jdbc.sql(sql).param("since", Sql.ts(since)).query(rs -> {
            out.put(rs.getString(1), rs.getLong(2));
        });
        return out;
    }

    public Invariants invariants() {
        return jdbc.sql("""
                select (select count(*) from (select order_id from rider_assignments where status <> 'CANCELLED'
                                              group by order_id having count(*) > 1) d),
                       (select count(*) from riders r where r.capacity <
                            (select count(*) from rider_assignments a where a.rider_id = r.id and a.status = 'ACTIVE')),
                       (select count(*) from riders r where r.active_load <>
                            (select count(*) from rider_assignments a where a.rider_id = r.id and a.status = 'ACTIVE'))""")
                .query((rs, i) -> new Invariants(rs.getLong(1), rs.getLong(2), rs.getLong(3))).single();
    }

    /** Messages waiting per queue; anything in a .dlq queue needs attention. */
    public Map<String, Long> queues() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (String queue : List.of(RabbitConfig.DISPATCH_QUEUE, RabbitConfig.DISPATCH_DLQ, RabbitConfig.NOTIFY_QUEUE,
                RabbitConfig.NOTIFY_DLQ)) {
            QueueInformation info = rabbit.getQueueInfo(queue);
            out.put(queue, info == null ? null : (long) info.getMessageCount());
        }
        out.put("outbox.unpublished", jdbc.sql(
                "select count(*) from outbox_events where published_at is null and available_at <= now()")
                .query(Long.class).single());
        return out;
    }

    public List<RiderPerformance> riderPerformance() {
        return jdbc.sql("""
                select r.id, r.name, coalesce(f.n, 0), coalesce(f.accepted, 0), coalesce(f.rejected, 0),
                       coalesce(f.expired, 0), coalesce(a.delivered, 0), a.minutes
                from riders r
                left join (select rider_id, count(*) n, count(*) filter (where status = 'ACCEPTED') accepted,
                                  count(*) filter (where status = 'REJECTED') rejected,
                                  count(*) filter (where status = 'EXPIRED') expired
                           from rider_offers group by rider_id) f on f.rider_id = r.id
                left join (select rider_id, count(*) delivered,
                                  avg(extract(epoch from completed_at - assigned_at)) / 60 minutes
                           from rider_assignments where status = 'COMPLETED' group by rider_id) a on a.rider_id = r.id
                order by coalesce(a.delivered, 0) desc, r.id limit 100""")
                .query((rs, i) -> new RiderPerformance(rs.getObject(1, UUID.class), rs.getString(2), rs.getLong(3),
                        rs.getLong(4), rs.getLong(5), rs.getLong(6), rs.getLong(7), round(rs.getObject(8)))).list();
    }
}

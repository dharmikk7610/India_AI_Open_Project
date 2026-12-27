package com.tomato.rider;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Role;
import com.tomato.common.Sql;
import com.tomato.location.RiderLocationStore;
import com.tomato.location.RiderPosition;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** What riders and admins see about riders. */
@Service
@RequiredArgsConstructor
public class RiderViewService {
    /** @param lastPingAt newest GPS ping; null when none in the last hour */
    public record RiderView(UUID id, String name, int capacity, int activeLoad, AvailabilityStatus availabilityStatus,
                            Double lat, Double lng, Instant lastPingAt, long deliveredSince, long delivered,
                            long offers, long accepted) {}

    /** @param expiresInMs measured on the server, so a wrong phone clock does not matter */
    public record OfferDetails(UUID offerId, UUID orderId, long expiresInMs, Double distanceMeters,
                               String restaurantName, String restaurantAddress, double restaurantLat,
                               double restaurantLng, double deliveryLat, double deliveryLng, String deliveryAddress,
                               String items) {}

    private static final String SELECT = """
            select r.id, r.name, r.capacity, r.active_load, r.availability_status,
                   (select count(*) from rider_assignments a where a.rider_id = r.id and a.status = 'COMPLETED'
                     and a.completed_at >= :since) as delivered_since,
                   (select count(*) from rider_assignments a where a.rider_id = r.id and a.status = 'COMPLETED') as delivered,
                   (select count(*) from rider_offers f where f.rider_id = r.id) as offers,
                   (select count(*) from rider_offers f where f.rider_id = r.id and f.status = 'ACCEPTED') as accepted
            from riders r\s""";

    private final JdbcClient jdbc;
    private final RiderLocationStore locations;

    public RiderView get(AuthUser user, UUID riderId, Instant since) {
        requireSelfOrAdmin(user, riderId);
        return views(SELECT + "where r.id = :id", Map.of("id", riderId), since).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("Rider"));
    }

    /** Riders on duty first, then the most recently seen. */
    public List<RiderView> latest(int limit, Instant since) {
        return views(SELECT + """
                order by case r.availability_status when 'ONLINE' then 0 when 'ON_BREAK' then 1 else 2 end,
                         r.last_seen_at desc nulls last, r.id limit :limit""", Map.of("limit", limit), since);
    }

    private List<RiderView> views(String sql, Map<String, ?> params, Instant since) {
        List<RiderView> rows = jdbc.sql(sql).params(params).param("since", Sql.ts(since))
                .query((rs, i) -> new RiderView(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getInt("capacity"), rs.getInt("active_load"),
                        AvailabilityStatus.valueOf(rs.getString("availability_status")), null, null, null,
                        rs.getLong("delivered_since"), rs.getLong("delivered"), rs.getLong("offers"),
                        rs.getLong("accepted"))).list();
        Map<UUID, RiderPosition> positions = locations.lastPositions(rows.stream().map(RiderView::id).toList());
        return rows.stream().map(r -> {
            RiderPosition p = positions.get(r.id());
            return p == null ? r : new RiderView(r.id(), r.name(), r.capacity(), r.activeLoad(), r.availabilityStatus(),
                    p.lat(), p.lng(), p.at(), r.deliveredSince(), r.delivered(), r.offers(), r.accepted());
        }).toList();
    }

    public List<OfferDetails> offers(AuthUser user, UUID riderId) {
        requireSelfOrAdmin(user, riderId);
        Instant now = Instant.now();
        return jdbc.sql("""
                select f.id, f.order_id, f.expires_at, f.distance_m, r.name, r.address, r.lat, r.lng, o.delivery_lat,
                       o.delivery_lng, o.delivery_address,
                       (select string_agg(i.quantity || ' x ' || i.name, ', ' order by i.name) from order_items i
                        where i.order_id = o.id)
                from rider_offers f join orders o on o.id = f.order_id join restaurants r on r.id = o.restaurant_id
                where f.rider_id = :r and f.status = 'PENDING' and f.expires_at > :now order by f.created_at""")
                .param("r", riderId).param("now", Sql.ts(now))
                .query((rs, i) -> new OfferDetails(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        Duration.between(now, Sql.instant(rs, "expires_at")).toMillis(),
                        rs.getObject(4, Double.class), rs.getString(5), rs.getString(6), rs.getDouble(7),
                        rs.getDouble(8), rs.getDouble(9), rs.getDouble(10), rs.getString(11), rs.getString(12))).list();
    }

    private static void requireSelfOrAdmin(AuthUser user, UUID riderId) {
        if (!user.isAdmin() && !user.is(Role.RIDER, riderId)) {
            throw ApiException.forbidden("This is another rider");
        }
    }
}

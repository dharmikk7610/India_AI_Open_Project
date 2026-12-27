package com.tomato.tracking;

import com.tomato.common.ApiException;
import com.tomato.common.Sql;
import com.tomato.location.RiderLocationStore;
import com.tomato.location.RiderPosition;
import com.tomato.order.DispatchStatus;
import com.tomato.order.OrderStatus;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Reads current tracking facts; shared by live tracking, AI support and delay analysis. */
@Service
@RequiredArgsConstructor
public class TrackingService {
    record StatusChange(long id, OrderStatus status) {}

    private final JdbcClient jdbc;
    private final RiderLocationStore locations;
    private final EtaCalculator eta;

    public TrackingState state(UUID orderId) {
        return states(List.of(orderId)).values().stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("Order"));
    }

    Map<UUID, TrackingState> states(Collection<UUID> orderIds) {
        return jdbc.sql("""
                select o.id, o.status, o.dispatch_status, a.rider_id, r.lat, r.lng, o.delivery_lat, o.delivery_lng,
                       r.avg_prep_minutes, h.id as history_id, h.created_at as since
                from orders o join restaurants r on r.id = o.restaurant_id
                left join rider_assignments a on a.order_id = o.id and a.status <> 'CANCELLED'
                join lateral (select id, created_at from order_status_history
                              where order_id = o.id order by id desc limit 1) h on true
                where o.id in (:ids)""").param("ids", orderIds)
                .query((rs, i) -> new TrackingState(rs.getObject(1, UUID.class), OrderStatus.valueOf(rs.getString(2)),
                        DispatchStatus.valueOf(rs.getString(3)), rs.getObject(4, UUID.class), rs.getDouble(5),
                        rs.getDouble(6), rs.getDouble(7), rs.getDouble(8), rs.getInt(9), Sql.instant(rs, "since"),
                        rs.getLong("history_id"))).list().stream()
                .collect(Collectors.toMap(TrackingState::orderId, s -> s));
    }

    public TrackingView view(UUID orderId) {
        return view(state(orderId));
    }

    TrackingView view(TrackingState state) {
        // After delivery the rider's whereabouts are no longer the customer's business.
        RiderPosition position = state.riderId() == null || state.status().isTerminal() ? null
                : locations.freshPosition(state.riderId()).orElse(null);
        return view(state, position);
    }

    TrackingView view(TrackingState state, RiderPosition position) {
        return TrackingView.of(state, position, eta.minutes(state, position, Instant.now()));
    }

    List<StatusChange> statusChangesAfter(UUID orderId, long historyId) {
        return jdbc.sql("select id, to_status from order_status_history where order_id = :o and id > :h order by id")
                .param("o", orderId).param("h", historyId)
                .query((rs, i) -> new StatusChange(rs.getLong(1), OrderStatus.valueOf(rs.getString(2)))).list();
    }
}

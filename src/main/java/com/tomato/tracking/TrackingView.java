package com.tomato.tracking;

import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.fasterxml.jackson.databind.annotation.JsonNaming;
import com.tomato.location.RiderPosition;
import com.tomato.order.OrderStatus;
import java.time.Instant;
import java.util.UUID;

/**
 * Tracking payload; camelCase as the API contract requires.
 *
 * @param lat        null when no position younger than 60 seconds exists
 * @param etaMinutes null when it cannot be calculated honestly
 */
@JsonNaming(PropertyNamingStrategies.LowerCamelCaseStrategy.class)
public record TrackingView(UUID orderId, UUID riderId, Double lat, Double lng, Integer etaMinutes, OrderStatus status,
                           Instant locationAt) {
    static TrackingView of(TrackingState s, RiderPosition p, Integer eta) {
        return new TrackingView(s.orderId(), s.riderId(), p == null ? null : p.lat(), p == null ? null : p.lng(), eta,
                s.status(), p == null ? null : p.at());
    }
}

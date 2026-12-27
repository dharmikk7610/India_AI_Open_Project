package com.tomato.tracking;

import com.tomato.common.Geo;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.location.RiderPosition;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** ETA from real coordinates: great-circle distance x road factor / average speed, plus remaining kitchen time. */
@Component
@RequiredArgsConstructor
public class EtaCalculator {
    private final TomatoProperties props;

    /** @return minutes until delivery, or null when an input that matters is unknown */
    public Integer minutes(TrackingState s, RiderPosition rider, Instant now) {
        double restaurantToCustomer = travelSeconds(s.restaurantLat(), s.restaurantLng(), s.deliveryLat(), s.deliveryLng());
        double handling = props.eta().pickupHandling().toSeconds();
        Double seconds = switch (s.status()) {
            case PLACED -> null; // unpaid: the clock has not started
            case ACCEPTED -> {
                double left = s.prepMinutes() * 60.0 - Duration.between(s.statusSince(), now).toSeconds();
                yield Math.max(0, left) + handling + restaurantToCustomer;
            }
            case READY -> rider == null ? null
                    : travelSeconds(rider.lat(), rider.lng(), s.restaurantLat(), s.restaurantLng())
                    + handling + restaurantToCustomer;
            case PICKED_UP -> rider == null ? null
                    : travelSeconds(rider.lat(), rider.lng(), s.deliveryLat(), s.deliveryLng());
            case DELIVERED -> 0.0;
            case CANCELLED -> null;
        };
        return seconds == null ? null : (int) Math.ceil(seconds / 60);
    }

    public double travelSeconds(double lat1, double lng1, double lat2, double lng2) {
        double meters = Geo.distanceMeters(lat1, lng1, lat2, lng2) * props.eta().roadFactor();
        return meters / (props.eta().averageSpeedKmh() / 3.6);
    }
}

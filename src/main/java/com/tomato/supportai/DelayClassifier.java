package com.tomato.supportai;

import com.tomato.common.Sql;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.location.RiderLocationStore;
import com.tomato.location.RiderPosition;
import com.tomato.order.OrderDtos.HistoryView;
import com.tomato.order.OrderStatus;
import com.tomato.order.OrderStore;
import com.tomato.tracking.EtaCalculator;
import com.tomato.tracking.TrackingService;
import com.tomato.tracking.TrackingState;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Explains lateness from recorded timestamps. Each stage's actual duration is compared with what was expected and the
 * largest overrun wins. The result is computed here, not by the language model, so every reason has evidence.
 */
@Service
@RequiredArgsConstructor
public class DelayClassifier {
    /** @param confidence 0 to 1 */
    public record Delay(boolean delayed, DelayReason reason, List<String> evidence, double confidence) {}

    private record Finding(DelayReason reason, long overrunSeconds, double confidence, String evidence) {}

    private record OfferStats(int offers, int unanswered, int rejected, int misses, Instant assignedAt) {}

    private static final Duration PAYMENT_EXPECTED = Duration.ofMinutes(5);
    private static final Duration ASSIGNMENT_EXPECTED = Duration.ofMinutes(1);
    private static final Duration GRACE = Duration.ofMinutes(5);

    private final TrackingService tracking;
    private final EtaCalculator eta;
    private final OrderStore orders;
    private final RiderLocationStore locations;
    private final JdbcClient jdbc;
    private final TomatoProperties props;

    public Delay classify(UUID orderId) {
        TrackingState s = tracking.state(orderId);
        Instant now = Instant.now();
        Map<OrderStatus, Instant> at = new EnumMap<>(OrderStatus.class);
        for (HistoryView h : orders.history(orderId)) {
            at.put(h.to(), h.at());
        }
        OfferStats offers = offerStats(orderId);
        List<Finding> findings = new ArrayList<>();

        payment(findings, at, now);
        preparation(findings, at, s, now);
        assignment(findings, at, s, offers, now);
        delivery(findings, at, s, now);
        staleLocation(findings, s, now);

        return findings.stream().max(Comparator.comparingLong(Finding::overrunSeconds))
                .map(worst -> new Delay(true, worst.reason(), findings.stream()
                        .sorted(Comparator.comparingLong(Finding::overrunSeconds).reversed())
                        .map(Finding::evidence).toList(), worst.confidence()))
                .orElseGet(() -> new Delay(false, DelayReason.UNKNOWN,
                        List.of("Every recorded stage is within its expected duration"), 0.0));
    }

    private void payment(List<Finding> out, Map<OrderStatus, Instant> at, Instant now) {
        if (at.containsKey(OrderStatus.CANCELLED) && !at.containsKey(OrderStatus.ACCEPTED)) {
            return;
        }
        Duration took = Duration.between(at.get(OrderStatus.PLACED), at.getOrDefault(OrderStatus.ACCEPTED, now));
        add(out, DelayReason.PAYMENT_DELAY, took, PAYMENT_EXPECTED, 0.9,
                "Order waited " + text(took) + " between placement and payment/acceptance");
    }

    private void preparation(List<Finding> out, Map<OrderStatus, Instant> at, TrackingState s, Instant now) {
        Instant accepted = at.get(OrderStatus.ACCEPTED);
        if (accepted == null) {
            return;
        }
        Duration took = Duration.between(accepted, at.getOrDefault(OrderStatus.READY, end(at, now)));
        add(out, DelayReason.RESTAURANT_PREPARATION_DELAY, took, Duration.ofMinutes(s.prepMinutes()), 0.9,
                "Preparation took " + text(took) + ", expected " + s.prepMinutes() + " min");
    }

    private void assignment(List<Finding> out, Map<OrderStatus, Instant> at, TrackingState s, OfferStats o, Instant now) {
        Instant ready = at.get(OrderStatus.READY);
        if (ready == null) {
            return;
        }
        Duration took = Duration.between(ready, o.assignedAt() != null ? o.assignedAt() : end(at, now));
        boolean ignored = o.unanswered() + o.rejected() > 0;
        add(out, ignored ? DelayReason.RIDER_ACCEPTANCE_TIMEOUT : DelayReason.RIDER_UNAVAILABLE, took,
                ASSIGNMENT_EXPECTED, ignored || o.misses() > 0 ? 0.9 : 0.6,
                "Finding a rider took " + text(took) + ": " + o.unanswered() + " offers timed out, " + o.rejected()
                        + " were rejected, " + o.misses() + " searches found nobody free");
    }

    private void delivery(List<Finding> out, Map<OrderStatus, Instant> at, TrackingState s, Instant now) {
        Instant pickedUp = at.get(OrderStatus.PICKED_UP);
        if (pickedUp == null) {
            return;
        }
        Duration took = Duration.between(pickedUp, at.getOrDefault(OrderStatus.DELIVERED, now));
        long expected = (long) eta.travelSeconds(s.restaurantLat(), s.restaurantLng(), s.deliveryLat(), s.deliveryLng());
        // Traffic is inferred from slow progress, not observed, hence the lower confidence.
        add(out, DelayReason.TRAFFIC_DELAY, took, Duration.ofSeconds(expected).plus(GRACE), 0.5,
                "Rider has been on the road for " + text(took) + ", expected about "
                        + text(Duration.ofSeconds(expected)));
    }

    private void staleLocation(List<Finding> out, TrackingState s, Instant now) {
        if (s.riderId() == null || s.status().isTerminal()) {
            return;
        }
        Instant last = locations.lastPosition(s.riderId()).map(RiderPosition::at).orElse(null);
        if (last == null) {
            out.add(new Finding(DelayReason.LOCATION_STALE, 1, 0.7, "The rider has no known location"));
            return;
        }
        Duration age = Duration.between(last, now);
        add(out, DelayReason.LOCATION_STALE, age, props.location().offlineAfter(), 0.7,
                "The rider's last location update was " + text(age) + " ago");
    }

    private static void add(List<Finding> out, DelayReason reason, Duration took, Duration expected, double confidence,
                            String evidence) {
        if (took.compareTo(expected) > 0) {
            out.add(new Finding(reason, took.minus(expected).toSeconds(), confidence, evidence));
        }
    }

    private static Instant end(Map<OrderStatus, Instant> at, Instant now) {
        return at.getOrDefault(OrderStatus.CANCELLED, now);
    }

    private OfferStats offerStats(UUID orderId) {
        return jdbc.sql("""
                select (select count(*) from rider_offers where order_id = :o),
                       (select count(*) from rider_offers where order_id = :o
                         and (status = 'EXPIRED' or (status = 'PENDING' and expires_at <= now()))),
                       (select count(*) from rider_offers where order_id = :o and status = 'REJECTED'),
                       (select count(*) from dispatch_attempts where order_id = :o and outcome <> 'OFFERED'),
                       (select assigned_at from rider_assignments where order_id = :o and status <> 'CANCELLED')
                         as assigned_at""").param("o", orderId)
                .query((rs, i) -> new OfferStats(rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getInt(4),
                        Sql.instant(rs, "assigned_at"))).single();
    }

    private static String text(Duration d) {
        return d.toMinutes() > 0 ? d.toMinutes() + " min" : d.toSeconds() + " s";
    }
}

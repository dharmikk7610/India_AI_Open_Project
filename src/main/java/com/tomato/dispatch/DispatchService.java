package com.tomato.dispatch;

import com.tomato.dispatch.DispatchStore.Eligible;
import com.tomato.dispatch.DispatchStore.Target;
import com.tomato.dispatch.DispatchTransactions.Result;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.location.RiderLocationStore;
import com.tomato.location.RiderLocationStore.Nearby;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/** Finds the nearest rider who can take an order and offers it. Safe to run any number of times for one order. */
@Slf4j
@Service
@RequiredArgsConstructor
public class DispatchService {
    private static final int PAGE = 100;
    /** Tolerates small clock differences between instances. */
    private static final Duration SKEW = Duration.ofMillis(500);

    private final DispatchStore store;
    private final DispatchTransactions tx;
    private final DispatchLease lease;
    private final RiderLocationStore locations;
    private final TomatoProperties props;

    public void dispatch(UUID orderId) {
        lease.run(orderId, () -> attempt(orderId));
    }

    private void attempt(UUID orderId) {
        Target target = store.target(orderId).orElse(null);
        if (target == null || !target.awaitingRider()
                || (target.nextDispatchAt() != null && target.nextDispatchAt().isAfter(Instant.now().plus(SKEW)))
                || !tx.prepare(orderId)) {
            return;
        }
        int radius = radius(target.misses());
        int seen = 0;
        if (store.offerCount(orderId) < props.dispatch().maxOffers()) {
            // Search outside any transaction. When every rider on the page is busy, look at a larger page.
            for (int limit = PAGE; ; limit *= 4) {
                List<Nearby> nearby = locations.nearby(target.lat(), target.lng(), radius, limit);
                seen = nearby.size();
                for (Nearby candidate : rank(orderId, nearby)) {
                    Result result = tx.offer(orderId, candidate, radius, seen);
                    if (result != Result.RIDER_UNAVAILABLE) {
                        return;
                    }
                }
                // nearby() drops stale riders, so compare with the previous page size rather than the limit
                if (seen < limit / 2 || limit > 20_000) {
                    break;
                }
            }
        }
        tx.recordMiss(orderId, target.misses(), radius, seen);
    }

    /** Distance first; between equally near riders, the one with more spare capacity. */
    private List<Nearby> rank(UUID orderId, List<Nearby> nearby) {
        if (nearby.isEmpty()) {
            return List.of();
        }
        Map<UUID, Eligible> eligible = store.eligible(orderId, nearby.stream().map(Nearby::riderId).toList(),
                Instant.now());
        return nearby.stream().filter(n -> eligible.containsKey(n.riderId()))
                .sorted(Comparator.<Nearby>comparingLong(n -> Math.round(n.distanceMeters()))
                        .thenComparing(n -> -eligible.get(n.riderId()).spareCapacity()))
                .toList();
    }

    private int radius(int misses) {
        double r = props.dispatch().initialRadiusMeters() * Math.pow(props.dispatch().radiusMultiplier(), misses);
        return (int) Math.min(r, props.dispatch().maxRadiusMeters());
    }

    public void restart(UUID orderId) {
        tx.restart(orderId);
    }

    /** Safety net: revives orders whose dispatch message was lost or dead-lettered. */
    @Scheduled(fixedDelayString = "${tomato.dispatch.reconcile-ms}")
    void reconcile() {
        Instant now = Instant.now();
        for (UUID orderId : store.stalled(now, now.minusSeconds(20))) {
            log.warn("Order {} was stalled in dispatch, requeueing", orderId);
            tx.requeue(orderId);
        }
    }
}

package com.tomato.dispatch;

import com.tomato.common.ApiException;
import com.tomato.common.Role;
import com.tomato.infrastructure.Outbox;
import com.tomato.infrastructure.RabbitConfig;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.location.RiderLocationStore.Nearby;
import com.tomato.notification.Notifier;
import com.tomato.order.DispatchStatus;
import com.tomato.order.Order;
import com.tomato.order.OrderRepository;
import com.tomato.rider.AvailabilityStatus;
import com.tomato.rider.RiderStore;
import com.tomato.rider.RiderStore.LockedRider;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The short transactions a dispatch attempt is made of. Each locks one order and at most one rider, so workers
 * handling different orders cannot deadlock over riders.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class DispatchTransactions {
    enum Result { OFFERED, RIDER_UNAVAILABLE, NOT_NEEDED }

    private final DispatchStore store;
    private final OrderRepository orders;
    private final RiderStore riders;
    private final Outbox outbox;
    private final Notifier notifier;
    private final TomatoProperties props;
    private final MeterRegistry metrics;

    /** @return true when the order needs a new offer now */
    @Transactional
    public boolean prepare(UUID orderId) {
        Order order = orders.findForUpdate(orderId).orElse(null);
        if (order == null || !order.isAwaitingRider()) {
            return false;
        }
        Instant now = Instant.now();
        store.expireOverdue(orderId, now);
        return !store.hasOpenOffer(orderId, now);
    }

    @Transactional
    public Result offer(UUID orderId, Nearby candidate, int radius, int candidates) {
        Order order = orders.findForUpdate(orderId).orElse(null);
        if (order == null || !order.isAwaitingRider()) {
            return Result.NOT_NEEDED;
        }
        LockedRider rider = riders.lock(candidate.riderId());
        Instant now = Instant.now();
        store.expireOverdue(orderId, now);
        if (store.hasOpenOffer(orderId, now)) {
            return Result.NOT_NEEDED; // another worker got here first
        }
        if (rider.status() != AvailabilityStatus.ONLINE
                || rider.activeLoad() + store.openOffersOf(candidate.riderId(), now) >= rider.capacity()
                || store.wasOffered(orderId, candidate.riderId())) {
            return Result.RIDER_UNAVAILABLE;
        }
        UUID offerId = UUID.randomUUID();
        Instant expiresAt = now.plus(props.dispatch().offerTtl());
        store.insertOffer(offerId, orderId, candidate.riderId(), candidate.distanceMeters(), now, expiresAt);
        store.addAttempt(orderId, candidate.riderId(), radius, candidates, "OFFERED", now);
        order.setNextDispatchAt(null);
        outbox.add(RabbitConfig.OFFER_TIMEOUT, orderId, Map.of("order_id", orderId, "offer_id", offerId), expiresAt);
        notifier.send(Role.RIDER, candidate.riderId(), orderId, "New delivery offer for order " + orderId);
        if (store.offerCount(orderId) == 1) {
            metrics.timer("tomato.dispatch.first-offer").record(Duration.between(order.getReadyAt(), now));
        }
        return Result.OFFERED;
    }

    /** Nobody could take the order: schedule a wider search, or stop once the retry budget is spent. */
    @Transactional
    public void recordMiss(UUID orderId, int expectedMisses, int radius, int candidates) {
        Order order = orders.findForUpdate(orderId).orElse(null);
        Instant now = Instant.now();
        if (order == null || !order.isAwaitingRider() || order.getDispatchMisses() != expectedMisses
                || store.hasOpenOffer(orderId, now)) {
            return; // a duplicate message already moved the order on
        }
        int misses = expectedMisses + 1;
        order.setDispatchMisses(misses);
        boolean exhausted = misses >= props.dispatch().maxMisses()
                || store.offerCount(orderId) >= props.dispatch().maxOffers();
        store.addAttempt(orderId, null, radius, candidates, exhausted ? "EXHAUSTED" : "NO_RIDER", now);
        if (exhausted) {
            order.setDispatchStatus(DispatchStatus.FAILED);
            order.setNextDispatchAt(null);
            notifier.send(Role.RESTAURANT, order.getRestaurantId(), orderId, "No rider found for order " + orderId);
            metrics.counter("tomato.dispatch.failed").increment();
            log.warn("Dispatch gave up on order {} after {} searches", orderId, misses);
            return;
        }
        Instant retryAt = now.plus(backoff(misses));
        order.setNextDispatchAt(retryAt);
        outbox.add(RabbitConfig.DISPATCH_RETRY, orderId, Map.of("order_id", orderId), retryAt);
    }

    /** Exponential up to the cap, with up to 20% jitter so waiting orders do not retry in lockstep. */
    private Duration backoff(int misses) {
        long max = props.dispatch().backoffMax().toMillis();
        long base = Math.min(max, props.dispatch().backoffInitial().toMillis() << Math.min(misses - 1, 20));
        return Duration.ofMillis(base + ThreadLocalRandom.current().nextLong(base / 5 + 1));
    }

    @Transactional
    public void requeue(UUID orderId) {
        outbox.add(RabbitConfig.DISPATCH_RETRY, orderId, Map.of("order_id", orderId), Instant.now());
    }

    /** Admin action: a fresh retry budget for an order that dispatch gave up on. */
    @Transactional
    public void restart(UUID orderId) {
        Order order = orders.findForUpdate(orderId).orElseThrow(() -> ApiException.notFound("Order"));
        if (order.getDispatchStatus() != DispatchStatus.FAILED) {
            throw ApiException.conflict("DISPATCH_NOT_FAILED", "Only orders with failed dispatch can be restarted");
        }
        order.setDispatchStatus(DispatchStatus.SEARCHING);
        order.setDispatchMisses(0);
        order.setNextDispatchAt(null);
        requeue(orderId);
    }
}

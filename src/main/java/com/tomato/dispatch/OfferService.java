package com.tomato.dispatch;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Role;
import com.tomato.dispatch.DispatchStore.Offer;
import com.tomato.infrastructure.Outbox;
import com.tomato.infrastructure.RabbitConfig;
import com.tomato.location.RiderLocationStore;
import com.tomato.order.DispatchStatus;
import com.tomato.order.Order;
import com.tomato.order.OrderChanged;
import com.tomato.order.OrderRepository;
import com.tomato.rider.RiderStore;
import com.tomato.rider.RiderStore.LockedRider;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What a rider can do with an offer. */
@Service
@RequiredArgsConstructor
public class OfferService {
    public record OfferView(UUID offerId, UUID orderId) {}

    public record OfferList(List<OfferView> offers) {}

    public record AcceptedOffer(UUID offerId, UUID orderId, UUID assignmentId, String status) {}

    private final DispatchStore store;
    private final OrderRepository orders;
    private final RiderStore riders;
    private final RiderLocationStore locations;
    private final Outbox outbox;
    private final ApplicationEventPublisher events;
    private final MeterRegistry metrics;

    public OfferList openOffers(AuthUser user, UUID riderId) {
        if (!user.isAdmin()) {
            requireSelf(user, riderId);
        }
        return new OfferList(store.openOffers(riderId, Instant.now()).stream()
                .map(o -> new OfferView(o.id(), o.orderId())).toList());
    }

    /**
     * Assigns the order to the rider, all or nothing. Rows are locked order, rider, offer, the same sequence the
     * dispatcher uses, so competing requests queue up instead of deadlocking.
     */
    @Transactional
    public AcceptedOffer accept(AuthUser user, UUID riderId, UUID offerId) {
        UUID orderId = requireOwnOffer(user, riderId, offerId);
        Order order = orders.findForUpdate(orderId).orElseThrow();
        LockedRider rider = riders.lock(riderId);
        Offer offer = store.offer(offerId, true).orElseThrow();
        Instant now = Instant.now(); // read after the locks: time spent waiting counts against the deadline

        requirePending(offer, now);
        if (order.getDispatchStatus() == DispatchStatus.ASSIGNED) {
            throw ApiException.conflict("ORDER_ALREADY_ASSIGNED", "This order already has a rider");
        }
        if (!order.isAwaitingRider()) {
            throw ApiException.conflict("ORDER_NOT_AWAITING_RIDER", "This order is no longer waiting for a rider");
        }
        if (!locations.isOnline(riderId)) {
            throw ApiException.conflict("RIDER_OFFLINE", "Send your location before accepting an offer");
        }
        if (rider.isFull() || !riders.reserveCapacity(riderId)) {
            throw ApiException.conflict("RIDER_AT_CAPACITY", "You are already carrying your maximum number of orders");
        }
        if (!store.resolve(offerId, OfferStatus.ACCEPTED, now)) {
            throw ApiException.conflict("OFFER_EXPIRED", "This offer has expired");
        }
        UUID assignmentId = UUID.randomUUID();
        store.insertAssignment(assignmentId, offer, now);
        order.setDispatchStatus(DispatchStatus.ASSIGNED);
        events.publishEvent(new OrderChanged(orderId));
        metrics.timer("tomato.dispatch.assignment").record(Duration.between(order.getReadyAt(), now));
        return new AcceptedOffer(offerId, orderId, assignmentId, OfferStatus.ACCEPTED.name());
    }

    @Transactional
    public void reject(AuthUser user, UUID riderId, UUID offerId) {
        UUID orderId = requireOwnOffer(user, riderId, offerId);
        Order order = orders.findForUpdate(orderId).orElseThrow();
        Offer offer = store.offer(offerId, true).orElseThrow();
        Instant now = Instant.now();
        requirePending(offer, now);
        store.resolve(offerId, OfferStatus.REJECTED, now);
        order.setNextDispatchAt(null);
        outbox.add(RabbitConfig.DISPATCH_RETRY, orderId, Map.of("order_id", orderId), now);
    }

    private UUID requireOwnOffer(AuthUser user, UUID riderId, UUID offerId) {
        requireSelf(user, riderId);
        Offer offer = store.offer(offerId, false).orElseThrow(() -> ApiException.notFound("Offer"));
        if (!offer.riderId().equals(riderId)) {
            throw ApiException.forbidden("This offer belongs to another rider");
        }
        return offer.orderId();
    }

    private static void requireSelf(AuthUser user, UUID riderId) {
        if (!user.is(Role.RIDER, riderId)) {
            throw ApiException.forbidden("Riders can only use their own offers");
        }
    }

    private static void requirePending(Offer offer, Instant now) {
        switch (offer.status()) {
            case ACCEPTED -> throw ApiException.conflict("OFFER_ALREADY_ACCEPTED", "You already accepted this offer");
            case REJECTED -> throw ApiException.conflict("OFFER_REJECTED", "You already rejected this offer");
            case CANCELLED -> throw ApiException.conflict("OFFER_CANCELLED", "This order was cancelled");
            case EXPIRED -> throw ApiException.conflict("OFFER_EXPIRED", "This offer has expired");
            case PENDING -> {
                if (!offer.expiresAt().isAfter(now)) { // late, even if the timeout job has not run yet
                    throw ApiException.conflict("OFFER_EXPIRED", "This offer has expired");
                }
            }
        }
    }
}

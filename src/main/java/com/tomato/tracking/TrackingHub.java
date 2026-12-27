package com.tomato.tracking;

import com.tomato.location.RiderLocationStore;
import com.tomato.location.RiderPosition;
import com.tomato.order.OrderChanged;
import com.tomato.tracking.TrackingService.StatusChange;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Live subscriptions held by this instance. Redis pub/sub tells every instance about changes and each one serves its
 * own subscribers. Events come from comparing old and new state, so a lost or repeated message cannot mislead anyone,
 * and the heartbeat repairs anything missed.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TrackingHub {
    static final String ORDER_CHANNEL = "tomato:order-changes";

    /** One tracked order. Its monitor guards state and event ordering. */
    private static final class Tracked {
        final Set<TrackingSubscription> subscribers = ConcurrentHashMap.newKeySet();
        TrackingState state;
        Integer lastEta;
    }

    private final TrackingService tracking;
    private final StringRedisTemplate redis;
    private final Map<UUID, Tracked> orders = new ConcurrentHashMap<>();
    /** Lets a GPS ping find its orders without touching the database. */
    private final Map<UUID, Set<UUID>> ordersByRider = new ConcurrentHashMap<>();

    public SseEmitter subscribe(UUID orderId, String lastEventId) {
        SseEmitter emitter = new SseEmitter(0L);
        TrackingSubscription sub = new TrackingSubscription(emitter);
        Tracked tracked = orders.compute(orderId, (id, existing) -> {
            Tracked t = existing == null ? new Tracked() : existing;
            t.subscribers.add(sub);
            return t;
        });
        sub.start(() -> unsubscribe(orderId, sub));
        try {
            synchronized (tracked) {
                TrackingState state = tracking.state(orderId);
                TrackingView view = tracking.view(state);
                Long seen = historyId(lastEventId);
                if (seen != null) { // statuses missed while disconnected
                    for (StatusChange c : tracking.statusChangesAfter(orderId, seen)) {
                        sub.send("status", eventId(c.id()), new TrackingView(orderId, state.riderId(), null, null, null,
                                c.status(), null));
                    }
                }
                sub.send("snapshot", eventId(state.historyId()), view);
                if (state.status().isTerminal()) {
                    sub.finish();
                } else if (tracked.state == null) {
                    remember(tracked, state, view.etaMinutes());
                } else {
                    refresh(orderId, tracked, state); // also brings earlier subscribers up to date
                }
            }
        } catch (RuntimeException e) {
            sub.close();
            throw e;
        }
        return emitter;
    }

    private void unsubscribe(UUID orderId, TrackingSubscription sub) {
        orders.computeIfPresent(orderId, (id, t) -> {
            t.subscribers.remove(sub);
            if (!t.subscribers.isEmpty()) {
                return t;
            }
            if (t.state != null) {
                unlinkRider(t.state.riderId(), id);
            }
            return null;
        });
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void orderChanged(OrderChanged event) {
        try {
            redis.convertAndSend(ORDER_CHANNEL, event.orderId().toString());
        } catch (DataAccessException e) {
            log.warn("Tracking fan-out failed; subscribers catch up on the next heartbeat: {}", e.getMessage());
        }
    }

    void onOrderMessage(String orderId) {
        UUID id = UUID.fromString(orderId);
        Tracked tracked = orders.get(id);
        if (tracked != null) {
            synchronized (tracked) {
                refresh(id, tracked, tracking.state(id));
            }
        }
    }

    void onLocationMessage(String message) {
        String[] p = message.split("\\|");
        UUID riderId = UUID.fromString(p[0]);
        RiderPosition position = new RiderPosition(riderId, Double.parseDouble(p[1]), Double.parseDouble(p[2]),
                Instant.ofEpochMilli(Long.parseLong(p[3])));
        for (UUID orderId : ordersByRider.getOrDefault(riderId, Set.of())) {
            Tracked tracked = orders.get(orderId);
            if (tracked == null) {
                continue;
            }
            synchronized (tracked) {
                TrackingState state = tracked.state;
                if (state == null || !riderId.equals(state.riderId()) || state.status().isTerminal()) {
                    continue;
                }
                TrackingView view = tracking.view(state, position);
                broadcast(tracked, "location", state, view);
                etaChanged(tracked, state, view);
            }
        }
    }

    /** Compares fresh state with what subscribers last saw and tells them the difference. Caller holds the monitor. */
    private void refresh(UUID orderId, Tracked tracked, TrackingState now) {
        TrackingState before = tracked.state;
        if (before == null) {
            return; // the first subscriber is still being set up and will read this state itself
        }
        TrackingView view = tracking.view(now);
        if (now.riderId() != null && !now.riderId().equals(before.riderId())) {
            broadcast(tracked, "assigned", now, view);
        }
        if (now.status() != before.status()) {
            broadcast(tracked, "status", now, view);
        }
        etaChanged(tracked, now, view);
        if (!Objects.equals(now.riderId(), before.riderId())) {
            unlinkRider(before.riderId(), orderId);
        }
        remember(tracked, now, view.etaMinutes());
        if (now.status().isTerminal()) {
            tracked.subscribers.forEach(TrackingSubscription::finish);
        }
    }

    private void remember(Tracked tracked, TrackingState state, Integer etaMinutes) {
        tracked.state = state;
        tracked.lastEta = etaMinutes;
        if (state.riderId() != null) {
            ordersByRider.computeIfAbsent(state.riderId(), r -> ConcurrentHashMap.newKeySet()).add(state.orderId());
        }
    }

    private void unlinkRider(UUID riderId, UUID orderId) {
        if (riderId != null) {
            ordersByRider.computeIfPresent(riderId, (r, ids) -> {
                ids.remove(orderId);
                return ids.isEmpty() ? null : ids;
            });
        }
    }

    private void etaChanged(Tracked tracked, TrackingState state, TrackingView view) {
        if (!Objects.equals(tracked.lastEta, view.etaMinutes())) {
            tracked.lastEta = view.etaMinutes();
            broadcast(tracked, "eta", state, view);
        }
    }

    private static void broadcast(Tracked tracked, String event, TrackingState state, TrackingView view) {
        String id = eventId(state.historyId());
        tracked.subscribers.forEach(s -> s.send(event, id, view));
    }

    /** Keeps connections alive and catches changes whose pub/sub message was lost. */
    @Scheduled(fixedDelayString = "${tomato.tracking.heartbeat-ms}")
    void heartbeat() {
        List<UUID> ids = List.copyOf(orders.keySet());
        if (ids.isEmpty()) {
            return;
        }
        ids.forEach(id -> {
            Tracked t = orders.get(id);
            if (t != null) {
                t.subscribers.forEach(s -> s.send("heartbeat", null, Map.of("at", Instant.now())));
            }
        });
        tracking.states(ids).forEach((id, state) -> {
            Tracked t = orders.get(id);
            if (t != null) {
                synchronized (t) {
                    // Anything read before a concurrent refresh is older; never step backwards.
                    if (t.state != null && state.historyId() >= t.state.historyId()) {
                        refresh(id, t, state);
                    }
                }
            }
        });
    }

    int trackedOrders() {
        return orders.size();
    }

    /** Event ids start with the status history id, which is what a reconnecting client resumes from. */
    private static String eventId(long historyId) {
        return historyId + "-" + System.currentTimeMillis();
    }

    private static Long historyId(String lastEventId) {
        if (lastEventId == null || !lastEventId.matches("\\d{1,18}(-\\d+)?")) {
            return null;
        }
        return Long.valueOf(lastEventId.split("-")[0]);
    }

    @Configuration
    static class Listeners {
        @Bean
        RedisMessageListenerContainer trackingListeners(RedisConnectionFactory connections, TrackingHub hub) {
            RedisMessageListenerContainer container = new RedisMessageListenerContainer();
            container.setConnectionFactory(connections);
            // One thread keeps events in the order Redis delivered them; writing to clients happens elsewhere.
            container.setTaskExecutor(Executors.newSingleThreadExecutor(
                    Thread.ofPlatform().daemon().name("tracking-events").factory()));
            container.setSubscriptionExecutor(new SimpleAsyncTaskExecutor("tracking-subscribe-"));
            container.addMessageListener((m, p) -> hub.onOrderMessage(new String(m.getBody())),
                    ChannelTopic.of(ORDER_CHANNEL));
            container.addMessageListener((m, p) -> hub.onLocationMessage(new String(m.getBody())),
                    ChannelTopic.of(RiderLocationStore.CHANNEL));
            return container;
        }
    }
}

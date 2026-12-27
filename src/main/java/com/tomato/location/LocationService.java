package com.tomato.location;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Role;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.rider.AvailabilityStatus;
import com.tomato.rider.RiderStore;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class LocationService {
    private static final Duration FLUSH_MARGIN = Duration.ofSeconds(30);

    private final RiderLocationStore store;
    private final RiderStore riders;
    private final TomatoProperties props;
    /** Pings since the last flush; each instance flushes the riders it heard from. */
    private final Map<UUID, Instant> unflushed = new ConcurrentHashMap<>();

    public void ping(AuthUser user, UUID riderId, double lat, double lng, Double heading, Double speed) {
        requireSelf(user, riderId);
        record(riderId, lat, lng, heading, speed);
    }

    public void record(UUID riderId, double lat, double lng, Double heading, Double speed) {
        Instant now = Instant.now();
        if (store.record(riderId, lat, lng, heading, speed, now)) {
            riders.cameOnline(riderId, now); // the only ping that touches PostgreSQL directly
        } else {
            unflushed.put(riderId, now);
        }
    }

    public AvailabilityStatus setOnBreak(AuthUser user, UUID riderId, boolean onBreak) {
        requireSelf(user, riderId);
        AvailabilityStatus status = onBreak ? AvailabilityStatus.ON_BREAK
                : store.isOnline(riderId) ? AvailabilityStatus.ONLINE : AvailabilityStatus.OFFLINE;
        riders.setAvailability(riderId, status);
        return status;
    }

    private static void requireSelf(AuthUser user, UUID riderId) {
        if (!user.is(Role.RIDER, riderId)) {
            throw ApiException.forbidden("Riders can only update themselves");
        }
    }

    @Scheduled(fixedDelayString = "${tomato.location.last-seen-flush-ms}")
    public void flushLastSeen() {
        Map<UUID, Instant> batch = Map.copyOf(unflushed);
        if (batch.isEmpty()) {
            return;
        }
        riders.flushLastSeen(batch);
        batch.forEach(unflushed::remove); // keeps entries that got a newer ping meanwhile
    }

    @Scheduled(fixedDelayString = "${tomato.location.offline-sweep-ms}")
    public void sweepOffline() {
        try {
            Instant cutoff = Instant.now().minus(props.location().offlineAfter());
            List<UUID> stale = store.removeStale();
            stale.forEach(unflushed::remove);
            riders.markOffline(stale, cutoff.plusSeconds(1));
            if (!stale.isEmpty()) {
                log.info("{} riders went offline", stale.size());
            }
        } catch (DataAccessException e) {
            log.warn("Offline sweep skipped: {}", e.getMessage());
        }
        // Redis forgets every heartbeat when it restarts. last_seen_at trails the pings by up to one flush.
        int silent = riders.markSilentOffline(Instant.now().minus(props.location().offlineAfter()).minus(FLUSH_MARGIN));
        if (silent > 0) {
            log.info("{} riders without any heartbeat went offline", silent);
        }
    }
}

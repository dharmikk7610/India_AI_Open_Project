package com.tomato.location;

import com.tomato.infrastructure.TomatoProperties;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.geo.Distance;
import org.springframework.data.redis.connection.RedisGeoCommands.DistanceUnit;
import org.springframework.data.redis.connection.RedisGeoCommands.GeoSearchCommandArgs;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.data.redis.domain.geo.GeoReference;
import org.springframework.stereotype.Component;

/**
 * Live rider positions. Redis keys:
 * riders:geo (GEO set), riders:heartbeat (sorted set scored by last ping in ms), rider:loc:{id} (latest ping).
 */
@Component
@RequiredArgsConstructor
public class RiderLocationStore {
    public static final String CHANNEL = "tomato:rider-locations";
    static final String GEO = "riders:geo";
    static final String HEARTBEAT = "riders:heartbeat";
    private static final byte[][] FIELDS = {"lat".getBytes(StandardCharsets.UTF_8),
        "lng".getBytes(StandardCharsets.UTF_8), "at".getBytes(StandardCharsets.UTF_8)};

    /** One atomic round trip per ping: position, heartbeat, latest values, and fan-out to tracking subscribers. */
    @SuppressWarnings("rawtypes")
    private static final RedisScript<Long> RECORD = RedisScript.of("""
            local known = redis.call('ZSCORE', KEYS[2], ARGV[1])
            redis.call('GEOADD', KEYS[1], ARGV[2], ARGV[3], ARGV[1])
            redis.call('ZADD', KEYS[2], ARGV[4], ARGV[1])
            redis.call('HSET', KEYS[3], 'lng', ARGV[2], 'lat', ARGV[3], 'at', ARGV[4], 'heading', ARGV[5], 'speed', ARGV[6])
            redis.call('EXPIRE', KEYS[3], 3600)
            redis.call('PUBLISH', ARGV[7], ARGV[1] .. '|' .. ARGV[3] .. '|' .. ARGV[2] .. '|' .. ARGV[4])
            if known then return 0 else return 1 end
            """, Long.class);

    @SuppressWarnings("rawtypes")
    private static final RedisScript<List> EXPIRE = RedisScript.of("""
            local ids = redis.call('ZRANGEBYSCORE', KEYS[2], '-inf', ARGV[1], 'LIMIT', 0, 500)
            for _, id in ipairs(ids) do
                redis.call('ZREM', KEYS[2], id)
                redis.call('ZREM', KEYS[1], id)
            end
            return ids
            """, List.class);

    public record Nearby(UUID riderId, double distanceMeters) {}

    private final StringRedisTemplate redis;
    private final TomatoProperties props;

    /** @return true when the rider was not online before this ping */
    public boolean record(UUID riderId, double lat, double lng, Double heading, Double speed, Instant now) {
        Long fresh = redis.execute(RECORD, List.of(GEO, HEARTBEAT, key(riderId)), riderId.toString(),
                Double.toString(lng), Double.toString(lat), Long.toString(now.toEpochMilli()),
                heading == null ? "" : heading.toString(), speed == null ? "" : speed.toString(), CHANNEL);
        return fresh != null && fresh == 1;
    }

    public boolean isOnline(UUID riderId) {
        Double score = redis.opsForZSet().score(HEARTBEAT, riderId.toString());
        return score != null && score > cutoff();
    }

    /** Riders with a fresh heartbeat inside the radius, nearest first. */
    public List<Nearby> nearby(double lat, double lng, double radiusMeters, int limit) {
        var found = redis.opsForGeo().search(GEO, GeoReference.fromCoordinate(lng, lat),
                new Distance(radiusMeters, DistanceUnit.METERS),
                GeoSearchCommandArgs.newGeoSearchArgs().includeDistance().sortAscending().limit(limit));
        if (found == null || found.getContent().isEmpty()) {
            return List.of();
        }
        var results = found.getContent();
        Object[] ids = results.stream().map(r -> r.getContent().getName()).toArray();
        List<Double> beats = redis.opsForZSet().score(HEARTBEAT, ids);
        long cutoff = cutoff();
        List<Nearby> online = new ArrayList<>();
        for (int i = 0; i < ids.length; i++) {
            Double beat = beats == null ? null : beats.get(i);
            if (beat != null && beat > cutoff) {
                online.add(new Nearby(UUID.fromString((String) ids[i]), results.get(i).getDistance().getValue()));
            }
        }
        return online;
    }

    /** The latest position, unless it is too old to be trusted. */
    public Optional<RiderPosition> freshPosition(UUID riderId) {
        return lastPosition(riderId).filter(p -> p.at().toEpochMilli() > cutoff());
    }

    public Optional<RiderPosition> lastPosition(UUID riderId) {
        Map<Object, Object> h = redis.opsForHash().entries(key(riderId));
        if (h.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(new RiderPosition(riderId, Double.parseDouble((String) h.get("lat")),
                Double.parseDouble((String) h.get("lng")), Instant.ofEpochMilli(Long.parseLong((String) h.get("at")))));
    }

    /** Latest positions of many riders in one round trip, however old they are. */
    public Map<UUID, RiderPosition> lastPositions(List<UUID> riderIds) {
        if (riderIds.isEmpty()) {
            return Map.of();
        }
        List<Object> rows = redis.executePipelined((RedisCallback<Object>) c -> {
            riderIds.forEach(id -> c.hashCommands().hMGet(key(id).getBytes(StandardCharsets.UTF_8), FIELDS));
            return null;
        });
        Map<UUID, RiderPosition> out = new HashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            List<?> v = (List<?>) rows.get(i);
            if (v != null && v.size() == 3 && v.get(0) != null) {
                out.put(riderIds.get(i), new RiderPosition(riderIds.get(i), Double.parseDouble(v.get(0).toString()),
                        Double.parseDouble(v.get(1).toString()), Instant.ofEpochMilli(Long.parseLong(v.get(2).toString()))));
            }
        }
        return out;
    }

    /** Atomically removes riders whose heartbeat stopped, so they can no longer be found by a search. */
    List<UUID> removeStale() {
        List<?> ids = redis.execute(EXPIRE, List.of(GEO, HEARTBEAT), Long.toString(cutoff()));
        return ids == null ? List.of() : ids.stream().map(id -> UUID.fromString(id.toString())).toList();
    }

    private long cutoff() {
        return Instant.now().minus(props.location().offlineAfter()).toEpochMilli();
    }

    private static String key(UUID riderId) {
        return "rider:loc:" + riderId;
    }
}

package com.tomato.dispatch;

import java.time.Duration;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

/**
 * Short-lived Redis reservation of an order by one worker. It only avoids duplicate searches; correctness comes from
 * PostgreSQL locks, so the work simply goes ahead when the lease is unavailable.
 */
@Component
@RequiredArgsConstructor
class DispatchLease {
    private static final RedisScript<Long> RELEASE = RedisScript.of("""
            if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
            return 0
            """, Long.class);
    private static final Duration TTL = Duration.ofSeconds(5);

    private final StringRedisTemplate redis;

    void run(UUID orderId, Runnable work) {
        String key = "dispatch:lease:" + orderId;
        String token = UUID.randomUUID().toString();
        boolean held = acquire(key, token);
        try {
            work.run();
        } finally {
            if (held) {
                try {
                    redis.execute(RELEASE, List.of(key), token);
                } catch (DataAccessException e) {
                    // the TTL cleans up
                }
            }
        }
    }

    private boolean acquire(String key, String token) {
        try {
            for (int i = 0; i < 20; i++) {
                if (Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(key, token, TTL))) {
                    return true;
                }
                Thread.sleep(25);
            }
        } catch (DataAccessException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return false;
    }
}

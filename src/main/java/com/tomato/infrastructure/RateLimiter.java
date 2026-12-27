package com.tomato.infrastructure;

import com.tomato.common.ApiException;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Fixed one-minute windows in Redis, shared by all instances. */
@Slf4j
@Component
@RequiredArgsConstructor
public class RateLimiter {
    private static final RedisScript<Long> HIT = RedisScript.of("""
            local n = redis.call('INCR', KEYS[1])
            if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
            return n
            """, Long.class);

    private final StringRedisTemplate redis;

    public void check(String bucket, String subject, int perMinute) {
        long hits;
        try {
            hits = redis.execute(HIT, List.of("ratelimit:" + bucket + ":" + subject));
        } catch (DataAccessException e) {
            log.warn("Rate limiter unavailable, allowing request: {}", e.getMessage());
            return;
        }
        if (hits > perMinute) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "Too many requests, slow down");
        }
    }
}

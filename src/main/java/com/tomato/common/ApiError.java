package com.tomato.common;

import java.time.Instant;
import java.util.List;

/** The single error body used by every failure, including security failures. */
public record ApiError(Instant timestamp, int status, String error, String message, String path, List<String> details) {
    public static ApiError of(int status, String error, String message, String path) {
        return new ApiError(Instant.now(), status, error, message, path, List.of());
    }
}

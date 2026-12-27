package com.tomato.location;

import java.time.Instant;
import java.util.UUID;

public record RiderPosition(UUID riderId, double lat, double lng, Instant at) {}

package com.tomato.infrastructure;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("tomato")
public record TomatoProperties(Jwt jwt, Admin admin, Payment payment, Location location, Dispatch dispatch,
                               Eta eta, Ai ai, Cors cors, RateLimit rateLimit) {

    public record Jwt(String secret, Duration ttl) {}

    public record Admin(String email, String password) {}

    public record Payment(String webhookSecret, Duration tolerance, boolean autoAccept, boolean sandbox) {}

    public record Location(Duration offlineAfter) {}

    public record Dispatch(Duration offerTtl, int initialRadiusMeters, int maxRadiusMeters, double radiusMultiplier,
                           int maxMisses, int maxOffers, Duration backoffInitial, Duration backoffMax) {}

    public record Eta(double averageSpeedKmh, double roadFactor, Duration pickupHandling) {}

    public record Ai(String apiKey, String model, String baseUrl, Duration timeout) {}

    public record Cors(List<String> allowedOrigins) {}

    public record RateLimit(int authPerMinute, int loginPerAccountPerMinute, int supportPerMinute) {}
}

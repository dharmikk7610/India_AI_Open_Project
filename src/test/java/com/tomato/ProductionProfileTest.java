package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

/** The public deployment: profile "prod", one address each for Redis and RabbitMQ, no evaluation endpoint. */
@ActiveProfiles("prod")
@TestPropertySource(properties = {"tomato.eval.enabled=false", "tomato.payment.sandbox=true",
        "tomato.cors.allowed-origins=https://tomato.example.com",
        "tomato.payment.webhook-secret=" + ProductionProfileTest.PRIVATE_SECRET,
        "tomato.rate-limit.auth-per-minute=" + ProductionProfileTest.LOGINS_PER_ADDRESS})
class ProductionProfileTest extends IntegrationTest {
    static final String PRIVATE_SECRET = "private-webhook-secret-for-this-test-only";
    static final int LOGINS_PER_ADDRESS = 12;

    @DynamicPropertySource
    static void hosting(DynamicPropertyRegistry r) {
        r.add("REDIS_URL", () -> "redis://" + REDIS.getHost() + ":" + REDIS.getFirstMappedPort());
        r.add("RABBITMQ_URL", () -> "amqp://" + RABBIT.getAdminUsername() + ":" + RABBIT.getAdminPassword() + "@"
                + RABBIT.getHost() + ":" + RABBIT.getAmqpPort());
    }

    private Actor register(String role, Map<String, Object> extra) {
        var body = new HashMap<String, Object>(extra);
        body.putAll(Map.of("email", UUID.randomUUID() + "@example.com", "password", "demo-password", "role", role,
                "name", "Demo " + role));
        Response r = post("/api/auth/register", null, body, "X-Real-IP", randomAddress());
        assertThat(r.status()).isEqualTo(201);
        return new Actor(r.uuid("id"), r.body().get("token").asText());
    }

    /** From its own address: logins of earlier test classes count towards this class's low limit. */
    @Override
    protected Actor admin() {
        return new Actor(null, post("/api/auth/login", null, Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD),
                "X-Real-IP", randomAddress()).body().get("token").asText());
    }

    private static String randomAddress() {
        var random = ThreadLocalRandom.current();
        return "203.0." + random.nextInt(256) + "." + random.nextInt(1, 255);
    }

    @Test
    void aWholeDeliveryWorksWithOrdinaryAccounts() {
        double lat = -33.4;
        double lng = 151.2;
        Actor restaurant = register("RESTAURANT", Map.of("lat", lat, "lng", lng));
        Actor customer = register("CUSTOMER", Map.of());
        Actor rider = register("RIDER", Map.of());
        assertThat(ping(rider, lat, lng).status()).isEqualTo(200);
        UUID order = post("/api/orders", customer.token(), Map.of("restaurant_id", restaurant.id(),
                "delivery_lat", lat + 0.01, "delivery_lng", lng, "items",
                List.of(Map.of("name", "Thali", "quantity", 1, "unit_price", 260)))).uuid("id");
        assertThat(post("/api/payments/orders/" + order + "/sandbox", customer.token(), Map.of("succeed", true))
                .status()).isEqualTo(200);
        assertThat(setStatus(order, "READY", restaurant).status()).isEqualTo(200);
        Offer offer = awaitOffer(order);
        assertThat(offer.riderId()).isEqualTo(rider.id());
        assertThat(accept(rider, offer.id()).status()).isEqualTo(200);
        assertThat(accept(rider, offer.id()).status()).isEqualTo(409);
        assertThat(setStatus(order, "PICKED_UP", rider).status()).isEqualTo(200);
        assertThat(setStatus(order, "DELIVERED", rider).status()).isEqualTo(200);
    }

    @Test
    void evaluationEndpointIsGoneAndInternalsStayPrivate() {
        assertThat(post("/api/eval/actors", null, Map.of("riders", 1)).status()).isEqualTo(404);
        Response health = get("/actuator/health", null);
        assertThat(health.status()).isEqualTo(200);
        assertThat(health.body().has("components")).isFalse();
        assertThat(get("/actuator/health/liveness", null).status()).isEqualTo(200);
        assertThat(get("/actuator/prometheus", null).status()).isEqualTo(401);
        assertThat(get("/actuator/prometheus", admin().token()).status()).isEqualTo(404);
    }

    @Test
    void webhooksNeedThePrivateSecret() {
        String body = event("evt-" + UUID.randomUUID(), "payment.succeeded", UUID.randomUUID(), "1.00");
        assertThat(webhook(body, null).status()).isEqualTo(401);
        assertThat(webhook(body, sign(body, WEBHOOK_SECRET, Instant.now())).status()).isEqualTo(401);
        assertThat(webhook(body, sign(body, PRIVATE_SECRET, Instant.now())).status()).isEqualTo(404); // unknown order
    }

    @Test
    void onlyTheConfiguredSiteMayCallFromABrowser() {
        // The JDK client refuses to send Origin unless allowed, so CORS is checked with a raw socket.
        assertThat(preflight("https://tomato.example.com")).contains("Access-Control-Allow-Origin: https://tomato.example.com");
        assertThat(preflight("https://evil.example.com")).startsWith("HTTP/1.1 403")
                .doesNotContain("Access-Control-Allow-Origin");
    }

    private String preflight(String origin) {
        try (var socket = new Socket("localhost", port)) {
            socket.getOutputStream().write(("OPTIONS /api/orders HTTP/1.1\r\nHost: localhost\r\nOrigin: " + origin
                    + "\r\nAccess-Control-Request-Method: POST\r\n"
                    + "Access-Control-Request-Headers: authorization,idempotency-key\r\nConnection: close\r\n\r\n")
                    .getBytes(StandardCharsets.US_ASCII));
            return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Test
    void theLoginLimitCountsEachClientAddressSeparately() {
        Map<String, Object> wrong = Map.of("email", UUID.randomUUID() + "@example.com", "password", "wrong-password");
        String first = randomAddress();
        for (int i = 0; i < LOGINS_PER_ADDRESS; i++) {
            assertThat(post("/api/auth/login", null, wrong, "X-Real-IP", first).status()).isEqualTo(401);
        }
        assertThat(post("/api/auth/login", null, wrong, "X-Real-IP", first).status()).isEqualTo(429);
        assertThat(post("/api/auth/login", null, wrong, "X-Real-IP", randomAddress()).status()).isEqualTo(401);
        // X-Forwarded-For can be written by the client, so it must not reset the limit.
        assertThat(post("/api/auth/login", null, wrong, "X-Real-IP", first, "X-Forwarded-For", "198.51.100.7").status())
                .isEqualTo(429);
    }
}

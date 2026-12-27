package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.lifecycle.Startables;

/** Runs the whole application over HTTP against real infrastructure, started once per test JVM. */
@TestPropertySource(properties = {"tomato.eval.enabled=true", "tomato.ai.api-key=test-key"})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public abstract class IntegrationTest {
    protected static final String WEBHOOK_SECRET = "whsec_aiopen_r2_test";
    protected static final String ADMIN_EMAIL = "admin@test.invalid";
    protected static final String ADMIN_PASSWORD = "admin-password";
    protected static final FakeLlm LLM = new FakeLlm();

    private static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");
    private static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7-alpine").withExposedPorts(6379);
    private static final RabbitMQContainer RABBIT = new RabbitMQContainer("rabbitmq:3-management");

    static {
        Startables.deepStart(POSTGRES, REDIS, RABBIT).join();
    }

    @DynamicPropertySource
    static void infrastructure(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        r.add("spring.datasource.username", POSTGRES::getUsername);
        r.add("spring.datasource.password", POSTGRES::getPassword);
        r.add("spring.data.redis.host", REDIS::getHost);
        r.add("spring.data.redis.port", REDIS::getFirstMappedPort);
        r.add("spring.rabbitmq.host", RABBIT::getHost);
        r.add("spring.rabbitmq.port", RABBIT::getAmqpPort);
        r.add("spring.rabbitmq.username", RABBIT::getAdminUsername);
        r.add("spring.rabbitmq.password", RABBIT::getAdminPassword);
        r.add("tomato.jwt.secret", () -> "test-only-secret-test-only-secret-1234");
        r.add("tomato.payment.webhook-secret", () -> WEBHOOK_SECRET);
        r.add("tomato.admin.email", () -> ADMIN_EMAIL);
        r.add("tomato.admin.password", () -> ADMIN_PASSWORD);
        r.add("tomato.rate-limit.auth-per-minute", () -> "10000");
        r.add("tomato.rate-limit.login-per-account-per-minute", () -> "10000");
        r.add("tomato.ai.base-url", LLM::url);
        r.add("tomato.tracking.heartbeat-ms", () -> "2000");
    }

    public record Actor(UUID id, String token) {}

    /** @param body parsed JSON, or a missing node */
    public record Response(int status, JsonNode body, java.net.http.HttpHeaders headers) {
        public String error() {
            return body.path("error").asText();
        }

        public UUID uuid(String field) {
            return UUID.fromString(body.get(field).asText());
        }
    }

    @LocalServerPort
    protected int port;
    @Autowired
    protected ObjectMapper mapper;
    @Autowired
    protected JdbcClient jdbc;
    @Autowired
    protected StringRedisTemplate redis;

    protected final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    // ---- HTTP

    protected Response call(String method, String path, String token, Object body, String... headers) {
        try {
            HttpRequest.Builder req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                    .timeout(Duration.ofSeconds(30)).header("Content-Type", "application/json");
            if (token != null) {
                req.header("Authorization", "Bearer " + token);
            }
            for (int i = 0; i < headers.length; i += 2) {
                req.header(headers[i], headers[i + 1]);
            }
            String json = body == null ? "" : body instanceof String s ? s : mapper.writeValueAsString(body);
            HttpResponse<String> res = http.send(
                    req.method(method, HttpRequest.BodyPublishers.ofString(json)).build(),
                    HttpResponse.BodyHandlers.ofString());
            JsonNode node = res.body().isBlank() ? mapper.missingNode() : mapper.readTree(res.body());
            return new Response(res.statusCode(), node, res.headers());
        } catch (Exception e) {
            throw new IllegalStateException(method + " " + path, e);
        }
    }

    protected Response get(String path, String token) {
        return call("GET", path, token, null);
    }

    protected Response post(String path, String token, Object body, String... headers) {
        return call("POST", path, token, body, headers);
    }

    // ---- actors; every scene is in its own part of the world so tests cannot see each other's riders

    public final class Scene {
        public final double lat = ThreadLocalRandom.current().nextDouble(-60, 60);
        public final double lng = ThreadLocalRandom.current().nextDouble(-170, 170);
        public final List<Actor> riders;
        public final Actor restaurant;
        public final List<Actor> customers;

        Scene(int riderCount, int capacity, int customerCount) {
            JsonNode b = post("/api/eval/actors", null, Map.of("riders", riderCount, "restaurants", 1, "customers",
                    customerCount, "near", Map.of("lat", lat, "lng", lng), "rider_capacity", capacity)).body();
            riders = actors(b.get("riders"));
            restaurant = actors(b.get("restaurants")).getFirst();
            customers = actors(b.get("customers"));
            // Put the restaurant exactly at the centre so distances are predictable.
            jdbc.sql("update restaurants set lat = :lat, lng = :lng where id = :id")
                    .param("lat", lat).param("lng", lng).param("id", restaurant.id()).update();
        }

        public Actor customer() {
            return customers.getFirst();
        }

        public UUID placeOrder() {
            Response r = post("/api/orders", customer().token(), orderBody());
            assertThat(r.status()).isEqualTo(201);
            return r.uuid("id");
        }

        public Map<String, Object> orderBody() {
            return Map.of("restaurant_id", restaurant.id(), "delivery_lat", lat + 0.02, "delivery_lng", lng,
                    "items", List.of(Map.of("name", "Paneer tikka", "quantity", 2, "unit_price", 225.00)));
        }

        public UUID paidOrder() {
            UUID id = placeOrder();
            assertThat(pay(id, "450.00").status()).isEqualTo(200);
            return id;
        }

        public UUID readyOrder() {
            UUID id = paidOrder();
            assertThat(setStatus(id, "READY", restaurant).status()).isEqualTo(200);
            return id;
        }

        /** An order assigned to the first rider who receives its offer. */
        public UUID assignedOrder() {
            UUID id = readyOrder();
            Offer offer = awaitOffer(id);
            assertThat(accept(rider(offer.riderId()), offer.id()).status()).isEqualTo(200);
            return id;
        }

        public Actor rider(UUID id) {
            return riders.stream().filter(r -> r.id().equals(id)).findFirst().orElseThrow();
        }

        /** Places a rider the given number of metres north of the restaurant. */
        public void moveRider(Actor rider, double metersNorth) {
            assertThat(ping(rider, lat + metersNorth / 111_195, lng).status()).isEqualTo(200);
        }
    }

    protected Scene scene(int riders, int capacity) {
        return new Scene(riders, capacity, 1);
    }

    private static List<Actor> actors(JsonNode nodes) {
        return nodes.valueStream().map(n -> new Actor(UUID.fromString(n.get("id").asText()), n.get("token").asText()))
                .toList();
    }

    protected Response ping(Actor rider, double lat, double lng) {
        return post("/api/riders/" + rider.id() + "/location", rider.token(),
                Map.of("lat", lat, "lng", lng, "heading", 90, "speed", 25));
    }

    protected Response setStatus(UUID order, String status, Actor by) {
        return post("/api/orders/" + order + "/status", by.token(), Map.of("status", status));
    }

    protected Actor admin() {
        return new Actor(null, post("/api/auth/login", null, Map.of("email", ADMIN_EMAIL, "password", ADMIN_PASSWORD))
                .body().get("token").asText());
    }

    // ---- payments

    protected String event(String eventId, String type, UUID order, String amount) {
        return "{\"id\":\"%s\",\"type\":\"%s\",\"data\":{\"order_id\":\"%s\",\"amount\":%s}}"
                .formatted(eventId, type, order, amount);
    }

    protected Response pay(UUID order, String amount) {
        String body = event("evt-" + UUID.randomUUID(), "payment.succeeded", order, amount);
        return webhook(body, sign(body, WEBHOOK_SECRET, Instant.now()));
    }

    protected Response webhook(String body, String signature) {
        return signature == null ? post("/api/payments/webhook", null, body)
                : post("/api/payments/webhook", null, body, "X-Signature", signature);
    }

    protected static String sign(String body, String secret, Instant at) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            long t = at.getEpochSecond();
            return "t=" + t + ",v1="
                    + HexFormat.of().formatHex(mac.doFinal((t + "." + body).getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // ---- offers

    public record Offer(UUID id, UUID riderId) {}

    protected List<Offer> pendingOffers(UUID order) {
        return jdbc.sql("select id, rider_id from rider_offers where order_id = :o and status = 'PENDING' "
                + "and expires_at > now()").param("o", order)
                .query((rs, i) -> new Offer(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))).list();
    }

    protected Offer awaitOffer(UUID order) {
        return await("offer for " + order, () -> pendingOffers(order).stream().findFirst().orElse(null));
    }

    protected Response accept(Actor rider, UUID offer) {
        return post("/api/riders/" + rider.id() + "/offers/" + offer + "/accept", rider.token(), null);
    }

    /** Moves an offer's deadline, and the timeout event that goes with it, into the past. */
    protected void letOfferExpire(UUID order, UUID offer) {
        jdbc.sql("update rider_offers set expires_at = now() - interval '1 second' where id = :id")
                .param("id", offer).update();
        jdbc.sql("""
                update outbox_events set available_at = now() - interval '1 second'
                where aggregate_id = :o and published_at is null""").param("o", order).update();
    }

    protected long count(String sql, UUID id) {
        return jdbc.sql(sql).param("id", id).query(Long.class).single();
    }

    // ---- waiting and racing

    protected <T> T await(String what, Supplier<T> probe) {
        long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
        while (System.nanoTime() < deadline) {
            T value = probe.get();
            if (value != null && !Boolean.FALSE.equals(value)) {
                return value;
            }
            sleep(50);
        }
        throw new AssertionError("Timed out waiting for " + what);
    }

    protected static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Runs all tasks at the same instant, one thread each. */
    protected static <T> List<T> race(List<Callable<T>> tasks) {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(tasks.size())) {
            List<Future<T>> futures = tasks.stream().map(t -> pool.submit(() -> {
                start.await();
                return t.call();
            })).toList();
            start.countDown();
            return futures.stream().map(f -> {
                try {
                    return f.get();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            }).toList();
        }
    }

    protected static <T> List<T> race(int times, Callable<T> task) {
        return race(IntStream.range(0, times).mapToObj(i -> task).toList());
    }

    protected void assertInvariants() {
        JsonNode v = get("/api/admin/dispatch/invariants", admin().token()).body();
        assertThat(v.get("orders_with_two_riders").asLong()).isZero();
        assertThat(v.get("riders_over_capacity").asLong()).isZero();
        assertThat(v.get("riders_with_wrong_load").asLong()).isZero();
    }
}

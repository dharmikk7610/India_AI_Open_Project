package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.auth.TokenService;
import com.tomato.common.Role;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

class AuthTest extends IntegrationTest {
    @Autowired
    TokenService tokens;
    @Autowired
    JwtEncoder encoder;

    private Map<String, Object> registration(String role) {
        return new HashMap<>(Map.of("email", UUID.randomUUID() + "@test.invalid", "password", "correct-horse",
                "role", role, "name", "Asha", "lat", 10.0, "lng", 10.0));
    }

    @Test
    void registerThenLogin() {
        for (String role : new String[] {"CUSTOMER", "RESTAURANT", "RIDER"}) {
            Map<String, Object> body = registration(role);
            Response registered = post("/api/auth/register", null, body);
            assertThat(registered.status()).isEqualTo(201);
            Response login = post("/api/auth/login", null,
                    Map.of("email", body.get("email").toString().toUpperCase(), "password", "correct-horse"));
            assertThat(login.status()).isEqualTo(200);
            assertThat(login.uuid("id")).isEqualTo(registered.uuid("id"));
        }
        String hash = jdbc.sql("select password_hash from users limit 1").query(String.class).single();
        assertThat(hash).startsWith("$2");
    }

    @Test
    void badCredentialsAndDuplicatesAreRefused() {
        Map<String, Object> body = registration("CUSTOMER");
        post("/api/auth/register", null, body);
        assertThat(post("/api/auth/register", null, body).error()).isEqualTo("EMAIL_TAKEN");
        Response wrong = post("/api/auth/login", null, Map.of("email", body.get("email"), "password", "nope-nope"));
        assertThat(wrong.status()).isEqualTo(401);
        assertThat(wrong.error()).isEqualTo("INVALID_CREDENTIALS");
    }

    @Test
    void nobodyCanRegisterAsAdmin() {
        assertThat(post("/api/auth/register", null, registration("ADMIN")).status()).isEqualTo(403);
    }

    @Test
    void validationErrorsUseTheStandardShape() {
        Response r = post("/api/auth/register", null, Map.of("email", "nope", "password", "x", "role", "CUSTOMER"));
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).isEqualTo("VALIDATION_ERROR");
        assertThat(r.body().get("path").asText()).isEqualTo("/api/auth/register");
        assertThat(r.body().get("details")).hasSize(3);
        assertThat(r.body().get("timestamp").asText()).contains("T").endsWith("Z");
    }

    @Test
    void missingInvalidExpiredAndTamperedTokensGet401() {
        UUID order = UUID.randomUUID();
        String expired = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().issuer("tomato").subject(UUID.randomUUID().toString()).claim("role", "CUSTOMER")
                        .issuedAt(Instant.now().minusSeconds(600)).expiresAt(Instant.now().minusSeconds(300)).build()))
                .getTokenValue();
        String valid = tokens.issue(UUID.randomUUID(), Role.CUSTOMER, UUID.randomUUID());
        String[] parts = valid.split("\\.");
        String forgedClaims = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(
                new String(java.util.Base64.getUrlDecoder().decode(parts[1])).replace("CUSTOMER", "ADMIN").getBytes());
        for (String token : new String[] {null, "garbage", expired, parts[0] + "." + forgedClaims + "." + parts[2]}) {
            Response r = get("/api/orders/" + order, token);
            assertThat(r.status()).isEqualTo(401);
            assertThat(r.error()).isEqualTo("UNAUTHORIZED");
        }
        assertThat(get("/api/orders/" + order, valid).status()).isEqualTo(404);
    }

    @Test
    void rolesAreEnforced() {
        Scene s = scene(1, 2);
        Actor rider = s.riders.getFirst();
        assertThat(post("/api/orders", rider.token(), s.orderBody()).status()).isEqualTo(403);
        assertThat(get("/api/admin/dispatch/metrics", s.customer().token()).status()).isEqualTo(403);
        assertThat(get("/api/riders/" + rider.id() + "/offers", s.customer().token()).status()).isEqualTo(403);
        assertThat(get("/actuator/prometheus", s.customer().token()).status()).isEqualTo(403);
        assertThat(get("/api/admin/dispatch/metrics", admin().token()).status()).isEqualTo(200);
        assertThat(get("/api/admin/riders/performance", admin().token()).status()).isEqualTo(200);
    }

    @Test
    void passwordLimitCountsBytesNotCharacters() {
        Map<String, Object> body = registration("CUSTOMER");
        body.put("password", "\u0928".repeat(24)); // 72 bytes
        assertThat(post("/api/auth/register", null, body).status()).isEqualTo(201);
        body = registration("CUSTOMER");
        body.put("password", "\u0928".repeat(25));
        assertThat(post("/api/auth/register", null, body).status()).isEqualTo(400);
    }

    @Test
    void valuesTheDatabaseCannotStoreAreInvalidNotConflicts() {
        Map<String, Object> body = registration("CUSTOMER");
        body.put("name", "a\u0000b");
        Response r = post("/api/auth/register", null, body);
        assertThat(r.status()).isEqualTo(400);
        assertThat(r.error()).isEqualTo("VALIDATION_ERROR");
    }

    @Test
    void guessingOnePasswordIsSlowedDown() {
        Map<String, Object> login = Map.of("email", UUID.randomUUID() + "@test.invalid", "password", "guess");
        assertThat(post("/api/auth/login", null, login).status()).isEqualTo(401);
        redis.opsForValue().increment("ratelimit:login:" + login.get("email"), 10_000);
        assertThat(post("/api/auth/login", null, login).error()).isEqualTo("RATE_LIMITED");
    }
}

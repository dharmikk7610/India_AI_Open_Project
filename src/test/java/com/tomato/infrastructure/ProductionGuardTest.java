package com.tomato.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tomato.infrastructure.TomatoProperties.Admin;
import com.tomato.infrastructure.TomatoProperties.Cors;
import com.tomato.infrastructure.TomatoProperties.Jwt;
import com.tomato.infrastructure.TomatoProperties.Payment;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

class ProductionGuardTest {
    private static final String JWT = "j".repeat(40);
    private static final String WEBHOOK = "w".repeat(40);
    private static final String ADMIN = "long-enough-password";
    private static final String SITE = "https://tomato.example.com";

    private static TomatoProperties props(String jwt, String webhook, String adminPassword, String... origins) {
        return new TomatoProperties(new Jwt(jwt, Duration.ofHours(2)), new Admin("admin@example.com", adminPassword),
                new Payment(webhook, Duration.ofMinutes(5), true, true), null, null, null, null,
                new Cors(List.of(origins)), null);
    }

    @Test
    void acceptsSafeSettingsIncludingSandboxPayments() {
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, ADMIN, SITE), false)).isEmpty();
    }

    @Test
    void refusesEachUnsafeSetting() {
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, ADMIN, SITE), true)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, "whsec_aiopen_r2_test", ADMIN, SITE), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props("short", WEBHOOK, ADMIN, SITE), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, JWT, ADMIN, SITE), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, "change-me", SITE), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, ADMIN, "*"), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, ADMIN, "https://*.vercel.app"), false)).hasSize(1);
        assertThat(ProductionGuard.problems(props(JWT, WEBHOOK, ADMIN, "http://tomato.example.com"), false)).hasSize(1);
    }

    @Test
    void stopsTheStartWithoutRevealingValues() {
        assertThatThrownBy(() -> new ProductionGuard(props("leaked-value", WEBHOOK, ADMIN, SITE), false))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("JWT_SECRET")
                .hasMessageNotContaining("leaked-value");
    }
}

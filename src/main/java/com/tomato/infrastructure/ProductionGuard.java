package com.tomato.infrastructure;

import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** Refuses to start the public deployment with settings that are only acceptable for development or evaluation. */
@Component
@Profile("prod")
class ProductionGuard {
    /** Published in the assignment brief, so anyone could sign a payment with it. */
    private static final String PUBLIC_TEST_SECRET = "whsec_aiopen_r2_test";
    private static final int MIN_SECRET_LENGTH = 32;

    ProductionGuard(TomatoProperties props, @Value("${tomato.eval.enabled:false}") boolean evalEnabled) {
        List<String> problems = problems(props, evalEnabled);
        if (!problems.isEmpty()) {
            throw new IllegalStateException("Unsafe production settings: " + String.join("; ", problems));
        }
    }

    /** Names settings only, never their values: the result ends up in the log. */
    static List<String> problems(TomatoProperties props, boolean evalEnabled) {
        List<String> problems = new ArrayList<>();
        if (evalEnabled) {
            problems.add("the evaluation endpoint must be off");
        }
        String webhook = props.payment().webhookSecret();
        if (webhook == null || webhook.length() < MIN_SECRET_LENGTH || webhook.equals(PUBLIC_TEST_SECRET)) {
            problems.add("PAYMENT_WEBHOOK_SECRET must be a private value of at least 32 characters");
        }
        String jwt = props.jwt().secret();
        if (jwt == null || jwt.length() < MIN_SECRET_LENGTH) {
            problems.add("JWT_SECRET must have at least 32 characters");
        } else if (jwt.equals(webhook)) {
            problems.add("JWT_SECRET and PAYMENT_WEBHOOK_SECRET must differ");
        }
        List<String> origins = props.cors().allowedOrigins();
        if (origins != null && origins.stream().anyMatch(o -> !o.startsWith("https://") || o.contains("*"))) {
            problems.add("CORS_ALLOWED_ORIGINS must list exact https:// addresses");
        }
        String adminPassword = props.admin().password();
        if (props.admin().email() != null && !props.admin().email().isBlank()
                && (adminPassword == null || adminPassword.length() < 12)) {
            problems.add("ADMIN_PASSWORD must have at least 12 characters");
        }
        return problems;
    }
}

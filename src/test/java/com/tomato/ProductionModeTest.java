package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.auth.TokenService;
import com.tomato.common.Role;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

/** Evaluation hooks off, no AI key. */
@TestPropertySource(properties = {"tomato.eval.enabled=false", "tomato.ai.api-key="})
class ProductionModeTest extends IntegrationTest {
    @Autowired
    ObjectProvider<ChatClient> chat;
    @Autowired
    TokenService tokens;

    @Test
    void evaluationHooksDoNotExist() {
        assertThat(post("/api/eval/actors", null, Map.of("riders", 1)).status()).isEqualTo(404);
        assertThat(get("/v3/api-docs", null).body().get("paths").has("/api/eval/actors")).isFalse();
    }

    @Test
    void supportWorksWithoutAnAiKey() {
        assertThat(chat.getIfAvailable()).isNull();
        String token = tokens.issue(UUID.randomUUID(), Role.CUSTOMER, UUID.randomUUID());
        assertThat(post("/api/support/ask", token, Map.of("order_id", UUID.randomUUID(), "question", "?")).status())
                .isEqualTo(404);
    }
}

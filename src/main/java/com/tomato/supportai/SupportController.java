package com.tomato.supportai;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.infrastructure.RateLimiter;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.supportai.SupportService.Answer;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "AI support")
@RestController
@RequestMapping("/api/support")
@RequiredArgsConstructor
class SupportController {
    record AskRequest(@NotNull @JsonAlias("orderId") UUID orderId, @NotBlank @Size(max = 1000) String question) {}

    private final SupportService support;
    private final RateLimiter limiter;
    private final TomatoProperties props;

    @Operation(summary = "Ask about one of your orders",
            description = "Answers are grounded in live order data, which is also returned as facts.")
    @PostMapping("/ask")
    Answer ask(@CurrentUser AuthUser user, @Valid @RequestBody AskRequest body) {
        limiter.check("support", user.userId().toString(), props.rateLimit().supportPerMinute());
        return support.ask(user, body.orderId(), body.question());
    }
}

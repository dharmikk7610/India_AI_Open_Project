package com.tomato.payment;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tomato.common.ApiException;
import com.tomato.payment.PaymentService.Outcome;
import com.tomato.payment.PaymentService.WebhookEvent;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Validator;
import java.io.IOException;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Payments")
@SecurityRequirements
@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
class PaymentWebhookController {
    private final WebhookSignatureVerifier verifier;
    private final PaymentService payments;
    private final ObjectMapper mapper;
    private final Validator validator;

    @Operation(summary = "Payment provider webhook",
            description = "Signed with X-Signature: t=<unix>,v1=<hex HMAC-SHA256 of \"t.rawBody\">. "
                    + "Bad signatures get 401, wrong amounts 422, repeated events 200 with status duplicate.",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(content = @Content(
                    mediaType = "application/json", schema = @Schema(implementation = WebhookEvent.class))))
    @PostMapping("/webhook")
    Map<String, String> webhook(@RequestHeader(value = "X-Signature", required = false) String signature,
                                @RequestBody(required = false) byte[] rawBody) {
        byte[] body = rawBody == null ? new byte[0] : rawBody;
        verifier.verify(signature, body); // before parsing: nothing in an unsigned body is trusted
        Outcome outcome = payments.handle(parse(body));
        if (outcome == Outcome.REJECTED) {
            throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "AMOUNT_MISMATCH",
                    "Payment amount does not match the order total");
        }
        return Map.of("status", outcome.name().toLowerCase());
    }

    private WebhookEvent parse(byte[] body) {
        try {
            WebhookEvent event = mapper.readValue(body, WebhookEvent.class);
            if (event != null && validator.validate(event).isEmpty()) {
                return event;
            }
        } catch (IOException e) {
            // reported below
        }
        throw ApiException.badRequest("VALIDATION_ERROR", "Malformed webhook event");
    }
}

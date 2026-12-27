package com.tomato.payment;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.common.Role;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.order.Order;
import com.tomato.order.OrderService;
import com.tomato.payment.PaymentService.EventData;
import com.tomato.payment.PaymentService.WebhookEvent;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Payments")
@RestController
@RequestMapping("/api/payments")
@RequiredArgsConstructor
class PaymentOptionsController {
    record SandboxRequest(@NotNull Boolean succeed) {}

    private final TomatoProperties props;
    private final OrderService orders;
    private final PaymentService payments;

    @Operation(summary = "Whether simulated payments are available")
    @GetMapping("/options")
    Map<String, Boolean> options() {
        return Map.of("sandbox", props.payment().sandbox());
    }

    @Operation(summary = "Simulate the payment provider's answer for your own order",
            description = "404 unless PAYMENT_SANDBOX=true. Processed exactly like the provider's webhook event.")
    @PostMapping("/orders/{orderId}/sandbox")
    Map<String, String> simulate(@CurrentUser AuthUser user, @PathVariable UUID orderId,
                                 @Valid @RequestBody SandboxRequest body) {
        if (!props.payment().sandbox()) {
            throw ApiException.notFound("Sandbox payment");
        }
        Order order = orders.requireReadable(user, orderId);
        if (user.role() != Role.CUSTOMER) {
            throw ApiException.forbidden("Only the customer can pay for this order");
        }
        String type = body.succeed() ? "payment.succeeded" : "payment.failed";
        return Map.of("status", payments.handle(new WebhookEvent("sandbox-" + UUID.randomUUID(), type,
                new EventData(orderId, order.getTotal()))).name().toLowerCase());
    }
}

package com.tomato.payment;

import com.tomato.common.ApiException;
import com.tomato.common.Role;
import com.tomato.common.Sql;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.notification.Notifier;
import com.tomato.order.Order;
import com.tomato.order.OrderRepository;
import com.tomato.order.OrderStatus;
import com.tomato.order.OrderWorkflow;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {
    public record EventData(@NotNull UUID orderId, BigDecimal amount) {}

    public record WebhookEvent(@NotBlank @Size(max = 200) String id, @NotBlank @Size(max = 100) String type,
                               EventData data) {}

    public enum Outcome { PROCESSED, DUPLICATE, IGNORED, REJECTED }

    private final JdbcClient jdbc;
    private final OrderRepository orders;
    private final PaymentRepository payments;
    private final OrderWorkflow workflow;
    private final Notifier notifier;
    private final TomatoProperties props;

    /** Event record, payment and order change commit together or not at all. */
    @Transactional
    public Outcome handle(WebhookEvent event) {
        boolean paymentEvent = event.type().equals("payment.succeeded") || event.type().equals("payment.failed");
        UUID orderId = event.data() == null ? null : event.data().orderId();
        if (paymentEvent && (orderId == null || event.data().amount() == null)) {
            throw ApiException.badRequest("VALIDATION_ERROR", "data.order_id and data.amount are required");
        }
        // Concurrent deliveries of one event wait on this unique key, then see a duplicate.
        int inserted = jdbc.sql("""
                insert into webhook_events (id, provider_event_id, event_type, order_id, processing_status, received_at)
                values (:id, :event, :type, :order, 'RECEIVED', :now) on conflict (provider_event_id) do nothing""")
                .param("id", UUID.randomUUID()).param("event", event.id()).param("type", event.type())
                .param("order", orderId, java.sql.Types.OTHER).param("now", Sql.ts(Instant.now())).update();
        if (inserted == 0) {
            String previous = jdbc.sql("select processing_status from webhook_events where provider_event_id = :e")
                    .param("e", event.id()).query(String.class).single();
            return previous.equals("REJECTED") ? Outcome.REJECTED : Outcome.DUPLICATE;
        }
        if (!paymentEvent) {
            return finish(event, Outcome.IGNORED, "Unsupported event type");
        }

        // Unknown order: roll back the event record too, so the provider can retry.
        Order order = orders.findForUpdate(orderId).orElseThrow(() -> ApiException.notFound("Order"));
        Payment payment = payments.findByOrderId(orderId).orElseThrow();
        if (event.data().amount().compareTo(payment.getAmount()) != 0) {
            log.warn("Payment event {} for order {} has the wrong amount", event.id(), orderId);
            return finish(event, Outcome.REJECTED, "Amount does not match order total");
        }
        if (payment.getStatus() == PaymentStatus.SUCCEEDED || payment.getStatus() == PaymentStatus.REFUND_PENDING) {
            return finish(event, Outcome.PROCESSED, "Payment was already settled");
        }
        payment.setProviderReference(event.id());
        if (event.type().equals("payment.failed")) {
            payment.setStatus(PaymentStatus.FAILED);
            return finish(event, Outcome.PROCESSED, null);
        }
        if (order.getStatus() == OrderStatus.CANCELLED) {
            payment.setStatus(PaymentStatus.REFUND_PENDING);
            return finish(event, Outcome.PROCESSED, "Order was cancelled before payment; refund pending");
        }
        payment.setStatus(PaymentStatus.SUCCEEDED);
        payments.flush();
        if (props.payment().autoAccept()) {
            workflow.transition(order, OrderStatus.ACCEPTED, null, "Payment succeeded");
        }
        notifier.send(Role.RESTAURANT, order.getRestaurantId(), orderId, "New paid order " + orderId);
        return finish(event, Outcome.PROCESSED, null);
    }

    private Outcome finish(WebhookEvent event, Outcome outcome, String detail) {
        jdbc.sql("""
                update webhook_events set processing_status = :s, detail = :d, processed_at = :now
                where provider_event_id = :e""")
                .param("s", outcome.name()).param("d", detail).param("now", Sql.ts(Instant.now()))
                .param("e", event.id()).update();
        return outcome;
    }
}

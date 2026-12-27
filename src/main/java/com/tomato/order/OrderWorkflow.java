package com.tomato.order;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Sql;
import com.tomato.infrastructure.Outbox;
import com.tomato.infrastructure.RabbitConfig;
import com.tomato.payment.PaymentRepository;
import com.tomato.payment.PaymentStatus;
import com.tomato.rider.RiderStore;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** The only code that changes an order's status. Callers must already hold the order's row lock. */
@Component
@RequiredArgsConstructor
public class OrderWorkflow {
    private final OrderStore store;
    private final PaymentRepository payments;
    private final RiderStore riders;
    private final Outbox outbox;
    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    /** @param actor null when the system itself makes the transition */
    @Transactional(propagation = Propagation.MANDATORY)
    public void transition(Order order, OrderStatus to, AuthUser actor, String reason) {
        OrderStatus from = order.getStatus();
        if (!from.canMoveTo(to)) {
            throw ApiException.conflict("ILLEGAL_TRANSITION", "Order cannot move from " + from + " to " + to);
        }
        Instant now = Instant.now();
        switch (to) {
            case ACCEPTED -> requirePaid(order);
            case READY -> startDispatch(order, now);
            case PICKED_UP -> {
                if (order.getDispatchStatus() != DispatchStatus.ASSIGNED) {
                    throw ApiException.conflict("NO_RIDER_ASSIGNED", "No rider is assigned to this order yet");
                }
            }
            case DELIVERED -> closeAssignment(order.getId(), "COMPLETED", now);
            case CANCELLED -> cancel(order, now);
            case PLACED -> throw new IllegalStateException();
        }
        order.setStatus(to);
        store.addHistory(order.getId(), from, to, actor, reason);
        events.publishEvent(new OrderChanged(order.getId()));
    }

    private void requirePaid(Order order) {
        boolean paid = payments.findByOrderId(order.getId())
                .filter(p -> p.getStatus() == PaymentStatus.SUCCEEDED).isPresent();
        if (!paid) {
            throw ApiException.conflict("PAYMENT_REQUIRED", "Payment has not succeeded for this order");
        }
    }

    private void startDispatch(Order order, Instant now) {
        order.setReadyAt(now);
        order.setDispatchStatus(DispatchStatus.SEARCHING);
        outbox.add(RabbitConfig.ORDER_READY, order.getId(), Map.of("order_id", order.getId()), now);
    }

    private void cancel(Order order, Instant now) {
        jdbc.sql("""
                update rider_offers set status = 'CANCELLED', responded_at = :now
                where order_id = :o and status = 'PENDING'""")
                .param("now", Sql.ts(now)).param("o", order.getId()).update();
        closeAssignment(order.getId(), "CANCELLED", now);
        order.setDispatchStatus(DispatchStatus.NONE);
        payments.findByOrderId(order.getId()).filter(p -> p.getStatus() == PaymentStatus.SUCCEEDED)
                .ifPresent(p -> p.setStatus(PaymentStatus.REFUND_PENDING));
    }

    /** Ends the active assignment, if any, and gives the rider the capacity back exactly once. */
    private void closeAssignment(UUID orderId, String status, Instant now) {
        jdbc.sql("""
                update rider_assignments set status = :s, completed_at = :now
                where order_id = :o and status = 'ACTIVE' returning rider_id""")
                .param("s", status).param("now", Sql.ts(now)).param("o", orderId)
                .query(UUID.class).optional().ifPresent(riders::releaseCapacity);
    }
}

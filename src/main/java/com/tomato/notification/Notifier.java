package com.tomato.notification;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tomato.common.Role;
import com.tomato.common.Sql;
import com.tomato.infrastructure.Outbox;
import com.tomato.infrastructure.RabbitConfig;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.AmqpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Service;

/** In-app notifications, delivered through the outbox so they never slow down or fail the transaction behind them. */
@Service
@RequiredArgsConstructor
public class Notifier {
    public record NotificationView(UUID id, UUID orderId, String message, Instant createdAt) {}

    private final Outbox outbox;
    private final JdbcClient jdbc;
    private final ObjectMapper mapper;

    public void send(Role role, UUID recipientId, UUID orderId, String message) {
        outbox.add(RabbitConfig.NOTIFY, orderId, Map.of("role", role.name(), "recipient_id", recipientId,
                "order_id", orderId, "message", message), Instant.now());
    }

    @RabbitListener(queues = RabbitConfig.NOTIFY_QUEUE, concurrency = "1-2")
    void deliver(String payload, @Header(AmqpHeaders.MESSAGE_ID) String eventId) {
        JsonNode n;
        try {
            n = mapper.readTree(payload);
        } catch (JsonProcessingException e) {
            throw new AmqpRejectAndDontRequeueException("Unreadable notification", e);
        }
        jdbc.sql("""
                insert into notifications (id, recipient_role, recipient_id, order_id, message)
                values (:id, :role, :recipient, :order, :message) on conflict (id) do nothing""")
                .param("id", UUID.fromString(eventId)).param("role", n.get("role").asText())
                .param("recipient", UUID.fromString(n.get("recipient_id").asText()))
                .param("order", UUID.fromString(n.get("order_id").asText()))
                .param("message", n.get("message").asText()).update();
    }

    public List<NotificationView> latest(UUID recipientId) {
        return jdbc.sql("""
                select id, order_id, message, created_at from notifications
                where recipient_id = :r order by created_at desc limit 50""").param("r", recipientId)
                .query((rs, i) -> new NotificationView(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getString(3), Sql.instant(rs, "created_at"))).list();
    }
}

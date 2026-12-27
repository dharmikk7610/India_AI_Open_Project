package com.tomato.infrastructure;

import com.tomato.common.Sql;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Moves due outbox rows to RabbitMQ. Rows are marked published only after the broker confirms them, so delivery is
 * at least once; consumers are idempotent. SKIP LOCKED lets several instances publish without duplicating work.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class OutboxPublisher {
    private static final int BATCH = 200;

    private record Row(UUID id, String routingKey, String payload) {}

    private final JdbcClient jdbc;
    private final RabbitTemplate rabbit;
    private final TransactionTemplate tx;

    @Scheduled(fixedDelayString = "${tomato.dispatch.outbox-poll-ms}")
    void publishDue() {
        try {
            Integer sent;
            do {
                sent = tx.execute(s -> publishBatch());
            } while (sent != null && sent == BATCH);
        } catch (AmqpException e) {
            log.warn("RabbitMQ unavailable, outbox events stay queued: {}", e.getMessage());
        }
    }

    private int publishBatch() {
        List<Row> rows = jdbc.sql("""
                select id, routing_key, payload from outbox_events
                where published_at is null and available_at <= :now
                order by available_at limit :batch for update skip locked""")
                .param("now", Sql.ts(Instant.now())).param("batch", BATCH)
                .query((rs, i) -> new Row(rs.getObject("id", UUID.class), rs.getString("routing_key"),
                        rs.getString("payload"))).list();
        if (rows.isEmpty()) {
            return 0;
        }
        rabbit.invoke(channel -> {
            for (Row row : rows) {
                channel.convertAndSend(RabbitConfig.EVENTS, row.routingKey(), row.payload(), m -> {
                    m.getMessageProperties().setMessageId(row.id().toString());
                    m.getMessageProperties().setDeliveryMode(MessageDeliveryMode.PERSISTENT);
                    return m;
                });
            }
            channel.waitForConfirmsOrDie(5_000);
            return null;
        });
        jdbc.sql("update outbox_events set published_at = :now where id in (:ids)")
                .param("now", Sql.ts(Instant.now())).param("ids", rows.stream().map(Row::id).toList()).update();
        return rows.size();
    }

    @Scheduled(cron = "0 15 4 * * *")
    void purgeOld() {
        jdbc.sql("delete from outbox_events where published_at < :cutoff")
                .param("cutoff", Sql.ts(Instant.now().minus(Duration.ofDays(7)))).update();
    }
}

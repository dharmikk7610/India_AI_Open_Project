package com.tomato.infrastructure;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tomato.common.Sql;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Writes events in the caller's transaction, so an event exists if and only if the state change committed. */
@Component
@RequiredArgsConstructor
public class Outbox {
    private final JdbcClient jdbc;
    private final ObjectMapper mapper;

    @Transactional(propagation = Propagation.MANDATORY)
    public void add(String routingKey, UUID orderId, Map<String, ?> payload, Instant availableAt) {
        try {
            jdbc.sql("""
                    insert into outbox_events (id, routing_key, aggregate_id, payload, available_at)
                    values (:id, :key, :order, :payload, :at)""")
                    .param("id", UUID.randomUUID()).param("key", routingKey).param("order", orderId)
                    .param("payload", mapper.writeValueAsString(payload)).param("at", Sql.ts(availableAt))
                    .update();
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException(e);
        }
    }
}

package com.tomato.dispatch;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tomato.infrastructure.RabbitConfig;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.amqp.AmqpRejectAndDontRequeueException;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;

/**
 * Consumes order-ready, retry and offer-timeout events. All three mean "check whether this order needs an offer", and
 * dispatch() answers that from current state, so redelivered or reordered messages are harmless. A message is
 * acknowledged after the work commits; repeated failures end in the dead-letter queue.
 */
@Component
@RequiredArgsConstructor
class DispatchWorker {
    private final DispatchService dispatch;
    private final ObjectMapper mapper;

    @RabbitListener(queues = RabbitConfig.DISPATCH_QUEUE)
    void onEvent(String payload) {
        dispatch.dispatch(orderId(payload));
    }

    private UUID orderId(String payload) {
        try {
            return UUID.fromString(mapper.readTree(payload).path("order_id").asText());
        } catch (JsonProcessingException | IllegalArgumentException e) {
            throw new AmqpRejectAndDontRequeueException("Unreadable dispatch event: " + payload, e);
        }
    }
}

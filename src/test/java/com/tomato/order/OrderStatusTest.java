package com.tomato.order;

import static com.tomato.order.OrderStatus.ACCEPTED;
import static com.tomato.order.OrderStatus.CANCELLED;
import static com.tomato.order.OrderStatus.DELIVERED;
import static com.tomato.order.OrderStatus.PICKED_UP;
import static com.tomato.order.OrderStatus.PLACED;
import static com.tomato.order.OrderStatus.READY;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

class OrderStatusTest {
    @Test
    void onlyDocumentedTransitionsAreLegal() {
        Map<OrderStatus, Set<OrderStatus>> legal = Map.of(PLACED, Set.of(ACCEPTED, CANCELLED),
                ACCEPTED, Set.of(READY, CANCELLED), READY, Set.of(PICKED_UP, CANCELLED), PICKED_UP, Set.of(DELIVERED),
                DELIVERED, Set.of(), CANCELLED, Set.of());
        for (OrderStatus from : OrderStatus.values()) {
            for (OrderStatus to : OrderStatus.values()) {
                assertThat(from.canMoveTo(to)).as(from + " > " + to).isEqualTo(legal.get(from).contains(to));
            }
        }
    }
}

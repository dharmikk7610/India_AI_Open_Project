package com.tomato.order;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.IntegrationTest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class OrderTest extends IntegrationTest {

    @Test
    void createsAndReadsAnOrder() {
        Scene s = scene(0, 1);
        Response created = post("/api/orders", s.customer().token(), s.orderBody());
        assertThat(created.status()).isEqualTo(201);
        assertThat(created.body().get("status").asText()).isEqualTo("PLACED");
        assertThat(created.body().get("total").decimalValue()).isEqualByComparingTo("450.00");
        Response read = get("/api/orders/" + created.uuid("id"), s.customer().token());
        assertThat(read.body().get("payment_status").asText()).isEqualTo("PENDING");
        assertThat(read.body().get("items")).hasSize(1);
    }

    @Test
    void repeatedKeyReturnsTheOriginalOrder() {
        Scene s = scene(0, 1);
        Response first = post("/api/orders", s.customer().token(), s.orderBody(), "Idempotency-Key", "k1");
        Response again = post("/api/orders", s.customer().token(), s.orderBody(), "Idempotency-Key", "k1");
        assertThat(first.status()).isEqualTo(201);
        assertThat(again.status()).isEqualTo(200);
        assertThat(again.uuid("id")).isEqualTo(first.uuid("id"));
    }

    @Test
    void sameKeyWithAnotherPayloadIsAConflict() {
        Scene s = scene(0, 1);
        post("/api/orders", s.customer().token(), s.orderBody(), "Idempotency-Key", "k1");
        Map<String, Object> changed = new HashMap<>(s.orderBody());
        changed.put("items", List.of(Map.of("name", "Dal", "quantity", 1, "unit_price", 90)));
        Response r = post("/api/orders", s.customer().token(), changed, "Idempotency-Key", "k1");
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.error()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
    }

    @Test
    void keysAreScopedToTheCustomer() {
        Scene a = scene(0, 1);
        Scene b = scene(0, 1);
        assertThat(post("/api/orders", a.customer().token(), a.orderBody(), "Idempotency-Key", "same").status()).isEqualTo(201);
        assertThat(post("/api/orders", b.customer().token(), b.orderBody(), "Idempotency-Key", "same").status()).isEqualTo(201);
    }

    @Test
    void concurrentRetriesCreateOneOrder() {
        Scene s = scene(0, 1);
        List<Response> all = race(20, () ->
                post("/api/orders", s.customer().token(), s.orderBody(), "Idempotency-Key", "burst"));
        assertThat(all).filteredOn(r -> r.status() == 201).hasSize(1);
        assertThat(all).filteredOn(r -> r.status() == 200).hasSize(19);
        assertThat(all.stream().map(r -> r.uuid("id")).distinct()).hasSize(1);
        assertThat(count("select count(*) from orders where customer_id = :id", s.customer().id())).isEqualTo(1);
    }

    @Test
    void invalidOrdersAreRejected() {
        Scene s = scene(0, 1);
        Map<String, Object> body = new HashMap<>(s.orderBody());
        body.put("items", List.of());
        assertThat(post("/api/orders", s.customer().token(), body).status()).isEqualTo(400);
        body.put("items", List.of(Map.of("name", "x", "quantity", -1, "unit_price", 5)));
        assertThat(post("/api/orders", s.customer().token(), body).status()).isEqualTo(400);
        body = new HashMap<>(s.orderBody());
        body.put("restaurant_id", UUID.randomUUID());
        assertThat(post("/api/orders", s.customer().token(), body).status()).isEqualTo(404);
        assertThat(post("/api/orders", s.customer().token(), "{broken").status()).isEqualTo(400);
    }

    @Test
    void ordersAreVisibleOnlyToThoseInvolved() {
        Scene s = scene(1, 1);
        Scene other = scene(0, 1);
        UUID order = s.placeOrder();
        assertThat(get("/api/orders/" + order, s.restaurant.token()).status()).isEqualTo(200);
        assertThat(get("/api/orders/" + order, admin().token()).status()).isEqualTo(200);
        assertThat(get("/api/orders/" + order, other.customer().token()).status()).isEqualTo(403);
        assertThat(get("/api/orders/" + order, other.restaurant.token()).status()).isEqualTo(403);
        assertThat(get("/api/orders/" + order, s.riders.getFirst().token()).status()).isEqualTo(403);
        assertThat(get("/api/orders/" + UUID.randomUUID(), s.customer().token()).status()).isEqualTo(404);
    }

    @Test
    void paymentIsRequiredBeforeAcceptance() {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        Response r = setStatus(order, "ACCEPTED", s.restaurant);
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.error()).isEqualTo("PAYMENT_REQUIRED");
    }

    @Test
    void illegalTransitionsAreRejected() {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        Actor admin = admin();
        for (String to : new String[] {"READY", "PICKED_UP", "DELIVERED"}) {
            Response r = setStatus(order, to, admin);
            assertThat(r.status()).isEqualTo(409);
            assertThat(r.error()).isEqualTo("ILLEGAL_TRANSITION");
        }
        pay(order, "450.00");
        assertThat(setStatus(order, "PLACED", admin).status()).isEqualTo(409);
        assertThat(setStatus(order, "NONSENSE", admin).status()).isEqualTo(400);
        setStatus(order, "READY", s.restaurant);
        assertThat(setStatus(order, "PICKED_UP", admin).error()).isEqualTo("NO_RIDER_ASSIGNED");
    }

    @Test
    void onlyTheRightPartyMayChangeStatus() {
        Scene s = scene(1, 1);
        Scene other = scene(0, 1);
        UUID order = s.paidOrder();
        assertThat(setStatus(order, "READY", s.customer()).status()).isEqualTo(403);
        assertThat(setStatus(order, "READY", other.restaurant).status()).isEqualTo(403);
        assertThat(setStatus(order, "PICKED_UP", s.riders.getFirst()).status()).isEqualTo(403);
        assertThat(setStatus(order, "CANCELLED", other.customer()).status()).isEqualTo(403);
    }

    @Test
    void repeatingAStatusIsHarmless() {
        Scene s = scene(0, 1);
        UUID order = s.paidOrder();
        assertThat(setStatus(order, "ACCEPTED", s.restaurant).status()).isEqualTo(200);
        List<Response> all = race(8, () -> setStatus(order, "READY", s.restaurant));
        assertThat(all).allMatch(r -> r.status() == 200);
        assertThat(count("select count(*) from outbox_events where aggregate_id = :id and routing_key = 'dispatch.order-ready'",
                order)).isEqualTo(1);
        assertThat(count("select count(*) from order_status_history where order_id = :id", order)).isEqualTo(3);
    }

    @Test
    void cancellationRules() {
        Scene s = scene(0, 1);
        assertThat(setStatus(s.placeOrder(), "CANCELLED", s.customer()).status()).isEqualTo(200);

        UUID paid = s.paidOrder();
        assertThat(setStatus(paid, "CANCELLED", s.customer()).error()).isEqualTo("CANCELLATION_NOT_ALLOWED");
        Response byRestaurant = setStatus(paid, "CANCELLED", s.restaurant);
        assertThat(byRestaurant.status()).isEqualTo(200);
        assertThat(byRestaurant.body().get("payment_status").asText()).isEqualTo("REFUND_PENDING");

        UUID ready = s.readyOrder();
        assertThat(setStatus(ready, "CANCELLED", s.restaurant).error()).isEqualTo("CANCELLATION_NOT_ALLOWED");
        assertThat(setStatus(ready, "CANCELLED", admin()).status()).isEqualTo(200);
        assertThat(setStatus(ready, "READY", s.restaurant).error()).isEqualTo("ILLEGAL_TRANSITION");
    }

    @Test
    void fullLifecycleIsRecorded() {
        Scene s = scene(1, 1);
        UUID order = s.assignedOrder();
        Actor rider = s.riders.getFirst();
        assertThat(setStatus(order, "PICKED_UP", rider).status()).isEqualTo(200);
        Response done = setStatus(order, "DELIVERED", rider);
        assertThat(done.body().get("history").valueStream().map(h -> h.get("to").asText()))
                .containsExactly("PLACED", "ACCEPTED", "READY", "PICKED_UP", "DELIVERED");
        assertThat(count("select active_load from riders where id = :id", rider.id())).isZero();
        assertThat(setStatus(order, "CANCELLED", admin()).status()).isEqualTo(409);
        assertThat(get("/api/restaurants/" + s.restaurant.id() + "/orders?status=DELIVERED", s.restaurant.token()).body())
                .hasSize(1);
    }
}

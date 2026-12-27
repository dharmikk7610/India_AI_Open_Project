package com.tomato.payment;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.IntegrationTest;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PaymentTest extends IntegrationTest {

    private String status(UUID order) {
        return jdbc.sql("select status from orders where id = :o").param("o", order).query(String.class).single();
    }

    @Test
    void validPaymentAcceptsTheOrderAndNotifiesTheRestaurant() {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        assertThat(pay(order, "450").body().get("status").asText()).isEqualTo("processed");
        assertThat(status(order)).isEqualTo("ACCEPTED");
        await("restaurant notification", () -> get("/api/notifications", s.restaurant.token()).body().size() == 1);
    }

    @Test
    void forgedMissingMalformedAndStaleSignaturesAreRejected() {
        UUID order = scene(0, 1).placeOrder();
        String body = event("evt-" + order, "payment.succeeded", order, "450.00");
        String good = sign(body, WEBHOOK_SECRET, Instant.now());
        for (String bad : new String[] {null, "", "nonsense", good.replace("v1=", "v2="), good.substring(0, 40),
                "t=abc," + good.split(",")[1], sign(body, "wrong-secret", Instant.now()),
                sign(body + " ", WEBHOOK_SECRET, Instant.now()),
                sign(body, WEBHOOK_SECRET, Instant.now().minusSeconds(3600)),
                sign(body, WEBHOOK_SECRET, Instant.now().plusSeconds(3600))}) {
            Response r = webhook(body, bad);
            assertThat(r.status()).as("signature %s", bad).isEqualTo(401);
            assertThat(r.error()).isEqualTo("INVALID_SIGNATURE");
        }
        assertThat(status(order)).isEqualTo("PLACED");
        assertThat(webhook(body, good).status()).isEqualTo(200);
    }

    @Test
    void signatureCoversTheExactRawBytes() {
        UUID order = scene(0, 1).placeOrder();
        String spaced = "{ \"id\" : \"evt-" + order + "\",\n \"type\":\"payment.succeeded\", \"note\":\"\u20b9\", "
                + "\"data\":{\"amount\":450.0,\"order_id\":\"" + order + "\"}}";
        assertThat(webhook(spaced, sign(spaced, WEBHOOK_SECRET, Instant.now())).status()).isEqualTo(200);
    }

    @Test
    void replayedEventIsProcessedOnce() {
        UUID order = scene(0, 1).placeOrder();
        String body = event("evt-" + order, "payment.succeeded", order, "450.00");
        String signature = sign(body, WEBHOOK_SECRET, Instant.now());
        List<Response> all = race(12, () -> webhook(body, signature));
        assertThat(all).allMatch(r -> r.status() == 200);
        assertThat(all).filteredOn(r -> r.body().get("status").asText().equals("processed")).hasSize(1);
        assertThat(count("select count(*) from order_status_history where order_id = :id and to_status = 'ACCEPTED'",
                order)).isEqualTo(1);
    }

    @Test
    void differentEventsForOnePaymentSettleItOnce() {
        UUID order = scene(0, 1).placeOrder();
        List<Response> all = race(6, () -> pay(order, "450.00"));
        assertThat(all).allMatch(r -> r.status() == 200);
        assertThat(count("select count(*) from order_status_history where order_id = :id and to_status = 'ACCEPTED'",
                order)).isEqualTo(1);
    }

    @Test
    void wrongAmountIsRejectedAndRecorded() {
        UUID order = scene(0, 1).placeOrder();
        Response r = pay(order, "449.99");
        assertThat(r.status()).isEqualTo(422);
        assertThat(r.error()).isEqualTo("AMOUNT_MISMATCH");
        assertThat(status(order)).isEqualTo("PLACED");
        assertThat(count("select count(*) from webhook_events where order_id = :id and processing_status = 'REJECTED'",
                order)).isEqualTo(1);
    }

    @Test
    void failureThenSuccess() {
        UUID order = scene(0, 1).placeOrder();
        String failed = event("evt-f-" + order, "payment.failed", order, "450.00");
        assertThat(webhook(failed, sign(failed, WEBHOOK_SECRET, Instant.now())).status()).isEqualTo(200);
        assertThat(status(order)).isEqualTo("PLACED");
        assertThat(pay(order, "450.00").status()).isEqualTo(200);
        assertThat(status(order)).isEqualTo("ACCEPTED");
    }

    @Test
    void paymentAfterCancellationIsFlaggedForRefund() {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        setStatus(order, "CANCELLED", s.customer());
        assertThat(pay(order, "450.00").status()).isEqualTo(200);
        Response r = get("/api/orders/" + order, s.customer().token());
        assertThat(r.body().get("status").asText()).isEqualTo("CANCELLED");
        assertThat(r.body().get("payment_status").asText()).isEqualTo("REFUND_PENDING");
    }

    @Test
    void unknownOrdersAndEventTypes() {
        assertThat(pay(UUID.randomUUID(), "1.00").status()).isEqualTo(404);
        String other = "{\"id\":\"evt-" + UUID.randomUUID() + "\",\"type\":\"customer.created\",\"data\":{}}";
        assertThat(webhook(other, sign(other, WEBHOOK_SECRET, Instant.now())).body().get("status").asText())
                .isEqualTo("ignored");
        String junk = "not json";
        assertThat(webhook(junk, sign(junk, WEBHOOK_SECRET, Instant.now())).status()).isEqualTo(400);
    }
}

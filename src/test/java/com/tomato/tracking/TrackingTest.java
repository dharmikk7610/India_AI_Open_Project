package com.tomato.tracking;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.tomato.IntegrationTest;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class TrackingTest extends IntegrationTest {
    @Autowired
    TrackingHub hub;

    record Event(String name, String id, JsonNode data) {}

    /** A minimal EventSource. */
    class Stream implements AutoCloseable {
        final List<Event> events = new CopyOnWriteArrayList<>();
        final InputStream in;
        volatile boolean ended;

        Stream(UUID order, String token, String lastEventId) {
            try {
                HttpRequest.Builder req = HttpRequest.newBuilder(
                        URI.create("http://localhost:" + port + "/api/orders/" + order + "/track"))
                        .header("Accept", "text/event-stream").header("Authorization", "Bearer " + token);
                if (lastEventId != null) {
                    req.header("Last-Event-ID", lastEventId);
                }
                HttpResponse<InputStream> res = http.send(req.build(), HttpResponse.BodyHandlers.ofInputStream());
                assertThat(res.statusCode()).isEqualTo(200);
                assertThat(res.headers().firstValue("Content-Type").orElseThrow()).startsWith("text/event-stream");
                in = res.body();
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
            Thread.ofVirtual().start(this::read);
        }

        private void read() {
            try (BufferedReader r = new BufferedReader(new InputStreamReader(in))) {
                String name = null;
                String id = null;
                for (String line; (line = r.readLine()) != null; ) {
                    if (line.startsWith("event:")) {
                        name = line.substring(6).trim();
                    } else if (line.startsWith("id:")) {
                        id = line.substring(3).trim();
                    } else if (line.startsWith("data:")) {
                        events.add(new Event(name, id, mapper.readTree(line.substring(5))));
                    }
                }
            } catch (Exception e) {
                // closed
            }
            ended = true;
        }

        Event await(String name) {
            return TrackingTest.this.await(name + " event", () ->
                    events.stream().filter(e -> e.name().equals(name)).findFirst().orElse(null));
        }

        @Override
        public void close() throws Exception {
            in.close();
        }
    }

    @Test
    void customerSeesTheWholeDelivery() throws Exception {
        Scene s = scene(1, 1);
        Actor rider = s.riders.getFirst();
        s.moveRider(rider, 500);
        UUID order = s.paidOrder();
        try (Stream stream = new Stream(order, s.customer().token(), null)) {
            Event snapshot = stream.await("snapshot");
            assertThat(snapshot.data().get("status").asText()).isEqualTo("ACCEPTED");
            assertThat(snapshot.data().get("orderId").asText()).isEqualTo(order.toString());
            assertThat(snapshot.data().get("etaMinutes").asInt()).isGreaterThan(15); // cooking + trip

            setStatus(order, "READY", s.restaurant);
            assertThat(accept(rider, awaitOffer(order).id()).status()).isEqualTo(200);
            Event assigned = stream.await("assigned");
            assertThat(assigned.data().get("riderId").asText()).isEqualTo(rider.id().toString());
            assertThat(assigned.data().get("lat").asDouble()).isCloseTo(s.lat, org.assertj.core.data.Offset.offset(0.01));

            setStatus(order, "PICKED_UP", rider);
            await("picked up", () -> stream.events.stream().anyMatch(e -> e.name().equals("status")
                    && e.data().get("status").asText().equals("PICKED_UP")));

            ping(rider, s.lat + 0.018, s.lng); // about 220 m from the customer
            Event moved = await("location", () -> stream.events.stream().filter(e -> e.name().equals("location")
                    && Math.abs(e.data().get("lat").asDouble() - (s.lat + 0.018)) < 1e-6).findFirst().orElse(null));
            assertThat(moved.data().get("etaMinutes").asInt()).isEqualTo(1);
            assertThat(moved.data().get("status").asText()).isEqualTo("PICKED_UP");
            stream.await("eta");
            stream.await("heartbeat");

            setStatus(order, "DELIVERED", rider);
            await("stream to end", () -> stream.ended);
            Event last = stream.events.stream().filter(e -> e.name().equals("status")).reduce((a, b) -> b).orElseThrow();
            assertThat(last.data().get("status").asText()).isEqualTo("DELIVERED");
        }
        await("subscription cleanup", () -> hub.trackedOrders() == 0);
    }

    @Test
    void reconnectingClientGetsMissedStatuses() throws Exception {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        String lastId;
        try (Stream stream = new Stream(order, s.customer().token(), null)) {
            lastId = stream.await("snapshot").id();
        }
        pay(order, "450.00");
        setStatus(order, "READY", s.restaurant);
        try (Stream stream = new Stream(order, s.customer().token(), lastId)) {
            stream.await("snapshot");
            assertThat(stream.events.stream().limit(3).map(e -> e.name() + ":" + e.data().get("status").asText()))
                    .containsExactly("status:ACCEPTED", "status:READY", "snapshot:READY");
        }
    }

    @Test
    void finishedOrderSendsSnapshotAndCloses() throws Exception {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        setStatus(order, "CANCELLED", s.customer());
        try (Stream stream = new Stream(order, s.customer().token(), null)) {
            assertThat(stream.await("snapshot").data().get("status").asText()).isEqualTo("CANCELLED");
            await("stream to end", () -> stream.ended);
        }
    }

    @Test
    void staleRiderLocationIsNotShown() throws Exception {
        Scene s = scene(1, 1);
        UUID order = s.assignedOrder();
        redis.opsForHash().put("rider:loc:" + s.riders.getFirst().id(), "at",
                String.valueOf(System.currentTimeMillis() - 61_000));
        try (Stream stream = new Stream(order, s.customer().token(), null)) {
            JsonNode data = stream.await("snapshot").data();
            assertThat(data.get("lat").isNull()).isTrue();
            assertThat(data.get("etaMinutes").isNull()).isTrue();
        }
    }

    @Test
    void onlyTheOwnerMaySubscribe() {
        Scene s = scene(1, 1);
        UUID order = s.placeOrder();
        String path = "/api/orders/" + order + "/track";
        assertThat(call("GET", path, null, null, "Accept", "text/event-stream").status()).isEqualTo(401);
        Response stranger = call("GET", path, scene(0, 1).customer().token(), null, "Accept", "text/event-stream");
        assertThat(stranger.status()).isEqualTo(403);
        assertThat(stranger.error()).isEqualTo("FORBIDDEN");
        assertThat(get(path, s.riders.getFirst().token()).status()).isEqualTo(403);
        // The query token works for tracking and nowhere else.
        assertThat(get("/api/orders/" + order + "?access_token=" + s.customer().token(), null).status()).isEqualTo(401);
    }
}

package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Endpoints added for the web application. */
class WebAppApiTest extends IntegrationTest {
    private static final String TODAY = Instant.now().minusSeconds(3600).toString();

    private Map<String, Object> dish(String name, double price) {
        return new HashMap<>(Map.of("category", "Mains", "name", name, "description", "", "price", price,
                "vegetarian", true, "available", true));
    }

    private UUID addDish(Scene s, String name, double price) {
        Response r = post("/api/restaurants/" + s.restaurant.id() + "/menu", s.restaurant.token(), dish(name, price));
        assertThat(r.status()).isEqualTo(201);
        return r.uuid("id");
    }

    private Response order(Scene s, Object item, String... headers) {
        return post("/api/orders", s.customer().token(), Map.of("restaurant_id", s.restaurant.id(), "delivery_lat",
                s.lat, "delivery_lng", s.lng, "delivery_address", "12 Lake Road", "items", List.of(item)), headers);
    }

    @Test
    void menuPricesAreDecidedByTheServer() {
        Scene s = scene(0, 1);
        UUID dish = addDish(s, "Dosa", 120);
        Map<String, Object> cheat = Map.of("menu_item_id", dish, "quantity", 2, "unit_price", 0.01, "name", "Free lunch");
        Response r = order(s, cheat, "Idempotency-Key", "k");
        assertThat(r.status()).isEqualTo(201);
        assertThat(r.body().get("total").decimalValue()).isEqualByComparingTo("240");
        assertThat(r.body().get("items").get(0).get("name").asText()).isEqualTo("Dosa");
        assertThat(r.body().get("delivery_address").asText()).isEqualTo("12 Lake Road");
        assertThat(order(s, Map.of("name", "Dosa", "quantity", 1, "unit_price", 1)).error()).isEqualTo("MENU_ITEM_REQUIRED");
        assertThat(order(s, Map.of("quantity", 1)).status()).isEqualTo(400);

        // A retry still returns the original after the price changed.
        call("PUT", "/api/restaurants/" + s.restaurant.id() + "/menu/" + dish, s.restaurant.token(), dish("Dosa", 150));
        Response retry = order(s, cheat, "Idempotency-Key", "k");
        assertThat(retry.status()).isEqualTo(200);
        assertThat(retry.uuid("id")).isEqualTo(r.uuid("id"));
    }

    @Test
    void unavailableRemovedAndForeignDishesAndClosedRestaurants() {
        Scene s = scene(0, 1);
        String menu = "/api/restaurants/" + s.restaurant.id() + "/menu/";
        UUID soldOut = addDish(s, "Idli", 60);
        UUID removed = addDish(s, "Vada", 50);
        UUID fine = addDish(s, "Upma", 70);
        Map<String, Object> off = dish("Idli", 60);
        off.put("available", false);
        assertThat(call("PUT", menu + soldOut, s.restaurant.token(), off).status()).isEqualTo(200);
        assertThat(call("DELETE", menu + removed, s.restaurant.token(), null).status()).isEqualTo(204);
        UUID foreign = addDish(scene(0, 1), "Pizza", 300);
        for (UUID id : List.of(soldOut, removed, foreign)) {
            assertThat(order(s, Map.of("menu_item_id", id, "quantity", 1)).error()).isEqualTo("ITEM_UNAVAILABLE");
        }
        assertThat(get("/api/restaurants/" + s.restaurant.id() + "/menu", s.customer().token()).body()).hasSize(2);

        Map<String, Object> profile = new HashMap<>(Map.of("name", "Udupi", "description", "", "cuisine", "South Indian",
                "address", "MG Road", "lat", s.lat, "lng", s.lng, "avg_prep_minutes", 10, "open", false));
        Response closed = call("PUT", "/api/restaurants/" + s.restaurant.id(), s.restaurant.token(), profile);
        assertThat(closed.body().get("open").asBoolean()).isFalse();
        assertThat(order(s, Map.of("menu_item_id", fine, "quantity", 1)).error()).isEqualTo("RESTAURANT_CLOSED");
        profile.put("image_url", "javascript:alert(1)");
        assertThat(call("PUT", "/api/restaurants/" + s.restaurant.id(), s.restaurant.token(), profile).status()).isEqualTo(400);
    }

    @Test
    void onlyTheOwnerManagesARestaurant() {
        Scene s = scene(0, 1);
        UUID dish = addDish(s, "Dosa", 120);
        String base = "/api/restaurants/" + s.restaurant.id();
        for (Actor intruder : List.of(scene(0, 1).restaurant, s.customer(), admin())) {
            assertThat(post(base + "/menu", intruder.token(), dish("x", 1)).status()).isEqualTo(403);
            assertThat(call("PUT", base + "/menu/" + dish, intruder.token(), dish("x", 1)).status()).isEqualTo(403);
            assertThat(call("DELETE", base + "/menu/" + dish, intruder.token(), null).status()).isEqualTo(403);
            assertThat(get(base + "/stats?since=" + TODAY, intruder.token()).status()).isEqualTo(403);
        }
    }

    @Test
    void searchFindsDishesAndEstimatesDelivery() {
        Scene s = scene(0, 1);
        String unique = "Dish" + UUID.randomUUID().toString().substring(0, 8);
        addDish(s, unique, 100);
        JsonNode found = get("/api/restaurants?q=" + unique + "&lat=" + (s.lat + 0.01) + "&lng=" + s.lng,
                s.customer().token()).body();
        assertThat(found).hasSize(1);
        assertThat(found.get(0).get("distance_meters").asDouble()).isBetween(1100.0, 1125.0);
        assertThat(found.get(0).get("delivery_minutes").asInt()).isEqualTo(21); // 15 cooking, 2 handover, 3.5 riding
        assertThat(found.get(0).get("rating").isNull()).isTrue();
        assertThat(get("/api/restaurants?q=%25", s.customer().token()).body()).isEmpty(); // a literal percent sign
        assertThat(get("/api/restaurants", s.customer().token()).body()).isNotEmpty();
    }

    @Test
    void orderListsAreScopedToTheCaller() {
        Scene s = scene(1, 1);
        Scene other = scene(0, 1);
        UUID mine = s.assignedOrder();
        UUID foreign = other.placeOrder();
        for (Actor who : List.of(s.customer(), s.restaurant, s.riders.getFirst())) {
            JsonNode page = get("/api/orders", who.token()).body();
            assertThat(page.get("total").asInt()).isEqualTo(1);
            assertThat(page.get("orders").get(0).get("id").asText()).isEqualTo(mine.toString());
            assertThat(page.get("orders").get(0).get("items").asText()).isEqualTo("2 x Paneer tikka");
            assertThat(get("/api/orders?q=" + foreign, who.token()).body().get("total").asInt()).isZero();
        }
        assertThat(get("/api/orders?q=" + foreign, admin().token()).body().get("total").asInt()).isEqualTo(1);
        for (String impossible : List.of("zzzz", "%25", "_")) { // must not turn into "no filter"
            assertThat(get("/api/orders?q=" + impossible, admin().token()).body().get("total").asInt()).isZero();
        }
        assertThat(get("/api/orders?status=PLACED&status=DELIVERED", s.customer().token()).body().get("total").asInt()).isZero();
        assertThat(get("/api/orders?status=NOPE", s.customer().token()).status()).isEqualTo(400);
    }

    @Test
    void ratingsCountOncePerDeliveredOrder() {
        Scene s = scene(1, 1);
        UUID order = s.assignedOrder();
        String path = "/api/orders/" + order + "/rating";
        assertThat(post(path, s.customer().token(), Map.of("stars", 5)).error()).isEqualTo("NOT_DELIVERED");
        setStatus(order, "PICKED_UP", s.riders.getFirst());
        setStatus(order, "DELIVERED", s.riders.getFirst());
        assertThat(post(path, s.restaurant.token(), Map.of("stars", 5)).status()).isEqualTo(403);
        assertThat(post(path, s.customer().token(), Map.of("stars", 6)).status()).isEqualTo(400);
        assertThat(post(path, s.customer().token(), Map.of("stars", 4)).body().get("rating").asInt()).isEqualTo(4);
        assertThat(post(path, s.customer().token(), Map.of("stars", 1)).error()).isEqualTo("ALREADY_RATED");
        assertThat(get("/api/restaurants/" + s.restaurant.id(), s.customer().token()).body().get("rating").asDouble())
                .isEqualTo(4.0);
        JsonNode stats = get("/api/restaurants/" + s.restaurant.id() + "/stats?since=" + TODAY, s.restaurant.token()).body();
        assertThat(stats.get("completed").asInt()).isEqualTo(1);
        assertThat(stats.get("revenue").decimalValue()).isEqualByComparingTo("450");
    }

    @Test
    void sandboxPaymentIsOffUnlessEnabled() {
        Scene s = scene(0, 1);
        UUID order = s.placeOrder();
        assertThat(get("/api/payments/options", s.customer().token()).body().get("sandbox").asBoolean()).isFalse();
        assertThat(post("/api/payments/orders/" + order + "/sandbox", s.customer().token(), Map.of("succeed", true)).status())
                .isEqualTo(404);
        assertThat(get("/api/orders/" + order, s.customer().token()).body().get("status").asText()).isEqualTo("PLACED");
    }

    @Test
    void riderSeesOfferDetailsAndOwnFigures() {
        Scene s = scene(2, 1);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 900);
        UUID order = s.readyOrder();
        awaitOffer(order);
        Actor rider = s.riders.get(0);
        JsonNode offer = get("/api/riders/" + rider.id() + "/offers/details", rider.token()).body().get(0);
        assertThat(offer.get("order_id").asText()).isEqualTo(order.toString());
        assertThat(offer.get("expires_in_ms").asLong()).isBetween(20_000L, 30_000L);
        assertThat(offer.get("restaurant_lat").asDouble()).isEqualTo(s.lat);
        assertThat(get("/api/riders/" + rider.id() + "/offers/details", s.riders.get(1).token()).status()).isEqualTo(403);
        JsonNode me = get("/api/riders/" + rider.id() + "?since=" + TODAY, rider.token()).body();
        assertThat(me.get("availability_status").asText()).isEqualTo("ONLINE");
        assertThat(me.get("offers").asInt()).isEqualTo(1);
        assertThat(me.get("lat").isNumber()).isTrue();
        assertThat(get("/api/riders/" + rider.id() + "?since=" + TODAY, s.riders.get(1).token()).status()).isEqualTo(403);
    }

    @Test
    void profileCanBeReadAndRenamed() {
        Scene s = scene(1, 1);
        for (Actor a : List.of(s.customer(), s.restaurant, s.riders.getFirst())) {
            assertThat(call("PUT", "/api/auth/me", a.token(), Map.of("name", "Meera")).status()).isEqualTo(200);
            JsonNode me = get("/api/auth/me", a.token()).body();
            assertThat(me.get("name").asText()).isEqualTo("Meera");
            assertThat(me.get("id").asText()).isEqualTo(a.id().toString());
        }
        assertThat(get("/api/auth/me", null).status()).isEqualTo(401);
        assertThat(get("/api/auth/me", admin().token()).body().get("role").asText()).isEqualTo("ADMIN");
    }

    @Test
    void adminReadModels() {
        Scene s = scene(1, 1);
        UUID order = s.assignedOrder();
        String token = admin().token();
        JsonNode overview = get("/api/admin/overview?since=" + TODAY, token).body();
        assertThat(overview.get("orders").asInt()).isPositive();
        assertThat(overview.get("active_deliveries").asInt()).isPositive();
        assertThat(overview.get("average_dispatch_ms").asDouble()).isPositive();
        JsonNode analytics = get("/api/admin/analytics?tz=Asia/Kolkata&since=" + TODAY, token).body();
        assertThat(analytics.get("orders_per_hour")).isNotEmpty();
        assertThat(analytics.get("daily_revenue")).hasSize(7);
        assertThat(analytics.get("delays").get("sampled").asInt()).isPositive();
        assertThat(get("/api/admin/analytics?tz=Mars/Base&since=" + TODAY, token).status()).isEqualTo(400);
        JsonNode dispatch = get("/api/admin/orders/" + order + "/dispatch", token).body();
        assertThat(dispatch.get("offers").get(0).get("status").asText()).isEqualTo("ACCEPTED");
        assertThat(dispatch.get("tracking").get("etaMinutes").isNumber()).isTrue();
        assertThat(get("/api/admin/riders?since=" + TODAY, token).body().valueStream()
                .filter(r -> r.get("id").asText().equals(s.riders.getFirst().id().toString())).findFirst().orElseThrow()
                .get("lat").isNumber()).isTrue();
        assertThat(get("/api/admin/restaurants?since=" + TODAY, token).body()).isNotEmpty();
        assertThat(get("/api/admin/overview?since=" + TODAY, s.customer().token()).status()).isEqualTo(403);
    }
}

package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

class ApiContractTest extends IntegrationTest {

    @Test
    void evalActorsAreRealAndUsable() {
        Response r = post("/api/eval/actors", null, Map.of("riders", 100, "restaurants", 10, "customers", 100,
                "near", Map.of("lat", 23.0225, "lng", 72.5714), "rider_capacity", 2));
        assertThat(r.status()).isEqualTo(200);
        assertThat(r.body().get("riders")).hasSize(100);
        assertThat(r.body().get("restaurants")).hasSize(10);
        assertThat(r.body().get("customers")).hasSize(100);
        var rider = r.body().get("riders").get(0);
        assertThat(rider.fieldNames()).toIterable().containsExactly("id", "token", "capacity");
        assertThat(rider.get("capacity").asInt()).isEqualTo(2);
        assertThat(redis.opsForZSet().score("riders:geo", rider.get("id").asText())).isNotNull();
        var offers = get("/api/riders/" + rider.get("id").asText() + "/offers", rider.get("token").asText());
        assertThat(offers.body().toString()).isEqualTo("{\"offers\":[]}");
        assertThat(post("/api/eval/actors", null, Map.of("riders", -1)).status()).isEqualTo(400);
    }

    @Test
    void documentationCoversEveryRequiredRoute() {
        var paths = get("/v3/api-docs", null).body().get("paths");
        Map.of("/api/orders", "post", "/api/orders/{id}/status", "post", "/api/riders/{id}/location", "post",
                "/api/riders/{id}/offers/{offerId}/accept", "post", "/api/orders/{id}", "get",
                "/api/orders/{id}/track", "get", "/api/payments/webhook", "post", "/api/support/ask", "post",
                "/api/eval/actors", "post").forEach((path, method) ->
                assertThat(paths.path(path).has(method)).as(method + " " + path).isTrue());
        assertThat(paths.get("/api/riders/{id}/offers").has("get")).isTrue();
        assertThat(paths.get("/api/riders/{id}/offers").has("post")).isTrue();
        String schemas = get("/v3/api-docs", null).body().get("components").get("schemas").toString();
        assertThat(schemas).contains("offer_id", "etaMinutes", "ApiError");
    }

    @Test
    void docsHealthAndUnknownRoutes() throws Exception {
        var page = java.net.http.HttpClient.newBuilder()
                .followRedirects(java.net.http.HttpClient.Redirect.NORMAL).build()
                .send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:" + port + "/docs")).build(),
                        java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(page.statusCode()).isEqualTo(200);
        assertThat(page.body()).contains("swagger-ui");
        for (String probe : new String[] {"", "/liveness", "/readiness"}) {
            assertThat(get("/actuator/health" + probe, null).body().get("status").asText()).isEqualTo("UP");
        }
        Response missing = get("/api/nope", admin().token());
        assertThat(missing.status()).isEqualTo(404);
        assertThat(missing.error()).isEqualTo("NOT_FOUND");
        assertThat(call("DELETE", "/api/restaurants", admin().token(), null).status()).isEqualTo(405);
    }
}

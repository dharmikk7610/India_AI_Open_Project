package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.location.LocationService;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class LocationTest extends IntegrationTest {
    @Autowired
    LocationService locations;

    private String availability(UUID rider) {
        return jdbc.sql("select availability_status from riders where id = :r").param("r", rider)
                .query(String.class).single();
    }

    @Test
    void pingUpdatesRedisAndNotPostgres() {
        Scene s = scene(1, 2);
        Actor rider = s.riders.getFirst();
        long before = count("select extract(epoch from last_seen_at) * 1000 from riders where id = :id", rider.id());
        sleep(20);
        assertThat(ping(rider, s.lat, s.lng).status()).isEqualTo(200);
        var point = redis.opsForGeo().position("riders:geo", rider.id().toString()).getFirst();
        assertThat(point.getY()).isCloseTo(s.lat, org.assertj.core.data.Offset.offset(0.0001));
        assertThat(redis.opsForHash().get("rider:loc:" + rider.id(), "speed")).isEqualTo("25.0");
        assertThat(count("select extract(epoch from last_seen_at) * 1000 from riders where id = :id", rider.id()))
                .isEqualTo(before);
        locations.flushLastSeen();
        assertThat(count("select extract(epoch from last_seen_at) * 1000 from riders where id = :id", rider.id()))
                .isGreaterThan(before);
    }

    @Test
    void invalidCoordinatesAreRejected() {
        Actor rider = scene(1, 2).riders.getFirst();
        assertThat(ping(rider, 91, 0).status()).isEqualTo(400);
        assertThat(ping(rider, 0, 181).status()).isEqualTo(400);
        assertThat(post("/api/riders/" + rider.id() + "/location", rider.token(), Map.of("lat", 1)).status())
                .isEqualTo(400);
    }

    @Test
    void ridersCanOnlyMoveThemselves() {
        Scene s = scene(2, 2);
        String path = "/api/riders/" + s.riders.get(0).id() + "/location";
        Map<String, Object> body = Map.of("lat", 1, "lng", 1);
        assertThat(post(path, null, body).status()).isEqualTo(401);
        assertThat(post(path, s.riders.get(1).token(), body).status()).isEqualTo(403);
        assertThat(post(path, s.customer().token(), body).status()).isEqualTo(403);
        assertThat(post(path, admin().token(), body).status()).isEqualTo(403);
    }

    @Test
    void riderGoesOfflineAfterSixtySecondsAndComesBack() {
        Scene s = scene(1, 2);
        Actor rider = s.riders.getFirst();
        String id = rider.id().toString();
        assertThat(availability(rider.id())).isEqualTo("ONLINE");

        redis.opsForZSet().add("riders:heartbeat", id, Instant.now().minusSeconds(55).toEpochMilli());
        locations.sweepOffline();
        assertThat(availability(rider.id())).isEqualTo("ONLINE");

        jdbc.sql("update riders set last_seen_at = now() - interval '61 seconds' where id = :r")
                .param("r", rider.id()).update();
        redis.opsForZSet().add("riders:heartbeat", id, Instant.now().minusSeconds(61).toEpochMilli());
        locations.sweepOffline();
        await("offline", () -> availability(rider.id()).equals("OFFLINE"));
        assertThat(redis.opsForZSet().score("riders:geo", id)).isNull();

        ping(rider, s.lat, s.lng);
        assertThat(availability(rider.id())).isEqualTo("ONLINE");
    }

    /** Redis keeps positions in memory only, so a restart loses every heartbeat. */
    @Test
    void riderWhoseHeartbeatWasLostGoesOffline() {
        Scene s = scene(2, 2);
        UUID gone = s.riders.get(0).id();
        UUID active = s.riders.get(1).id();
        redis.opsForZSet().remove("riders:heartbeat", gone.toString(), active.toString());
        jdbc.sql("update riders set last_seen_at = now() - interval '95 seconds' where id = :r").param("r", gone).update();
        locations.sweepOffline();
        assertThat(availability(gone)).isEqualTo("OFFLINE");
        assertThat(availability(active)).isEqualTo("ONLINE");
    }
}

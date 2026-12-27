package com.tomato.dispatch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tomato.IntegrationTest;
import com.tomato.infrastructure.RabbitConfig;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

class DispatchTest extends IntegrationTest {
    @Autowired
    DispatchService dispatch;
    @Autowired
    RabbitTemplate rabbit;

    private String dispatchStatus(UUID order) {
        return jdbc.sql("select dispatch_status from orders where id = :o").param("o", order).query(String.class).single();
    }

    @Test
    void nearestRiderGetsTheOfferForThirtySeconds() {
        Scene s = scene(3, 2);
        s.moveRider(s.riders.get(0), 1500);
        s.moveRider(s.riders.get(1), 200);
        s.moveRider(s.riders.get(2), 900);
        UUID order = s.readyOrder();
        Offer offer = awaitOffer(order);
        assertThat(offer.riderId()).isEqualTo(s.riders.get(1).id());
        assertThat(jdbc.sql("select extract(epoch from expires_at - created_at) from rider_offers where id = :i")
                .param("i", offer.id()).query(Double.class).single()).isEqualTo(30.0);

        Actor rider = s.riders.get(1);
        for (String method : new String[] {"GET", "POST"}) {
            var offers = call(method, "/api/riders/" + rider.id() + "/offers", rider.token(), null).body().get("offers");
            assertThat(offers).hasSize(1);
            assertThat(offers.get(0).get("offer_id").asText()).isEqualTo(offer.id().toString());
            assertThat(offers.get(0).get("order_id").asText()).isEqualTo(order.toString());
        }
        assertThat(get("/api/riders/" + s.riders.get(0).id() + "/offers", rider.token()).status()).isEqualTo(403);
        assertThat(accept(rider, offer.id()).status()).isEqualTo(200);
        assertThat(get("/api/orders/" + order, rider.token()).body().get("rider_id").asText())
                .isEqualTo(rider.id().toString());
    }

    @Test
    void offlineRidersAndRidersOnBreakAreSkipped() {
        Scene s = scene(3, 2);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 200);
        s.moveRider(s.riders.get(2), 900);
        redis.opsForZSet().add("riders:heartbeat", s.riders.get(0).id().toString(),
                Instant.now().minusSeconds(61).toEpochMilli());
        Actor onBreak = s.riders.get(1);
        post("/api/riders/" + onBreak.id() + "/availability", onBreak.token(), Map.of("on_break", true));
        assertThat(awaitOffer(s.readyOrder()).riderId()).isEqualTo(s.riders.get(2).id());
    }

    @Test
    void fullRidersAreSkippedAndOpenOffersCountTowardsCapacity() {
        Scene s = scene(2, 1);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 900);
        Offer first = awaitOffer(s.readyOrder());
        assertThat(first.riderId()).isEqualTo(s.riders.get(0).id());
        // Rider 0 has not answered yet, but the open offer already holds the only slot.
        assertThat(awaitOffer(s.readyOrder()).riderId()).isEqualTo(s.riders.get(1).id());
    }

    @Test
    void expiredOfferMovesOnAndLateAcceptanceFails() {
        Scene s = scene(2, 2);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 900);
        UUID order = s.readyOrder();
        Offer first = awaitOffer(order);
        letOfferExpire(order, first.id());

        Response late = accept(s.riders.get(0), first.id());
        assertThat(late.status()).isEqualTo(409);
        assertThat(late.error()).isEqualTo("OFFER_EXPIRED");

        Offer second = awaitOffer(order);
        assertThat(second.riderId()).isEqualTo(s.riders.get(1).id());
        assertThat(accept(s.riders.get(0), first.id()).error()).isEqualTo("OFFER_EXPIRED");
        assertThat(accept(s.riders.get(1), second.id()).status()).isEqualTo(200);
        assertThat(accept(s.riders.get(0), first.id()).status()).isEqualTo(409);
        assertThat(count("select active_load from riders where id = :id", s.riders.get(0).id())).isZero();
    }

    @Test
    void rejectedOfferGoesToTheNextRiderOnly() {
        Scene s = scene(2, 2);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 900);
        UUID order = s.readyOrder();
        Offer first = awaitOffer(order);
        Actor rider = s.rider(first.riderId());
        String path = "/api/riders/" + rider.id() + "/offers/" + first.id();
        assertThat(post(path + "/reject", rider.token(), null).status()).isEqualTo(200);
        assertThat(accept(rider, first.id()).error()).isEqualTo("OFFER_REJECTED");
        Offer second = awaitOffer(order);
        assertThat(second.riderId()).isEqualTo(s.riders.get(1).id());

        Actor other = s.riders.get(1);
        post("/api/riders/" + other.id() + "/offers/" + second.id() + "/reject", other.token(), null);
        await("a search that finds nobody", () ->
                count("select count(*) from dispatch_attempts where order_id = :id and outcome = 'NO_RIDER'", order) > 0);
        assertThat(count("select count(*) from rider_offers where order_id = :id", order)).isEqualTo(2);
    }

    @Test
    void searchWidensUntilARiderIsFound() {
        Scene s = scene(1, 1);
        s.moveRider(s.riders.getFirst(), 4_000); // outside the first 3 km search, inside the second
        UUID order = s.readyOrder();
        awaitOffer(order);
        assertThat(jdbc.sql("select radius_m from dispatch_attempts where order_id = :o order by id").param("o", order)
                .query(Integer.class).list()).containsExactly(3000, 4500);
    }

    @Test
    void dispatchStopsWhenTheRetryBudgetIsSpentAndAdminCanRestartIt() {
        Scene s = scene(0, 1);
        UUID order = s.paidOrder();
        jdbc.sql("update orders set dispatch_misses = 24 where id = :o").param("o", order).update();
        setStatus(order, "READY", s.restaurant);
        await("dispatch to give up", () -> dispatchStatus(order).equals("FAILED"));
        assertThat(post("/api/admin/orders/" + order + "/redispatch", admin().token(), null).status()).isEqualTo(202);
        assertThat(dispatchStatus(order)).isEqualTo("SEARCHING");
    }

    @Test
    void concurrentWorkersAndDuplicateMessagesCreateOneOffer() {
        Scene s = scene(5, 2);
        UUID order = s.readyOrder();
        String payload = "{\"order_id\":\"" + order + "\"}";
        List<Callable<Boolean>> tasks = new ArrayList<>();
        for (int i = 0; i < 16; i++) {
            tasks.add(() -> {
                dispatch.dispatch(order);
                return true;
            });
            tasks.add(() -> {
                rabbit.convertAndSend(RabbitConfig.EVENTS, RabbitConfig.ORDER_READY, payload);
                return true;
            });
        }
        race(tasks);
        Offer offer = awaitOffer(order);
        await("queue to drain", () -> rabbit.execute(c -> c.messageCount(RabbitConfig.DISPATCH_QUEUE)) == 0);
        sleep(300);
        assertThat(count("select count(*) from rider_offers where order_id = :id", order)).isEqualTo(1);

        // Redelivery after acceptance must not start a second assignment either.
        assertThat(accept(s.rider(offer.riderId()), offer.id()).status()).isEqualTo(200);
        race(8, () -> {
            dispatch.dispatch(order);
            return true;
        });
        assertThat(count("select count(*) from rider_offers where order_id = :id", order)).isEqualTo(1);
        assertInvariants();
    }

    @Test
    void simultaneousAcceptsOfOneOfferAssignOnce() {
        Scene s = scene(1, 5);
        UUID order = s.readyOrder();
        Offer offer = awaitOffer(order);
        List<Response> all = race(20, () -> accept(s.riders.getFirst(), offer.id()));
        assertThat(all).filteredOn(r -> r.status() == 200).hasSize(1);
        assertThat(all).filteredOn(r -> r.status() == 409)
                .hasSize(19).allMatch(r -> r.error().equals("OFFER_ALREADY_ACCEPTED"));
        assertThat(count("select active_load from riders where id = :id", s.riders.getFirst().id())).isEqualTo(1);
    }

    /** Offers beyond capacity are planted directly, as if the dispatcher's own check had failed. */
    @Test
    void riderCannotExceedCapacityByAcceptingOffersConcurrently() {
        Scene s = scene(1, 2);
        Actor rider = s.riders.getFirst();
        s.moveRider(rider, 50_000); // out of reach, so dispatch itself offers nothing
        List<UUID> offers = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            UUID order = s.readyOrder();
            UUID offer = UUID.randomUUID();
            jdbc.sql("""
                    insert into rider_offers (id, order_id, rider_id, status, created_at, expires_at)
                    values (:id, :o, :r, 'PENDING', now(), now() + interval '30 seconds')""")
                    .param("id", offer).param("o", order).param("r", rider.id()).update();
            offers.add(offer);
        }
        List<Response> all = race(offers.stream().map(o -> (Callable<Response>) () -> accept(rider, o)).toList());
        assertThat(all).filteredOn(r -> r.status() == 200).hasSize(2);
        assertThat(all).filteredOn(r -> r.status() == 409)
                .hasSize(6).allMatch(r -> r.error().equals("RIDER_AT_CAPACITY"));
        assertThat(count("select active_load from riders where id = :id", rider.id())).isEqualTo(2);
        assertInvariants();
    }

    /** Acceptance races the timeout handler exactly at the deadline. */
    @Test
    void acceptanceAndExpiryRaceNeverAssignsTwice() {
        Scene s = scene(12, 3);
        for (int round = 0; round < 10; round++) {
            UUID order = s.readyOrder();
            Offer first = awaitOffer(order);
            jdbc.sql("update rider_offers set expires_at = now() + interval '40 milliseconds' where id = :id")
                    .param("id", first.id()).update();
            int offset = round;
            List<Callable<Integer>> tasks = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                int delay = 30 + i * 5 + offset;
                tasks.add(() -> {
                    sleep(delay);
                    return accept(s.rider(first.riderId()), first.id()).status();
                });
                tasks.add(() -> {
                    sleep(delay);
                    dispatch.dispatch(order);
                    return 0;
                });
            }
            long accepted = race(tasks).stream().filter(code -> code == 200).count();
            long assignments = count("select count(*) from rider_assignments where order_id = :id", order);
            assertThat(accepted).isLessThanOrEqualTo(1).isEqualTo(assignments);
            if (accepted == 0) {
                Offer next = awaitOffer(order);
                assertThat(next.riderId()).isNotEqualTo(first.riderId());
                assertThat(accept(s.rider(next.riderId()), next.id()).status()).isEqualTo(200);
            }
        }
        assertInvariants();
    }

    @Test
    void offerOwnershipIsChecked() {
        Scene s = scene(2, 1);
        s.moveRider(s.riders.get(0), 100);
        s.moveRider(s.riders.get(1), 900);
        Offer offer = awaitOffer(s.readyOrder());
        Actor thief = s.riders.get(1);
        assertThat(accept(thief, offer.id()).status()).isEqualTo(403);
        assertThat(post("/api/riders/" + offer.riderId() + "/offers/" + offer.id() + "/accept", thief.token(), null)
                .status()).isEqualTo(403);
        assertThat(accept(thief, UUID.randomUUID()).status()).isEqualTo(404);
    }

    @Test
    void offlineRiderCannotAccept() {
        Scene s = scene(1, 1);
        Offer offer = awaitOffer(s.readyOrder());
        redis.opsForZSet().remove("riders:heartbeat", offer.riderId().toString());
        assertThat(accept(s.riders.getFirst(), offer.id()).error()).isEqualTo("RIDER_OFFLINE");
    }

    @Test
    void cancellationWithdrawsOffersAndReleasesCapacity() {
        Scene s = scene(1, 2);
        UUID offered = s.readyOrder();
        Offer offer = awaitOffer(offered);
        setStatus(offered, "CANCELLED", admin());
        assertThat(accept(s.riders.getFirst(), offer.id()).error()).isEqualTo("OFFER_CANCELLED");

        UUID assigned = s.assignedOrder();
        assertThat(count("select active_load from riders where id = :id", s.riders.getFirst().id())).isEqualTo(1);
        setStatus(assigned, "CANCELLED", admin());
        assertThat(count("select active_load from riders where id = :id", s.riders.getFirst().id())).isZero();
        assertInvariants();
    }

    @Test
    void databaseItselfRefusesDoubleAssignmentAndOverload() {
        Scene s = scene(2, 1);
        UUID order = s.assignedOrder();
        UUID holder = jdbc.sql("select rider_id from rider_assignments where order_id = :o").param("o", order)
                .query(UUID.class).single();
        UUID other = s.riders.stream().map(Actor::id).filter(id -> !id.equals(holder)).findFirst().orElseThrow();
        UUID offer = UUID.randomUUID();
        jdbc.sql("""
                insert into rider_offers (id, order_id, rider_id, status, created_at, expires_at)
                values (:id, :o, :r, 'EXPIRED', now(), now())""")
                .param("id", offer).param("o", order).param("r", other).update();
        assertThatThrownBy(() -> jdbc.sql("""
                insert into rider_assignments (id, order_id, rider_id, offer_id, status, assigned_at)
                values (gen_random_uuid(), :o, :r, :offer, 'ACTIVE', now())""")
                .param("o", order).param("r", other).param("offer", offer).update())
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ux_assignment_one_per_order");
        assertThatThrownBy(() -> jdbc.sql("update riders set active_load = active_load + 1 where id = :r")
                .param("r", holder).update())
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_rider_load");
    }

    @Test
    void lostMessagesAreRecovered() {
        Scene s = scene(0, 1);
        UUID order = s.readyOrder();
        await("first search", () -> count("select count(*) from dispatch_attempts where order_id = :id", order) > 0);
        // Simulate every scheduled event for this order having vanished half a minute ago.
        jdbc.sql("delete from outbox_events where aggregate_id = :o and routing_key like 'dispatch.%'")
                .param("o", order).update();
        jdbc.sql("""
                update orders set ready_at = now() - interval '40 seconds',
                                  next_dispatch_at = now() - interval '30 seconds' where id = :o""")
                .param("o", order).update();
        dispatch.reconcile();
        await("a new search", () -> count("select count(*) from dispatch_attempts where order_id = :id", order) > 1);
    }

    @Test
    void poisonMessagesGoToTheDeadLetterQueue() {
        rabbit.convertAndSend(RabbitConfig.EVENTS, RabbitConfig.ORDER_READY, "{\"order_id\":\"not-a-uuid\"}");
        await("dead letter", () -> rabbit.execute(c -> c.messageCount(RabbitConfig.DISPATCH_DLQ)) > 0);
        assertThat(get("/api/admin/dispatch/queues", admin().token()).body().get(RabbitConfig.DISPATCH_DLQ).asLong())
                .isPositive();
    }

    /** Many orders, few riders, everybody acting at once; riders deliver to free capacity. */
    @Test
    void busyPeriodKeepsEveryGuarantee() {
        Scene s = scene(12, 2);
        List<UUID> orders = race(40, s::readyOrder);
        long deadline = System.currentTimeMillis() + 40_000;
        List<Callable<Integer>> riders = s.riders.stream().map(rider -> (Callable<Integer>) () -> {
            int accepted = 0;
            while (System.currentTimeMillis() < deadline && count("""
                    select count(*) from orders where restaurant_id = :id and status <> 'DELIVERED'""",
                    s.restaurant.id()) > 0) {
                for (var o : get("/api/riders/" + rider.id() + "/offers", rider.token()).body().get("offers")) {
                    UUID order = UUID.fromString(o.get("order_id").asText());
                    if (accept(rider, UUID.fromString(o.get("offer_id").asText())).status() == 200) {
                        accepted++;
                        assertThat(setStatus(order, "PICKED_UP", rider).status()).isEqualTo(200);
                        assertThat(setStatus(order, "DELIVERED", rider).status()).isEqualTo(200);
                    }
                }
                sleep(50);
            }
            return accepted;
        }).toList();
        int accepted = race(riders).stream().mapToInt(Integer::intValue).sum();
        assertThat(accepted).isEqualTo(orders.size());
        assertInvariants();
    }
}

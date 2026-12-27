package com.tomato;

import static org.assertj.core.api.Assertions.assertThat;

import com.tomato.auth.UserRepository;
import com.tomato.customer.Customer;
import com.tomato.customer.CustomerRepository;
import com.tomato.infrastructure.RabbitConfig;
import com.tomato.location.RiderLocationStore;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.core.MessagePostProcessor;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Checks the hosted PostgreSQL, Redis and RabbitMQ through Tomato's own classes, with the production profile.
 * Off by default. Put the connection details in the git-ignored .env.cloud, then run:
 * ./mvnw test -Dtest=CloudServicesTest -Dcloud.tests=true
 * Adds a few test records and removes only what it created itself. Do not run it while another instance is connected.
 */
@EnabledIfSystemProperty(named = "cloud.tests", matches = "true")
@ActiveProfiles("prod")
@TestPropertySource(locations = "file:.env.cloud")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CloudServicesTest {
    private static final Duration PATIENCE = Duration.ofSeconds(30);

    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private TransactionTemplate tx;
    @Autowired
    private UserRepository users;
    @Autowired
    private CustomerRepository customers;
    @Autowired
    private StringRedisTemplate redis;
    @Autowired
    private RiderLocationStore locations;
    @Autowired
    private RabbitTemplate rabbit;

    // ---- PostgreSQL

    @Test
    void migrationsRanAsAnOrdinaryDatabaseUser() {
        assertThat(jdbc.sql("select count(*) from flyway_schema_history where success").query(Long.class).single())
                .isGreaterThanOrEqualTo(6);
        assertThat(jdbc.sql("select rolsuper or rolcreaterole or rolcreatedb from pg_roles where rolname = current_user")
                .query(Boolean.class).single()).isFalse();
    }

    @Test
    void repositoriesCreateReadUpdateAndDelete() {
        UUID user = newUser();
        UUID id = customers.save(new Customer(user, "Cloud test")).getId();
        assertThat(customers.findByUserId(user)).get().extracting(Customer::getName).isEqualTo("Cloud test");
        assertThat(jdbc.sql("update customers set name = 'Renamed' where id = :id").param("id", id).update()).isOne();
        assertThat(customers.findById(id)).get().extracting(Customer::getName).isEqualTo("Renamed");
        customers.deleteById(id);
        users.deleteById(user);
        assertThat(customers.existsById(id)).isFalse();
        assertThat(users.existsById(user)).isFalse();
    }

    @Test
    void aFailedTransactionLeavesNothingBehind() {
        UUID[] user = new UUID[1];
        tx.executeWithoutResult(status -> {
            user[0] = newUser();
            customers.saveAndFlush(new Customer(user[0], "Rolled back"));
            status.setRollbackOnly();
        });
        assertThat(users.existsById(user[0])).isFalse();
        assertThat(customers.findByUserId(user[0])).isEmpty();
    }

    private UUID newUser() {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into users (id, email, password_hash, role) values (:id, :email, 'unusable', 'CUSTOMER')")
                .param("id", id).param("email", "cloud-" + id + "@example.com").update();
        return id;
    }

    // ---- Redis

    @Test
    void pingAnswers() {
        assertThat(redis.execute((RedisCallback<String>) RedisConnection::ping)).isEqualTo("PONG");
    }

    @Test
    void locationScriptGeoSearchHeartbeatAndExpiryWork() throws Exception {
        double lat = ThreadLocalRandom.current().nextDouble(-60, 60);
        double lng = ThreadLocalRandom.current().nextDouble(-170, 170);
        UUID near = UUID.randomUUID();
        UUID far = UUID.randomUUID();
        var received = new LinkedBlockingQueue<String>();
        try (RedisConnection listener = redis.getRequiredConnectionFactory().getConnection()) {
            listener.subscribe((m, p) -> received.add(new String(m.getBody())), RiderLocationStore.CHANNEL.getBytes());
            Thread.sleep(1000);

            assertThat(locations.record(near, lat, lng, 90.0, 20.0, Instant.now())).isTrue();
            assertThat(locations.record(far, lat + 0.02, lng, null, null, Instant.now())).isTrue();
            assertThat(received.poll(10, TimeUnit.SECONDS)).startsWith(near.toString());
        }
        assertThat(locations.nearby(lat, lng, 5000, 10)).extracting(RiderLocationStore.Nearby::riderId)
                .containsExactly(near, far);
        assertThat(locations.nearby(lat, lng, 1000, 10)).extracting(RiderLocationStore.Nearby::riderId)
                .containsExactly(near);
        assertThat(redis.getExpire("rider:loc:" + near)).isBetween(3500L, 3600L);

        assertThat(locations.record(near, lat + 0.001, lng, null, null, Instant.now())).isFalse(); // already online
        assertThat(locations.freshPosition(near).orElseThrow().lat()).isEqualTo(lat + 0.001);

        // A heartbeat older than a minute: offline at once, and removed by the scheduled script soon after.
        locations.record(near, lat, lng, null, null, Instant.now().minusSeconds(61));
        assertThat(locations.isOnline(near)).isFalse();
        assertThat(locations.isOnline(far)).isTrue();
        assertThat(locations.nearby(lat, lng, 5000, 10)).extracting(RiderLocationStore.Nearby::riderId)
                .containsExactly(far);
        await(() -> redis.opsForZSet().score("riders:heartbeat", near.toString()) == null);
        assertThat(redis.opsForGeo().position("riders:geo", near.toString())).containsOnlyNulls();

        locations.record(far, lat, lng, null, null, Instant.now().minusSeconds(61)); // the sweep removes it too
    }

    // ---- RabbitMQ

    @Test
    void queuesExistAndConfirmedMessagesArePersistent() {
        for (String queue : List.of(RabbitConfig.DISPATCH_QUEUE, RabbitConfig.DISPATCH_DLQ, RabbitConfig.NOTIFY_QUEUE,
                RabbitConfig.NOTIFY_DLQ)) {
            assertThat(rabbit.execute(c -> c.queueDeclarePassive(queue)).getQueue()).isEqualTo(queue);
        }
        rabbit.execute(c -> {
            c.exchangeDeclarePassive(RabbitConfig.EVENTS);
            c.exchangeDeclarePassive(RabbitConfig.DLX);
            return null;
        });
        String queue = "tomato.cloud-test." + UUID.randomUUID();
        rabbit.execute(c -> c.queueDeclare(queue, true, false, false, null));
        try {
            rabbit.invoke(channel -> {
                channel.convertAndSend("", queue, "hello", persistent(UUID.randomUUID()));
                channel.waitForConfirmsOrDie(10_000);
                return null;
            });
            // Taken but not acknowledged: the broker gives it out again.
            rabbit.execute(c -> {
                assertThat(c.basicGet(queue, false).getEnvelope().isRedeliver()).isFalse();
                c.basicRecover(true);
                return null;
            });
            await(() -> Boolean.TRUE.equals(rabbit.execute(c -> {
                var again = c.basicGet(queue, false);
                if (again == null) {
                    return false;
                }
                assertThat(again.getEnvelope().isRedeliver()).isTrue();
                assertThat(again.getProps().getDeliveryMode()).isEqualTo(2);
                c.basicAck(again.getEnvelope().getDeliveryTag(), false);
                return true;
            })));
            assertThat(rabbit.receive(queue)).isNull();
        } finally {
            rabbit.execute(c -> c.queueDelete(queue));
        }
    }

    @Test
    void failingMessagesEndInTheDeadLetterQueueAfterRetries() {
        UUID id = UUID.randomUUID();
        long start = System.nanoTime();
        rabbit.convertAndSend(RabbitConfig.EVENTS, RabbitConfig.NOTIFY, "{\"role\":\"CUSTOMER\"}", persistent(id));
        Message[] dead = new Message[1];
        await(() -> (dead[0] = rabbit.receive(RabbitConfig.NOTIFY_DLQ)) != null);
        assertThat(dead[0].getMessageProperties().getMessageId()).isEqualTo(id.toString());
        // Three pauses between four attempts: 0.2, 0.6 and 1.8 seconds.
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isGreaterThan(Duration.ofMillis(2600));
    }

    @Test
    void unreadableDispatchEventsGoStraightToTheDeadLetterQueue() {
        UUID id = UUID.randomUUID();
        rabbit.convertAndSend(RabbitConfig.EVENTS, RabbitConfig.ORDER_READY, "{\"order_id\":\"not-a-uuid\"}",
                persistent(id));
        Message[] dead = new Message[1];
        await(() -> (dead[0] = rabbit.receive(RabbitConfig.DISPATCH_DLQ)) != null);
        assertThat(dead[0].getMessageProperties().getMessageId()).isEqualTo(id.toString());
    }

    private static MessagePostProcessor persistent(UUID id) {
        return m -> {
            m.getMessageProperties().setMessageId(id.toString());
            m.getMessageProperties().setDeliveryMode(MessageDeliveryMode.PERSISTENT);
            return m;
        };
    }

    private static void await(BooleanSupplier condition) {
        long deadline = System.nanoTime() + PATIENCE.toNanos();
        while (!condition.getAsBoolean()) {
            assertThat(System.nanoTime()).as("still waiting after %s", PATIENCE).isLessThan(deadline);
            try {
                Thread.sleep(250);
            } catch (InterruptedException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}

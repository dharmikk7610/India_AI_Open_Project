package com.tomato.eval;

import com.tomato.auth.TokenService;
import com.tomato.auth.UserAccount;
import com.tomato.auth.UserRepository;
import com.tomato.common.Role;
import com.tomato.customer.Customer;
import com.tomato.customer.CustomerRepository;
import com.tomato.location.LocationService;
import com.tomato.restaurant.Restaurant;
import com.tomato.restaurant.RestaurantRepository;
import com.tomato.rider.Rider;
import com.tomato.rider.RiderRepository;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.IntFunction;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Creates real accounts for automated evaluation. Not loaded unless EVAL_ENABLED=true. */
@Service
@ConditionalOnProperty(name = "tomato.eval.enabled", havingValue = "true")
@RequiredArgsConstructor
class EvalService {
    record RiderActor(UUID id, String token, int capacity) {}

    record Actor(UUID id, String token) {}

    record Actors(List<RiderActor> riders, List<Actor> restaurants, List<Actor> customers) {}

    private static final double SPREAD_METERS = 2_000;
    private static final Duration TOKEN_TTL = Duration.ofHours(12);

    private final UserRepository users;
    private final CustomerRepository customers;
    private final RestaurantRepository restaurants;
    private final RiderRepository riders;
    private final TokenService tokens;
    private final LocationService locations;
    private final PasswordEncoder passwords;
    private final TransactionTemplate tx;

    Actors create(int riderCount, int restaurantCount, int customerCount, double lat, double lng, int capacity) {
        // Nobody logs in with a password here, so one random hash serves the whole batch.
        String hash = passwords.encode(UUID.randomUUID().toString());
        Actors actors = tx.execute(s -> new Actors(
                make(riderCount, i -> {
                    UserAccount u = user(hash, Role.RIDER);
                    UUID id = riders.save(new Rider(u.getId(), "Eval rider " + i, capacity)).getId();
                    return new RiderActor(id, token(u, id), capacity);
                }),
                make(restaurantCount, i -> {
                    UserAccount u = user(hash, Role.RESTAURANT);
                    double[] p = near(lat, lng);
                    UUID id = restaurants.save(new Restaurant(u.getId(), "Eval restaurant " + i, p[0], p[1], 15)).getId();
                    return new Actor(id, token(u, id));
                }),
                make(customerCount, i -> {
                    UserAccount u = user(hash, Role.CUSTOMER);
                    UUID id = customers.save(new Customer(u.getId(), "Eval customer " + i)).getId();
                    return new Actor(id, token(u, id));
                })));
        // After commit, so dispatch can never find a rider that the database does not have yet.
        for (RiderActor rider : actors.riders()) {
            double[] p = near(lat, lng);
            locations.record(rider.id(), p[0], p[1], null, null);
        }
        return actors;
    }

    private UserAccount user(String hash, Role role) {
        return users.save(new UserAccount("eval-" + UUID.randomUUID() + "@eval.invalid", hash, role));
    }

    private String token(UserAccount user, UUID profileId) {
        return tokens.issue(user.getId(), user.getRole(), profileId, TOKEN_TTL);
    }

    private static <T> List<T> make(int count, IntFunction<T> factory) {
        List<T> out = new ArrayList<>(count);
        IntStream.rangeClosed(1, count).forEach(i -> out.add(factory.apply(i)));
        return out;
    }

    /** A uniformly random point within the spread radius. */
    private static double[] near(double lat, double lng) {
        ThreadLocalRandom random = ThreadLocalRandom.current();
        double r = SPREAD_METERS * Math.sqrt(random.nextDouble());
        double angle = random.nextDouble(2 * Math.PI);
        return new double[] {lat + r * Math.cos(angle) / 111_320,
                lng + r * Math.sin(angle) / (111_320 * Math.cos(Math.toRadians(lat)))};
    }
}

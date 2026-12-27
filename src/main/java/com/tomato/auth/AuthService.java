package com.tomato.auth;

import com.tomato.auth.AuthDtos.LoginRequest;
import com.tomato.auth.AuthDtos.RegisterRequest;
import com.tomato.auth.AuthDtos.TokenResponse;
import com.tomato.common.ApiException;
import com.tomato.common.Role;
import com.tomato.customer.Customer;
import com.tomato.customer.CustomerRepository;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.restaurant.Restaurant;
import com.tomato.restaurant.RestaurantRepository;
import com.tomato.rider.Rider;
import com.tomato.rider.RiderRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {
    private final UserRepository users;
    private final CustomerRepository customers;
    private final RestaurantRepository restaurants;
    private final RiderRepository riders;
    private final PasswordEncoder passwords;
    private final TokenService tokens;
    private final TomatoProperties props;

    @Transactional
    public TokenResponse register(RegisterRequest req) {
        if (req.role() == Role.ADMIN) {
            throw ApiException.forbidden("Admin accounts cannot be self-registered");
        }
        if (req.role() == Role.RESTAURANT && (req.lat() == null || req.lng() == null)) {
            throw ApiException.badRequest("VALIDATION_ERROR", "Restaurants must provide lat and lng");
        }
        UserAccount user;
        try {
            user = users.saveAndFlush(new UserAccount(req.email().trim(), passwords.encode(req.password()), req.role()));
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("EMAIL_TAKEN", "This email is already registered");
        }
        UUID profileId = switch (req.role()) {
            case CUSTOMER -> customers.save(new Customer(user.getId(), req.name())).getId();
            case RESTAURANT -> restaurants.save(new Restaurant(user.getId(), req.name(), req.lat(), req.lng(),
                    req.avgPrepMinutes() == null ? 15 : req.avgPrepMinutes())).getId();
            case RIDER -> riders.save(new Rider(user.getId(), req.name(),
                    req.capacity() == null ? 2 : req.capacity())).getId();
            case ADMIN -> throw new IllegalStateException();
        };
        return response(user, profileId);
    }

    @Transactional(readOnly = true)
    public TokenResponse login(LoginRequest req) {
        UserAccount user = users.findByEmailIgnoreCase(req.email().trim())
                .filter(u -> passwords.matches(req.password(), u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS",
                        "Email or password is incorrect"));
        UUID profileId = switch (user.getRole()) {
            case CUSTOMER -> customers.findByUserId(user.getId()).orElseThrow().getId();
            case RESTAURANT -> restaurants.findByUserId(user.getId()).orElseThrow().getId();
            case RIDER -> riders.findByUserId(user.getId()).orElseThrow().getId();
            case ADMIN -> null;
        };
        return response(user, profileId);
    }

    private TokenResponse response(UserAccount user, UUID profileId) {
        return new TokenResponse(profileId, user.getRole(), tokens.issue(user.getId(), user.getRole(), profileId),
                tokens.ttl().toSeconds());
    }

    /** The only way an admin account comes into existence. */
    @EventListener(ApplicationReadyEvent.class)
    public void bootstrapAdmin() {
        String email = props.admin().email();
        if (email == null || email.isBlank() || users.existsByEmailIgnoreCase(email)) {
            return;
        }
        if (props.admin().password() == null || props.admin().password().length() < 8) {
            throw new IllegalStateException("ADMIN_PASSWORD must have at least 8 characters");
        }
        try {
            users.saveAndFlush(new UserAccount(email, passwords.encode(props.admin().password()), Role.ADMIN));
            log.info("Created the configured admin account");
        } catch (DataIntegrityViolationException e) {
            log.info("Admin account was created by another instance");
        }
    }
}

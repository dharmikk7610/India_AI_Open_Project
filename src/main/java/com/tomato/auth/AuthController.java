package com.tomato.auth;

import com.tomato.auth.AuthDtos.LoginRequest;
import com.tomato.auth.AuthDtos.RegisterRequest;
import com.tomato.auth.AuthDtos.TokenResponse;
import com.tomato.infrastructure.RateLimiter;
import com.tomato.infrastructure.TomatoProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Authentication")
@SecurityRequirements
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
class AuthController {
    private final AuthService auth;
    private final RateLimiter limiter;
    private final TomatoProperties props;

    @Operation(summary = "Register a customer, restaurant or rider")
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    TokenResponse register(@Valid @RequestBody RegisterRequest body, HttpServletRequest req) {
        limiter.check("auth", req.getRemoteAddr(), props.rateLimit().authPerMinute());
        return auth.register(body);
    }

    @Operation(summary = "Log in and receive a JWT access token")
    @PostMapping("/login")
    TokenResponse login(@Valid @RequestBody LoginRequest body, HttpServletRequest req) {
        limiter.check("auth", req.getRemoteAddr(), props.rateLimit().authPerMinute());
        // Also per account, so that guessing one password from many addresses is slow too.
        limiter.check("login", body.email().trim().toLowerCase(Locale.ROOT), props.rateLimit().loginPerAccountPerMinute());
        return auth.login(body);
    }
}

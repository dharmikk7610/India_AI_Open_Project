package com.tomato.infrastructure;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.tomato.common.ApiError;
import com.tomato.common.AuthUser;
import com.tomato.common.Role;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
class SecurityConfig {
    static final String ISSUER = "tomato";

    @Bean
    SecurityFilterChain security(HttpSecurity http, ObjectMapper mapper, TomatoProperties props) throws Exception {
        return http.csrf(AbstractHttpConfigurer::disable) // stateless bearer tokens, no cookies
                .cors(c -> c.configurationSource(cors(props.cors().allowedOrigins())))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        // The original request was already authorized; these are container re-dispatches.
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .requestMatchers("/api/auth/me").authenticated()
                        .requestMatchers("/api/auth/**", "/api/eval/**", "/api/payments/webhook").permitAll()
                        .requestMatchers("/docs", "/docs/**", "/swagger-ui/**", "/v3/api-docs", "/v3/api-docs/**",
                                "/actuator/health", "/actuator/health/**").permitAll()
                        .requestMatchers("/api/admin/**", "/actuator/**").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/orders").hasRole("CUSTOMER")
                        .requestMatchers("/api/orders/*/track", "/api/support/**").hasAnyRole("CUSTOMER", "ADMIN")
                        .requestMatchers("/api/riders/**").hasAnyRole("RIDER", "ADMIN")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o
                        .bearerTokenResolver(tokenResolver())
                        .jwt(j -> j.jwtAuthenticationConverter(authConverter()))
                        .authenticationEntryPoint((req, res, e) -> write(mapper, req, res, 401, "UNAUTHORIZED",
                                "A valid access token is required"))
                        .accessDeniedHandler((req, res, e) -> write(mapper, req, res, 403, "FORBIDDEN",
                                "Access denied")))
                .exceptionHandling(h -> h
                        .authenticationEntryPoint((req, res, e) -> write(mapper, req, res, 401, "UNAUTHORIZED",
                                "A valid access token is required"))
                        .accessDeniedHandler((req, res, e) -> write(mapper, req, res, 403, "FORBIDDEN",
                                "Access denied")))
                .build();
    }

    private static CorsConfigurationSource cors(List<String> origins) {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (origins != null && !origins.isEmpty()) {
            CorsConfiguration config = new CorsConfiguration();
            config.setAllowedOrigins(origins);
            config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
            config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "Last-Event-ID"));
            source.registerCorsConfiguration("/api/**", config);
        }
        return source;
    }

    /** Browsers' EventSource cannot set headers, so only the tracking stream also accepts ?access_token=. */
    private static BearerTokenResolver tokenResolver() {
        DefaultBearerTokenResolver header = new DefaultBearerTokenResolver();
        return req -> {
            String token = header.resolve(req);
            if (token == null && "GET".equals(req.getMethod()) && req.getRequestURI().endsWith("/track")) {
                return req.getParameter("access_token");
            }
            return token;
        };
    }

    private static Converter<Jwt, AbstractAuthenticationToken> authConverter() {
        return jwt -> {
            Role role = Role.valueOf(jwt.getClaimAsString("role"));
            String profile = jwt.getClaimAsString("pid");
            AuthUser user = new AuthUser(UUID.fromString(jwt.getSubject()), role,
                    profile == null ? null : UUID.fromString(profile));
            return UsernamePasswordAuthenticationToken.authenticated(user, jwt,
                    List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        };
    }

    private static void write(ObjectMapper mapper, HttpServletRequest req, HttpServletResponse res, int status,
                              String code, String message) throws IOException {
        res.setStatus(status);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        mapper.writeValue(res.getOutputStream(), ApiError.of(status, code, message, req.getRequestURI()));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    JwtEncoder jwtEncoder(TomatoProperties props) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key(props)));
    }

    @Bean
    JwtDecoder jwtDecoder(TomatoProperties props) {
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key(props)).macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(ISSUER));
        return decoder;
    }

    private static SecretKey key(TomatoProperties props) {
        byte[] secret = props.jwt().secret() == null ? new byte[0]
                : props.jwt().secret().getBytes(StandardCharsets.UTF_8);
        if (secret.length < 32) {
            throw new IllegalStateException("JWT_SECRET must be set to at least 32 bytes");
        }
        return new SecretKeySpec(secret, "HmacSHA256");
    }
}

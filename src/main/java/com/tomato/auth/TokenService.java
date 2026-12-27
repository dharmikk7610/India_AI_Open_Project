package com.tomato.auth;

import com.tomato.common.Role;
import com.tomato.infrastructure.TomatoProperties;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class TokenService {
    private static final JwsHeader HEADER = JwsHeader.with(MacAlgorithm.HS256).build();

    private final JwtEncoder encoder;
    private final TomatoProperties props;

    public Duration ttl() {
        return props.jwt().ttl();
    }

    public String issue(UUID userId, Role role, UUID profileId) {
        return issue(userId, role, profileId, ttl());
    }

    public String issue(UUID userId, Role role, UUID profileId, Duration ttl) {
        Instant now = Instant.now();
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder().issuer("tomato").subject(userId.toString())
                .issuedAt(now).expiresAt(now.plus(ttl)).claim("role", role.name());
        if (profileId != null) {
            claims.claim("pid", profileId.toString());
        }
        return encoder.encode(JwtEncoderParameters.from(HEADER, claims.build())).getTokenValue();
    }
}

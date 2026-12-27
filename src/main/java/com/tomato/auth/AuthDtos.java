package com.tomato.auth;

import com.tomato.common.Role;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

public final class AuthDtos {
    private AuthDtos() {}

    /**
     * @param lat      restaurants only
     * @param lng      restaurants only
     * @param capacity riders only, default 2
     */
    public record RegisterRequest(
            @NotBlank @Email @Size(max = 255) String email,
            @NotNull @Size(min = 8, max = 72) String password,
            @NotNull Role role,
            @NotBlank @Size(max = 120) String name,
            @DecimalMin("-85") @DecimalMax("85") Double lat,
            @DecimalMin("-180") @DecimalMax("180") Double lng,
            @Min(0) @Max(240) Integer avgPrepMinutes,
            @Min(1) @Max(5) Integer capacity) {

        /** BCrypt reads at most 72 bytes, and letters outside ASCII take several each. */
        @Schema(hidden = true)
        @AssertTrue(message = "too long")
        public boolean isPasswordWithinLimit() {
            return password == null || password.getBytes(StandardCharsets.UTF_8).length <= 72;
        }
    }

    public record LoginRequest(@NotBlank String email, @NotBlank String password) {}

    /** @param id the customer, restaurant or rider id used in API paths */
    public record TokenResponse(UUID id, Role role, String token, long expiresInSeconds) {}
}

package com.tomato.auth;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.common.Role;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Authentication")
@RestController
@RequestMapping("/api/auth/me")
@RequiredArgsConstructor
class ProfileController {
    /** @param id customer, restaurant or rider id; null for admins */
    record Profile(UUID id, Role role, String name, String email) {}

    record ProfileUpdate(@NotBlank @Size(max = 120) String name) {}

    private final ProfileService profiles;

    @Operation(summary = "Your account")
    @GetMapping
    Profile me(@CurrentUser AuthUser user) {
        return new Profile(user.profileId(), user.role(), profiles.name(user), profiles.email(user));
    }

    @Operation(summary = "Change your name")
    @PutMapping
    Profile update(@CurrentUser AuthUser user, @Valid @RequestBody ProfileUpdate body) {
        if (user.isAdmin()) {
            throw ApiException.forbidden("Admin accounts have no profile");
        }
        profiles.rename(user, body.name().trim());
        return me(user);
    }
}

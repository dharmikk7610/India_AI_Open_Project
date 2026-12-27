package com.tomato.common;

import java.util.UUID;

/**
 * Authenticated caller, built only from a verified JWT.
 *
 * @param profileId customer, restaurant or rider id depending on the role; null for admins
 */
public record AuthUser(UUID userId, Role role, UUID profileId) {
    public boolean isAdmin() {
        return role == Role.ADMIN;
    }

    public boolean is(Role expected, UUID id) {
        return role == expected && id.equals(profileId);
    }
}

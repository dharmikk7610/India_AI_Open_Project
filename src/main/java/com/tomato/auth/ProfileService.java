package com.tomato.auth;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
class ProfileService {
    private final JdbcClient jdbc;

    String email(AuthUser user) {
        return jdbc.sql("select email from users where id = :id").param("id", user.userId()).query(String.class)
                .optional().orElseThrow(() -> ApiException.notFound("Account"));
    }

    String name(AuthUser user) {
        return user.isAdmin() ? "Administrator" : jdbc.sql("select name from " + table(user) + " where id = :id")
                .param("id", user.profileId()).query(String.class).optional()
                .orElseThrow(() -> ApiException.notFound("Account"));
    }

    void rename(AuthUser user, String name) {
        jdbc.sql("update " + table(user) + " set name = :name where id = :id")
                .param("name", name).param("id", user.profileId()).update();
    }

    private static String table(AuthUser user) {
        return switch (user.role()) {
            case CUSTOMER -> "customers";
            case RESTAURANT -> "restaurants";
            case RIDER -> "riders";
            case ADMIN -> throw new IllegalArgumentException("Admins have no profile");
        };
    }
}

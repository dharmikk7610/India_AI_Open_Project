package com.tomato.notification;

import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.notification.Notifier.NotificationView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Notifications")
@RestController
@RequestMapping("/api/notifications")
@RequiredArgsConstructor
class NotificationController {
    private final Notifier notifier;

    @Operation(summary = "The caller's latest 50 notifications")
    @GetMapping
    List<NotificationView> latest(@CurrentUser AuthUser user) {
        return user.profileId() == null ? List.of() : notifier.latest(user.profileId());
    }
}

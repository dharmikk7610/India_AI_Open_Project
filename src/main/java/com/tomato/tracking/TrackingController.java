package com.tomato.tracking;

import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.order.OrderService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Tag(name = "Tracking")
@RestController
@RequiredArgsConstructor
class TrackingController {
    private final OrderService orders;
    private final TrackingHub hub;

    @Operation(summary = "Live order tracking (Server-Sent Events)",
            description = "Events: snapshot, assigned, location, status, eta, heartbeat. The stream ends after delivery "
                    + "or cancellation. Browsers may pass the JWT as ?access_token=. Send Last-Event-ID to resume.",
            responses = @ApiResponse(responseCode = "200", description = "Each event's data",
                    content = @Content(mediaType = MediaType.TEXT_EVENT_STREAM_VALUE,
                            schema = @Schema(implementation = TrackingView.class))))
    @GetMapping(value = "/api/orders/{id}/track", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    ResponseEntity<SseEmitter> track(@CurrentUser AuthUser user, @PathVariable UUID id,
                                     @RequestHeader(value = "Last-Event-ID", required = false) String lastEventId) {
        orders.requireReadable(user, id);
        return ResponseEntity.ok().header("Cache-Control", "no-store").header("X-Accel-Buffering", "no")
                .body(hub.subscribe(id, lastEventId));
    }
}

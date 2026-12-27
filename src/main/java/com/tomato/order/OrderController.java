package com.tomato.order;

import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.order.OrderDtos.CreateOrderRequest;
import com.tomato.order.OrderDtos.Created;
import com.tomato.order.OrderDtos.OrderPage;
import com.tomato.order.OrderDtos.OrderView;
import com.tomato.order.OrderDtos.RatingRequest;
import com.tomato.order.OrderDtos.StatusRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Orders")
@RestController
@RequestMapping("/api/orders")
@RequiredArgsConstructor
class OrderController {
    private final OrderService orders;
    private final OrderListService lists;

    @Operation(summary = "Place an order", description = "201 for a new order. 200 with the original order when the "
            + "same Idempotency-Key and payload are repeated; 409 when the key is reused with another payload.")
    @PostMapping
    ResponseEntity<OrderView> create(@CurrentUser AuthUser user,
                                     @RequestHeader(value = "Idempotency-Key", required = false) String key,
                                     @Valid @RequestBody CreateOrderRequest body) {
        Created created = orders.create(user, key, body);
        return ResponseEntity.status(created.replayed() ? 200 : 201)
                .header("Idempotent-Replayed", String.valueOf(created.replayed())).body(created.order());
    }

    @Operation(summary = "List your orders, newest first",
            description = "Customers, restaurants and riders see their own; admins see all.")
    @GetMapping
    OrderPage list(@CurrentUser AuthUser user, @RequestParam(required = false) List<OrderStatus> status,
                   @RequestParam(required = false) Instant since,
                   @Parameter(description = "Start of an order id") @RequestParam(required = false) String q,
                   @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return lists.list(user, status, since, q, page, size);
    }

    @Operation(summary = "Rate a delivered order, once")
    @PostMapping("/{id}/rating")
    OrderView rate(@CurrentUser AuthUser user, @PathVariable UUID id, @Valid @RequestBody RatingRequest body) {
        return orders.rate(user, id, body.stars());
    }

    @Operation(summary = "Get an order you are part of")
    @GetMapping("/{id}")
    OrderView get(@CurrentUser AuthUser user, @PathVariable UUID id) {
        return orders.get(user, id);
    }

    @Operation(summary = "Change an order's status",
            description = "PLACED > ACCEPTED > READY > PICKED_UP > DELIVERED, or CANCELLED. READY returns immediately; "
                    + "rider search runs asynchronously. Repeating the current status changes nothing.")
    @PostMapping("/{id}/status")
    OrderView status(@CurrentUser AuthUser user, @PathVariable UUID id, @Valid @RequestBody StatusRequest body) {
        return orders.updateStatus(user, id, body.status(), body.reason());
    }
}

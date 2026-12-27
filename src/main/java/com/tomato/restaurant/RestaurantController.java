package com.tomato.restaurant;

import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.order.OrderDtos.OrderSummary;
import com.tomato.order.OrderService;
import com.tomato.order.OrderStatus;
import com.tomato.restaurant.CatalogueDtos.MenuItemRequest;
import com.tomato.restaurant.CatalogueDtos.MenuItemView;
import com.tomato.restaurant.CatalogueDtos.PopularDish;
import com.tomato.restaurant.CatalogueDtos.RestaurantStats;
import com.tomato.restaurant.CatalogueDtos.RestaurantUpdate;
import com.tomato.restaurant.CatalogueDtos.RestaurantView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Restaurants")
@RestController
@RequestMapping("/api/restaurants")
@RequiredArgsConstructor
class RestaurantController {
    private final CatalogueService catalogue;
    private final OrderService orders;

    @Operation(summary = "Search restaurants by name, cuisine or dish",
            description = "Send lat and lng to get distances and delivery estimates, nearest first. 50 per page.")
    @GetMapping
    List<RestaurantView> list(@RequestParam(required = false) String q, @RequestParam(required = false) Double lat,
                              @RequestParam(required = false) Double lng, @RequestParam(defaultValue = "0") int page) {
        return catalogue.search(q, lat, lng, page);
    }

    @Operation(summary = "The eight most ordered dishes")
    @GetMapping("/popular-dishes")
    List<PopularDish> popular() {
        return catalogue.popular();
    }

    @Operation(summary = "One restaurant")
    @GetMapping("/{id}")
    RestaurantView get(@PathVariable UUID id, @RequestParam(required = false) Double lat,
                       @RequestParam(required = false) Double lng) {
        return catalogue.get(id, lat, lng);
    }

    @Operation(summary = "Update your restaurant's profile")
    @PutMapping("/{id}")
    RestaurantView update(@CurrentUser AuthUser user, @PathVariable UUID id, @Valid @RequestBody RestaurantUpdate body) {
        return catalogue.update(user, id, body);
    }

    @Operation(summary = "A restaurant's menu")
    @GetMapping("/{id}/menu")
    List<MenuItemView> menu(@PathVariable UUID id) {
        return catalogue.menu(id);
    }

    @Operation(summary = "Add a menu item")
    @PostMapping("/{id}/menu")
    @ResponseStatus(HttpStatus.CREATED)
    MenuItemView addItem(@CurrentUser AuthUser user, @PathVariable UUID id, @Valid @RequestBody MenuItemRequest body) {
        return catalogue.addItem(user, id, body);
    }

    @Operation(summary = "Change a menu item")
    @PutMapping("/{id}/menu/{itemId}")
    MenuItemView updateItem(@CurrentUser AuthUser user, @PathVariable UUID id, @PathVariable UUID itemId,
                            @Valid @RequestBody MenuItemRequest body) {
        return catalogue.updateItem(user, id, itemId, body);
    }

    @Operation(summary = "Remove a menu item")
    @DeleteMapping("/{id}/menu/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeItem(@CurrentUser AuthUser user, @PathVariable UUID id, @PathVariable UUID itemId) {
        catalogue.removeItem(user, id, itemId);
    }

    @Operation(summary = "Order counts and revenue since a point in time")
    @GetMapping("/{id}/stats")
    RestaurantStats stats(@CurrentUser AuthUser user, @PathVariable UUID id, @RequestParam Instant since) {
        return catalogue.stats(user, id, since);
    }

    @Operation(summary = "The restaurant's latest 100 orders in a status")
    @GetMapping("/{id}/orders")
    List<OrderSummary> orders(@CurrentUser AuthUser user, @PathVariable UUID id,
                              @RequestParam(defaultValue = "ACCEPTED") OrderStatus status) {
        return orders.forRestaurant(user, id, status);
    }
}

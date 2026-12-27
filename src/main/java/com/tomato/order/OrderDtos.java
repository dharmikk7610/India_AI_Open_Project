package com.tomato.order;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.tomato.payment.PaymentStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class OrderDtos {
    private OrderDtos() {}

    /**
     * One line of an order.
     *
     * @param menuItemId the dish; its name and price then come from the menu and anything sent here is ignored
     * @param name       with unitPrice, for restaurants that have no menu in the system
     */
    public record ItemRequest(
            @JsonAlias("menuItemId") UUID menuItemId,
            @Size(max = 200) String name,
            @NotNull @Min(1) @Max(100) @JsonAlias("qty") Integer quantity,
            @DecimalMin("0") @Digits(integer = 7, fraction = 2) @JsonAlias({"unitPrice", "price"})
            BigDecimal unitPrice) {
        @Schema(hidden = true)
        @AssertTrue(message = "send menu_item_id, or name and unit_price")
        public boolean isIdentified() {
            return menuItemId != null || (name != null && !name.isBlank() && unitPrice != null);
        }
    }

    public record CreateOrderRequest(
            @NotNull @JsonAlias("restaurantId") UUID restaurantId,
            @NotEmpty @Size(max = 50) List<@Valid @NotNull ItemRequest> items,
            @NotNull @DecimalMin("-85") @DecimalMax("85") @JsonAlias("deliveryLat") Double deliveryLat,
            @NotNull @DecimalMin("-180") @DecimalMax("180") @JsonAlias("deliveryLng") Double deliveryLng,
            @Size(max = 300) @JsonAlias("deliveryAddress") String deliveryAddress) {}

    public record StatusRequest(@NotNull OrderStatus status, @Size(max = 500) String reason) {}

    public record ItemView(String name, int quantity, BigDecimal unitPrice) {}

    public record HistoryView(OrderStatus from, OrderStatus to, String actorRole, String reason, Instant at) {}

    public record OrderSummary(UUID id, OrderStatus status, BigDecimal total, Instant createdAt) {}

    public record OrderView(UUID id, OrderStatus status, BigDecimal total, UUID customerId, UUID restaurantId,
                            UUID riderId, PaymentStatus paymentStatus, DispatchStatus dispatchStatus,
                            double deliveryLat, double deliveryLng, List<ItemView> items, List<HistoryView> history,
                            Instant createdAt, Instant updatedAt, String restaurantName, double restaurantLat,
                            double restaurantLng, String customerName, String riderName, String deliveryAddress,
                            Integer rating) {}

    public record RatingRequest(@NotNull @Min(1) @Max(5) Integer stars) {}

    /** @param items for example "2 x Thali, 1 x Lassi" */
    public record OrderListItem(UUID id, OrderStatus status, BigDecimal total, PaymentStatus paymentStatus,
                                DispatchStatus dispatchStatus, UUID customerId, String customerName, UUID restaurantId,
                                String restaurantName, double restaurantLat, double restaurantLng, UUID riderId,
                                String riderName, double deliveryLat, double deliveryLng, String deliveryAddress,
                                String items, Instant createdAt, Instant readyAt, Instant updatedAt) {}

    public record OrderPage(List<OrderListItem> orders, long total, int page, int size) {}

    public record Created(OrderView order, boolean replayed) {}
}

package com.tomato.restaurant;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public final class CatalogueDtos {
    private static final String WEB_URL = "https?://\\S+";

    private CatalogueDtos() {}

    /**
     * @param rating          average of customer ratings, null when there are none
     * @param distanceMeters  null unless the caller sent a position
     * @param deliveryMinutes preparation plus travel, null unless the caller sent a position
     */
    public record RestaurantView(UUID id, String name, double lat, double lng, int avgPrepMinutes, String description,
                                 String cuisine, String address, String imageUrl, boolean open, Double rating,
                                 long ratingCount, long menuItemCount, Double distanceMeters,
                                 Integer deliveryMinutes) {}

    public record RestaurantUpdate(@NotBlank @Size(max = 120) String name, @NotNull @Size(max = 500) String description,
                                   @NotNull @Size(max = 60) String cuisine, @NotNull @Size(max = 300) String address,
                                   @Size(max = 500) @Pattern(regexp = WEB_URL) String imageUrl,
                                   @NotNull @DecimalMin("-85") @DecimalMax("85") Double lat,
                                   @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng,
                                   @NotNull @Min(0) @Max(240) Integer avgPrepMinutes, @NotNull Boolean open) {}

    public record MenuItemView(UUID id, UUID restaurantId, String category, String name, String description,
                               BigDecimal price, boolean vegetarian, String imageUrl, boolean available) {}

    public record MenuItemRequest(@NotBlank @Size(max = 60) String category, @NotBlank @Size(max = 200) String name,
                                  @NotNull @Size(max = 500) String description,
                                  @NotNull @DecimalMin("0.01") @Digits(integer = 7, fraction = 2) BigDecimal price,
                                  @NotNull Boolean vegetarian,
                                  @Size(max = 500) @Pattern(regexp = WEB_URL) String imageUrl,
                                  @NotNull Boolean available) {}

    public record PopularDish(MenuItemView item, String restaurantName, long ordered) {}

    /** Open work is counted regardless of age; the rest covers orders placed since the requested time. */
    public record RestaurantStats(long pending, long preparing, long ready, long outForDelivery, long orders,
                                  long completed, long cancelled, BigDecimal revenue) {}
}

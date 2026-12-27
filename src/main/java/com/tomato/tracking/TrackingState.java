package com.tomato.tracking;

import com.tomato.order.DispatchStatus;
import com.tomato.order.OrderStatus;
import java.time.Instant;
import java.util.UUID;

/** Everything about an order that tracking and ETA need, apart from the rider's moving position. */
public record TrackingState(UUID orderId, OrderStatus status, DispatchStatus dispatchStatus, UUID riderId,
                            double restaurantLat, double restaurantLng, double deliveryLat, double deliveryLng,
                            int prepMinutes, Instant statusSince, long historyId) {}

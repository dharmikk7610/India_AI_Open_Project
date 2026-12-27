package com.tomato.supportai;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.order.OrderDtos.OrderView;
import com.tomato.order.OrderService;
import com.tomato.supportai.DelayClassifier.Delay;
import com.tomato.tracking.TrackingService;
import com.tomato.tracking.TrackingView;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

/**
 * Read-only tools for one support request. The caller's identity is fixed here rather than supplied by the model, and
 * each call repeats the ownership check, so no prompt can reach another customer's order.
 */
@RequiredArgsConstructor
class OrderTools {
    private static final String ID = "The order's UUID";

    private final AuthUser caller;
    private final OrderService orders;
    private final TrackingService tracking;
    private final DelayClassifier delays;
    /** Tools that returned real data during this request. */
    final Set<String> used = new LinkedHashSet<>();

    @Tool(description = "Items, total, payment state and status history of the order")
    Object getOrderDetails(@ToolParam(description = ID) String orderId) {
        return call("getOrderDetails", orderId, id -> {
            OrderView o = orders.get(caller, id);
            return Map.of("status", o.status(), "total", o.total(), "payment_status", o.paymentStatus(),
                    "items", o.items(), "history", o.history(), "placed_at", o.createdAt());
        });
    }

    @Tool(description = "Current status of the order and whether a rider is assigned")
    Object getOrderStatus(@ToolParam(description = ID) String orderId) {
        return call("getOrderStatus", orderId, id -> {
            OrderView o = orders.get(caller, id);
            return Map.of("status", o.status(), "rider_assigned", o.riderId() != null,
                    "rider_search", o.dispatchStatus(), "payment_status", o.paymentStatus());
        });
    }

    @Tool(description = "Live location of the assigned rider, if a recent one exists")
    Object getRiderLocation(@ToolParam(description = ID) String orderId) {
        return call("getRiderLocation", orderId, id -> {
            TrackingView v = tracking.view(id);
            return v.lat() == null ? Map.of("available", false)
                    : Map.of("available", true, "lat", v.lat(), "lng", v.lng(), "updated_at", v.locationAt());
        });
    }

    @Tool(description = "Estimated minutes until delivery, if it can be calculated")
    Object getOrderETA(@ToolParam(description = ID) String orderId) {
        return call("getOrderETA", orderId, id -> {
            TrackingView v = tracking.view(id);
            return v.etaMinutes() == null ? Map.of("available", false)
                    : Map.of("available", true, "eta_minutes", v.etaMinutes());
        });
    }

    @Tool(description = "Whether the order is late, the reason, the evidence and a confidence from 0 to 1")
    Object getDelayInformation(@ToolParam(description = ID) String orderId) {
        return call("getDelayInformation", orderId, id -> {
            Delay d = delays.classify(id);
            return Map.of("delayed", d.delayed(), "reason", d.reason(), "evidence", d.evidence(),
                    "confidence", d.confidence());
        });
    }

    private Object call(String tool, String orderId, Function<UUID, Object> read) {
        try {
            UUID id = UUID.fromString(orderId.trim());
            orders.requireReadable(caller, id);
            Object result = read.apply(id);
            used.add(tool);
            return result;
        } catch (ApiException | IllegalArgumentException e) {
            return Map.of("error", "Order not found or not accessible");
        }
    }
}

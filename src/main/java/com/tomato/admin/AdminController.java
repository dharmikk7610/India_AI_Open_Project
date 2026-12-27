package com.tomato.admin;

import com.tomato.admin.AdminService.DispatchMetrics;
import com.tomato.admin.AdminService.Invariants;
import com.tomato.admin.AdminService.RiderPerformance;
import com.tomato.admin.OperationsService.Analytics;
import com.tomato.admin.OperationsService.OrderDispatch;
import com.tomato.admin.OperationsService.Overview;
import com.tomato.admin.OperationsService.RestaurantRow;
import com.tomato.dispatch.DispatchService;
import com.tomato.rider.RiderViewService;
import com.tomato.rider.RiderViewService.RiderView;
import com.tomato.supportai.DelayClassifier;
import com.tomato.supportai.DelayClassifier.Delay;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Admin")
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
class AdminController {
    private final AdminService admin;
    private final DispatchService dispatch;
    private final DelayClassifier delays;
    private final OperationsService operations;
    private final RiderViewService riderViews;

    @Operation(summary = "Headline figures")
    @GetMapping("/overview")
    Overview overview(@RequestParam Instant since) {
        return operations.overview(since);
    }

    @Operation(summary = "Chart data; hours and days are cut in the given time zone")
    @GetMapping("/analytics")
    Analytics analytics(@RequestParam Instant since, @RequestParam(defaultValue = "UTC") String tz) {
        return operations.analytics(since, tz);
    }

    @Operation(summary = "Up to 500 riders with their latest positions, those on duty first")
    @GetMapping("/riders")
    List<RiderView> allRiders(@RequestParam Instant since) {
        return riderViews.latest(500, since);
    }

    @Operation(summary = "Up to 200 restaurants with their activity")
    @GetMapping("/restaurants")
    List<RestaurantRow> restaurants(@RequestParam Instant since) {
        return operations.restaurants(since);
    }

    @Operation(summary = "An order's offers, searches, rider position and ETA")
    @GetMapping("/orders/{id}/dispatch")
    OrderDispatch orderDispatch(@PathVariable UUID id) {
        return operations.dispatch(id);
    }

    @Operation(summary = "Dispatch latency percentiles and outcomes")
    @GetMapping("/dispatch/metrics")
    DispatchMetrics metrics(@RequestParam(defaultValue = "60") int windowMinutes) {
        return admin.dispatchMetrics(Math.clamp(windowMinutes, 1, 10_080));
    }

    @Operation(summary = "Counts of double assignments and capacity violations; always zero")
    @GetMapping("/dispatch/invariants")
    Invariants invariants() {
        return admin.invariants();
    }

    @Operation(summary = "Queue depths, including dead-letter queues")
    @GetMapping("/dispatch/queues")
    Map<String, Long> queues() {
        return admin.queues();
    }

    @Operation(summary = "Restart dispatch for an order that ran out of retries")
    @PostMapping("/orders/{id}/redispatch")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void redispatch(@PathVariable UUID id) {
        dispatch.restart(id);
    }

    @Operation(summary = "Why an order is late, with evidence and confidence")
    @GetMapping("/orders/{id}/delay")
    Delay delay(@PathVariable UUID id) {
        return delays.classify(id);
    }

    @Operation(summary = "Offer and delivery statistics of the 100 busiest riders")
    @GetMapping("/riders/performance")
    List<RiderPerformance> riders() {
        return admin.riderPerformance();
    }
}

package com.tomato.rider;

import com.tomato.common.AuthUser;
import com.tomato.common.CurrentUser;
import com.tomato.dispatch.OfferService;
import com.tomato.dispatch.OfferService.AcceptedOffer;
import com.tomato.dispatch.OfferService.OfferList;
import com.tomato.location.LocationService;
import com.tomato.rider.RiderViewService.OfferDetails;
import com.tomato.rider.RiderViewService.RiderView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Riders")
@RestController
@RequestMapping("/api/riders/{id}")
@RequiredArgsConstructor
class RiderController {
    /** Latitude is limited to what Redis GEO can index (Web Mercator, about 85 degrees). */
    record LocationRequest(@NotNull @DecimalMin("-85.05") @DecimalMax("85.05") Double lat,
                           @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng,
                           @DecimalMin("0") @DecimalMax("360") Double heading,
                           @DecimalMin("0") @DecimalMax("300") Double speed) {}

    record AvailabilityRequest(@NotNull Boolean onBreak) {}

    private final LocationService locations;
    private final OfferService offers;
    private final RiderViewService views;

    @Operation(summary = "A rider's status, load and delivery counts")
    @GetMapping
    RiderView get(@CurrentUser AuthUser user, @PathVariable UUID id, @RequestParam Instant since) {
        return views.get(user, id, since);
    }

    @Operation(summary = "Open offers with pickup, destination and time left")
    @GetMapping("/offers/details")
    List<OfferDetails> offerDetails(@CurrentUser AuthUser user, @PathVariable UUID id) {
        return views.offers(user, id);
    }

    @Operation(summary = "Send a GPS ping", description = "Expected every 5 seconds. 60 seconds without one means offline.")
    @PostMapping("/location")
    Map<String, String> location(@CurrentUser AuthUser user, @PathVariable UUID id,
                                 @Valid @RequestBody LocationRequest body) {
        locations.ping(user, id, body.lat(), body.lng(), body.heading(), body.speed());
        return Map.of("status", "ok");
    }

    @Operation(summary = "Start or end a break")
    @PostMapping("/availability")
    Map<String, AvailabilityStatus> availability(@CurrentUser AuthUser user, @PathVariable UUID id,
                                                 @Valid @RequestBody AvailabilityRequest body) {
        return Map.of("status", locations.setOnBreak(user, id, body.onBreak()));
    }

    @Operation(summary = "List the rider's open offers", description = "GET and POST behave identically.")
    @RequestMapping(value = "/offers", method = {RequestMethod.GET, RequestMethod.POST})
    OfferList offers(@CurrentUser AuthUser user, @PathVariable UUID id) {
        return offers.openOffers(user, id);
    }

    @Operation(summary = "Accept an offer", description = "409 codes: OFFER_EXPIRED, OFFER_ALREADY_ACCEPTED, "
            + "OFFER_REJECTED, OFFER_CANCELLED, ORDER_ALREADY_ASSIGNED, ORDER_NOT_AWAITING_RIDER, RIDER_AT_CAPACITY, "
            + "RIDER_OFFLINE. 403 when the offer belongs to another rider.")
    @PostMapping("/offers/{offerId}/accept")
    AcceptedOffer accept(@CurrentUser AuthUser user, @PathVariable UUID id, @PathVariable UUID offerId) {
        return offers.accept(user, id, offerId);
    }

    @Operation(summary = "Reject an offer; the next rider is tried immediately")
    @PostMapping("/offers/{offerId}/reject")
    Map<String, String> reject(@CurrentUser AuthUser user, @PathVariable UUID id, @PathVariable UUID offerId) {
        offers.reject(user, id, offerId);
        return Map.of("status", "REJECTED");
    }
}

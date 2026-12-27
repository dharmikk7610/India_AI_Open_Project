package com.tomato.eval;

import com.tomato.eval.EvalService.Actors;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Evaluation")
@SecurityRequirements
@RestController
@RequestMapping("/api/eval")
@ConditionalOnProperty(name = "tomato.eval.enabled", havingValue = "true")
@RequiredArgsConstructor
class EvalController {
    record Near(@NotNull @DecimalMin("-85") @DecimalMax("85") Double lat,
                @NotNull @DecimalMin("-180") @DecimalMax("180") Double lng) {}

    record ActorsRequest(@Min(0) @Max(2000) int riders, @Min(0) @Max(2000) int restaurants,
                         @Min(0) @Max(2000) int customers, @NotNull @Valid Near near,
                         @Min(1) @Max(10) Integer riderCapacity) {}

    private final EvalService eval;

    @Operation(summary = "Create riders, restaurants and customers with tokens",
            description = "Exists only when EVAL_ENABLED=true. Riders start online near the given point.")
    @PostMapping("/actors")
    Actors actors(@Valid @RequestBody ActorsRequest r) {
        return eval.create(r.riders(), r.restaurants(), r.customers(), r.near().lat(), r.near().lng(),
                r.riderCapacity() == null ? 2 : r.riderCapacity());
    }
}

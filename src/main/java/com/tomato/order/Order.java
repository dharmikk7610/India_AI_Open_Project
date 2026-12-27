package com.tomato.order;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "orders")
@Getter
@NoArgsConstructor
public class Order {
    @Id
    private UUID id;
    private UUID customerId;
    private UUID restaurantId;
    @Setter
    @Enumerated(EnumType.STRING)
    private OrderStatus status;
    private BigDecimal total;
    private double deliveryLat;
    private double deliveryLng;
    @Setter
    @Enumerated(EnumType.STRING)
    private DispatchStatus dispatchStatus;
    @Setter
    private int dispatchMisses;
    /** Retry backoff: dispatch messages arriving before this are stale duplicates. */
    @Setter
    private Instant nextDispatchAt;
    @Setter
    private Instant readyAt;
    private Instant createdAt;
    private Instant updatedAt;
    @Version
    private long version;

    public boolean isAwaitingRider() {
        return status == OrderStatus.READY && dispatchStatus == DispatchStatus.SEARCHING;
    }

    @PreUpdate
    void touch() {
        updatedAt = Instant.now();
    }
}

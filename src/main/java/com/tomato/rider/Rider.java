package com.tomato.rider;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** Read model after creation: every later write goes through {@link RiderStore} as targeted SQL. */
@Entity
@Table(name = "riders")
@Getter
@NoArgsConstructor
public class Rider {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID userId;
    private String name;
    private int capacity;
    private int activeLoad;
    @Enumerated(EnumType.STRING)
    private AvailabilityStatus availabilityStatus = AvailabilityStatus.OFFLINE;
    private Instant lastSeenAt;
    private Instant createdAt = Instant.now();

    public Rider(UUID userId, String name, int capacity) {
        this.userId = userId;
        this.name = name;
        this.capacity = capacity;
    }
}

package com.tomato.restaurant;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "restaurants")
@Getter
@NoArgsConstructor
public class Restaurant {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID userId;
    @Setter
    private String name;
    @Setter
    private double lat;
    @Setter
    private double lng;
    @Setter
    private int avgPrepMinutes;
    @Setter
    private String description = "";
    @Setter
    private String cuisine = "";
    @Setter
    private String address = "";
    @Setter
    private String imageUrl;
    @Setter
    private boolean open = true;
    private Instant createdAt = Instant.now();

    public Restaurant(UUID userId, String name, double lat, double lng, int avgPrepMinutes) {
        this.userId = userId;
        this.name = name;
        this.lat = lat;
        this.lng = lng;
        this.avgPrepMinutes = avgPrepMinutes;
    }
}

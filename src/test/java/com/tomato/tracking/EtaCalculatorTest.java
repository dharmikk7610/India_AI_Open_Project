package com.tomato.tracking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.tomato.infrastructure.TomatoProperties;
import com.tomato.location.RiderPosition;
import com.tomato.order.DispatchStatus;
import com.tomato.order.OrderStatus;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class EtaCalculatorTest {
    private final Instant now = Instant.now();
    private final TomatoProperties props = mock(TomatoProperties.class);
    private EtaCalculator eta;

    @BeforeEach
    void setUp() {
        // 36 km/h without detours: 10 m/s. One degree of latitude is 111,195 m.
        when(props.eta()).thenReturn(new TomatoProperties.Eta(36, 1.0, Duration.ofMinutes(2)));
        eta = new EtaCalculator(props);
    }

    /** Restaurant at 0,0; customer 5,990 m north, just under a 10 minute ride. */
    private TrackingState state(OrderStatus status, Instant since) {
        return new TrackingState(UUID.randomUUID(), status, DispatchStatus.NONE, null, 0, 0, 5990 / 111_195.0, 0, 15,
                since, 1);
    }

    private RiderPosition rider(double metersNorth) {
        return new RiderPosition(UUID.randomUUID(), metersNorth / 111_195.0, 0, now);
    }

    @Test
    void addsUpTheRemainingStages() {
        assertThat(eta.minutes(state(OrderStatus.ACCEPTED, now.minusSeconds(300)), null, now)).isEqualTo(10 + 2 + 10);
        assertThat(eta.minutes(state(OrderStatus.ACCEPTED, now.minusSeconds(3600)), null, now)).isEqualTo(2 + 10);
        assertThat(eta.minutes(state(OrderStatus.READY, now), rider(-1190), now)).isEqualTo(14);
        assertThat(eta.minutes(state(OrderStatus.PICKED_UP, now), rider(3010), now)).isEqualTo(5);
        assertThat(eta.minutes(state(OrderStatus.DELIVERED, now), null, now)).isZero();
    }

    @Test
    void saysUnknownInsteadOfGuessing() {
        assertThat(eta.minutes(state(OrderStatus.PLACED, now), null, now)).isNull();
        assertThat(eta.minutes(state(OrderStatus.READY, now), null, now)).isNull();
        assertThat(eta.minutes(state(OrderStatus.PICKED_UP, now), null, now)).isNull();
        assertThat(eta.minutes(state(OrderStatus.CANCELLED, now), null, now)).isNull();
    }
}

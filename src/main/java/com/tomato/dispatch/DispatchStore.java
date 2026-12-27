package com.tomato.dispatch;

import com.tomato.common.Sql;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL for offers, assignments and attempts. */
@Repository
@RequiredArgsConstructor
class DispatchStore {
    record Offer(UUID id, UUID orderId, UUID riderId, OfferStatus status, Instant expiresAt) {}

    record Target(double lat, double lng, int misses, boolean awaitingRider, Instant nextDispatchAt) {}

    record Eligible(UUID riderId, int spareCapacity) {}

    /** An offer counts against capacity while it can still be accepted. */
    private static final String OPEN_OFFERS = """
            (select count(*) from rider_offers p
             where p.rider_id = r.id and p.status = 'PENDING' and p.expires_at > :now)""";

    private final JdbcClient jdbc;

    Optional<Target> target(UUID orderId) {
        return jdbc.sql("""
                select r.lat, r.lng, o.dispatch_misses, o.next_dispatch_at,
                       o.status = 'READY' and o.dispatch_status = 'SEARCHING' as awaiting
                from orders o join restaurants r on r.id = o.restaurant_id where o.id = :o""").param("o", orderId)
                .query((rs, i) -> new Target(rs.getDouble("lat"), rs.getDouble("lng"), rs.getInt("dispatch_misses"),
                        rs.getBoolean("awaiting"), Sql.instant(rs, "next_dispatch_at"))).optional();
    }

    /** Unlocked pre-filter. The chosen rider is checked again under lock before an offer is made. */
    Map<UUID, Eligible> eligible(UUID orderId, Collection<UUID> riderIds, Instant now) {
        return jdbc.sql("select * from (select r.id, r.capacity - r.active_load - " + OPEN_OFFERS + """
                 as spare from riders r
                where r.id in (:ids) and r.availability_status = 'ONLINE'
                  and not exists (select 1 from rider_offers x where x.order_id = :o and x.rider_id = r.id)) e
                where spare > 0""")
                .param("now", Sql.ts(now)).param("ids", riderIds).param("o", orderId)
                .query((rs, i) -> new Eligible(rs.getObject(1, UUID.class), rs.getInt(2))).list().stream()
                .collect(Collectors.toMap(Eligible::riderId, Function.identity()));
    }

    int openOffersOf(UUID riderId, Instant now) {
        return jdbc.sql("select " + OPEN_OFFERS + " from riders r where r.id = :r")
                .param("now", Sql.ts(now)).param("r", riderId).query(Integer.class).single();
    }

    boolean wasOffered(UUID orderId, UUID riderId) {
        return jdbc.sql("select exists (select 1 from rider_offers where order_id = :o and rider_id = :r)")
                .param("o", orderId).param("r", riderId).query(Boolean.class).single();
    }

    int offerCount(UUID orderId) {
        return jdbc.sql("select count(*) from rider_offers where order_id = :o").param("o", orderId)
                .query(Integer.class).single();
    }

    boolean hasOpenOffer(UUID orderId, Instant now) {
        return jdbc.sql("""
                select exists (select 1 from rider_offers
                               where order_id = :o and status = 'PENDING' and expires_at > :now)""")
                .param("o", orderId).param("now", Sql.ts(now)).query(Boolean.class).single();
    }

    void expireOverdue(UUID orderId, Instant now) {
        jdbc.sql("""
                update rider_offers set status = 'EXPIRED', responded_at = :now
                where order_id = :o and status = 'PENDING' and expires_at <= :now""")
                .param("now", Sql.ts(now)).param("o", orderId).update();
    }

    void insertOffer(UUID id, UUID orderId, UUID riderId, double distance, Instant now, Instant expiresAt) {
        jdbc.sql("""
                insert into rider_offers (id, order_id, rider_id, status, distance_m, created_at, expires_at)
                values (:id, :o, :r, 'PENDING', :d, :now, :exp)""")
                .param("id", id).param("o", orderId).param("r", riderId).param("d", distance)
                .param("now", Sql.ts(now)).param("exp", Sql.ts(expiresAt)).update();
    }

    Optional<Offer> offer(UUID offerId, boolean lock) {
        return jdbc.sql("select id, order_id, rider_id, status, expires_at from rider_offers where id = :id"
                        + (lock ? " for update" : "")).param("id", offerId)
                .query((rs, i) -> new Offer(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getObject(3, UUID.class), OfferStatus.valueOf(rs.getString(4)),
                        Sql.instant(rs, "expires_at"))).optional();
    }

    List<Offer> openOffers(UUID riderId, Instant now) {
        return jdbc.sql("""
                select id, order_id, rider_id, status, expires_at from rider_offers
                where rider_id = :r and status = 'PENDING' and expires_at > :now order by created_at""")
                .param("r", riderId).param("now", Sql.ts(now))
                .query((rs, i) -> new Offer(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getObject(3, UUID.class), OfferStatus.PENDING, Sql.instant(rs, "expires_at"))).list();
    }

    /** @return false when the offer is no longer pending or has passed its deadline */
    boolean resolve(UUID offerId, OfferStatus status, Instant now) {
        return jdbc.sql("""
                update rider_offers set status = :s, responded_at = :now,
                       accepted_at = case when :s = 'ACCEPTED' then cast(:now as timestamptz) end
                where id = :id and status = 'PENDING' and expires_at > :now""")
                .param("s", status.name()).param("now", Sql.ts(now)).param("id", offerId).update() == 1;
    }

    void insertAssignment(UUID id, Offer offer, Instant now) {
        jdbc.sql("""
                insert into rider_assignments (id, order_id, rider_id, offer_id, status, assigned_at)
                values (:id, :o, :r, :offer, 'ACTIVE', :now)""")
                .param("id", id).param("o", offer.orderId()).param("r", offer.riderId()).param("offer", offer.id())
                .param("now", Sql.ts(now)).update();
    }

    void addAttempt(UUID orderId, UUID riderId, int radius, int candidates, String outcome, Instant now) {
        jdbc.sql("""
                insert into dispatch_attempts (order_id, rider_id, radius_m, candidates, outcome, created_at)
                values (:o, :r, :radius, :c, :outcome, :now)""")
                .param("o", orderId).param("r", riderId, java.sql.Types.OTHER).param("radius", radius)
                .param("c", candidates).param("outcome", outcome).param("now", Sql.ts(now)).update();
    }

    /** Orders still waiting although nothing is scheduled to move them on, e.g. after a message was dead-lettered. */
    List<UUID> stalled(Instant now, Instant before) {
        return jdbc.sql("""
                select o.id from orders o
                where o.status = 'READY' and o.dispatch_status = 'SEARCHING' and o.ready_at < :before
                  and (o.next_dispatch_at is null or o.next_dispatch_at < :before)
                  and not exists (select 1 from rider_offers p
                                  where p.order_id = o.id and p.status = 'PENDING' and p.expires_at > :before)
                  and not exists (select 1 from outbox_events e where e.aggregate_id = o.id
                                  and e.published_at is null and e.routing_key like 'dispatch.%' and e.available_at <= :now)
                  and not exists (select 1 from outbox_events e where e.aggregate_id = o.id
                                  and e.published_at > :before and e.routing_key like 'dispatch.%')
                limit 100""").param("before", Sql.ts(before)).param("now", Sql.ts(now)).query(UUID.class).list();
    }
}

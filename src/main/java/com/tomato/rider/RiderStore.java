package com.tomato.rider;

import com.tomato.common.ApiException;
import com.tomato.common.Sql;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Row locks and atomic capacity changes for riders. */
@Repository
@RequiredArgsConstructor
public class RiderStore {
    public record LockedRider(int capacity, int activeLoad, AvailabilityStatus status) {
        public boolean isFull() {
            return activeLoad >= capacity;
        }
    }

    private final JdbcClient jdbc;
    private final JdbcTemplate template;

    /** Lock order everywhere is order, then rider, then offer. */
    @Transactional(propagation = Propagation.MANDATORY)
    public LockedRider lock(UUID riderId) {
        return jdbc.sql("select capacity, active_load, availability_status from riders where id = :id for update")
                .param("id", riderId)
                .query((rs, i) -> new LockedRider(rs.getInt(1), rs.getInt(2), AvailabilityStatus.valueOf(rs.getString(3))))
                .optional().orElseThrow(() -> ApiException.notFound("Rider"));
    }

    /** @return false when the rider is already full */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean reserveCapacity(UUID riderId) {
        return jdbc.sql("update riders set active_load = active_load + 1 where id = :id and active_load < capacity")
                .param("id", riderId).update() == 1;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void releaseCapacity(UUID riderId) {
        jdbc.sql("update riders set active_load = active_load - 1 where id = :id").param("id", riderId).update();
    }

    /** First ping after being offline. A rider on break stays on break. */
    public void cameOnline(UUID riderId, Instant now) {
        jdbc.sql("""
                update riders set last_seen_at = :now, availability_status =
                    case when availability_status = 'OFFLINE' then 'ONLINE' else availability_status end
                where id = :id""").param("now", Sql.ts(now)).param("id", riderId).update();
    }

    public void setAvailability(UUID riderId, AvailabilityStatus status) {
        jdbc.sql("update riders set availability_status = :s where id = :id")
                .param("s", status.name()).param("id", riderId).update();
    }

    /** The last_seen_at guard stops a slow sweep from overriding a rider who has just come back. */
    public void markOffline(Collection<UUID> riderIds, Instant cutoff) {
        if (riderIds.isEmpty()) {
            return;
        }
        jdbc.sql("""
                update riders set availability_status = 'OFFLINE'
                where id in (:ids) and availability_status = 'ONLINE'
                  and (last_seen_at is null or last_seen_at <= :cutoff)""")
                .param("ids", riderIds).param("cutoff", Sql.ts(cutoff)).update();
    }

    /** Riders whose heartbeat vanished together with Redis' memory, so that no sweep can report them. */
    public int markSilentOffline(Instant cutoff) {
        return jdbc.sql("""
                update riders set availability_status = 'OFFLINE'
                where availability_status = 'ONLINE' and (last_seen_at is null or last_seen_at < :cutoff)""")
                .param("cutoff", Sql.ts(cutoff)).update();
    }

    /** One batch per flush interval instead of one write per GPS ping. */
    @Transactional
    public void flushLastSeen(Map<UUID, Instant> seen) {
        List<Object[]> rows = seen.entrySet().stream().sorted(Map.Entry.comparingByKey())
                .map(e -> new Object[] {Timestamp.from(e.getValue()), Timestamp.from(e.getValue()), e.getKey()})
                .toList();
        template.batchUpdate("""
                update riders set last_seen_at = greatest(coalesce(last_seen_at, ?), ?), availability_status =
                    case when availability_status = 'OFFLINE' then 'ONLINE' else availability_status end
                where id = ?""", rows);
    }
}

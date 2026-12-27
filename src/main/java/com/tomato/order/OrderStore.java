package com.tomato.order;

import com.tomato.common.AuthUser;
import com.tomato.common.Sql;
import com.tomato.order.OrderDtos.CreateOrderRequest;
import com.tomato.order.OrderDtos.HistoryView;
import com.tomato.order.OrderDtos.ItemView;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** SQL that JPA cannot express well: conflict-aware inserts and the append-only history. */
@Repository
@RequiredArgsConstructor
public class OrderStore {
    public record IdempotentOrder(UUID id, String requestHash) {}

    /** An order line with its final name and price. */
    record Line(UUID menuItemId, String name, int quantity, BigDecimal unitPrice) {}

    record MenuEntry(UUID id, String name, BigDecimal price, boolean available) {}

    /** What an order view needs from neighbouring tables. */
    record Context(String restaurantName, double restaurantLat, double restaurantLng, String customerName,
                   UUID riderId, String riderName, String deliveryAddress, Integer rating) {}

    private final JdbcClient jdbc;

    List<MenuEntry> menu(UUID restaurantId) {
        return jdbc.sql("select id, name, price, available from menu_items where restaurant_id = :r and not archived")
                .param("r", restaurantId).query((rs, i) -> new MenuEntry(rs.getObject(1, UUID.class), rs.getString(2),
                        rs.getBigDecimal(3), rs.getBoolean(4))).list();
    }

    Context context(UUID orderId) {
        return jdbc.sql("""
                select r.name, r.lat, r.lng, c.name, a.rider_id, d.name, o.delivery_address, x.stars
                from orders o join restaurants r on r.id = o.restaurant_id join customers c on c.id = o.customer_id
                left join rider_assignments a on a.order_id = o.id and a.status <> 'CANCELLED'
                left join riders d on d.id = a.rider_id left join order_ratings x on x.order_id = o.id
                where o.id = :o""").param("o", orderId)
                .query((rs, i) -> new Context(rs.getString(1), rs.getDouble(2), rs.getDouble(3), rs.getString(4),
                        rs.getObject(5, UUID.class), rs.getString(6), rs.getString(7), rs.getObject(8, Integer.class)))
                .single();
    }

    boolean insertRating(UUID orderId, UUID restaurantId, int stars) {
        return jdbc.sql("""
                insert into order_ratings (order_id, restaurant_id, stars) values (:o, :r, :s)
                on conflict (order_id) do nothing""")
                .param("o", orderId).param("r", restaurantId).param("s", stars).update() == 1;
    }

    /**
     * Concurrent requests with the same key block here until the first one commits, then insert nothing.
     *
     * @return false when this customer already used the key
     */
    boolean insert(UUID id, UUID customerId, CreateOrderRequest req, BigDecimal total, String key, String hash) {
        return jdbc.sql("""
                insert into orders (id, customer_id, restaurant_id, status, total, delivery_lat, delivery_lng,
                                    delivery_address, idempotency_key, request_hash)
                values (:id, :customer, :restaurant, 'PLACED', :total, :lat, :lng, :address, :key, :hash)
                on conflict (customer_id, idempotency_key) do nothing""")
                .param("id", id).param("customer", customerId).param("restaurant", req.restaurantId())
                .param("total", total).param("lat", req.deliveryLat()).param("lng", req.deliveryLng())
                .param("address", req.deliveryAddress()).param("key", key).param("hash", hash).update() == 1;
    }

    Optional<IdempotentOrder> findByKey(UUID customerId, String key) {
        return jdbc.sql("select id, request_hash from orders where customer_id = :c and idempotency_key = :k")
                .param("c", customerId).param("k", key)
                .query((rs, i) -> new IdempotentOrder(rs.getObject(1, UUID.class), rs.getString(2))).optional();
    }

    void insertItem(UUID orderId, Line item) {
        jdbc.sql("""
                insert into order_items (id, order_id, menu_item_id, name, quantity, unit_price)
                values (:id, :order, :menu, :name, :qty, :price)""")
                .param("id", UUID.randomUUID()).param("order", orderId)
                .param("menu", item.menuItemId(), java.sql.Types.OTHER).param("name", item.name())
                .param("qty", item.quantity()).param("price", item.unitPrice()).update();
    }

    public List<ItemView> items(UUID orderId) {
        return jdbc.sql("select name, quantity, unit_price from order_items where order_id = :o order by name, id")
                .param("o", orderId)
                .query((rs, i) -> new ItemView(rs.getString(1), rs.getInt(2), rs.getBigDecimal(3))).list();
    }

    void addHistory(UUID orderId, OrderStatus from, OrderStatus to, AuthUser actor, String reason) {
        jdbc.sql("""
                insert into order_status_history
                    (order_id, from_status, to_status, actor_role, actor_user_id, reason, created_at)
                values (:o, :from, :to, :role, :user, :reason, :now)""")
                .param("o", orderId).param("from", from == null ? null : from.name()).param("to", to.name())
                .param("role", actor == null ? "SYSTEM" : actor.role().name())
                .param("user", actor == null ? null : actor.userId(), java.sql.Types.OTHER)
                .param("reason", reason).param("now", Sql.ts(Instant.now())).update();
    }

    public List<HistoryView> history(UUID orderId) {
        return jdbc.sql("""
                select from_status, to_status, actor_role, reason, created_at
                from order_status_history where order_id = :o order by id""").param("o", orderId)
                .query((rs, i) -> new HistoryView(rs.getString(1) == null ? null : OrderStatus.valueOf(rs.getString(1)),
                        OrderStatus.valueOf(rs.getString(2)), rs.getString(3), rs.getString(4),
                        Sql.instant(rs, "created_at"))).list();
    }

    /** The rider holding, or having completed, the order. */
    public Optional<UUID> riderOf(UUID orderId) {
        return jdbc.sql("select rider_id from rider_assignments where order_id = :o and status <> 'CANCELLED'")
                .param("o", orderId).query(UUID.class).optional();
    }
}

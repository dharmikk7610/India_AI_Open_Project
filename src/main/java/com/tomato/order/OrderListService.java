package com.tomato.order;

import com.tomato.common.AuthUser;
import com.tomato.common.Sql;
import com.tomato.order.OrderDtos.OrderListItem;
import com.tomato.order.OrderDtos.OrderPage;
import com.tomato.payment.PaymentStatus;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Order lists. What a caller can see depends only on who they are. */
@Service
@RequiredArgsConstructor
public class OrderListService {
    private final JdbcClient jdbc;

    /** @param idPrefix start of an order id, or null */
    public OrderPage list(AuthUser user, Collection<OrderStatus> statuses, Instant since, String idPrefix, int page,
                          int size) {
        String scope = switch (user.role()) {
            case CUSTOMER -> "o.customer_id = :me";
            case RESTAURANT -> "o.restaurant_id = :me";
            case RIDER -> "a.rider_id = :me";
            case ADMIN -> "cast(:me as uuid) is null";
        };
        int limit = Math.clamp(size, 1, 200);
        int current = Math.max(page, 0);
        List<String> names = (statuses == null || statuses.isEmpty() ? Arrays.asList(OrderStatus.values()) : statuses)
                .stream().map(Enum::name).toList();
        String prefix = idPrefix == null ? "" : idPrefix.trim().toLowerCase().replaceFirst("^#", "");
        String from = """
                 from orders o join restaurants r on r.id = o.restaurant_id join customers c on c.id = o.customer_id
                left join payments p on p.order_id = o.id
                left join rider_assignments a on a.order_id = o.id and a.status <> 'CANCELLED'
                left join riders d on d.id = a.rider_id
                where\s""" + scope + " " + """
                and o.status in (:statuses) and o.created_at >= :since
                and (:prefix = '' or starts_with(o.id::text, :prefix))""";
        List<OrderListItem> rows = bind(jdbc.sql("""
                select o.*, p.status as payment_status, c.name as customer_name, r.name as restaurant_name,
                       r.lat as r_lat, r.lng as r_lng, a.rider_id, d.name as rider_name,
                       (select string_agg(i.quantity || ' x ' || i.name, ', ' order by i.name) from order_items i
                        where i.order_id = o.id) as items""" + from + " order by o.created_at desc, o.id limit :size offset :skip"),
                user, names, since, prefix).param("size", limit).param("skip", (long) current * limit)
                .query((rs, i) -> new OrderListItem(rs.getObject("id", UUID.class),
                        OrderStatus.valueOf(rs.getString("status")), rs.getBigDecimal("total"),
                        rs.getString("payment_status") == null ? null : PaymentStatus.valueOf(rs.getString("payment_status")),
                        DispatchStatus.valueOf(rs.getString("dispatch_status")), rs.getObject("customer_id", UUID.class),
                        rs.getString("customer_name"), rs.getObject("restaurant_id", UUID.class),
                        rs.getString("restaurant_name"), rs.getDouble("r_lat"), rs.getDouble("r_lng"),
                        rs.getObject("rider_id", UUID.class), rs.getString("rider_name"), rs.getDouble("delivery_lat"),
                        rs.getDouble("delivery_lng"), rs.getString("delivery_address"), rs.getString("items"),
                        Sql.instant(rs, "created_at"), Sql.instant(rs, "ready_at"), Sql.instant(rs, "updated_at")))
                .list();
        long total = bind(jdbc.sql("select count(*)" + from), user, names, since, prefix).query(Long.class).single();
        return new OrderPage(rows, total, current, limit);
    }

    private static JdbcClient.StatementSpec bind(JdbcClient.StatementSpec sql, AuthUser user, List<String> statuses,
                                                 Instant since, String prefix) {
        return sql.param("me", user.profileId(), java.sql.Types.OTHER).param("statuses", statuses)
                .param("since", Sql.ts(since == null ? Instant.EPOCH : since)).param("prefix", prefix);
    }
}

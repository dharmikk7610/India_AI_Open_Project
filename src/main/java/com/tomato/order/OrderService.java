package com.tomato.order;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Role;
import com.tomato.order.OrderDtos.CreateOrderRequest;
import com.tomato.order.OrderDtos.Created;
import com.tomato.order.OrderDtos.OrderSummary;
import com.tomato.order.OrderDtos.OrderView;
import com.tomato.order.OrderStore.Context;
import com.tomato.order.OrderStore.IdempotentOrder;
import com.tomato.order.OrderStore.Line;
import com.tomato.order.OrderStore.MenuEntry;
import com.tomato.payment.Payment;
import com.tomato.payment.PaymentRepository;
import com.tomato.restaurant.Restaurant;
import com.tomato.restaurant.RestaurantRepository;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class OrderService {
    private final OrderRepository orders;
    private final OrderStore store;
    private final OrderWorkflow workflow;
    private final PaymentRepository payments;
    private final RestaurantRepository restaurants;
    private final ObjectMapper mapper;

    @Transactional
    public Created create(AuthUser customer, String idempotencyKey, CreateOrderRequest req) {
        String key = idempotencyKey == null || idempotencyKey.isBlank() ? null : idempotencyKey.trim();
        if (key != null && key.length() > 200) {
            throw ApiException.badRequest("VALIDATION_ERROR", "Idempotency-Key is limited to 200 characters");
        }
        String hash = hash(req);
        if (key != null) { // a retry must succeed even if the menu has changed or the restaurant has closed since
            var original = store.findByKey(customer.profileId(), key);
            if (original.isPresent()) {
                return replay(original.get(), hash);
            }
        }
        List<Line> lines = price(req);
        BigDecimal total = lines.stream().map(l -> l.unitPrice().multiply(BigDecimal.valueOf(l.quantity())))
                .reduce(BigDecimal.ZERO, BigDecimal::add).setScale(2);
        if (total.signum() <= 0) {
            throw ApiException.badRequest("VALIDATION_ERROR", "Order total must be greater than zero");
        }

        UUID id = UUID.randomUUID();
        if (!store.insert(id, customer.profileId(), req, total, key, hash)) {
            return replay(store.findByKey(customer.profileId(), key).orElseThrow(), hash); // lost a race
        }
        lines.forEach(line -> store.insertItem(id, line));
        payments.saveAndFlush(new Payment(id, total));
        store.addHistory(id, null, OrderStatus.PLACED, customer, null);
        return new Created(view(orders.findById(id).orElseThrow()), false);
    }

    private Created replay(IdempotentOrder original, String hash) {
        if (!original.requestHash().equals(hash)) {
            throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED",
                    "This Idempotency-Key was already used with a different request");
        }
        return new Created(view(orders.findById(original.id()).orElseThrow()), true);
    }

    /** Restaurants with a menu sell only what is on it, at the menu's price. */
    private List<Line> price(CreateOrderRequest req) {
        Restaurant restaurant = restaurants.findById(req.restaurantId())
                .orElseThrow(() -> ApiException.notFound("Restaurant"));
        if (!restaurant.isOpen()) {
            throw ApiException.conflict("RESTAURANT_CLOSED", restaurant.getName() + " is not taking orders right now");
        }
        Map<UUID, MenuEntry> menu = store.menu(req.restaurantId()).stream()
                .collect(Collectors.toMap(MenuEntry::id, Function.identity()));
        return req.items().stream().map(item -> {
            if (item.menuItemId() == null) {
                if (!menu.isEmpty()) {
                    throw ApiException.badRequest("MENU_ITEM_REQUIRED", "Order this restaurant's dishes by menu_item_id");
                }
                return new Line(null, item.name(), item.quantity(), item.unitPrice());
            }
            MenuEntry entry = menu.get(item.menuItemId());
            if (entry == null || !entry.available()) {
                throw ApiException.conflict("ITEM_UNAVAILABLE",
                        (entry == null ? "A dish in this order" : entry.name()) + " is no longer available");
            }
            return new Line(entry.id(), entry.name(), item.quantity(), entry.price());
        }).toList();
    }

    @Transactional
    public OrderView rate(AuthUser user, UUID id, int stars) {
        Order order = orders.findById(id).orElseThrow(() -> ApiException.notFound("Order"));
        if (!user.is(Role.CUSTOMER, order.getCustomerId())) {
            throw ApiException.forbidden("Only the customer can rate this order");
        }
        if (order.getStatus() != OrderStatus.DELIVERED) {
            throw ApiException.conflict("NOT_DELIVERED", "Orders can be rated after delivery");
        }
        if (!store.insertRating(id, order.getRestaurantId(), stars)) {
            throw ApiException.conflict("ALREADY_RATED", "You already rated this order");
        }
        return view(order);
    }

    @Transactional(readOnly = true)
    public OrderView get(AuthUser user, UUID id) {
        return view(requireReadable(user, id));
    }

    /** 404 for unknown orders, 403 for orders the caller has no part in. */
    @Transactional(readOnly = true)
    public Order requireReadable(AuthUser user, UUID id) {
        Order order = orders.findById(id).orElseThrow(() -> ApiException.notFound("Order"));
        boolean allowed = switch (user.role()) {
            case ADMIN -> true;
            case CUSTOMER -> order.getCustomerId().equals(user.profileId());
            case RESTAURANT -> order.getRestaurantId().equals(user.profileId());
            case RIDER -> store.riderOf(id).filter(user.profileId()::equals).isPresent();
        };
        if (!allowed) {
            throw ApiException.forbidden("This order belongs to someone else");
        }
        return order;
    }

    @Transactional
    public OrderView updateStatus(AuthUser user, UUID id, OrderStatus to, String reason) {
        Order order = orders.findForUpdate(id).orElseThrow(() -> ApiException.notFound("Order"));
        authorize(user, order, to);
        // Repeating the current status is a safe retry, not a second transition.
        if (order.getStatus() != to) {
            checkCancellation(user, order, to);
            workflow.transition(order, to, user, reason);
            orders.flush();
        }
        return view(order);
    }

    private void authorize(AuthUser user, Order order, OrderStatus to) {
        boolean allowed = switch (user.role()) {
            case ADMIN -> true;
            case CUSTOMER -> order.getCustomerId().equals(user.profileId()) && to == OrderStatus.CANCELLED;
            case RESTAURANT -> order.getRestaurantId().equals(user.profileId())
                    && (to == OrderStatus.ACCEPTED || to == OrderStatus.READY || to == OrderStatus.CANCELLED);
            case RIDER -> (to == OrderStatus.PICKED_UP || to == OrderStatus.DELIVERED)
                    && store.riderOf(order.getId()).filter(user.profileId()::equals).isPresent();
        };
        if (!allowed) {
            throw ApiException.forbidden("You may not set this order to " + to);
        }
    }

    /** Customers may cancel until the order is accepted, restaurants until it is ready, admins until pickup. */
    private void checkCancellation(AuthUser user, Order order, OrderStatus to) {
        if (to != OrderStatus.CANCELLED || user.role() == Role.ADMIN) {
            return;
        }
        boolean allowed = order.getStatus() == OrderStatus.PLACED
                || (user.role() == Role.RESTAURANT && order.getStatus() == OrderStatus.ACCEPTED);
        if (!allowed) {
            throw ApiException.conflict("CANCELLATION_NOT_ALLOWED",
                    "Order can no longer be cancelled because it is " + order.getStatus());
        }
    }

    @Transactional(readOnly = true)
    public List<OrderSummary> forRestaurant(AuthUser user, UUID restaurantId, OrderStatus status) {
        if (!user.isAdmin() && !user.is(Role.RESTAURANT, restaurantId)) {
            throw ApiException.forbidden("These orders belong to another restaurant");
        }
        return orders.findByRestaurantIdAndStatusOrderByCreatedAtDesc(restaurantId, status, Limit.of(100)).stream()
                .map(o -> new OrderSummary(o.getId(), o.getStatus(), o.getTotal(), o.getCreatedAt())).toList();
    }

    private OrderView view(Order o) {
        Context c = store.context(o.getId());
        return new OrderView(o.getId(), o.getStatus(), o.getTotal(), o.getCustomerId(), o.getRestaurantId(), c.riderId(),
                payments.findByOrderId(o.getId()).map(Payment::getStatus).orElse(null), o.getDispatchStatus(),
                o.getDeliveryLat(), o.getDeliveryLng(), store.items(o.getId()), store.history(o.getId()),
                o.getCreatedAt(), o.getUpdatedAt(), c.restaurantName(), c.restaurantLat(), c.restaurantLng(),
                c.customerName(), c.riderName(), c.deliveryAddress(), c.rating());
    }

    /** Hashes the parsed request, so formatting differences do not count as a different payload. */
    private String hash(CreateOrderRequest req) {
        StringBuilder canonical = new StringBuilder()
                .append(req.restaurantId()).append('|').append(req.deliveryLat()).append('|').append(req.deliveryLng())
                .append('|').append(req.deliveryAddress() == null ? "" : req.deliveryAddress().trim());
        try {
            for (var item : req.items()) {
                if (item.menuItemId() != null) { // not the price: it is the menu's to decide
                    canonical.append('|').append(item.menuItemId()).append(':').append(item.quantity());
                    continue;
                }
                canonical.append('|').append(mapper.writeValueAsString(item.name())).append(':')
                        .append(item.quantity()).append(':').append(item.unitPrice().setScale(2).toPlainString());
            }
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(canonical.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}

package com.tomato.restaurant;

import com.tomato.common.ApiException;
import com.tomato.common.AuthUser;
import com.tomato.common.Geo;
import com.tomato.common.Role;
import com.tomato.common.Sql;
import com.tomato.infrastructure.TomatoProperties;
import com.tomato.restaurant.CatalogueDtos.MenuItemRequest;
import com.tomato.restaurant.CatalogueDtos.MenuItemView;
import com.tomato.restaurant.CatalogueDtos.PopularDish;
import com.tomato.restaurant.CatalogueDtos.RestaurantStats;
import com.tomato.restaurant.CatalogueDtos.RestaurantUpdate;
import com.tomato.restaurant.CatalogueDtos.RestaurantView;
import com.tomato.tracking.EtaCalculator;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Restaurant profiles and menus. */
@Service
@RequiredArgsConstructor
public class CatalogueService {
    private static final int PAGE = 50;
    private static final String RESTAURANT = """
            select r.*, (select avg(stars) from order_ratings x where x.restaurant_id = r.id) as rating,
                   (select count(*) from order_ratings x where x.restaurant_id = r.id) as ratings,
                   (select count(*) from menu_items m where m.restaurant_id = r.id and not m.archived) as items
            from restaurants r""";

    private final JdbcClient jdbc;
    private final RestaurantRepository restaurants;
    private final EtaCalculator eta;
    private final TomatoProperties props;

    /** Restaurants with a menu first, then nearest, then by name. */
    public List<RestaurantView> search(String query, Double lat, Double lng, int page) {
        String like = "%" + (query == null ? "" : query.trim().toLowerCase().replaceAll("([\\\\%_])", "\\\\$1")) + "%";
        return jdbc.sql("select * from (" + RESTAURANT + """
                 where lower(r.name) like :q or lower(r.cuisine) like :q
                    or exists (select 1 from menu_items m where m.restaurant_id = r.id and not m.archived
                               and (lower(m.name) like :q or lower(m.category) like :q))) s
                order by items > 0 desc,
                         power(lat - cast(:lat as float8), 2) + power((lng - cast(:lng as float8)) * cos(radians(lat)), 2),
                         name, id
                limit :size offset :skip""")
                .param("q", like).param("lat", lat).param("lng", lng).param("size", PAGE)
                .param("skip", (long) Math.max(page, 0) * PAGE)
                .query((rs, i) -> restaurant(rs, lat, lng)).list();
    }

    public RestaurantView get(UUID id, Double lat, Double lng) {
        return jdbc.sql(RESTAURANT + " where r.id = :id").param("id", id)
                .query((rs, i) -> restaurant(rs, lat, lng)).optional()
                .orElseThrow(() -> ApiException.notFound("Restaurant"));
    }

    private RestaurantView restaurant(ResultSet rs, Double lat, Double lng) throws SQLException {
        double rLat = rs.getDouble("lat");
        double rLng = rs.getDouble("lng");
        int prep = rs.getInt("avg_prep_minutes");
        boolean located = lat != null && lng != null;
        Integer minutes = !located ? null : (int) Math.ceil(prep + props.eta().pickupHandling().toSeconds() / 60.0
                + eta.travelSeconds(rLat, rLng, lat, lng) / 60);
        Object rating = rs.getObject("rating");
        return new RestaurantView(rs.getObject("id", UUID.class), rs.getString("name"), rLat, rLng, prep,
                rs.getString("description"), rs.getString("cuisine"), rs.getString("address"),
                rs.getString("image_url"), rs.getBoolean("open"),
                rating == null ? null : Math.round(((Number) rating).doubleValue() * 10) / 10.0, rs.getLong("ratings"),
                rs.getLong("items"), located ? Geo.distanceMeters(lat, lng, rLat, rLng) : null, minutes);
    }

    @Transactional
    public RestaurantView update(AuthUser user, UUID id, RestaurantUpdate u) {
        requireOwner(user, id);
        Restaurant r = restaurants.findById(id).orElseThrow(() -> ApiException.notFound("Restaurant"));
        r.setName(u.name().trim());
        r.setDescription(u.description().trim());
        r.setCuisine(u.cuisine().trim());
        r.setAddress(u.address().trim());
        r.setImageUrl(u.imageUrl());
        r.setLat(u.lat());
        r.setLng(u.lng());
        r.setAvgPrepMinutes(u.avgPrepMinutes());
        r.setOpen(u.open());
        restaurants.flush();
        return get(id, null, null);
    }

    public List<MenuItemView> menu(UUID restaurantId) {
        return jdbc.sql("select * from menu_items where restaurant_id = :r and not archived order by category, name, id")
                .param("r", restaurantId).query((rs, i) -> item(rs)).list();
    }

    public List<PopularDish> popular() {
        return jdbc.sql("""
                select m.*, r.name as restaurant_name, s.ordered
                from (select i.menu_item_id, sum(i.quantity) as ordered from order_items i
                      join orders o on o.id = i.order_id
                      where i.menu_item_id is not null and o.status not in ('PLACED', 'CANCELLED')
                      group by i.menu_item_id) s
                join menu_items m on m.id = s.menu_item_id and m.available and not m.archived
                join restaurants r on r.id = m.restaurant_id and r.open
                order by s.ordered desc, m.name limit 8""")
                .query((rs, i) -> new PopularDish(item(rs), rs.getString("restaurant_name"), rs.getLong("ordered")))
                .list();
    }

    @Transactional
    public MenuItemView addItem(AuthUser user, UUID restaurantId, MenuItemRequest m) {
        requireOwner(user, restaurantId);
        UUID id = UUID.randomUUID();
        bind(jdbc.sql("""
                insert into menu_items (id, restaurant_id, category, name, description, price, vegetarian, image_url, available)
                values (:id, :r, :category, :name, :description, :price, :vegetarian, :image, :available)"""), m)
                .param("id", id).param("r", restaurantId).update();
        return requireItem(restaurantId, id);
    }

    @Transactional
    public MenuItemView updateItem(AuthUser user, UUID restaurantId, UUID itemId, MenuItemRequest m) {
        requireOwner(user, restaurantId);
        bind(jdbc.sql("""
                update menu_items set category = :category, name = :name, description = :description, price = :price,
                       vegetarian = :vegetarian, image_url = :image, available = :available
                where id = :id and restaurant_id = :r and not archived"""), m)
                .param("id", itemId).param("r", restaurantId).update();
        return requireItem(restaurantId, itemId);
    }

    @Transactional
    public void removeItem(AuthUser user, UUID restaurantId, UUID itemId) {
        requireOwner(user, restaurantId);
        requireItem(restaurantId, itemId);
        jdbc.sql("update menu_items set archived = true where id = :id").param("id", itemId).update();
    }

    public RestaurantStats stats(AuthUser user, UUID id, Instant since) {
        requireOwner(user, id);
        return jdbc.sql("""
                select count(*) filter (where status = 'PLACED') pending,
                       count(*) filter (where status = 'ACCEPTED') preparing,
                       count(*) filter (where status = 'READY') ready,
                       count(*) filter (where status = 'PICKED_UP') out_for_delivery,
                       count(*) filter (where created_at >= :since) orders,
                       count(*) filter (where created_at >= :since and status = 'DELIVERED') completed,
                       count(*) filter (where created_at >= :since and status = 'CANCELLED') cancelled,
                       coalesce(sum(total) filter (where created_at >= :since and status = 'DELIVERED'), 0) revenue
                from orders where restaurant_id = :r""").param("since", Sql.ts(since)).param("r", id)
                .query((rs, i) -> new RestaurantStats(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getLong(4),
                        rs.getLong(5), rs.getLong(6), rs.getLong(7), rs.getBigDecimal(8))).single();
    }

    private static JdbcClient.StatementSpec bind(JdbcClient.StatementSpec sql, MenuItemRequest m) {
        return sql.param("category", m.category().trim()).param("name", m.name().trim())
                .param("description", m.description().trim()).param("price", m.price())
                .param("vegetarian", m.vegetarian()).param("image", m.imageUrl()).param("available", m.available());
    }

    private MenuItemView requireItem(UUID restaurantId, UUID itemId) {
        return jdbc.sql("select * from menu_items where id = :id and restaurant_id = :r and not archived")
                .param("id", itemId).param("r", restaurantId).query((rs, i) -> item(rs)).optional()
                .orElseThrow(() -> ApiException.notFound("Menu item"));
    }

    private static void requireOwner(AuthUser user, UUID restaurantId) {
        if (!user.is(Role.RESTAURANT, restaurantId)) {
            throw ApiException.forbidden("This is another restaurant");
        }
    }

    private static MenuItemView item(ResultSet rs) throws SQLException {
        return new MenuItemView(rs.getObject("id", UUID.class), rs.getObject("restaurant_id", UUID.class),
                rs.getString("category"), rs.getString("name"), rs.getString("description"), rs.getBigDecimal("price"),
                rs.getBoolean("vegetarian"), rs.getString("image_url"), rs.getBoolean("available"));
    }
}

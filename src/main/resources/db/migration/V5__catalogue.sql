alter table restaurants
    add column description varchar(500) not null default '',
    add column cuisine     varchar(60)  not null default '',
    add column address     varchar(300) not null default '',
    add column image_url   varchar(500),
    add column open        boolean      not null default true;

create table menu_items (
    id            uuid primary key,
    restaurant_id uuid not null references restaurants(id),
    category      varchar(60)  not null,
    name          varchar(200) not null,
    description   varchar(500) not null default '',
    price         numeric(12,2) not null check (price > 0),
    vegetarian    boolean not null default false,
    image_url     varchar(500),
    available     boolean not null default true,
    -- Removed items stay for the orders that reference them.
    archived      boolean not null default false,
    created_at    timestamptz not null default now()
);
create index ix_menu_restaurant on menu_items (restaurant_id, category, name) where not archived;

alter table order_items add column menu_item_id uuid references menu_items(id);
create index ix_order_items_menu on order_items (menu_item_id) where menu_item_id is not null;

alter table orders add column delivery_address varchar(300);
create index ix_orders_created on orders (created_at desc);

create table order_ratings (
    order_id      uuid primary key references orders(id),
    restaurant_id uuid not null references restaurants(id),
    stars         smallint not null check (stars between 1 and 5),
    created_at    timestamptz not null default now()
);
create index ix_ratings_restaurant on order_ratings (restaurant_id);

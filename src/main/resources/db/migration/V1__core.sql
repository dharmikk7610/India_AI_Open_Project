create table users (
    id            uuid primary key,
    email         varchar(255) not null,
    password_hash varchar(100) not null,
    role          varchar(20)  not null check (role in ('CUSTOMER','RESTAURANT','RIDER','ADMIN')),
    created_at    timestamptz  not null default now()
);
create unique index ux_users_email on users (lower(email));

create table customers (
    id         uuid primary key,
    user_id    uuid not null unique references users(id),
    name       varchar(120) not null,
    created_at timestamptz not null default now()
);

create table restaurants (
    id               uuid primary key,
    user_id          uuid not null unique references users(id),
    name             varchar(120) not null,
    lat              double precision not null check (lat between -90 and 90),
    lng              double precision not null check (lng between -180 and 180),
    avg_prep_minutes integer not null default 15 check (avg_prep_minutes between 0 and 240),
    created_at       timestamptz not null default now()
);

create table riders (
    id                  uuid primary key,
    user_id             uuid not null unique references users(id),
    name                varchar(120) not null,
    capacity            integer not null check (capacity between 1 and 10),
    active_load         integer not null default 0,
    availability_status varchar(20) not null default 'OFFLINE'
                        check (availability_status in ('ONLINE','OFFLINE','ON_BREAK')),
    last_seen_at        timestamptz,
    created_at          timestamptz not null default now(),
    -- Final guard: no code path can push a rider past capacity.
    constraint ck_rider_load check (active_load >= 0 and active_load <= capacity)
);

create table orders (
    id               uuid primary key,
    customer_id      uuid not null references customers(id),
    restaurant_id    uuid not null references restaurants(id),
    status           varchar(20) not null
                     check (status in ('PLACED','ACCEPTED','READY','PICKED_UP','DELIVERED','CANCELLED')),
    total            numeric(12,2) not null check (total > 0),
    delivery_lat     double precision not null check (delivery_lat between -90 and 90),
    delivery_lng     double precision not null check (delivery_lng between -180 and 180),
    idempotency_key  varchar(200),
    request_hash     char(64),
    dispatch_status  varchar(20) not null default 'NONE'
                     check (dispatch_status in ('NONE','SEARCHING','ASSIGNED','FAILED')),
    dispatch_misses  integer not null default 0,
    next_dispatch_at timestamptz,
    ready_at         timestamptz,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),
    version          bigint not null default 0,
    constraint ux_orders_idempotency unique (customer_id, idempotency_key)
);
create index ix_orders_customer on orders (customer_id, created_at desc);
create index ix_orders_restaurant on orders (restaurant_id, status, created_at desc);
create index ix_orders_searching on orders (ready_at) where status = 'READY' and dispatch_status = 'SEARCHING';

create table order_items (
    id         uuid primary key,
    order_id   uuid not null references orders(id),
    name       varchar(200) not null,
    quantity   integer not null check (quantity > 0),
    unit_price numeric(12,2) not null check (unit_price >= 0)
);
create index ix_order_items_order on order_items (order_id);

create table order_status_history (
    id            bigint generated always as identity primary key,
    order_id      uuid not null references orders(id),
    from_status   varchar(20),
    to_status     varchar(20) not null,
    actor_role    varchar(20) not null,
    actor_user_id uuid references users(id),
    reason        varchar(500),
    created_at    timestamptz not null default now()
);
create index ix_history_order on order_status_history (order_id, id);

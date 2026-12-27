create table rider_offers (
    id           uuid primary key,
    order_id     uuid not null references orders(id),
    rider_id     uuid not null references riders(id),
    status       varchar(20) not null
                 check (status in ('PENDING','ACCEPTED','REJECTED','EXPIRED','CANCELLED')),
    distance_m   double precision,
    expires_at   timestamptz not null,
    created_at   timestamptz not null,
    accepted_at  timestamptz,
    responded_at timestamptz,
    -- A rider is offered a given order at most once, so timeouts and rejections are never re-offered.
    constraint ux_offer_order_rider unique (order_id, rider_id)
);
create unique index ux_offer_one_pending_per_order on rider_offers (order_id) where status = 'PENDING';
create unique index ux_offer_one_accepted_per_order on rider_offers (order_id) where status = 'ACCEPTED';
create index ix_offer_rider_pending on rider_offers (rider_id, expires_at) where status = 'PENDING';

create table rider_assignments (
    id           uuid primary key,
    order_id     uuid not null references orders(id),
    rider_id     uuid not null references riders(id),
    offer_id     uuid not null unique references rider_offers(id),
    status       varchar(20) not null check (status in ('ACTIVE','COMPLETED','CANCELLED')),
    assigned_at  timestamptz not null,
    completed_at timestamptz
);
-- Final guard against double assignment: covers delivered orders as well as active ones.
create unique index ux_assignment_one_per_order on rider_assignments (order_id) where status <> 'CANCELLED';
create index ix_assignment_rider on rider_assignments (rider_id, status);

create table dispatch_attempts (
    id         bigint generated always as identity primary key,
    order_id   uuid not null references orders(id),
    rider_id   uuid references riders(id),
    radius_m   integer not null,
    candidates integer not null,
    outcome    varchar(30) not null check (outcome in ('OFFERED','NO_RIDER','EXHAUSTED')),
    created_at timestamptz not null
);
create index ix_attempt_order on dispatch_attempts (order_id, id);

create table outbox_events (
    id           uuid primary key,
    routing_key  varchar(100) not null,
    aggregate_id uuid not null,
    payload      text not null,
    -- Future values give durable delays: offer timeouts and retry backoff survive a restart.
    available_at timestamptz not null,
    created_at   timestamptz not null default now(),
    published_at timestamptz
);
create index ix_outbox_due on outbox_events (available_at) where published_at is null;
create index ix_outbox_pending_aggregate on outbox_events (aggregate_id) where published_at is null;
create index ix_outbox_published on outbox_events (published_at) where published_at is not null;

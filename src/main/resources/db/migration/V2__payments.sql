create table payments (
    id                 uuid primary key,
    order_id           uuid not null unique references orders(id),
    amount             numeric(12,2) not null check (amount > 0),
    status             varchar(20) not null
                       check (status in ('PENDING','SUCCEEDED','FAILED','REFUND_PENDING')),
    provider_reference varchar(200),
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now()
);

create table webhook_events (
    id                uuid primary key,
    provider_event_id varchar(200) not null unique,
    event_type        varchar(100) not null,
    order_id          uuid,
    processing_status varchar(20) not null
                      check (processing_status in ('RECEIVED','PROCESSED','REJECTED','IGNORED')),
    detail            varchar(500),
    received_at       timestamptz not null default now(),
    processed_at      timestamptz
);

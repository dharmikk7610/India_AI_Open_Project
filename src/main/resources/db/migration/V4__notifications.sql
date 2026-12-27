create table notifications (
    id              uuid primary key,  -- the outbox event id, so redelivery cannot duplicate a row
    recipient_role  varchar(20) not null,
    recipient_id    uuid not null,
    order_id        uuid references orders(id),
    message         varchar(500) not null,
    created_at      timestamptz not null default now()
);
create index ix_notifications_recipient on notifications (recipient_id, created_at desc);

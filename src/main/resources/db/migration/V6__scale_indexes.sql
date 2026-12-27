-- Without these, rider lists, rider dashboards and dispatch metrics read whole tables, which takes seconds after a few
-- days at 50,000 orders a day.
create index ix_offer_rider on rider_offers (rider_id, status);
create index ix_offer_created on rider_offers (created_at);
create index ix_orders_ready on orders (ready_at) where ready_at is not null;

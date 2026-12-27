-- Read-only checks after a dispatch run. PowerShell, from the project folder:
--   Get-Content evaluator/demo/verify.sql | docker exec -i tomato-postgres-1 psql -U tomato -d tomato -v since="'10 minutes'"
-- "since" limits checks 1 to 6 to orders created within that time.
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;

\echo '1. Orders by final state'
select status, dispatch_status, count(*) from orders
where created_at > now() - interval :since group by 1, 2 order by 3 desc;

\echo '2. Assignments and distinct orders (cancelled ones excluded): both numbers must be equal'
select count(*) as assignments, count(distinct a.order_id) as distinct_orders
from rider_assignments a join orders o on o.id = a.order_id
where o.created_at > now() - interval :since and a.status <> 'CANCELLED';

\echo '3. Orders assigned twice: must be 0'
select count(*) as double_assigned from (
  select a.order_id from rider_assignments a join orders o on o.id = a.order_id
  where o.created_at > now() - interval :since and a.status <> 'CANCELLED'
  group by a.order_id having count(*) > 1) x;

\echo '4. Offers accepted after their deadline: must be 0'
select count(*) as late_accepts from rider_offers f join orders o on o.id = f.order_id
where o.created_at > now() - interval :since and f.accepted_at > f.expires_at;

\echo '5. Offers by result'
select f.status, count(*) from rider_offers f join orders o on o.id = f.order_id
where o.created_at > now() - interval :since group by 1 order by 1;

\echo '6. Most orders one rider carried at the same moment'
with e as (
  select a.rider_id, a.assigned_at as at, 1 as d from rider_assignments a join orders o on o.id = a.order_id
  where o.created_at > now() - interval :since
  union all
  select a.rider_id, a.completed_at, -1 from rider_assignments a join orders o on o.id = a.order_id
  where o.created_at > now() - interval :since and a.completed_at is not null
), s as (select sum(d) over (partition by rider_id order by at, d desc rows unbounded preceding) as n from e)
select max(n) as peak_orders_per_rider from s;

\echo '7. Whole database: riders over capacity, and riders whose load differs from their active orders. Both must be 0'
select count(*) filter (where r.active_load > r.capacity) as over_capacity,
       count(*) filter (where r.active_load <> (select count(*) from rider_assignments a
         where a.rider_id = r.id and a.status = 'ACTIVE')) as wrong_load
from riders r;

\echo '8. The database rules behind this'
select indexname as rule, indexdef as definition from pg_indexes
where indexname in ('ux_assignment_one_per_order', 'ux_offer_one_accepted_per_order', 'ux_offer_one_pending_per_order')
union all select conname, pg_get_constraintdef(oid) from pg_constraint where conname in ('ck_rider_load', 'ux_offer_order_rider');
rollback;

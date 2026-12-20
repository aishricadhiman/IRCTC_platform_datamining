-- Analysis queries over the relational schema (run after loading an export).
--   psql -d irctc -f 06-er-diagram-and-database/schema/queries.sql
SET search_path TO irctc;
\pset footer off

\echo '1. How one run of a class is shared between quota buckets (the busiest 3A run)'
WITH busiest AS (
  SELECT train_number, run_date FROM bookings WHERE class_code = '3A'
  GROUP BY 1, 2 ORDER BY count(*) DESC LIMIT 1
)
SELECT sp.train_number, sp.run_date, sp.quota_bucket, wt.wl_code, sp.total_berths, sp.rac_seats, sp.wl_limit,
       count(ba.berth_id) AS berths_held
FROM seat_pools sp
JOIN busiest USING (train_number, run_date)
JOIN waitlist_types wt ON wt.kind = sp.wl_kind
LEFT JOIN berth_allocations ba USING (train_number, run_date, class_code, quota_bucket)
WHERE sp.class_code = '3A'
GROUP BY 1, 2, 3, 4, 5, 6, 7
ORDER BY sp.total_berths DESC;

\echo '2. Passengers currently waiting, by waiting-list type'
SELECT wt.wl_code, count(*) AS passengers, round(avg(bp.current_position), 1) AS avg_position
FROM booking_passengers bp
JOIN bookings b ON b.id = bp.booking_id
JOIN waitlist_types wt ON wt.kind = (CASE WHEN b.quota_bucket LIKE 'RL-%' THEN 'RL' ELSE b.quota_bucket END)
WHERE bp.current_status = 'WL' AND NOT bp.cancelled
GROUP BY wt.wl_code ORDER BY passengers DESC;

\echo '3. Real outcomes recorded at chart preparation (forecasting model feedback)'
SELECT wl_kind, count(*) AS tickets, sum(confirmed::int) AS confirmed,
       round(100.0 * avg(confirmed::int), 1) AS confirmed_pct
FROM forecast_observations GROUP BY wl_kind ORDER BY tickets DESC;

\echo '4. Revenue and occupancy by class'
SELECT b.class_code, tc.label, count(DISTINCT b.id) AS bookings,
       sum(p.amount) FILTER (WHERE p.status = 'SUCCESS') AS collected,
       sum(p.refund_amount) AS refunds
FROM bookings b
JOIN travel_classes tc ON tc.code = b.class_code
LEFT JOIN payments p ON p.id = b.current_payment_id
GROUP BY b.class_code, tc.label, tc.display_order ORDER BY tc.display_order;

\echo '5. Refunds owed and not yet settled'
SELECT p.reference, b.pnr, p.method, p.amount, p.refund_amount, p.created_at::date AS paid_on
FROM payments p JOIN bookings b ON b.id = p.booking_id
WHERE p.refund_status = 'PENDING' ORDER BY p.refund_amount DESC LIMIT 10;

\echo '6. Most travelled routes'
SELECT b.from_station || ' → ' || b.to_station AS route, count(*) AS bookings,
       count(*) FILTER (WHERE b.quota_bucket <> b.quota_code) AS from_intermediate_quota
FROM bookings b WHERE b.status IN ('BOOKED', 'PARTIALLY_CANCELLED')
GROUP BY 1 ORDER BY 2 DESC LIMIT 8;

\echo '7. Remote-location stations chosen by the quota rules'
SELECT t.number, t.name, s.station_code, st.name AS station
FROM train_stops s JOIN trains t ON t.number = s.train_number JOIN stations st ON st.code = s.station_code
WHERE s.is_remote_location AND NOT t.is_generated ORDER BY t.number LIMIT 10;

\echo '8. Integrity checks (each should return 0)'
SELECT 'booked without a successful payment' AS check, count(*) FROM bookings b
  WHERE b.status IN ('BOOKED', 'PARTIALLY_CANCELLED', 'CANCELLED')
    AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id AND p.status IN ('SUCCESS', 'REFUNDED'))
UNION ALL
SELECT 'confirmed passenger without a berth', count(*) FROM booking_passengers bp
  WHERE bp.current_status = 'CNF' AND NOT EXISTS (
    SELECT 1 FROM berth_allocations ba WHERE ba.booking_id = bp.booking_id AND ba.passenger_no = bp.passenger_no)
UNION ALL
SELECT 'berth held by a cancelled passenger', count(*) FROM berth_allocations ba
  JOIN booking_passengers bp USING (booking_id, passenger_no) WHERE bp.cancelled
UNION ALL
SELECT 'refund larger than the fare paid', count(*) FROM payments WHERE refund_amount > amount;

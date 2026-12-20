-- IRCTC reservation system — relational schema (PostgreSQL 14+)
--
-- The running system stores the same data as JSON collections
-- (06-er-diagram-and-database/src/db.js); this is the normalised relational
-- design of that data, with the ER analysis in ../README.md.
-- `npm run db:export-sql` converts a JSON database into INSERTs for this schema.
--
-- Every table names the service that owns it. In the monolith they share one
-- database; in the microservices each owner has its own database and the
-- foreign keys that cross a service boundary (marked "cross-service") become
-- plain id columns checked by the application.
--
--   psql -d irctc -f postgres-schema.sql

DROP SCHEMA IF EXISTS irctc CASCADE;
CREATE SCHEMA irctc;
SET search_path TO irctc;

-- =========================================================================
-- Reference data (reservation service, read-only at run time)
-- =========================================================================

CREATE TABLE stations (
  code        varchar(5)   PRIMARY KEY,
  name        varchar(60)  NOT NULL,
  city        varchar(40)  NOT NULL,
  state       varchar(40)  NOT NULL,
  latitude    numeric(8,5) NOT NULL,
  longitude   numeric(8,5) NOT NULL
);

CREATE TABLE travel_classes (
  code             varchar(2)  PRIMARY KEY,           -- 1A EC 2A 3A 3E CC SL 2S
  label            varchar(40) NOT NULL,
  is_ac            boolean     NOT NULL,
  is_sleeper       boolean     NOT NULL,
  has_rac          boolean     NOT NULL,
  coach_prefix     varchar(2)  NOT NULL,
  coaches          smallint    NOT NULL CHECK (coaches > 0),
  berths_per_coach smallint    NOT NULL CHECK (berths_per_coach > 0),
  display_order    smallint    NOT NULL UNIQUE
);

CREATE TABLE quotas (
  code            varchar(2)  PRIMARY KEY,            -- GN LD SS HP TQ PT
  label           varchar(40) NOT NULL,
  max_passengers  smallint    NOT NULL CHECK (max_passengers BETWEEN 1 AND 6)
);

-- The pools a quota is sold from. GN is split by journey into GN, RL-<station>, PQ, RS.
CREATE TABLE waitlist_types (
  kind        varchar(2)  PRIMARY KEY,                -- GN RL PQ RS TQ PT LD SS HP
  wl_code     varchar(4)  NOT NULL,                   -- GNWL RLWL PQWL RSWL TQWL PTWL WL
  label       varchar(60) NOT NULL,
  quota_code  varchar(2)  NOT NULL REFERENCES quotas (code)
);

CREATE TABLE train_types (
  code          varchar(16)  PRIMARY KEY,             -- RAJDHANI, SHATABDI, ...
  label         varchar(40)  NOT NULL,
  speed_kmph    smallint     NOT NULL,
  fare_factor   numeric(4,2) NOT NULL,
  is_superfast  boolean      NOT NULL,
  has_catering  boolean      NOT NULL
);

CREATE TABLE trains (
  number        char(5)     PRIMARY KEY,
  name          varchar(60) NOT NULL,
  type_code     varchar(16) NOT NULL REFERENCES train_types (code),
  runs_on       boolean[]   NOT NULL CHECK (array_length(runs_on, 1) = 7),   -- Sun..Sat
  status        varchar(10) NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING', 'CANCELLED', 'DIVERTED')),
  remarks       varchar(200),
  has_pantry    boolean     NOT NULL,
  is_generated  boolean     NOT NULL DEFAULT false
);

CREATE TABLE train_classes (
  train_number  char(5)    NOT NULL REFERENCES trains (number) ON DELETE CASCADE,
  class_code    varchar(2) NOT NULL REFERENCES travel_classes (code),
  PRIMARY KEY (train_number, class_code)
);

-- The timetable. A stop with the longest halts on a route is a remote location
-- with its own share of general-quota berths.
CREATE TABLE train_stops (
  train_number        char(5)    NOT NULL REFERENCES trains (number) ON DELETE CASCADE,
  seq                 smallint   NOT NULL CHECK (seq > 0),
  station_code        varchar(5) NOT NULL REFERENCES stations (code),
  arrival             time,
  departure           time,
  arrival_day         smallint,
  departure_day       smallint,
  distance_km         integer    NOT NULL CHECK (distance_km >= 0),
  is_remote_location  boolean    NOT NULL DEFAULT false,
  PRIMARY KEY (train_number, seq),
  UNIQUE (train_number, station_code),
  CHECK (arrival IS NOT NULL OR departure IS NOT NULL)
);

-- =========================================================================
-- Accounts (user service)
-- =========================================================================

CREATE TABLE users (
  id             uuid         PRIMARY KEY,
  username       varchar(30)  NOT NULL UNIQUE,
  password_hash  char(60)     NOT NULL,                -- bcrypt
  role           varchar(10)  NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'staff', 'admin')),
  status         varchar(10)  NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED')),
  full_name      varchar(60)  NOT NULL,
  email          varchar(120) NOT NULL UNIQUE,
  mobile         char(10)     NOT NULL UNIQUE CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  gender         char(1)      CHECK (gender IN ('M', 'F', 'T')),
  dob            date,
  occupation     varchar(40),
  nationality    varchar(40)  DEFAULT 'India',
  address_line1  varchar(120),
  address_city   varchar(40),
  address_state  varchar(40),
  address_pin    char(6),
  staff_note     varchar(200),
  created_at     timestamptz  NOT NULL,
  last_login_at  timestamptz
);

CREATE TABLE master_passengers (
  id               uuid        PRIMARY KEY,
  user_id          uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name             varchar(16) NOT NULL,
  age              smallint    NOT NULL CHECK (age BETWEEN 0 AND 125),
  gender           char(1)     NOT NULL CHECK (gender IN ('M', 'F', 'T')),
  berth_preference varchar(2),
  food_choice      varchar(10),
  nationality      varchar(40) DEFAULT 'India',
  created_at       timestamptz NOT NULL
);

-- =========================================================================
-- Inventory and bookings (reservation service)
-- =========================================================================

-- One departure of a train from its origin. Chart preparation is per run.
CREATE TABLE train_runs (
  train_number       char(5)     NOT NULL REFERENCES trains (number),
  run_date           date        NOT NULL,
  chart_prepared_at  timestamptz,
  chart_prepared_by  varchar(30),                      -- staff username (cross-service)
  PRIMARY KEY (train_number, run_date)
);

-- A pool of berths: one run, one class, one quota bucket (GN, RL-KOTA, PQ, RS, TQ, ...).
CREATE TABLE seat_pools (
  train_number   char(5)     NOT NULL,
  run_date       date        NOT NULL,
  class_code     varchar(2)  NOT NULL,
  quota_bucket   varchar(12) NOT NULL,
  wl_kind        varchar(2)  NOT NULL REFERENCES waitlist_types (kind),
  total_berths   smallint    NOT NULL CHECK (total_berths >= 0),
  rac_seats      smallint    NOT NULL CHECK (rac_seats >= 0),
  wl_limit       smallint    NOT NULL CHECK (wl_limit >= 0),
  is_overridden  boolean     NOT NULL DEFAULT false,  -- staff changed the limits
  PRIMARY KEY (train_number, run_date, class_code, quota_bucket),
  FOREIGN KEY (train_number, run_date) REFERENCES train_runs (train_number, run_date),
  -- Not train_classes: staff may withdraw a class from a train after tickets were sold in it.
  FOREIGN KEY (class_code) REFERENCES travel_classes (code)
);

CREATE TABLE bookings (
  id                       uuid          PRIMARY KEY,
  pnr                      char(10)      UNIQUE,                 -- issued when berths are allotted
  user_id                  uuid          NOT NULL,               -- → users (cross-service)
  status                   varchar(20)   NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'PAYMENT_FAILED', 'BOOKED', 'PARTIALLY_CANCELLED', 'CANCELLED', 'FAILED', 'EXPIRED')),
  transaction_id           char(12)      NOT NULL UNIQUE,
  train_number             char(5)       NOT NULL,
  run_date                 date          NOT NULL,
  class_code               varchar(2)    NOT NULL,
  quota_code               varchar(2)    NOT NULL REFERENCES quotas (code),
  quota_bucket             varchar(12)   NOT NULL,
  from_station             varchar(5)    NOT NULL REFERENCES stations (code),
  to_station               varchar(5)    NOT NULL REFERENCES stations (code),
  boarding_station         varchar(5)    NOT NULL REFERENCES stations (code),
  departure_at             timestamptz   NOT NULL,
  arrival_at               timestamptz   NOT NULL,
  distance_km              integer       NOT NULL,
  contact_mobile           char(10)      NOT NULL,
  contact_email            varchar(120)  NOT NULL,
  pref_auto_upgrade        boolean       NOT NULL DEFAULT true,
  pref_confirm_berths_only boolean       NOT NULL DEFAULT false,
  pref_lower_berth_only    boolean       NOT NULL DEFAULT false,
  travel_insurance         boolean       NOT NULL DEFAULT false,
  payment_method           varchar(10)   NOT NULL,
  -- Fare as charged: a snapshot, deliberately not recomputed from today's rates.
  fare_base                numeric(10,2) NOT NULL,
  fare_reservation         numeric(10,2) NOT NULL,
  fare_superfast           numeric(10,2) NOT NULL,
  fare_tatkal              numeric(10,2) NOT NULL,
  fare_catering            numeric(10,2) NOT NULL,
  fare_gst                 numeric(10,2) NOT NULL,
  ticket_fare              numeric(10,2) NOT NULL,
  convenience_fee          numeric(10,2) NOT NULL,
  insurance_premium        numeric(10,2) NOT NULL,
  total_amount             numeric(10,2) NOT NULL CHECK (total_amount >= 0),
  refund_total             numeric(10,2) NOT NULL DEFAULT 0,
  availability_at_booking  varchar(20),
  current_payment_id       uuid,                                 -- → payments (cross-service)
  failure_reason           varchar(240),
  created_at               timestamptz   NOT NULL,
  expires_at               timestamptz   NOT NULL,
  booked_at                timestamptz,
  FOREIGN KEY (train_number, run_date, class_code, quota_bucket) REFERENCES seat_pools (train_number, run_date, class_code, quota_bucket),
  CHECK (pnr IS NOT NULL OR status IN ('PENDING_PAYMENT', 'PAYMENT_FAILED', 'FAILED', 'EXPIRED'))
);

-- Weak entity: a passenger exists only on its booking, numbered 1..6.
CREATE TABLE booking_passengers (
  booking_id          uuid          NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  passenger_no        smallint      NOT NULL CHECK (passenger_no BETWEEN 1 AND 6),
  name                varchar(16)   NOT NULL,
  age                 smallint      NOT NULL CHECK (age BETWEEN 5 AND 125),
  gender              char(1)       NOT NULL CHECK (gender IN ('M', 'F', 'T')),
  nationality         varchar(40),
  berth_preference    varchar(2),
  food_choice         varchar(10),
  fare_total          numeric(10,2) NOT NULL,
  -- Status when booked and status now: CNF (coach/berth), RAC (position), WL (position), CAN.
  booking_status      varchar(3)    CHECK (booking_status IN ('CNF', 'RAC', 'WL')),
  booking_coach       varchar(4),
  booking_berth       smallint,
  booking_berth_type  varchar(2),
  booking_position    smallint,
  current_status      varchar(3)    CHECK (current_status IN ('CNF', 'RAC', 'WL', 'CAN')),
  current_coach       varchar(4),
  current_berth       smallint,
  current_berth_type  varchar(2),
  current_position    smallint,
  cancelled           boolean       NOT NULL DEFAULT false,
  dropped_at_chart    boolean       NOT NULL DEFAULT false,
  refund_amount       numeric(10,2) NOT NULL DEFAULT 0,
  cancelled_at        timestamptz,
  PRIMARY KEY (booking_id, passenger_no),
  CHECK ((booking_status = 'CNF') = (booking_coach IS NOT NULL))
);

CREATE TABLE booking_infants (
  booking_id  uuid        NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  infant_no   smallint    NOT NULL CHECK (infant_no BETWEEN 1 AND 2),
  name        varchar(16) NOT NULL,
  age         smallint    NOT NULL CHECK (age BETWEEN 0 AND 4),
  gender      char(1)     NOT NULL CHECK (gender IN ('M', 'F', 'T')),
  PRIMARY KEY (booking_id, infant_no)
);

CREATE TABLE cancellations (
  id             varchar(12)   PRIMARY KEY,                     -- CAN… (passenger) or CHW… (dropped at chart)
  booking_id     uuid          NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  charges        numeric(10,2) NOT NULL CHECK (charges >= 0),
  refund_amount  numeric(10,2) NOT NULL CHECK (refund_amount >= 0),
  cancelled_at   timestamptz   NOT NULL,
  refund_status  varchar(30)   NOT NULL,
  refund_mode    varchar(120)  NOT NULL
);

-- Which passengers one cancellation covered (M:N between cancellations and passengers).
CREATE TABLE cancellation_passengers (
  cancellation_id  varchar(12) NOT NULL REFERENCES cancellations (id) ON DELETE CASCADE,
  booking_id       uuid        NOT NULL,
  passenger_no     smallint    NOT NULL,
  PRIMARY KEY (cancellation_id, passenger_no),
  FOREIGN KEY (booking_id, passenger_no) REFERENCES booking_passengers (booking_id, passenger_no) ON DELETE CASCADE
);

-- Who holds each berth of a pool (a real passenger, or seats sold elsewhere in the simulation).
CREATE TABLE berth_allocations (
  train_number   char(5)     NOT NULL,
  run_date       date        NOT NULL,
  class_code     varchar(2)  NOT NULL,
  quota_bucket   varchar(12) NOT NULL,
  berth_id       varchar(8)  NOT NULL,                           -- e.g. B3-49
  booking_id     uuid,
  passenger_no   smallint,
  is_simulated   boolean     NOT NULL DEFAULT false,
  PRIMARY KEY (train_number, run_date, class_code, berth_id),    -- a berth is held once per run and class
  FOREIGN KEY (train_number, run_date, class_code, quota_bucket) REFERENCES seat_pools (train_number, run_date, class_code, quota_bucket) ON DELETE CASCADE,
  FOREIGN KEY (booking_id, passenger_no) REFERENCES booking_passengers (booking_id, passenger_no) ON DELETE SET NULL,
  CHECK (is_simulated OR booking_id IS NOT NULL)
);

-- The RAC and waiting-list queues of a pool, in order.
CREATE TABLE pool_queue_entries (
  train_number   char(5)     NOT NULL,
  run_date       date        NOT NULL,
  class_code     varchar(2)  NOT NULL,
  quota_bucket   varchar(12) NOT NULL,
  queue          varchar(3)  NOT NULL CHECK (queue IN ('RAC', 'WL')),
  position       smallint    NOT NULL CHECK (position > 0),
  booking_id     uuid,
  passenger_no   smallint,
  is_simulated   boolean     NOT NULL DEFAULT false,
  PRIMARY KEY (train_number, run_date, class_code, quota_bucket, queue, position),
  FOREIGN KEY (train_number, run_date, class_code, quota_bucket) REFERENCES seat_pools (train_number, run_date, class_code, quota_bucket) ON DELETE CASCADE,
  FOREIGN KEY (booking_id, passenger_no) REFERENCES booking_passengers (booking_id, passenger_no) ON DELETE CASCADE,
  CHECK (is_simulated OR booking_id IS NOT NULL)
);

-- =========================================================================
-- Payments (payment service)
-- =========================================================================

CREATE TABLE payments (
  id                  uuid          PRIMARY KEY,
  booking_id          uuid          NOT NULL,                    -- → bookings (cross-service)
  user_id             uuid          NOT NULL,                    -- → users (cross-service)
  reference           char(14)      NOT NULL UNIQUE,             -- IPAY + 10 digits
  gateway             varchar(12)   NOT NULL DEFAULT 'mock',
  gateway_order_id    varchar(40),
  gateway_payment_id  varchar(40),
  method              varchar(10)   NOT NULL CHECK (method IN ('UPI', 'CARD', 'NETBANKING', 'WALLET')),
  amount              numeric(10,2) NOT NULL CHECK (amount >= 0),
  status              varchar(10)   NOT NULL CHECK (status IN ('INITIATED', 'SUCCESS', 'FAILED', 'REFUNDED', 'ABANDONED')),
  message             varchar(240),
  refund_amount       numeric(10,2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  refund_status       varchar(10)   CHECK (refund_status IN ('PENDING', 'SETTLED')),
  refund_note         varchar(200),
  created_at          timestamptz   NOT NULL,
  completed_at        timestamptz,
  refunded_at         timestamptz,
  CHECK (refund_amount <= amount)
);

-- =========================================================================
-- Staff console (console service)
-- =========================================================================

CREATE TABLE announcements (
  id          varchar(40)  PRIMARY KEY,
  severity    varchar(10)  NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  message     varchar(280) NOT NULL,
  message_hi  varchar(280),
  link        varchar(120),
  is_active   boolean      NOT NULL DEFAULT true,
  starts_at   timestamptz  NOT NULL,
  ends_at     timestamptz,
  created_by  varchar(30)  NOT NULL,                             -- staff username (cross-service)
  created_at  timestamptz  NOT NULL,
  updated_at  timestamptz  NOT NULL,
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE TABLE audit_log (
  id              varchar(40)  PRIMARY KEY,
  at              timestamptz  NOT NULL,
  actor_id        uuid         NOT NULL,                         -- → users (cross-service)
  actor_username  varchar(30)  NOT NULL,                         -- kept as written: the log must not change if a user is renamed
  actor_role      varchar(10)  NOT NULL,
  action          varchar(30)  NOT NULL,
  target          varchar(80)  NOT NULL,                         -- e.g. booking:<id>, train:12951
  summary         varchar(300) NOT NULL,
  meta            jsonb        NOT NULL DEFAULT '{}'
);

-- =========================================================================
-- Forecasting (forecast service)
-- =========================================================================

CREATE TABLE forecast_models (
  version        varchar(24)  PRIMARY KEY,
  trained_at     timestamptz  NOT NULL,
  algorithm      varchar(120) NOT NULL,
  feature_names  text[]       NOT NULL,
  parameters     jsonb        NOT NULL,                          -- weights, bias, means, stds, thresholds
  metrics        jsonb        NOT NULL,
  is_current     boolean      NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX forecast_models_one_current ON forecast_models (is_current) WHERE is_current;

-- Real outcome of a ticket that was waitlisted when booked, recorded at chart time.
CREATE TABLE forecast_observations (
  id                     uuid        PRIMARY KEY,
  train_number           char(5)     NOT NULL,
  run_date               date        NOT NULL,
  class_code             varchar(2)  NOT NULL REFERENCES travel_classes (code),
  quota_code             varchar(2)  NOT NULL REFERENCES quotas (code),
  wl_kind                varchar(2)  NOT NULL REFERENCES waitlist_types (kind),
  position_at_booking    smallint    NOT NULL CHECK (position_at_booking > 0),
  days_ahead_at_booking  smallint    NOT NULL CHECK (days_ahead_at_booking >= 0),
  pool_size              smallint    NOT NULL,
  confirmed              boolean     NOT NULL,
  recorded_at            timestamptz NOT NULL
);

-- =========================================================================
-- Indexes for the queries the application runs
-- =========================================================================

CREATE INDEX bookings_by_user        ON bookings (user_id, created_at DESC);          -- My bookings
CREATE INDEX bookings_by_run         ON bookings (train_number, run_date);            -- chart preparation, occupancy
CREATE INDEX bookings_by_status      ON bookings (status) WHERE status IN ('PENDING_PAYMENT', 'PAYMENT_FAILED');  -- hold expiry
CREATE INDEX passengers_waitlisted   ON booking_passengers (current_status) WHERE current_status IN ('RAC', 'WL');
CREATE INDEX payments_by_booking     ON payments (booking_id);
CREATE INDEX payments_refunds_due    ON payments (refund_status) WHERE refund_status = 'PENDING';
CREATE INDEX payments_by_created     ON payments (created_at);
CREATE INDEX audit_by_time           ON audit_log (at DESC);
CREATE INDEX audit_by_actor          ON audit_log (actor_username, at DESC);
CREATE INDEX observations_by_kind    ON forecast_observations (wl_kind, class_code);
CREATE INDEX stops_by_station        ON train_stops (station_code);                    -- train search by station

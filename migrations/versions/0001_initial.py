"""Initial schema: tenants, bookings, event outbox, billing, with row-level security.

Requires two login roles created by infrastructure *before* this runs
(db/init.sql locally, Terraform in AWS): salon_app and salon_system.
"""
from alembic import op

revision = "0001"
down_revision = None

SCHEMA = """
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE FUNCTION app_tenant() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE TABLE tenants (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  plan text NOT NULL CHECK (plan IN ('basic','standard','premium')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  trial_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','staff','customer','admin')),
  name text NOT NULL,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'admin') = (tenant_id IS NULL))
);
CREATE UNIQUE INDEX users_tenant_email ON users (tenant_id, email) WHERE tenant_id IS NOT NULL;
CREATE UNIQUE INDEX users_admin_email ON users (email) WHERE tenant_id IS NULL;

CREATE TABLE branches (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  UNIQUE (tenant_id, id)
);

CREATE TABLE services (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  duration_min int NOT NULL CHECK (duration_min > 0),
  price_pkr int NOT NULL CHECK (price_pkr >= 0),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, id)
);

CREATE TABLE staff (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id uuid,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (tenant_id, id),
  -- composite FKs: a row can only point at a row of the SAME tenant
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches (tenant_id, id)
);

CREATE TABLE staff_hours (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),  -- Monday = 0
  start_time time NOT NULL,
  end_time time NOT NULL,
  CHECK (end_time > start_time),
  FOREIGN KEY (tenant_id, staff_id) REFERENCES staff (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX staff_hours_lookup ON staff_hours (tenant_id, staff_id, weekday);

CREATE TABLE bookings (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL,
  service_id uuid NOT NULL,
  customer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed','checked_in','completed','cancelled','no_show')),
  price_pkr int NOT NULL,
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  FOREIGN KEY (tenant_id, staff_id) REFERENCES staff (tenant_id, id),
  FOREIGN KEY (tenant_id, service_id) REFERENCES services (tenant_id, id),
  -- The real double-booking guard: no two live bookings for one staff member may overlap.
  -- Adjacent bookings (one ends when the next starts) are allowed: tstzrange is [start, end).
  CONSTRAINT no_double_booking EXCLUDE USING gist
    (staff_id WITH =, tstzrange(start_at, end_at) WITH &&)
    WHERE (status IN ('confirmed','checked_in','completed'))
);
CREATE INDEX bookings_lookup ON bookings (tenant_id, staff_id, start_at);
CREATE INDEX bookings_reminders ON bookings (start_at) WHERE status = 'confirmed' AND reminder_sent_at IS NULL;

CREATE TABLE events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE event_deliveries (
  id bigserial PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  consumer text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','dead')),
  attempts int NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, consumer)
);
CREATE INDEX event_deliveries_poll ON event_deliveries (consumer, available_at) WHERE status = 'pending';

CREATE TABLE notification_log (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id uuid,
  booking_id uuid,
  kind text NOT NULL,
  channel text NOT NULL,
  recipient text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX notification_dedupe ON notification_log (event_id, recipient) WHERE event_id IS NOT NULL;
CREATE INDEX notification_usage ON notification_log (tenant_id, created_at);

CREATE TABLE daily_stats (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  day date NOT NULL,
  bookings int NOT NULL DEFAULT 0,
  cancelled int NOT NULL DEFAULT 0,
  completed int NOT NULL DEFAULT 0,
  no_shows int NOT NULL DEFAULT 0,
  revenue_pkr bigint NOT NULL DEFAULT 0,
  booked_minutes int NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, day)
);

CREATE TABLE invoices (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period date NOT NULL,
  plan text NOT NULL,
  amount_pkr int NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  payment_ref text,
  UNIQUE (tenant_id, period)
);

-- Administrative audit trail. Survives tenant deletion, so no FK. System role only.
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  tenant_id uuid,
  actor_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
"""

TENANT_TABLES = ["users", "branches", "services", "staff", "staff_hours", "bookings",
                 "events", "event_deliveries", "notification_log", "daily_stats", "invoices"]

SECURITY = []
for t in TENANT_TABLES:
    SECURITY.append(f"""
ALTER TABLE {t} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {t} FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON {t} FOR ALL TO salon_app
  USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
CREATE POLICY system_all ON {t} FOR ALL TO salon_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON {t} TO salon_app, salon_system;
""")

SECURITY.append("""
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants FOR SELECT TO salon_app USING (id = app_tenant());
CREATE POLICY system_all ON tenants FOR ALL TO salon_system USING (true) WITH CHECK (true);
GRANT SELECT ON tenants TO salon_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON tenants TO salon_system;

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;
CREATE POLICY system_all ON audit_log FOR ALL TO salon_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON audit_log TO salon_system;

GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO salon_app, salon_system;
GRANT EXECUTE ON FUNCTION app_tenant() TO salon_app, salon_system;
""")


def upgrade() -> None:
    op.execute(SCHEMA)
    for stmt in SECURITY:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")

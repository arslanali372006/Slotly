-- Runs once when the local Postgres container is first created.
-- In AWS these roles are created by Terraform with passwords from Secrets Manager.
CREATE ROLE salon_app    LOGIN PASSWORD 'salon_app';     -- tenant-scoped services (RLS enforced)
CREATE ROLE salon_system LOGIN PASSWORD 'salon_system';  -- login, webhooks, workers, operator console
GRANT CONNECT ON DATABASE salon TO salon_app, salon_system;
GRANT USAGE ON SCHEMA public TO salon_app, salon_system;

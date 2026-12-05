BEGIN;

CREATE SCHEMA IF NOT EXISTS kiosk;

CREATE TABLE IF NOT EXISTS kiosk.station_login_events (
    login_id uuid PRIMARY KEY,
    station_port integer NOT NULL CHECK (station_port BETWEEN 4001 AND 4099),
    worker_id text NOT NULL,
    worker_role text NOT NULL,
    purpose text NOT NULL,
    auth_mode text NOT NULL CHECK (auth_mode = 'DEMO'),
    logged_in_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((purpose = 'LOGIN' AND worker_role = 'OPERATOR') OR
           (purpose = 'SUPERVISOR_OVERRIDE' AND worker_role = 'SUPERVISOR'))
);

COMMIT;

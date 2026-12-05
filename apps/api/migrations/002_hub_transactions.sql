CREATE TABLE IF NOT EXISTS kiosk.hub_transactions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    event_type text NOT NULL CHECK (event_type IN ('hub.sign_in', 'hub.sign_out', 'ai.summary')),
    outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'error')),
    factory_group varchar(10),
    jarvis_user_id integer,
    model varchar(100),
    plant_id varchar(30),
    duration_ms integer CHECK (duration_ms >= 0)
);

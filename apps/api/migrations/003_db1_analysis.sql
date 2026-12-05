CREATE TABLE IF NOT EXISTS kiosk.db1_analysis (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    model varchar(100) NOT NULL,
    summary varchar(2000) NOT NULL,
    metadata jsonb NOT NULL
);

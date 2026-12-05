BEGIN;

CREATE TABLE IF NOT EXISTS ai.db1_object_labels (
    object_key varchar(64) PRIMARY KEY REFERENCES ai.db1_catalog_classifications(object_key),
    database_name text NOT NULL,
    schema_name text NOT NULL,
    object_name text NOT NULL,
    object_kind text NOT NULL
);

CREATE TABLE IF NOT EXISTS ai.admin_changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    jarvis_user_id integer NOT NULL,
    resource text NOT NULL,
    record_key text NOT NULL,
    previous jsonb NOT NULL,
    updated jsonb NOT NULL
);

COMMIT;

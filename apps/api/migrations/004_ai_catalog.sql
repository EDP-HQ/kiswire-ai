BEGIN;

CREATE SCHEMA IF NOT EXISTS ai;

-- IDs shared with the SQL Server directory are retained as external references.
CREATE TABLE IF NOT EXISTS ai.agent_registry (
    id integer PRIMARY KEY,
    code varchar(50) NOT NULL UNIQUE,
    name varchar(100) NOT NULL,
    description varchar(1000),
    agent_type varchar(20) NOT NULL CHECK (agent_type IN ('orchestrator', 'department', 'specialist')),
    parent_agent_id integer REFERENCES ai.agent_registry(id) DEFERRABLE INITIALLY DEFERRED,
    is_active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    CHECK (parent_agent_id <> id)
);

CREATE TABLE IF NOT EXISTS ai.agent_assignments (
    id integer PRIMARY KEY,
    agent_id integer NOT NULL REFERENCES ai.agent_registry(id),
    factory_id integer NOT NULL,
    division_id integer NOT NULL,
    is_active boolean NOT NULL,
    assigned_at timestamptz NOT NULL,
    UNIQUE (agent_id, factory_id, division_id)
);

CREATE TABLE IF NOT EXISTS ai.db1_catalog_classifications (
    object_key varchar(64) PRIMARY KEY CHECK (length(object_key) = 64),
    draft_run_id uuid NOT NULL,
    draft jsonb,
    reviewed jsonb,
    version integer NOT NULL,
    updated_by integer NOT NULL,
    updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS ai.database_assignments (
    id integer PRIMARY KEY,
    source_key varchar(64) NOT NULL CHECK (length(source_key) = 64),
    database_name varchar(128) NOT NULL,
    factory_id integer NOT NULL,
    division_id integer NOT NULL,
    created_by integer NOT NULL,
    created_at timestamptz NOT NULL,
    UNIQUE (source_key, database_name, factory_id, division_id)
);

COMMIT;

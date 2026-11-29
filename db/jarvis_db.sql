/* =====================================================================
   JARVIS_DB - central control database (SQL Server)
   Holds: factories, divisions, roles, access, workflows, data-source
   registry, collection requests, audit.
   Login itself is NOT stored here: NestJS authenticates against
   KSB.dbo.TBLZUSER, then looks up the user in dbo.app_user below.
   ===================================================================== */
IF DB_ID('JARVIS_DB') IS NULL CREATE DATABASE JARVIS_DB;
GO
USE JARVIS_DB;
GO

/* ---------- 1. ORGANISATION ---------- */
CREATE TABLE dbo.factory (
    factory_id    INT IDENTITY PRIMARY KEY,
    factory_code  VARCHAR(10)  NOT NULL UNIQUE,   -- KSB, KCSB, KNAB, ...
    factory_name  NVARCHAR(100) NOT NULL,
    is_active     BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.division (
    division_id   INT IDENTITY PRIMARY KEY,
    division_code VARCHAR(20)  NOT NULL UNIQUE,   -- MAINT, FIN, IT, ...
    division_name NVARCHAR(100) NOT NULL,
    ui_port       INT NULL,                       -- 4001, 4002 ... 4020
    is_active     BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.factory_division (               -- which division exists in which factory
    factory_id  INT NOT NULL REFERENCES dbo.factory(factory_id),
    division_id INT NOT NULL REFERENCES dbo.division(division_id),
    PRIMARY KEY (factory_id, division_id)
);

/* ---------- 2. DATA SOURCE REGISTRY (5 factory SQL Servers etc.) ---------- */
CREATE TABLE dbo.data_source (
    data_source_id INT IDENTITY PRIMARY KEY,
    factory_id     INT NULL REFERENCES dbo.factory(factory_id),
    source_name    VARCHAR(50) NOT NULL UNIQUE,
    server_host    VARCHAR(200) NOT NULL,
    db_name        VARCHAR(128) NOT NULL,
    secret_ref     VARCHAR(200) NOT NULL,         -- vault/env key, never the password
    allow_write    BIT NOT NULL DEFAULT 0,
    is_active      BIT NOT NULL DEFAULT 1
);

/* ---------- 3. USERS, ROLES, ACCESS ---------- */
CREATE TABLE dbo.app_user (
    user_id        INT IDENTITY PRIMARY KEY,
    source_user_id VARCHAR(50) NOT NULL UNIQUE,   -- key in KSB.dbo.TBLZUSER
    display_name   NVARCHAR(100) NULL,
    factory_id     INT NOT NULL REFERENCES dbo.factory(factory_id),
    division_id    INT NOT NULL REFERENCES dbo.division(division_id),
    is_active      BIT NOT NULL DEFAULT 1,
    last_login_at  DATETIME2 NULL,
    created_at     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.role (
    role_id   INT IDENTITY PRIMARY KEY,
    role_code VARCHAR(30) NOT NULL UNIQUE,        -- IT_ADMIN, DIV_MANAGER, DIV_USER, VIEWER
    role_name NVARCHAR(100) NOT NULL
);

CREATE TABLE dbo.permission (
    permission_id INT IDENTITY PRIMARY KEY,
    perm_code     VARCHAR(60) NOT NULL UNIQUE     -- workflow.edit_own, workflow.edit_other, data.view_all, collection.write ...
);

CREATE TABLE dbo.role_permission (
    role_id       INT NOT NULL REFERENCES dbo.role(role_id),
    permission_id INT NOT NULL REFERENCES dbo.permission(permission_id),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE dbo.user_role (
    user_id     INT NOT NULL REFERENCES dbo.app_user(user_id),
    role_id     INT NOT NULL REFERENCES dbo.role(role_id),
    division_id INT NULL REFERENCES dbo.division(division_id),   -- NULL = all divisions (IT)
    factory_id  INT NULL REFERENCES dbo.factory(factory_id),     -- NULL = all factories
    PRIMARY KEY (user_id, role_id)
);

/* ---------- 4. WORKFLOWS ---------- */
CREATE TABLE dbo.workflow (
    workflow_id   INT IDENTITY PRIMARY KEY,
    division_id   INT NOT NULL REFERENCES dbo.division(division_id),   -- owner division
    factory_id    INT NULL REFERENCES dbo.factory(factory_id),         -- NULL = all factories
    workflow_code VARCHAR(50) NOT NULL,
    workflow_name NVARCHAR(150) NOT NULL,
    description   NVARCHAR(500) NULL,
    status        VARCHAR(15) NOT NULL DEFAULT 'DRAFT'
                  CHECK (status IN ('DRAFT','ACTIVE','ARCHIVED')),
    current_version INT NOT NULL DEFAULT 1,
    created_by    INT NOT NULL REFERENCES dbo.app_user(user_id),
    created_at    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UNIQUE (division_id, workflow_code)
);

CREATE TABLE dbo.workflow_version (
    workflow_id  INT NOT NULL REFERENCES dbo.workflow(workflow_id),
    version_no   INT NOT NULL,
    definition   NVARCHAR(MAX) NOT NULL CHECK (ISJSON(definition) = 1),  -- steps, forms, rules
    edited_by    INT NOT NULL REFERENCES dbo.app_user(user_id),
    edited_at    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    change_note  NVARCHAR(300) NULL,
    PRIMARY KEY (workflow_id, version_no)
);

CREATE TABLE dbo.workflow_step (
    step_id      INT IDENTITY PRIMARY KEY,
    workflow_id  INT NOT NULL REFERENCES dbo.workflow(workflow_id),
    step_no      INT NOT NULL,
    step_name    NVARCHAR(150) NOT NULL,
    step_type    VARCHAR(20) NOT NULL,            -- INPUT, APPROVAL, SQL_ACTION, AI_AGENT, NOTIFY, VERIFY
    approver_role_id INT NULL REFERENCES dbo.role(role_id),
    config       NVARCHAR(MAX) NULL CHECK (config IS NULL OR ISJSON(config) = 1),
    UNIQUE (workflow_id, step_no)
);

CREATE TABLE dbo.workflow_run (
    run_id       BIGINT IDENTITY PRIMARY KEY,
    workflow_id  INT NOT NULL REFERENCES dbo.workflow(workflow_id),
    version_no   INT NOT NULL,
    factory_id   INT NOT NULL REFERENCES dbo.factory(factory_id),
    started_by   INT NOT NULL REFERENCES dbo.app_user(user_id),
    input_channel VARCHAR(10) NOT NULL,           -- TEXT, VOICE, XLS, PDF, IMAGE
    status       VARCHAR(15) NOT NULL DEFAULT 'RUNNING',
    started_at   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    finished_at  DATETIME2 NULL
);

/* ---------- 5. IT COLLECTION REQUESTS (modify / new / delete / view) ---------- */
CREATE TABLE dbo.collection_request (
    request_id     BIGINT IDENTITY PRIMARY KEY,
    requested_by   INT NOT NULL REFERENCES dbo.app_user(user_id),
    data_source_id INT NOT NULL REFERENCES dbo.data_source(data_source_id),
    target_table   VARCHAR(128) NOT NULL,
    action         VARCHAR(10) NOT NULL CHECK (action IN ('VIEW','NEW','MODIFY','DELETE')),
    payload        NVARCHAR(MAX) NULL CHECK (payload IS NULL OR ISJSON(payload) = 1),
    status         VARCHAR(12) NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING','APPROVED','REJECTED','EXECUTED','FAILED')),
    approved_by    INT NULL REFERENCES dbo.app_user(user_id),
    created_at     DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    executed_at    DATETIME2 NULL
);

/* ---------- 6. KNOWLEDGE (learn from chats + SQL data) ---------- */
CREATE TABLE dbo.knowledge_item (
    knowledge_id BIGINT IDENTITY PRIMARY KEY,
    division_id  INT NULL REFERENCES dbo.division(division_id),
    factory_id   INT NULL REFERENCES dbo.factory(factory_id),
    source_type  VARCHAR(15) NOT NULL,            -- CHAT, SQL, PDF, XLS, IMAGE
    title        NVARCHAR(200) NULL,
    content      NVARCHAR(MAX) NOT NULL,
    is_verified  BIT NOT NULL DEFAULT 0,          -- human-approved before agents rely on it
    created_by   INT NULL REFERENCES dbo.app_user(user_id),
    created_at   DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

/* ---------- 7. AUDIT ---------- */
CREATE TABLE dbo.audit_log (
    audit_id   BIGINT IDENTITY PRIMARY KEY,
    user_id    INT NULL REFERENCES dbo.app_user(user_id),
    ui_port    INT NULL,
    action     VARCHAR(50) NOT NULL,              -- LOGIN, WORKFLOW_EDIT, SQL_EXEC, AGENT_CALL ...
    entity     VARCHAR(50) NULL,
    entity_id  VARCHAR(50) NULL,
    detail     NVARCHAR(MAX) NULL,
    created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
CREATE INDEX IX_audit_user_time ON dbo.audit_log(user_id, created_at DESC);
GO

/* ---------- SEED ---------- */
INSERT dbo.factory (factory_code, factory_name) VALUES
 ('KSB','KSB'),('KCSB','KCSB'),('KNAB','KNAB');   -- add the other factories

INSERT dbo.role (role_code, role_name) VALUES
 ('IT_ADMIN','IT Admin'),('DIV_MANAGER','Division Manager'),
 ('DIV_USER','Division User'),('VIEWER','Viewer');

INSERT dbo.permission (perm_code) VALUES
 ('workflow.edit_own'),('workflow.edit_other'),('data.view_all'),
 ('collection.request'),('collection.approve'),('collection.execute');
GO

-- JARVIS_DB : central control database (SQL Server)
-- Holds factories, divisions, users, roles, workflows.
-- Business data stays in each factory's own database (KSB, KCSB, KNAB, ...).

CREATE DATABASE JARVIS_DB;
GO
USE JARVIS_DB;
GO

-- ========== FACTORY & DIVISION ==========
CREATE TABLE factories (
  id            INT IDENTITY PRIMARY KEY,
  code          NVARCHAR(10)  NOT NULL UNIQUE,     -- KSB, KCSB, KNAB, ...
  name          NVARCHAR(200) NOT NULL,
  -- connection info for the NestJS SQL executor (store secrets in a vault, not here)
  db_server     NVARCHAR(200) NULL,
  db_name       NVARCHAR(100) NULL,
  secret_ref    NVARCHAR(200) NULL,                -- key name in vault / env
  is_active     BIT NOT NULL DEFAULT 1
);

CREATE TABLE divisions (
  id            INT IDENTITY PRIMARY KEY,
  code          NVARCHAR(30)  NOT NULL UNIQUE,     -- MAINTENANCE, FINANCE, IT, ...
  name          NVARCHAR(200) NOT NULL,
  ui_port       INT NULL,                          -- 4001, 4002 ... 4020
  is_active     BIT NOT NULL DEFAULT 1
);

-- which divisions exist in which factory
CREATE TABLE factory_divisions (
  factory_id    INT NOT NULL REFERENCES factories(id),
  division_id   INT NOT NULL REFERENCES divisions(id),
  PRIMARY KEY (factory_id, division_id)
);

-- ========== USERS & ROLES ==========
CREATE TABLE users (
  id            INT IDENTITY PRIMARY KEY,
  username      NVARCHAR(100) NOT NULL UNIQUE,
  display_name  NVARCHAR(200) NOT NULL,
  email         NVARCHAR(200) NULL,
  password_hash NVARCHAR(255) NULL,                -- NULL if SSO / AD login
  home_division_id INT NULL REFERENCES divisions(id),
  home_factory_id  INT NULL REFERENCES factories(id),
  is_active     BIT NOT NULL DEFAULT 1,
  created_at    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE roles (
  id            INT IDENTITY PRIMARY KEY,
  code          NVARCHAR(50) NOT NULL UNIQUE,
  description   NVARCHAR(300) NULL
);
-- seed: it_admin, division_editor, division_approver, cross_division_editor,
--       division_viewer, sql_executor

-- a user holds a role within a scope (division and/or factory)
-- NULL division_id / factory_id = all
CREATE TABLE user_roles (
  id            INT IDENTITY PRIMARY KEY,
  user_id       INT NOT NULL REFERENCES users(id),
  role_id       INT NOT NULL REFERENCES roles(id),
  division_id   INT NULL REFERENCES divisions(id),
  factory_id    INT NULL REFERENCES factories(id),
  granted_by    INT NULL,
  granted_at    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT uq_user_role_scope UNIQUE (user_id, role_id, division_id, factory_id)
);

-- optional: fine-grained permissions per role
CREATE TABLE permissions (
  id            INT IDENTITY PRIMARY KEY,
  code          NVARCHAR(80) NOT NULL UNIQUE       -- workflow.edit, workflow.publish, sql.write, ...
);
CREATE TABLE role_permissions (
  role_id       INT NOT NULL REFERENCES roles(id),
  permission_id INT NOT NULL REFERENCES permissions(id),
  PRIMARY KEY (role_id, permission_id)
);

-- ========== WORKFLOWS ==========
CREATE TABLE workflows (
  id               INT IDENTITY PRIMARY KEY,
  code             NVARCHAR(50)  NOT NULL UNIQUE,
  name             NVARCHAR(200) NOT NULL,
  description      NVARCHAR(1000) NULL,
  division_id      INT NOT NULL REFERENCES divisions(id),   -- owner
  factory_id       INT NULL REFERENCES factories(id),       -- NULL = all factories
  status           NVARCHAR(20) NOT NULL DEFAULT 'active',  -- active | archived
  current_version  INT NULL,
  created_by       INT NOT NULL REFERENCES users(id),
  created_at       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE workflow_versions (
  id               INT IDENTITY PRIMARY KEY,
  workflow_id      INT NOT NULL REFERENCES workflows(id),
  version_no       INT NOT NULL,
  definition       NVARCHAR(MAX) NOT NULL,
  status           NVARCHAR(20) NOT NULL DEFAULT 'draft',
  change_note      NVARCHAR(500) NULL,
  created_by       INT NOT NULL REFERENCES users(id),
  created_at       DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  approved_by      INT NULL REFERENCES users(id),
  approved_at      DATETIME2 NULL,
  published_at     DATETIME2 NULL,
  CONSTRAINT uq_wf_version UNIQUE (workflow_id, version_no),
  CONSTRAINT chk_wf_json CHECK (ISJSON(definition) = 1)
);

-- ========== AUDIT ==========
CREATE TABLE audit_log (
  id            BIGINT IDENTITY PRIMARY KEY,
  user_id       INT NOT NULL,
  factory_id    INT NULL,
  division_id   INT NULL,
  entity        NVARCHAR(50) NOT NULL,             -- workflow, user_role, sql_request ...
  entity_id     NVARCHAR(50) NULL,
  action        NVARCHAR(30) NOT NULL,
  detail        NVARCHAR(MAX) NULL,
  created_at    DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE INDEX ix_wf_division   ON workflows(division_id, factory_id);
CREATE INDEX ix_user_roles_u  ON user_roles(user_id);

/* JARVIS_DB | Fresh installation | SQL Server 2005 SP3 or later
   Create an empty JARVIS_DB and run this entire file as one batch.
   The schema includes migrations 001 and 002. For an existing installation,
   apply only its pending migrations.
   The application enforces JSON validation and uniqueness of active agent
   configs and non-null division ports.
*/
USE JARVIS_DB;
SET XACT_ABORT ON;
SET NOCOUNT ON;

IF @@TRANCOUNT <> 0
BEGIN
    RAISERROR(N'Run the JARVIS_DB installer outside an existing transaction.', 16, 1);
    RETURN;
END;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @install_lock INT;
    EXEC @install_lock = sys.sp_getapplock
        @Resource = N'JARVIS_DB schema installation',
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 0;

    IF @install_lock < 0
        RAISERROR(N'Could not acquire the JARVIS_DB installation lock.', 16, 1);

    IF EXISTS (SELECT 1 FROM sys.tables WHERE is_ms_shipped = 0)
        RAISERROR(N'Existing tables detected. Apply pending migrations instead.', 16, 1);

    -- 01 Organization
    CREATE TABLE dbo.factories
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(10) NOT NULL UNIQUE,
        name NVARCHAR(200) NOT NULL,
        sign_in_group_id NVARCHAR(2) NULL,
        db_server NVARCHAR(200) NULL,
        db_name NVARCHAR(100) NULL,
        secret_ref NVARCHAR(200) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        CONSTRAINT CK_factories_sign_in_group CHECK (sign_in_group_id IS NULL OR (DATALENGTH(sign_in_group_id) = 4 AND sign_in_group_id COLLATE Latin1_General_BIN2 LIKE N'[0-9][0-9]'))
    );

    CREATE INDEX IX_factories_sign_in_group ON dbo.factories(sign_in_group_id);

    CREATE TABLE dbo.divisions
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(30) NOT NULL UNIQUE,
        name NVARCHAR(200) NOT NULL,
        ui_port INT NULL,
        is_active BIT NOT NULL DEFAULT 1,

        CHECK (
            ui_port BETWEEN 1 AND 65535
        )
    );

    CREATE INDEX ix_divisions_port ON dbo.divisions(ui_port);
    CREATE TABLE dbo.factory_divisions
    (
        factory_id INT NOT NULL REFERENCES dbo.factories(id),
        division_id INT NOT NULL REFERENCES dbo.divisions(id),
        PRIMARY KEY (factory_id, division_id)
    );

    -- 02 Users and access
    CREATE TABLE dbo.users
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        username NVARCHAR(100) NOT NULL UNIQUE,
        display_name NVARCHAR(200) NOT NULL,
        email NVARCHAR(200) NULL,
        password_hash NVARCHAR(255) NULL,
        home_division_id INT NULL REFERENCES dbo.divisions(id),
        home_factory_id INT NULL REFERENCES dbo.factories(id),
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE()
    );

    -- The API links external identities to global JARVIS user profiles.
    CREATE TABLE dbo.user_identities
    (
        identity_key BINARY(32) NOT NULL PRIMARY KEY,
        jarvis_user_id INT NOT NULL UNIQUE REFERENCES dbo.users(id),
        group_id NVARCHAR(2) NOT NULL,
        user_id NVARCHAR(20) NOT NULL
    );

    CREATE TABLE dbo.roles
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        description NVARCHAR(300) NULL
    );

    CREATE TABLE dbo.permissions
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(80) NOT NULL UNIQUE
    );

    CREATE TABLE dbo.user_roles
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        user_id INT NOT NULL REFERENCES dbo.users(id),
        role_id INT NOT NULL REFERENCES dbo.roles(id),
        division_id INT NULL REFERENCES dbo.divisions(id),
        factory_id INT NULL REFERENCES dbo.factories(id),
        granted_by INT NULL REFERENCES dbo.users(id),
        granted_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT uq_user_role_scope UNIQUE (user_id, role_id, division_id, factory_id),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id)
    );

    CREATE TABLE dbo.role_permissions
    (
        role_id INT NOT NULL REFERENCES dbo.roles(id),
        permission_id INT NOT NULL REFERENCES dbo.permissions(id),
        PRIMARY KEY (role_id, permission_id)
    );

    -- 03 Workflows
    CREATE TABLE dbo.workflows
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(1000) NULL,
        division_id INT NOT NULL REFERENCES dbo.divisions(id),
        factory_id INT NULL REFERENCES dbo.factories(id),
        status NVARCHAR(20) NOT NULL DEFAULT 'active',
        current_version INT NULL,
        created_by INT NOT NULL REFERENCES dbo.users(id),
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),

        CHECK (
            status IN ('active', 'archived')
        )
    );

    CREATE TABLE dbo.workflow_versions
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        workflow_id INT NOT NULL REFERENCES dbo.workflows(id),
        version_no INT NOT NULL,
        definition NVARCHAR(MAX) NOT NULL,
        status NVARCHAR(20) NOT NULL DEFAULT 'draft',
        change_note NVARCHAR(500) NULL,
        created_by INT NOT NULL REFERENCES dbo.users(id),
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        approved_by INT NULL REFERENCES dbo.users(id),
        approved_at DATETIME NULL,
        published_at DATETIME NULL,
        CONSTRAINT uq_wf_version UNIQUE (workflow_id, version_no),

        CHECK (
            version_no > 0
        ),
        CONSTRAINT ck_workflow_version_status CHECK (
            status IN ('draft', 'pending_approval', 'approved', 'published', 'archived', 'rejected')
        ),
        CHECK (
            status NOT IN ('approved', 'published') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)
        ),
        CHECK (
            status <> 'published' OR published_at IS NOT NULL
        )
    );

    ALTER TABLE dbo.workflows ADD CONSTRAINT fk_workflow_current_version FOREIGN KEY(id,current_version) REFERENCES dbo.workflow_versions(workflow_id,version_no);
    -- 04 Agent registry
    CREATE TABLE dbo.ai_agent_registry
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(100) NOT NULL,
        description NVARCHAR(1000) NULL,
        agent_type VARCHAR(20) NOT NULL,
        parent_agent_id INT NULL REFERENCES dbo.ai_agent_registry(id),
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            agent_type IN ('orchestrator', 'department', 'specialist')
        ),
        CHECK (
            parent_agent_id <> id
        )
    );

    CREATE TABLE dbo.ai_agent_configs
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        agent_id INT NOT NULL REFERENCES dbo.ai_agent_registry(id),
        version_no INT NOT NULL DEFAULT 1,
        model_provider VARCHAR(30) NULL,
        model_name NVARCHAR(100) NULL,
        system_prompt NVARCHAR(MAX) NULL,
        temperature DECIMAL(4,3) NULL DEFAULT 0.200,
        max_tokens INT NULL,
        config_json NVARCHAR(MAX) NULL,
        is_active BIT NOT NULL DEFAULT 1,
        created_by INT NULL REFERENCES dbo.users(id),
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        UNIQUE (agent_id, version_no),
        UNIQUE (agent_id, id),

        CHECK (
            version_no > 0
        ),
        CHECK (
            temperature BETWEEN 0 AND 2
        ),
        CHECK (
            max_tokens > 0
        )
    );

    CREATE INDEX ix_agent_active_config ON dbo.ai_agent_configs(agent_id,is_active);
    CREATE TABLE dbo.ai_agent_assignments
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        agent_id INT NOT NULL REFERENCES dbo.ai_agent_registry(id),
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        is_active BIT NOT NULL DEFAULT 1,
        assigned_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),
        UNIQUE (agent_id, factory_id, division_id)
    );

    -- 05 Submissions
    CREATE TABLE dbo.ai_submissions
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        user_id INT NOT NULL REFERENCES dbo.users(id),
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        input_type VARCHAR(20) NOT NULL,
        raw_text NVARCHAR(MAX) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'received',
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),
        UNIQUE (id, factory_id, division_id, user_id),

        CHECK (
            input_type IN ('text', 'voice', 'excel', 'pdf', 'image', 'camera')
        ),
        CHECK (
            status IN ('received', 'processing', 'completed', 'failed', 'cancelled')
        )
    );

    CREATE TABLE dbo.ai_submission_files
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        submission_id BIGINT NOT NULL REFERENCES dbo.ai_submissions(id),
        file_name NVARCHAR(260) NOT NULL,
        mime_type VARCHAR(100) NULL,
        storage_path NVARCHAR(500) NOT NULL,
        file_size BIGINT NULL,
        sha256 CHAR(64) NULL,
        extracted_text NVARCHAR(MAX) NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            file_size >= 0
        )
    );

    -- 06 Chat
    CREATE TABLE dbo.ai_chat_sessions
    (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWSEQUENTIALID(),
        user_id INT NOT NULL REFERENCES dbo.users(id),
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        agent_id INT NULL REFERENCES dbo.ai_agent_registry(id),
        title NVARCHAR(200) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),
        UNIQUE (id, factory_id, division_id, user_id),

        CHECK (
            status IN ('active', 'closed', 'archived')
        )
    );

    CREATE TABLE dbo.ai_chat_messages
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        session_id UNIQUEIDENTIFIER NOT NULL REFERENCES dbo.ai_chat_sessions(id),
        agent_id INT NULL REFERENCES dbo.ai_agent_registry(id),
        submission_id BIGINT NULL REFERENCES dbo.ai_submissions(id),
        role VARCHAR(20) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        token_count INT NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            role IN ('user', 'assistant', 'system', 'tool')
        ),
        CHECK (
            token_count >= 0
        )
    );

    -- 07 Orchestration
    CREATE TABLE dbo.ai_agent_runs
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        agent_id INT NOT NULL REFERENCES dbo.ai_agent_registry(id),
        agent_config_id INT NULL,
        submission_id BIGINT NULL,
        session_id UNIQUEIDENTIFIER NULL,
        parent_run_id BIGINT NULL,
        user_id INT NOT NULL REFERENCES dbo.users(id),
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        input_json NVARCHAR(MAX) NULL,
        output_json NVARCHAR(MAX) NULL,
        error_message NVARCHAR(MAX) NULL,
        started_at DATETIME NULL,
        completed_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),
        FOREIGN KEY (agent_id, agent_config_id) REFERENCES dbo.ai_agent_configs(agent_id, id),
        FOREIGN KEY (submission_id, factory_id, division_id, user_id) REFERENCES dbo.ai_submissions(id, factory_id, division_id, user_id),
        FOREIGN KEY (session_id, factory_id, division_id, user_id) REFERENCES dbo.ai_chat_sessions(id, factory_id, division_id, user_id),
        UNIQUE (id, factory_id, division_id, user_id),
        FOREIGN KEY (parent_run_id, factory_id, division_id, user_id) REFERENCES dbo.ai_agent_runs(id, factory_id, division_id, user_id),

        CHECK (
            status IN ('pending', 'running', 'completed', 'failed', 'cancelled')
        ),
        CHECK (
            parent_run_id <> id
        )
    );

    CREATE TABLE dbo.ai_agent_tasks
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        agent_run_id BIGINT NOT NULL REFERENCES dbo.ai_agent_runs(id),
        assigned_agent_id INT NOT NULL REFERENCES dbo.ai_agent_registry(id),
        parent_task_id BIGINT NULL,
        task_name NVARCHAR(200) NOT NULL,
        task_description NVARCHAR(MAX) NULL,
        priority INT NOT NULL DEFAULT 3,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        retry_count INT NOT NULL DEFAULT 0,
        max_retries INT NOT NULL DEFAULT 3,
        input_json NVARCHAR(MAX) NULL,
        output_json NVARCHAR(MAX) NULL,
        error_message NVARCHAR(MAX) NULL,
        started_at DATETIME NULL,
        completed_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        UNIQUE (agent_run_id, id),
        FOREIGN KEY (agent_run_id, parent_task_id) REFERENCES dbo.ai_agent_tasks(agent_run_id, id),

        CHECK (
            priority BETWEEN 1 AND 5
        ),
        CHECK (
            status IN ('pending', 'running', 'completed', 'failed', 'cancelled')
        ),
        CHECK (
            parent_task_id <> id
        ),
        CHECK (
            retry_count >= 0 AND max_retries >= retry_count
        )
    );

    -- 08 Tools
    CREATE TABLE dbo.ai_tool_registry
    (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(80) NOT NULL UNIQUE,
        name NVARCHAR(150) NOT NULL,
        description NVARCHAR(MAX) NULL,
        tool_type VARCHAR(30) NOT NULL,
        execution_target NVARCHAR(300) NULL,
        input_schema NVARCHAR(MAX) NULL,
        is_read_only BIT NOT NULL DEFAULT 1,
        requires_approval BIT NOT NULL DEFAULT 1,
        timeout_seconds INT NOT NULL DEFAULT 30,
        is_active BIT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            tool_type IN ('sql_read', 'stored_procedure', 'api', 'document', 'vision', 'report')
        ),
        CHECK (
            timeout_seconds > 0
        ),
        CHECK (
            is_read_only=1 OR requires_approval=1
        )
    );

    CREATE TABLE dbo.ai_agent_tool_permissions
    (
        agent_id INT NOT NULL REFERENCES dbo.ai_agent_registry(id),
        tool_id INT NOT NULL REFERENCES dbo.ai_tool_registry(id),
        is_allowed BIT NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        PRIMARY KEY (agent_id, tool_id)
    );

    -- 09 Approval and posting
    CREATE TABLE dbo.ai_staging_records
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        submission_id BIGINT NOT NULL REFERENCES dbo.ai_submissions(id),
        agent_run_id BIGINT NULL REFERENCES dbo.ai_agent_runs(id),
        tool_id INT NOT NULL REFERENCES dbo.ai_tool_registry(id),
        workflow_version_id INT NULL REFERENCES dbo.workflow_versions(id),
        target_table NVARCHAR(150) NULL,
        payload_json NVARCHAR(MAX) NOT NULL,
        confidence DECIMAL(4,3) NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        confirmed_by INT NULL REFERENCES dbo.users(id),
        confirmed_at DATETIME NULL,
        posted_key NVARCHAR(200) NULL,
        posted_at DATETIME NULL,
        rejection_reason NVARCHAR(1000) NULL,
        idempotency_key UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() UNIQUE,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            confidence BETWEEN 0 AND 1
        ),
        CHECK (
            status IN ('pending', 'confirmed', 'rejected', 'posting', 'posted', 'failed')
        ),
        CHECK (
            status NOT IN ('confirmed', 'posting', 'posted') OR (confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)
        ),
        CHECK (
            status <> 'posted' OR posted_at IS NOT NULL
        )
    );

    CREATE TABLE dbo.ai_tool_execution_logs
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        agent_run_id BIGINT NOT NULL REFERENCES dbo.ai_agent_runs(id),
        task_id BIGINT NULL,
        staging_id BIGINT NULL REFERENCES dbo.ai_staging_records(id),
        tool_id INT NOT NULL REFERENCES dbo.ai_tool_registry(id),
        status VARCHAR(20) NOT NULL,
        request_json NVARCHAR(MAX) NULL,
        response_json NVARCHAR(MAX) NULL,
        error_message NVARCHAR(MAX) NULL,
        duration_ms BIGINT NULL,
        started_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        completed_at DATETIME NULL,
        FOREIGN KEY (agent_run_id, task_id) REFERENCES dbo.ai_agent_tasks(agent_run_id, id),

        CHECK (
            status IN ('pending', 'running', 'completed', 'failed', 'cancelled')
        ),
        CHECK (
            duration_ms >= 0
        )
    );

    -- 10 KPI verification
    CREATE TABLE dbo.ai_process_runs
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        staging_id BIGINT NOT NULL REFERENCES dbo.ai_staging_records(id),
        workflow_version_id INT NULL REFERENCES dbo.workflow_versions(id),
        state VARCHAR(20) NOT NULL DEFAULT 'draft',
        target_kpi NVARCHAR(100) NULL,
        target_operator VARCHAR(5) NULL,
        target_value DECIMAL(18,4) NULL,
        actual_value DECIMAL(18,4) NULL,
        unit NVARCHAR(30) NULL,
        verification_note NVARCHAR(MAX) NULL,
        verified_by INT NULL REFERENCES dbo.users(id),
        verified_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE(),

        CHECK (
            state IN ('draft', 'submitted', 'executing', 'verified', 'target_met', 'target_not_met', 'failed', 'closed')
        ),
        CHECK (
            target_operator IN ('>=', '<=', '=', '>', '<')
        ),
        CHECK (
            state NOT IN ('verified', 'target_met', 'target_not_met') OR (verified_by IS NOT NULL AND verified_at IS NOT NULL)
        ),
        CHECK (
            state <> 'target_met' OR (actual_value IS NOT NULL AND target_value IS NOT NULL AND target_operator IS NOT NULL AND ((target_operator='>=' AND actual_value>=target_value) OR (target_operator='<=' AND actual_value<=target_value) OR (target_operator='=' AND actual_value=target_value) OR (target_operator='>' AND actual_value>target_value) OR (target_operator='<' AND actual_value<target_value)))
        )
    );

    -- 11 Knowledge
    CREATE TABLE dbo.ai_knowledge_notes
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        factory_id INT NULL REFERENCES dbo.factories(id),
        division_id INT NOT NULL REFERENCES dbo.divisions(id),
        source_submission_id BIGINT NULL REFERENCES dbo.ai_submissions(id),
        source_run_id BIGINT NULL REFERENCES dbo.ai_agent_runs(id),
        topic NVARCHAR(200) NOT NULL,
        content NVARCHAR(MAX) NOT NULL,
        keywords NVARCHAR(500) NULL,
        version_no INT NOT NULL DEFAULT 1,
        status VARCHAR(20) NOT NULL DEFAULT 'draft',
        created_by INT NULL REFERENCES dbo.users(id),
        approved_by INT NULL REFERENCES dbo.users(id),
        approved_at DATETIME NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        updated_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        FOREIGN KEY (factory_id, division_id) REFERENCES dbo.factory_divisions(factory_id, division_id),

        CHECK (
            version_no > 0
        ),
        CHECK (
            status IN ('draft', 'pending', 'approved', 'rejected', 'archived')
        ),
        CHECK (
            status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)
        )
    );

    -- 12 Unified audit (nullable user supports system events)
    CREATE TABLE dbo.audit_log
    (
        id BIGINT IDENTITY(1,1) PRIMARY KEY,
        user_id INT NULL REFERENCES dbo.users(id),
        factory_id INT NULL REFERENCES dbo.factories(id),
        division_id INT NULL REFERENCES dbo.divisions(id),
        entity NVARCHAR(50) NOT NULL,
        entity_id NVARCHAR(50) NULL,
        action NVARCHAR(30) NOT NULL,
        detail NVARCHAR(MAX) NULL,
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE()
    );

    -- IT Table Catalog (migration 004)
    IF OBJECT_ID(N'dbo.it_catalog_classifications', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.it_catalog_classifications (
            object_key CHAR(64) NOT NULL PRIMARY KEY,
            draft_run_id CHAR(36) NOT NULL,
            draft NVARCHAR(MAX) NULL,
            reviewed NVARCHAR(MAX) NULL,
            version INT NOT NULL DEFAULT 1,
            updated_by INT NOT NULL REFERENCES dbo.users(id),
            updated_at DATETIME NOT NULL DEFAULT GETUTCDATE()
        );
    END;

    -- IT database assignments (migration 005)
    CREATE TABLE dbo.it_database_assignments (
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        source_key CHAR(64) NOT NULL,
        database_name NVARCHAR(128) NOT NULL,
        factory_id INT NOT NULL,
        division_id INT NOT NULL,
        created_by INT NOT NULL REFERENCES dbo.users(id),
        created_at DATETIME NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_it_database_assignment UNIQUE (source_key, database_name, factory_id, division_id),
        CONSTRAINT FK_it_database_assignment_scope FOREIGN KEY (factory_id, division_id)
            REFERENCES dbo.factory_divisions(factory_id, division_id)
    );

    -- 13 Indexes
    CREATE INDEX ix_wf_division ON dbo.workflows(division_id,factory_id);
    CREATE INDEX ix_user_roles_u ON dbo.user_roles(user_id);
    CREATE INDEX ix_ai_submissions_scope ON dbo.ai_submissions(factory_id,division_id,status,created_at);
    CREATE INDEX ix_ai_submission_files_submission ON dbo.ai_submission_files(submission_id);
    CREATE INDEX ix_ai_chat_messages_session ON dbo.ai_chat_messages(session_id,created_at);
    CREATE INDEX ix_ai_agent_runs_status ON dbo.ai_agent_runs(agent_id,status,created_at);
    CREATE INDEX ix_ai_agent_tasks_run ON dbo.ai_agent_tasks(agent_run_id,status);
    CREATE INDEX ix_ai_staging_status ON dbo.ai_staging_records(status,created_at);
    CREATE INDEX ix_ai_knowledge_scope ON dbo.ai_knowledge_notes(factory_id,division_id,status);
    CREATE INDEX ix_ai_tool_execution_run ON dbo.ai_tool_execution_logs(agent_run_id,started_at);
    CREATE INDEX ix_ai_agent_assignments_scope ON dbo.ai_agent_assignments(factory_id,division_id,is_active);
    CREATE INDEX ix_audit_scope ON dbo.audit_log(factory_id,division_id,created_at);
    -- 14 Seed data: no real credentials, no default admin, no executable tools.
    INSERT INTO dbo.factories (code,name,sign_in_group_id,is_active)
    VALUES ('KSB','KSB','40',1);

    INSERT INTO dbo.factories (code,name,sign_in_group_id,is_active)
    VALUES ('KCSB','KCSB','41',0);

    INSERT INTO dbo.factories (code,name,sign_in_group_id,is_active)
    VALUES ('KNSB','KNSB','42',0);

    INSERT INTO dbo.factories (code,name,sign_in_group_id,is_active)
    VALUES ('RDSB','RDSB','43',0);

    INSERT INTO dbo.factories (code,name,sign_in_group_id,is_active)
    VALUES ('KCVL','KCVL','48',0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('MAINTENANCE','Maintenance',4001,1);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('FINANCE','Finance and Accounting',4002,0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('PRODUCTION','Production',4003,0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('QUALITY','Quality',4004,0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('INVENTORY','Inventory',4005,0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('HR','Human Resources',4006,0);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('IT','EDP',4099,1);

    INSERT INTO dbo.divisions (code,name,ui_port,is_active)
    VALUES ('SALES','Sales',NULL,0);

    INSERT INTO dbo.factory_divisions(factory_id,division_id)
    SELECT f.id,d.id FROM dbo.factories f CROSS JOIN dbo.divisions d
    WHERE f.code='KSB' AND d.code IN ('MAINTENANCE','IT');
    INSERT INTO dbo.roles (code,description)
    VALUES ('it_admin','IT administrator');

    INSERT INTO dbo.roles (code,description)
    VALUES ('division_editor','Division editor');

    INSERT INTO dbo.roles (code,description)
    VALUES ('division_approver','Division approver');

    INSERT INTO dbo.roles (code,description)
    VALUES ('cross_division_editor','Cross-division editor');

    INSERT INTO dbo.roles (code,description)
    VALUES ('division_viewer','Division viewer');

    INSERT INTO dbo.roles (code,description)
    VALUES ('sql_executor','Approved SQL executor');

    INSERT INTO dbo.permissions (code)
    VALUES ('workflow.read');

    INSERT INTO dbo.permissions (code)
    VALUES ('workflow.edit');

    INSERT INTO dbo.permissions (code)
    VALUES ('workflow.publish');

    INSERT INTO dbo.permissions (code)
    VALUES ('sql.read');

    INSERT INTO dbo.permissions (code)
    VALUES ('sql.write');

    INSERT INTO dbo.permissions (code)
    VALUES ('agent.run');

    INSERT INTO dbo.permissions (code)
    VALUES ('agent.manage');

    INSERT INTO dbo.permissions (code)
    VALUES ('submission.create');

    INSERT INTO dbo.permissions (code)
    VALUES ('submission.approve');

    INSERT INTO dbo.permissions (code)
    VALUES ('knowledge.read');

    INSERT INTO dbo.permissions (code)
    VALUES ('knowledge.approve');

    INSERT INTO dbo.permissions (code)
    VALUES ('audit.read');

    INSERT INTO dbo.permissions (code)
    VALUES ('admin.manage');

    -- Permission mappings are deliberately left empty until API permission codes are verified.
    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,is_active)
    VALUES ('JARVIS_ORCHESTRATOR','Factory Jarvis Master Orchestrator','orchestrator',1);

    DECLARE @parent INT;
    SELECT @parent = id FROM dbo.ai_agent_registry WHERE code='JARVIS_ORCHESTRATOR';
    INSERT INTO dbo.ai_agent_registry(code,name,agent_type,parent_agent_id,is_active)
    SELECT code,name+' Agent','department',@parent,is_active FROM dbo.divisions;
    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('SQL_AGENT','SQL Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('DOCUMENT_AGENT','Document Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('VISION_AGENT','Vision Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('VALIDATION_AGENT','Validation Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('KNOWLEDGE_AGENT','Knowledge Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_registry (code,name,agent_type,parent_agent_id,is_active)
    VALUES ('REPORT_AGENT','Report Specialist','specialist',@parent,1);

    INSERT INTO dbo.ai_agent_assignments(agent_id,factory_id,division_id)
    SELECT a.id,fd.factory_id,fd.division_id FROM dbo.factory_divisions fd
    JOIN dbo.divisions d ON d.id=fd.division_id
    CROSS JOIN dbo.ai_agent_registry a
    WHERE a.is_active=1 AND (a.code=d.code OR a.agent_type IN ('orchestrator','specialist'));

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    DECLARE @error_message NVARCHAR(2048);
    SET @error_message = ERROR_MESSAGE();
    RAISERROR(N'%s', 16, 1, @error_message);
END CATCH;

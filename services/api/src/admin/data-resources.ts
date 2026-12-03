export type FieldType = "int" | "bigint" | "uuid" | "bit" | "decimal" | "json" | "text";

export interface Field {
  type: FieldType;
  required?: boolean;
  nullable?: boolean;
  length?: number;
  min?: number;
  max?: number;
  values?: readonly string[];
}

export interface Resource {
  key: Readonly<Record<string, Field>>;
  columns?: string;
  fields?: Readonly<Record<string, Field>>;
  update?: readonly string[];
  updatedAt?: boolean;
  createdBy?: boolean;
  insertCondition?: string;
  updateCondition?: string;
}

const int: Field = { type: "int", min: 1 };
const bigint: Field = { type: "bigint" };
const uuid: Field = { type: "uuid" };
const bit: Field = { type: "bit" };
const json: Field = { type: "json", nullable: true };
const decimal: Field = { type: "decimal", nullable: true };
const text = (length: number): Field => ({ type: "text", length, nullable: true });
const choices = (...values: string[]): Field => ({ type: "text", length: 30, values });
const required = (field: Field): Field => ({ ...field, nullable: false, required: true });
const nullable = (field: Field): Field => ({ ...field, nullable: true });
const id = { id: int };
const largeId = { id: bigint };
const factoryDivision = { factory_id: int, division_id: int };
const ownerScope = { user_id: required(int), factory_id: required(int), division_id: required(int) };
const active = { is_active: bit };
const executionStatus = choices("pending", "running", "completed", "failed", "cancelled");
const sameOwner = (left: string, right: string) => `${left}.user_id = ${right}.user_id
  AND ${left}.factory_id = ${right}.factory_id AND ${left}.division_id = ${right}.division_id`;
const workflowInScope = (scope: string) => `EXISTS (
  SELECT 1 FROM dbo.workflow_versions v JOIN dbo.workflows w ON w.id = v.workflow_id
  WHERE v.id = @workflow_version_id AND w.division_id = ${scope}.division_id
    AND (w.factory_id IS NULL OR w.factory_id = ${scope}.factory_id)
)`;

export const resources: Readonly<Record<string, Resource>> = {
  factories: {
    key: id,
    columns: "id, code, name, db_name, sign_in_group_id, is_active",
    fields: { code: required(text(10)), name: required(text(200)), db_name: text(100), sign_in_group_id: text(2), ...active },
    update: ["name", "db_name", "sign_in_group_id", "is_active"],
  },
  divisions: {
    key: id,
    fields: { code: required(text(30)), name: required(text(200)), ui_port: nullable({ ...int, max: 65535 }), ...active },
    update: ["name", "ui_port", "is_active"],
  },
  factory_divisions: { key: factoryDivision, fields: { factory_id: required(int), division_id: required(int) } },
  users: { key: id, columns: "id, username, display_name, home_division_id, home_factory_id, is_active, created_at" },
  roles: { key: id },
  permissions: { key: id, fields: { code: required(text(80)) } },
  role_permissions: {
    key: { role_id: int, permission_id: int },
    fields: { role_id: required(int), permission_id: required(int) },
  },
  user_roles: { key: id },
  workflows: { key: id },
  workflow_versions: { key: id },
  audit_log: { key: largeId },
  ai_agent_registry: {
    key: id,
    fields: {
      code: required(text(50)), name: required(text(100)), description: text(1000),
      agent_type: required(choices("orchestrator", "department", "specialist")),
      parent_agent_id: nullable(int), ...active,
    },
    update: ["name", "description", "is_active"],
  },
  ai_agent_configs: {
    key: id,
    createdBy: true,
    fields: {
      agent_id: required(int), version_no: int, model_provider: text(30), model_name: text(100),
      system_prompt: text(65536), temperature: { ...decimal, min: 0, max: 2 },
      max_tokens: nullable(int), config_json: json, ...active,
    },
    update: ["is_active"],
  },
  ai_agent_assignments: {
    key: id,
    fields: { agent_id: required(int), factory_id: required(int), division_id: required(int), ...active },
    update: ["is_active"],
  },
  ai_submissions: {
    key: largeId,
    fields: {
      ...ownerScope, input_type: required(choices("text", "voice", "excel", "pdf", "image", "camera")),
      raw_text: text(65536), status: choices("received", "processing", "completed", "failed", "cancelled"),
    },
    update: ["status"],
    updatedAt: true,
  },
  ai_submission_files: {
    key: largeId,
    fields: {
      submission_id: required(bigint), file_name: required(text(260)), mime_type: text(100),
      storage_path: required(text(500)), file_size: nullable({ ...bigint, min: 0 }),
      sha256: text(64), extracted_text: text(65536),
    },
    update: ["extracted_text"],
  },
  ai_chat_sessions: {
    key: { id: uuid },
    fields: {
      ...ownerScope, agent_id: nullable(int), title: text(200), status: choices("active", "closed", "archived"),
    },
    update: ["title", "status"],
    updatedAt: true,
  },
  ai_chat_messages: {
    key: largeId,
    fields: {
      session_id: required(uuid), agent_id: nullable(int), submission_id: nullable(bigint),
      role: required(choices("user", "assistant", "system", "tool")), content: required(text(65536)),
      token_count: nullable({ ...int, min: 0 }),
    },
    insertCondition: `@submission_id IS NULL OR EXISTS (
      SELECT 1 FROM dbo.ai_chat_sessions s JOIN dbo.ai_submissions x ON ${sameOwner("s", "x")}
      WHERE s.id = @session_id AND x.id = @submission_id
    )`,
  },
  ai_agent_runs: {
    key: largeId,
    fields: {
      ...ownerScope, agent_id: required(int), agent_config_id: nullable(int), submission_id: nullable(bigint),
      session_id: nullable(uuid), parent_run_id: nullable(bigint), status: executionStatus,
      input_json: json, output_json: json, error_message: text(65536),
    },
    update: ["status", "output_json", "error_message"],
  },
  ai_agent_tasks: {
    key: largeId,
    fields: {
      agent_run_id: required(bigint), assigned_agent_id: required(int), parent_task_id: nullable(bigint),
      task_name: required(text(200)), task_description: text(65536), priority: { ...int, max: 5 },
      status: executionStatus, retry_count: { ...int, min: 0 }, max_retries: { ...int, min: 0 },
      input_json: json, output_json: json, error_message: text(65536),
    },
    update: ["priority", "status", "retry_count", "max_retries", "output_json", "error_message"],
  },
  ai_tool_registry: {
    key: id,
    fields: {
      code: required(text(80)), name: required(text(150)), description: text(65536),
      tool_type: required(choices("sql_read", "stored_procedure", "api", "document", "vision", "report")),
      execution_target: text(300), input_schema: json, is_read_only: bit, requires_approval: bit,
      timeout_seconds: int, ...active,
    },
    update: ["name", "description", "execution_target", "input_schema", "is_read_only", "requires_approval",
      "timeout_seconds", "is_active"],
  },
  ai_agent_tool_permissions: {
    key: { agent_id: int, tool_id: int },
    fields: { agent_id: required(int), tool_id: required(int), is_allowed: bit },
    update: ["is_allowed"],
  },
  ai_staging_records: {
    key: largeId,
    fields: {
      submission_id: required(bigint), agent_run_id: nullable(bigint), tool_id: required(int),
      workflow_version_id: nullable(int), target_table: text(150), payload_json: required(json),
      confidence: { ...decimal, min: 0, max: 1 }, idempotency_key: uuid,
    },
    insertCondition: `EXISTS (
      SELECT 1 FROM dbo.ai_submissions s WHERE s.id = @submission_id
        AND (@agent_run_id IS NULL OR EXISTS (
          SELECT 1 FROM dbo.ai_agent_runs r WHERE r.id = @agent_run_id AND ${sameOwner("r", "s")}
        ))
        AND (@workflow_version_id IS NULL OR ${workflowInScope("s")})
    )`,
  },
  ai_tool_execution_logs: {
    key: largeId,
    fields: {
      agent_run_id: required(bigint), task_id: nullable(bigint), staging_id: nullable(bigint), tool_id: required(int),
      status: required(executionStatus), request_json: json, response_json: json,
      error_message: text(65536), duration_ms: nullable({ ...bigint, min: 0 }),
    },
    insertCondition: `@staging_id IS NULL OR EXISTS (
      SELECT 1 FROM dbo.ai_staging_records g JOIN dbo.ai_submissions s ON s.id = g.submission_id
      JOIN dbo.ai_agent_runs r ON ${sameOwner("r", "s")}
      WHERE g.id = @staging_id AND r.id = @agent_run_id AND g.tool_id = @tool_id
        AND (g.agent_run_id IS NULL OR g.agent_run_id = r.id)
    )`,
  },
  ai_process_runs: {
    key: largeId,
    fields: {
      staging_id: required(bigint), workflow_version_id: nullable(int), target_kpi: text(100),
      target_operator: nullable(choices(">=", "<=", "=", ">", "<")), target_value: decimal,
      actual_value: decimal, unit: text(30), verification_note: text(65536),
    },
    update: ["actual_value", "verification_note"],
    updateCondition: "state IN ('draft', 'submitted', 'executing')",
    updatedAt: true,
    insertCondition: `@workflow_version_id IS NULL OR EXISTS (
      SELECT 1 FROM dbo.ai_staging_records g JOIN dbo.ai_submissions s ON s.id = g.submission_id
      WHERE g.id = @staging_id AND ${workflowInScope("s")}
        AND (g.workflow_version_id IS NULL OR g.workflow_version_id = @workflow_version_id)
    )`,
  },
  ai_knowledge_notes: {
    key: largeId,
    createdBy: true,
    fields: {
      factory_id: nullable(int), division_id: required(int), source_submission_id: nullable(bigint),
      source_run_id: nullable(bigint), topic: required(text(200)), content: required(text(65536)),
      keywords: text(500), version_no: int,
    },
    updatedAt: true,
    update: ["topic", "content", "keywords"],
    updateCondition: "status = 'draft'",
    insertCondition: `(@source_submission_id IS NULL OR EXISTS (
      SELECT 1 FROM dbo.ai_submissions s WHERE s.id = @source_submission_id
        AND s.factory_id = @factory_id AND s.division_id = @division_id
    )) AND (@source_run_id IS NULL OR EXISTS (
      SELECT 1 FROM dbo.ai_agent_runs r WHERE r.id = @source_run_id
        AND r.factory_id = @factory_id AND r.division_id = @division_id
        AND (@source_submission_id IS NULL OR r.submission_id = @source_submission_id)
    ))`,
  },
};

import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from "@nestjs/common";
import * as sql from "mssql";
import { UserSession } from "../auth/auth.service";
import { DbService } from "../db/db.service";
import { CreateWorkflowDto, NewDraftDto, RequestWorkflowDto, SaveVersionDto, UpdateWorkflowDto } from "./workflow.dto";

interface WorkflowScope {
  division_id: number;
  factory_id: number | null;
}

interface Workflow extends WorkflowScope {
  id: number;
  code: string;
  name: string;
  description: string | null;
  status: "active" | "archived";
  current_version: number | null;
}

interface Version {
  version_no: number;
  definition: string;
  status: string;
  published_at: Date | null;
  created_by: number;
}

@Injectable()
export class WorkflowsService {
  constructor(private readonly db: DbService) {}

  async list(user: UserSession, divisionId?: number, factoryId?: number) {
    this.validateFilter(divisionId);
    this.validateFilter(factoryId);
    const division = divisionId ?? null;
    const factory = factoryId ?? null;
    const result = await (await this.db.jarvis).request().query<Workflow & { division_code: string }>`
      SELECT w.id, w.code, w.name, w.description, w.division_id, w.factory_id, w.status,
             w.current_version, d.code AS division_code
      FROM dbo.workflows w
      INNER JOIN dbo.divisions d ON d.id = w.division_id
      WHERE w.status = 'active' AND (${division} IS NULL OR w.division_id = ${division})
        AND (${factory} IS NULL OR w.factory_id = ${factory})
      ORDER BY w.name, w.id
    `;
    return result.recordset.filter((workflow) => this.canView(user, workflow));
  }

  async get(user: UserSession | null, id: number) {
    this.validateId(id);
    const result = await (await this.db.jarvis).request().query<Workflow & { definition: string | null }>`
      SELECT w.id, w.code, w.name, w.description, w.division_id, w.factory_id,
             w.status, w.current_version, v.definition
      FROM dbo.workflows w
      LEFT JOIN dbo.workflow_versions v
        ON v.workflow_id = w.id AND v.version_no = w.current_version AND v.status = 'published'
      WHERE w.id = ${id} AND w.status = 'active'
    `;
    const workflow = result.recordset[0];
    if (!workflow || (user ? !this.canView(user, workflow) : workflow.definition === null)) {
      throw new NotFoundException("Workflow not found");
    }
    return { ...workflow, definition: workflow.definition === null ? null : JSON.parse(workflow.definition) };
  }

  async create(user: UserSession, body: CreateWorkflowDto) {
    const scope = { division_id: body.divisionId, factory_id: body.factoryId ?? null };
    if (!this.canEdit(user, scope)) throw new ForbiddenException();
    const code = body.code.trim();
    const name = body.name.trim();
    if (!code || !name) throw new BadRequestException("Code and name are required");

    return this.db.transaction(async (transaction) => {
      const result = await transaction.request().query<{ id: number }>`
        INSERT INTO dbo.workflows (code, name, description, division_id, factory_id, created_by)
        OUTPUT INSERTED.id
        VALUES (${code}, ${name}, ${body.description ?? null}, ${scope.division_id}, ${scope.factory_id}, ${user.sub})
      `;
      const { id } = result.recordset[0];
      await this.insertVersion(transaction, id, 1, user.sub, JSON.stringify(body.definition), body.changeNote ?? null);
      await this.db.audit(transaction, user.sub, "workflow", id, "create");
      return { id, version_no: 1 };
    }).catch((error: unknown) => {
      if (typeof error === "object" && error && "number" in error) {
        if (error.number === 2627 || error.number === 2601) throw new ConflictException("Workflow code already exists");
        if (error.number === 547) throw new BadRequestException("Invalid factory or division scope");
      }
      throw error;
    });
  }

  async request(user: UserSession, body: RequestWorkflowDto) {
    if (!this.canRequest(user)) throw new ForbiddenException("A scoped division role is required to request a workflow");
    const scope = { division_id: user.divisionId as number, factory_id: user.factoryId };
    const code = body.code.trim();
    const name = body.name.trim();
    if (!code || !name) throw new BadRequestException("Code and name are required");

    return this.db.transaction(async (transaction) => {
      const result = await transaction.request().query<{ id: number }>`
        INSERT INTO dbo.workflows (code, name, description, division_id, factory_id, created_by)
        OUTPUT INSERTED.id
        VALUES (${code}, ${name}, ${body.description ?? null}, ${scope.division_id}, ${scope.factory_id}, ${user.sub})
      `;
      const { id } = result.recordset[0];
      await this.insertVersion(transaction, id, 1, user.sub, JSON.stringify(body.definition), body.changeNote ?? "Workflow request");
      await transaction.request().query`
        UPDATE dbo.workflow_versions SET status = 'pending_approval'
        WHERE workflow_id = ${id} AND version_no = 1
      `;
      await this.db.audit(transaction, user.sub, "workflow", id, "request");
      return { id, version_no: 1, status: "pending_approval" as const };
    }).catch((error: unknown) => {
      if (typeof error === "object" && error && "number" in error) {
        if (error.number === 2627 || error.number === 2601) throw new ConflictException("Workflow code already exists");
        if (error.number === 547) throw new BadRequestException("Invalid factory or division scope");
      }
      throw error;
    });
  }

  async update(user: UserSession, id: number, body: UpdateWorkflowDto) {
    const name = body.name?.trim();
    if (name === "") throw new BadRequestException("Name is required");
    return this.mutate(user, id, "update", "edit", async (transaction) => {
      await transaction.request().query`
        UPDATE dbo.workflows SET name = COALESCE(${name ?? null}, name),
          description = CASE WHEN ${body.description !== undefined} = 1 THEN ${body.description ?? null} ELSE description END,
          updated_at = GETUTCDATE()
        WHERE id = ${id}
      `;
      return { ok: true };
    });
  }

  async listVersions(user: UserSession, id: number) {
    this.validateId(id);
    const pool = await this.db.jarvis;
    const workflow = await this.findWorkflow(pool.request(), id);
    if (!this.canView(user, workflow)) throw new NotFoundException("Workflow not found");
    const includeUnpublished = this.canReview(user, workflow);
    const result = await pool.request().query`
      SELECT version_no, status, change_note, created_by, created_at, approved_by, approved_at, published_at
      FROM dbo.workflow_versions
      WHERE workflow_id = ${id} AND (${includeUnpublished} = 1 OR published_at IS NOT NULL OR created_by = ${user.sub})
      ORDER BY version_no DESC
    `;
    return result.recordset;
  }

  async getVersion(user: UserSession, id: number, version: number) {
    this.validateId(id);
    const pool = await this.db.jarvis;
    const workflow = await this.findWorkflow(pool.request(), id);
    if (!this.canView(user, workflow)) throw new NotFoundException("Workflow not found");
    const row = await this.findVersion(pool.request(), id, version);
    if (!row.published_at && !this.canReview(user, workflow) && row.created_by !== user.sub) throw new NotFoundException("Version not found");
    return { ...row, definition: JSON.parse(row.definition) };
  }

  async newDraft(user: UserSession, id: number, body: NewDraftDto) {
    return this.mutate(user, id, "new_draft", "edit", async (transaction, workflow) => {
      const versions = await transaction.request().query<{ nextVersion: number; openVersions: number }>`
        SELECT COALESCE(MAX(version_no), 0) + 1 AS nextVersion,
               COALESCE(SUM(CASE WHEN status IN ('draft', 'pending_approval', 'approved') THEN 1 ELSE 0 END), 0) AS openVersions
        FROM dbo.workflow_versions WHERE workflow_id = ${id}
      `;
      const { nextVersion, openVersions } = versions.recordset[0];
      if (openVersions) throw new ConflictException("Workflow already has a draft or a version awaiting publication");
      let definition: string;
      if (body.definition) {
        definition = JSON.stringify(body.definition);
      } else {
        if (workflow.current_version === null) throw new BadRequestException("A definition is required");
        const published = await this.findVersion(transaction.request(), id, workflow.current_version);
        definition = published.definition;
      }
      await this.insertVersion(transaction, id, nextVersion, user.sub, definition, body.changeNote ?? null);
      return { version_no: nextVersion };
    });
  }

  async saveDraft(user: UserSession, id: number, version: number, body: SaveVersionDto) {
    return this.mutate(user, id, "save_draft", "edit", async (transaction) => {
      const draft = await this.findVersion(transaction.request(), id, version);
      if (draft.status !== "draft") throw new ConflictException("Only drafts can be edited");
      await transaction.request().input("definition", sql.NVarChar(sql.MAX), JSON.stringify(body.definition)).query`
        UPDATE dbo.workflow_versions SET definition = @definition, change_note = ${body.changeNote ?? null}
        WHERE workflow_id = ${id} AND version_no = ${version}
      `;
      return { version_no: version };
    });
  }

  async submit(user: UserSession, id: number, version: number) {
    return this.mutate(user, id, "submit", "edit", async (transaction) => {
      const draft = await this.findVersion(transaction.request(), id, version);
      if (draft.status !== "draft") throw new ConflictException("Only drafts can be submitted");
      await transaction.request().query`
        UPDATE dbo.workflow_versions SET status = 'pending_approval'
        WHERE workflow_id = ${id} AND version_no = ${version}
      `;
      return { version_no: version };
    });
  }

  async publish(user: UserSession, id: number, version: number) {
    return this.mutate(user, id, "publish", "publish", async (transaction) => {
      const candidate = await this.findVersion(transaction.request(), id, version);
      if (candidate.status !== "pending_approval" && candidate.status !== "approved") {
        throw new ConflictException("Submit the version before publishing");
      }
      await this.publishVersion(transaction, user.sub, id, version);
      return { version_no: version };
    });
  }

  async rollback(user: UserSession, id: number, version: number) {
    return this.mutate(user, id, "rollback", "publish", async (transaction, workflow) => {
      const target = await this.findVersion(transaction.request(), id, version);
      if (!target.published_at || workflow.current_version === null || version === workflow.current_version) {
        throw new ConflictException("Choose a previously published version");
      }
      const result = await transaction.request().query<{ nextVersion: number }>`
        SELECT MAX(version_no) + 1 AS nextVersion FROM dbo.workflow_versions WHERE workflow_id = ${id}
      `;
      const { nextVersion } = result.recordset[0];
      await this.insertVersion(transaction, id, nextVersion, user.sub, target.definition, `Rollback to version ${version}`);
      await this.publishVersion(transaction, user.sub, id, nextVersion);
      return { version_no: nextVersion };
    });
  }

  async archive(user: UserSession, id: number) {
    return this.mutate(user, id, "archive", "publish", async (transaction) => {
      await transaction.request().query`
        UPDATE dbo.workflows SET status = 'archived', updated_at = GETUTCDATE() WHERE id = ${id}
      `;
      return { ok: true };
    });
  }

  private async mutate<T>(
    user: UserSession, id: number, action: string, permission: "edit" | "publish",
    run: (transaction: sql.Transaction, workflow: Workflow) => Promise<T>,
  ): Promise<T> {
    this.validateId(id);
    return this.db.transaction(async (transaction) => {
      const workflow = await this.findWorkflow(transaction.request(), id, true);
      if (!this.canView(user, workflow)) throw new NotFoundException("Workflow not found");
      const allowed = permission === "edit" ? this.canEdit(user, workflow) : this.canPublish(user, workflow);
      if (!allowed) throw new ForbiddenException();

      const result = await run(transaction, workflow);
      await this.db.audit(transaction, user.sub, "workflow", id, action);
      return result;
    });
  }

  private async findWorkflow(request: sql.Request, id: number, lock = false): Promise<Workflow> {
    const lockHint = lock ? "WITH (UPDLOCK, HOLDLOCK)" : "";
    const result = await request.input("id", sql.Int, id).query<Workflow>(`
      SELECT id, code, name, description, division_id, factory_id, status, current_version
      FROM dbo.workflows ${lockHint} WHERE id = @id AND status = 'active'
    `);
    const workflow = result.recordset[0];
    if (!workflow) throw new NotFoundException("Workflow not found");
    return workflow;
  }

  private async findVersion(request: sql.Request, id: number, version: number): Promise<Version> {
    this.validateId(version);
    const result = await request.query<Version>`
      SELECT version_no, definition, status, published_at, created_by
      FROM dbo.workflow_versions WHERE workflow_id = ${id} AND version_no = ${version}
    `;
    const row = result.recordset[0];
    if (!row) throw new NotFoundException("Version not found");
    return row;
  }

  private async insertVersion(
    transaction: sql.Transaction, id: number, version: number, userId: number,
    definition: string, changeNote: string | null,
  ) {
    await transaction.request().input("definition", sql.NVarChar(sql.MAX), definition).query`
      INSERT INTO dbo.workflow_versions (workflow_id, version_no, definition, change_note, created_by)
      VALUES (${id}, ${version}, @definition, ${changeNote}, ${userId})
    `;
  }

  private async publishVersion(transaction: sql.Transaction, userId: number, id: number, version: number) {
    await transaction.request().query`
      UPDATE dbo.workflow_versions SET status = 'archived' WHERE workflow_id = ${id} AND status = 'published';

      UPDATE dbo.workflow_versions
      SET status = 'published', approved_by = ${userId}, approved_at = GETUTCDATE(), published_at = GETUTCDATE()
      WHERE workflow_id = ${id} AND version_no = ${version};

      UPDATE dbo.workflows SET current_version = ${version}, updated_at = GETUTCDATE() WHERE id = ${id};
    `;
  }

  private canView(user: UserSession, workflow: WorkflowScope): boolean {
    return (user.divisionId === workflow.division_id &&
        (workflow.factory_id === null || user.factoryId === workflow.factory_id)) ||
      user.scopes.some(({ role, divisionId, factoryId }) => {
        const crossDivision = role === "it_admin" || role === "cross_division_editor";
        if (!crossDivision && !["division_viewer", "division_editor", "division_approver"].includes(role)) {
          return false;
        }
        const scopeDivision = divisionId ?? (crossDivision ? null : user.divisionId);
        return (scopeDivision === workflow.division_id || (scopeDivision === null && crossDivision)) &&
          (workflow.factory_id === null || factoryId === null || factoryId === workflow.factory_id);
      });
  }

  private canEdit(user: UserSession, workflow: WorkflowScope): boolean {
    return user.scopes.some(({ role, divisionId, factoryId }) => {
      const matchesRole = role === "cross_division_editor" ||
        (role === "division_editor" && user.divisionId === workflow.division_id);
      return matchesRole && (divisionId === null || divisionId === workflow.division_id) &&
        (factoryId === null || factoryId === workflow.factory_id);
    });
  }

  private canRequest(user: UserSession): boolean {
    if (user.divisionId === null) return false;
    return user.scopes.some(({ role, divisionId, factoryId }) =>
      ["division_viewer", "division_editor", "division_approver"].includes(role) &&
      (divisionId ?? user.divisionId) === user.divisionId &&
      (factoryId === null || factoryId === user.factoryId),
    );
  }

  private canPublish(user: UserSession, workflow: WorkflowScope): boolean {
    return user.scopes.some(({ role, divisionId, factoryId }) =>
      (role === "it_admin" || (role === "division_approver" && (divisionId ?? user.divisionId) === workflow.division_id)) &&
      (divisionId === null || divisionId === workflow.division_id) &&
      (factoryId === null || factoryId === workflow.factory_id),
    );
  }

  private canReview(user: UserSession, workflow: WorkflowScope): boolean {
    return this.canEdit(user, workflow) || this.canPublish(user, workflow);
  }

  private validateFilter(id?: number) {
    if (id !== undefined) this.validateId(id);
  }

  private validateId(id: number) {
    if (id < 1 || id > 2147483647) throw new BadRequestException("ID must be a positive SQL integer");
  }
}

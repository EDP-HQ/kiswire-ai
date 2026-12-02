import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Request, Transaction } from "mssql";
import { CollectionObject, DbService } from "../db/db.service";

const entity = "db1_column_access";
type Actor = { userId: number; name: string };
type Decision = "approved" | "rejected" | "verified";
type AccessRequest = {
  id: string;
  object: CollectionObject;
  columns: { id: number; name: string }[];
  reason: string;
  status: "requested" | Decision;
  timeline: { status: "requested" | Decision; actor: Actor; at: string }[];
};

@Injectable()
export class ColumnAccessService {
  constructor(private readonly db: DbService) {}

  async list(): Promise<AccessRequest[]> {
    const result = await (await this.db.jarvis).request().query<{ detail: string }>`
      WITH latest AS (
        SELECT id, action, detail, ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY id DESC) AS revision
        FROM dbo.audit_log WHERE entity = ${entity}
      )
      SELECT detail FROM latest WHERE revision = 1 AND (
        action IN ('requested','approved') OR id IN (
          SELECT TOP (25) id FROM latest WHERE revision = 1 AND action IN ('rejected','verified') ORDER BY id DESC
        )
      )
      ORDER BY CASE WHEN action IN ('requested','approved') THEN 0 ELSE 1 END, id DESC;
    `;
    return result.recordset.map(row => JSON.parse(row.detail));
  }

  async submit(objectId: number, columnIds: number[], reason: string, actor: Actor): Promise<AccessRequest> {
    const { object, columns } = await this.db.ksbSampleAccess(objectId);
    const selected = columnIds.map(id => columns.find(column => column.id === id));
    if (selected.some(column => !column || column.readable)) {
      throw new BadRequestException("Select columns that exist and still need read access.");
    }
    const request: AccessRequest = {
      id: randomUUID(), object, columns: selected.map(column => ({ id: column!.id, name: column!.name })),
      reason, status: "requested", timeline: [{ status: "requested", actor, at: new Date().toISOString() }],
    };
    await this.record((await this.db.jarvis).request(), request, actor);
    return request;
  }

  async decide(id: string, decision: Decision, actor: Actor): Promise<AccessRequest> {
    const current = await this.load((await this.db.jarvis).request(), id);
    const expected = decision === "verified" ? "approved" : "requested";
    if (current.status !== expected) throw new ConflictException("This access request has already changed.");
    if (decision !== "rejected") {
      const { object, columns } = await this.db.ksbSampleAccess(current.object.id);
      if (object.schemaName !== current.object.schemaName || object.name !== current.object.name ||
          object.kind !== current.object.kind ||
          current.columns.some(item => !columns.some(column => column.id === item.id && column.name === item.name))) {
        throw new ConflictException("The DB1 object or its columns changed. Submit a new request.");
      }
      if (decision === "verified" &&
          current.columns.some(item => !columns.some(column => column.id === item.id && column.readable))) {
        throw new ConflictException("The DB1 reader still needs SELECT on the approved columns.");
      }
    }
    return this.db.transaction(async (transaction: Transaction) => {
      const locked = await this.load(transaction.request(), id, true);
      if (locked.status !== expected) throw new ConflictException("This access request has already changed.");
      locked.status = decision;
      locked.timeline.push({ status: decision, actor, at: new Date().toISOString() });
      await this.record(transaction.request(), locked, actor);
      return locked;
    });
  }

  private async load(sql: Request, id: string, lock = false): Promise<AccessRequest> {
    const query = lock
      ? await sql.query<{ detail: string }>`
          SELECT TOP (1) detail FROM dbo.audit_log WITH (UPDLOCK, HOLDLOCK)
          WHERE entity = ${entity} AND entity_id = ${id} ORDER BY id DESC;
        `
      : await sql.query<{ detail: string }>`
          SELECT TOP (1) detail FROM dbo.audit_log
          WHERE entity = ${entity} AND entity_id = ${id} ORDER BY id DESC;
        `;
    if (!query.recordset[0]) throw new NotFoundException("DB1 access request not found.");
    return JSON.parse(query.recordset[0].detail);
  }

  private async record(sql: Request, request: AccessRequest, actor: Actor) {
    const detail = JSON.stringify(request);
    await sql.query`
      INSERT INTO dbo.audit_log (user_id, entity, entity_id, action, detail)
      VALUES (${actor.userId}, ${entity}, ${request.id}, ${request.status}, ${detail});
    `;
  }
}

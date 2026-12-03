import { BadRequestException, ConflictException, Injectable, MethodNotAllowedException, NotFoundException } from "@nestjs/common";
import * as sql from "mssql";
import { DbService } from "../db/db.service";
import { Field, Resource, resources } from "./data-resources";

type RecordKey = Record<string, string | number>;

@Injectable()
export class AdminDataService {
  constructor(private readonly db: DbService) {}

  catalog() {
    return Object.entries(resources).map(([table, resource]) => ({
      table,
      key: Object.keys(resource.key),
      create: resource.fields ?? null,
      update: resource.update ?? [],
    }));
  }

  async list(table: string, offset: unknown, limit: unknown) {
    const resource = this.getResource(table);
    const start = this.pageNumber(offset, "offset", 0, 0, 2147483647);
    const count = this.pageNumber(limit, "limit", 25, 1, 100);
    const order = Object.keys(resource.key).map((name) => `[${name}]`).join(", ");
    const columns = resource.columns ?? "*";
    const result = await (await this.db.jarvis).request()
      .input("start", sql.BigInt, start)
      .input("end", sql.BigInt, start + count + 1)
      .query(`
        SELECT * FROM (
          SELECT ${columns}, ROW_NUMBER() OVER (ORDER BY ${order}) AS page_row
          FROM dbo.[${table}]
        ) AS page
        WHERE page_row > @start AND page_row <= @end
        ORDER BY page_row
      `);
    return {
      items: result.recordset.slice(0, count).map(({ page_row: _, ...row }) => row),
      nextOffset: result.recordset.length > count ? start + count : null,
    };
  }

  async get(table: string, key: string) {
    const resource = this.getResource(table);
    const request = (await this.db.jarvis).request();
    const where = this.bindKey(request, resource, key);
    const result = await request.query(`SELECT ${resource.columns ?? "*"} FROM dbo.[${table}] WHERE ${where}`);
    if (!result.recordset.length) throw new NotFoundException("Record not found");
    return result.recordset[0];
  }

  async create(table: string, body: unknown, actor: number) {
    const resource = this.getResource(table);
    if (!resource.fields) throw new MethodNotAllowedException();
    const fields = resource.fields;
    const values = this.bodyFields(body, fields, Object.keys(fields));
    for (const [name, field] of Object.entries(fields)) {
      if (field.required && !values.has(name)) throw new BadRequestException(`${name} is required`);
    }
    return this.db.transaction(async (transaction) => {
      if (table === "factories") await this.checkFactoryGroup(transaction, values.get("sign_in_group_id"));
      const request = transaction.request();
      for (const [name, field] of Object.entries(fields)) {
        if (values.has(name)) this.bind(request, name, field, values.get(name));
        else if (resource.insertCondition && field.nullable) this.bind(request, name, field, null);
      }
      const columns = [...values.keys()];
      if (resource.createdBy) {
        request.input("created_by", sql.Int, actor);
        columns.push("created_by");
      }
      const condition = resource.insertCondition ? `WHERE ${resource.insertCondition}` : "";
      const result = await request.query<RecordKey>(`
        INSERT INTO dbo.[${table}] (${columns.map((name) => `[${name}]`).join(", ")})
        OUTPUT ${this.outputKey(resource)}
        SELECT ${columns.map((name) => `@${name}`).join(", ")} ${condition}
      `);
      const key = result.recordset[0];
      if (!key) throw new BadRequestException("Linked records must match the record's scope");
      await this.db.audit(transaction, actor, table, this.formatKey(resource, key), "create");
      return key;
    }).catch(this.rethrowWriteError);
  }

  async update(table: string, key: string, body: unknown, actor: number) {
    const resource = this.getResource(table);
    if (!resource.fields || !resource.update) throw new MethodNotAllowedException();
    const fields = resource.fields;
    const values = this.bodyFields(body, fields, resource.update);
    return this.db.transaction(async (transaction) => {
      const request = transaction.request();
      const where = this.bindKey(request, resource, key);
      if (table === "factories") await this.checkFactoryGroup(transaction, values.get("sign_in_group_id"), Number(key));
      const assignments = [];
      for (const [name, value] of values) {
        this.bind(request, name, fields[name], value);
        assignments.push(`[${name}] = @${name}`);
      }
      if (resource.updatedAt) assignments.push("updated_at = GETUTCDATE()");
      const result = await request.query<RecordKey>(`
        UPDATE dbo.[${table}] SET ${assignments.join(", ")}
        OUTPUT ${this.outputKey(resource)}
        WHERE ${where}${resource.updateCondition ? ` AND (${resource.updateCondition})` : ""}
      `);
      const updated = result.recordset[0];
      if (!updated) {
        if (resource.updateCondition) {
          const existing = await request.query(`SELECT 1 FROM dbo.[${table}] WHERE ${where}`);
          if (existing.recordset.length) throw new ConflictException("Record cannot be edited in its current state");
        }
        throw new NotFoundException("Record not found");
      }
      await this.db.audit(transaction, actor, table, this.formatKey(resource, updated), "update");
      return updated;
    }).catch(this.rethrowWriteError);
  }

  private async checkFactoryGroup(transaction: sql.Transaction, groupId: unknown, factoryId = 0) {
    if (groupId == null) return;
    if (typeof groupId !== "string" || !/^[0-9]{2}$/.test(groupId)) {
      throw new BadRequestException("Sign-in Group ID must be two digits.");
    }
    const { recordset: [owner] } = await transaction.request()
      .input("groupId", sql.NVarChar(2), groupId)
      .input("factoryId", sql.Int, factoryId)
      .query<{ code: string }>(`SELECT code FROM dbo.factories WITH (UPDLOCK, HOLDLOCK, INDEX(IX_factories_sign_in_group))
              WHERE sign_in_group_id = @groupId AND id <> @factoryId`);
    if (owner) {
      throw new ConflictException(
        `Sign-in Group ID ${groupId} is assigned to factory code ${owner.code}. Clear it from that factory before assigning it here.`,
      );
    }
  }

  private getResource(table: string): Resource {
    if (!Object.hasOwn(resources, table)) throw new NotFoundException("Unknown data resource");
    return resources[table];
  }

  private bodyFields(body: unknown, fields: Readonly<Record<string, Field>>, allowed: readonly string[]) {
    if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length) {
      throw new BadRequestException("Expected a non-empty JSON object");
    }
    const values = new Map(Object.entries(body));
    for (const [name, value] of values) {
      if (!allowed.includes(name)) throw new BadRequestException(`Field ${name} cannot be written`);
      if (value === null && !fields[name].nullable) throw new BadRequestException(`${name} cannot be null`);
    }
    return values;
  }

  private bindKey(request: sql.Request, resource: Resource, key: string) {
    const parts = key.split(":");
    const fields = Object.entries(resource.key);
    if (parts.length !== fields.length) throw new BadRequestException("Invalid record key");
    return fields.map(([name, field], index) => {
      const part = parts[index];
      const value = field.type === "int" && /^\d{1,10}$/.test(part) ? Number(part) : part;
      const parameter = `key_${index}`;
      this.bind(request, parameter, field, value);
      return `[${name}] = @${parameter}`;
    }).join(" AND ");
  }

  private outputKey(resource: Resource) {
    return Object.entries(resource.key).map(([name, field]) => field.type === "bigint"
      ? `CONVERT(varchar(20), INSERTED.[${name}]) AS [${name}]`
      : `INSERTED.[${name}]`).join(", ");
  }

  private formatKey(resource: Resource, key: RecordKey) {
    return Object.keys(resource.key).map((name) => key[name]).join(":");
  }

  private pageNumber(value: unknown, name: string, fallback: number, min: number, max: number) {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^\d{1,10}$/.test(value) || Number(value) < min || Number(value) > max) {
      throw new BadRequestException(`${name} must be an integer between ${min} and ${max}`);
    }
    return Number(value);
  }

  private bind(request: sql.Request, name: string, field: Field, value: unknown) {
    const invalid = () => new BadRequestException(`Invalid value for ${name}`);
    switch (field.type) {
      case "int":
        if (value !== null && (typeof value !== "number" || !Number.isInteger(value) ||
            value < (field.min ?? 1) || value > (field.max ?? 2147483647))) throw invalid();
        return request.input(name, sql.Int, value);
      case "bigint": {
        const digits = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : value;
        if (digits !== null && (typeof digits !== "string" || !/^\d{1,19}$/.test(digits) ||
            BigInt(digits) < BigInt(field.min ?? 1) || BigInt(digits) > 9223372036854775807n)) throw invalid();
        return request.input(name, sql.BigInt, digits);
      }
      case "uuid":
        if (value !== null && (typeof value !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))) throw invalid();
        return request.input(name, sql.UniqueIdentifier, value);
      case "bit":
        if (typeof value !== "boolean") throw invalid();
        return request.input(name, sql.Bit, value);
      case "decimal":
        if (value !== null && (typeof value !== "number" || !Number.isFinite(value) ||
            value < (field.min ?? -99999999999999) || value > (field.max ?? 99999999999999))) throw invalid();
        return request.input(name, sql.Decimal(18, 4), value);
      case "json": {
        if (value === null) return request.input(name, sql.NVarChar(sql.MAX), null);
        const json = typeof value === "string" ? value : JSON.stringify(value);
        if (!json || json.length > 65536) throw invalid();
        try { JSON.parse(json); } catch { throw invalid(); }
        return request.input(name, sql.NVarChar(sql.MAX), json);
      }
      case "text":
        if (value !== null && (typeof value !== "string" || value.length > (field.length ?? 0) ||
            (field.required && !value.trim()) || (field.values && !field.values.includes(value)))) throw invalid();
        return request.input(name, sql.NVarChar(field.length! > 4000 ? sql.MAX : field.length), value);
    }
  }

  private rethrowWriteError(error: unknown): never {
    if (error instanceof sql.RequestError) {
      if (error.number === 2601 || error.number === 2627) throw new ConflictException("Record already exists");
      if (error.number === 547) throw new BadRequestException("Record violates a database constraint");
    }
    throw error;
  }
}

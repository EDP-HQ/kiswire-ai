import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { CatalogObject, DbService } from "../db/db.service";

type Tag = { factories: number[]; divisions: number[]; roles: number[]; reason: string };
type Choice = { id: number; code: string; name: string };
type Stored = { object_key: string; draft_run_id: string; draft: string | null; reviewed: string | null; version: number };
type Choices = { factories: Choice[]; divisions: Choice[]; roles: Choice[] };
type PendingObject = { key: string; object: CatalogObject };
type DatabaseProgress = { name: string; total: number; classified: number };
type CatalogJob = {
  id: string; state: "running" | "completed" | "incomplete" | "stopped";
  databases: DatabaseProgress[]; failed: number; stopRequested: boolean;
};

function storedTag(json: string): Tag {
  const tag = JSON.parse(json) as Omit<Tag, "roles"> & { roles?: number[] };
  return { ...tag, roles: tag.roles ?? [] };
}

function readIds(value: unknown, choices: Choice[], strict: boolean) {
  if (!Array.isArray(value) || value.length > 128) throw new Error("Invalid tags");
  const allowed = new Set(choices.map(c => c.id));
  if (value.some(id => !Number.isSafeInteger(id) || !allowed.has(id)) && strict) throw new Error("Unknown tag");
  return [...new Set(value.filter((id): id is number => Number.isSafeInteger(id) && allowed.has(id)))];
}
function readTag(input: unknown, choices: Choices, strict: boolean): Tag {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid classification");
  const { factories, divisions, roles, reason } = input as Record<string, unknown>;
  if (typeof reason !== "string" || !reason.trim() || reason.length > 600) throw new Error("Invalid reason");
  return {
    factories: readIds(factories, choices.factories, strict),
    divisions: readIds(divisions, choices.divisions, strict),
    roles: readIds(roles, choices.roles, strict),
    reason: reason.trim(),
  };
}

@Injectable()
export class TableCatalogService {
  private busy = false;
  private handoff?: { id: string; secret: string; payload: unknown; used: boolean };
  private job?: CatalogJob;

  source(id: string, authorization?: string) {
    const run = this.handoff;
    const supplied = Buffer.from(authorization ?? "");
    const expected = Buffer.from("Bearer " + (run?.secret ?? ""));
    if (!run || run.id !== id || run.used || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new ForbiddenException("Classification capability is invalid or used.");
    }
    run.used = true;
    return run.payload;
  }

  private async event(actor: number, runId: string, action: string, count: number) {
    await (await this.db.jarvis).request().query`
      INSERT INTO dbo.audit_log (user_id, entity, entity_id, action, detail)
      VALUES (${actor}, 'table_catalog', ${runId}, ${action}, ${JSON.stringify({ count })});
    `;
  }
  constructor(private readonly db: DbService, private readonly config: ConfigService) {}

  private key(o: CatalogObject) {
    return createHash("sha256").update(JSON.stringify([
      this.config.get<string>("KSB_SERVER") ?? "", this.config.get<string>("KSB_PORT") ?? "",
      o.databaseName, o.schemaName, o.name, o.id, o.createdAt,
    ])).digest("hex");
  }

  private async choices(): Promise<Choices> {
    const pool = await this.db.jarvis;
    const [factories, divisions, roles] = await Promise.all([
      pool.request().query<Choice>`SELECT id, code, name FROM dbo.factories WHERE is_active = 1 ORDER BY name`,
      pool.request().query<Choice>`SELECT id, code, name FROM dbo.divisions WHERE is_active = 1 ORDER BY name`,
      pool.request().query<Choice>`SELECT id, code, COALESCE(NULLIF(description, ''), code) AS name FROM dbo.roles ORDER BY code`,
    ]);
    return { factories: factories.recordset, divisions: divisions.recordset, roles: roles.recordset };
  }

  private async saved() {
    const { recordset } = await (await this.db.jarvis).request().query<Stored>`
      SELECT object_key, draft_run_id, draft, reviewed, version FROM dbo.it_catalog_classifications
    `;
    return new Map(recordset.map(r => [r.object_key, r]));
  }

  private databaseProgress(objects: CatalogObject[], saved: Map<string, Stored>) {
    const progress = new Map<string, DatabaseProgress>();
    for (const object of objects) {
      const entry = progress.get(object.databaseName) ?? { name: object.databaseName, total: 0, classified: 0 };
      entry.total++;
      if (saved.has(this.key(object))) entry.classified++;
      progress.set(object.databaseName, entry);
    }
    return progress;
  }

  private checkChoices(choices: Choices) {
    if (!choices.factories.length || !choices.divisions.length || !choices.roles.length) {
      throw new ConflictException("Set up factories, divisions and roles before classifying catalog objects.");
    }
  }

  async list() {
    const [catalog, choices, saved, history] = await Promise.all([
      this.db.discoverKsbCatalog(), this.choices(), this.saved(),
      (await this.db.jarvis).request().query<{ id: number; action: string; entity_id: string; created_at: Date }>`
        SELECT TOP (30) id, action, entity_id, created_at FROM dbo.audit_log
        WHERE entity = 'table_catalog' ORDER BY id DESC
      `,
    ]);
    const progress = this.databaseProgress(catalog.objects, saved);
    return {
      ...choices, job: this.progress(), history: history.recordset,
      databases: catalog.databases.map(source => ({ ...source, classified: progress.get(source.name)?.classified ?? 0 })),
      items: catalog.objects.map(o => {
        const key = this.key(o);
        const row = saved.get(key);
        return { key, name: o.name, schemaName: o.schemaName, databaseName: o.databaseName, kind: o.kind,
          runId: row?.draft ? row.draft_run_id : null,
          draft: row?.draft ? storedTag(row.draft) : null,
          reviewed: row?.reviewed ? storedTag(row.reviewed) : null, version: row?.version ?? 0 };
      }),
    };
  }

  async classify(keys: string[], actor: number) {
    if (this.busy || this.job?.state === "running") throw new ConflictException("A classification is already running.");
    this.busy = true;
    try {
      const [catalog, choices, existing] = await Promise.all([this.db.discoverKsbCatalog(), this.choices(), this.saved()]);
      this.checkChoices(choices);
      const byKey = new Map(catalog.objects.map(o => [this.key(o), o]));
      if (keys.some(key => !byKey.has(key))) throw new BadRequestException("Some objects are no longer visible. Refresh the catalog.");
      const pending = keys.filter(key => !existing.has(key)).map(key => ({ key, object: byKey.get(key)! }));
      return await this.classifyPending(pending, choices, actor);
    } finally {
      this.busy = false;
    }
  }

  progress() {
    return this.job ?? null;
  }

  stopAll() {
    if (this.job?.state === "running") this.job.stopRequested = true;
    return this.progress();
  }

  async startAll(actor: number) {
    if (this.job?.state === "running") return this.job;
    if (this.busy) throw new ConflictException("Wait for the current classification batch to finish.");
    this.busy = true;
    try {
      const [catalog, choices, saved] = await Promise.all([this.db.discoverKsbCatalog(), this.choices(), this.saved()]);
      this.checkChoices(choices);
      const stats = this.databaseProgress(catalog.objects, saved);
      for (const database of catalog.databases) {
        if (database.status === "available" && !stats.has(database.name)) {
          stats.set(database.name, { name: database.name, total: 0, classified: 0 });
        }
      }
      const queues = new Map<string, PendingObject[]>();
      for (const object of catalog.objects) {
        const key = this.key(object);
        if (saved.has(key)) continue;
        const queue = queues.get(object.databaseName) ?? [];
        queue.push({ key, object });
        queues.set(object.databaseName, queue);
      }
      const job: CatalogJob = { id: randomUUID(), state: queues.size ? "running" : "completed",
        databases: [...stats.values()], failed: 0, stopRequested: false };
      if (queues.size) await this.event(actor, job.id, "bulk_started", [...queues.values()].reduce((sum, queue) => sum + queue.length, 0));
      this.job = job;
      if (queues.size) void this.runAll(job, queues, stats, choices, actor);
      return job;
    } finally {
      this.busy = false;
    }
  }

  private async runAll(job: CatalogJob, queues: Map<string, PendingObject[]>, stats: Map<string, DatabaseProgress>, choices: Choices, actor: number) {
    let consecutiveFailures = 0;
    let saved = 0;
    const classify = async (objects: PendingObject[], database: DatabaseProgress) => {
      const result = await this.classifyPending(objects, choices, actor);
      saved += result.saved;
      database.classified += result.saved;
      consecutiveFailures = 0;
    };
    try {
      for (let offset = 0; queues.size && !job.stopRequested && consecutiveFailures < 5; offset += 2) {
        for (const [name, queue] of queues) {
          if (job.stopRequested || consecutiveFailures >= 5) break;
          const batch = queue.slice(offset, offset + 2);
          if (offset + batch.length >= queue.length) queues.delete(name);
          const database = stats.get(name)!;
          try {
            await classify(batch, database);
          } catch {
            for (const item of batch) {
              if (job.stopRequested || consecutiveFailures >= 5) break;
              try { await classify([item], database); }
              catch { job.failed++; consecutiveFailures++; }
            }
          }
        }
      }
      job.state = job.stopRequested ? "stopped" : queues.size || job.failed ? "incomplete" : "completed";
    } catch {
      job.state = "incomplete";
    } finally {
      await this.event(actor, job.id, "bulk_" + job.state, saved).catch(() => undefined);
    }
  }

  private async classifyPending(pending: PendingObject[], choices: Choices, actor: number) {
    if (!pending.length) return { saved: 0 };
    try {
      const idsByDatabase = new Map<string, number[]>();
      for (const { object } of pending) {
        const ids = idsByDatabase.get(object.databaseName) ?? [];
        ids.push(object.id);
        idsByDatabase.set(object.databaseName, ids);
      }
      const metadata = await Promise.all([...idsByDatabase].map(([database, ids]) => this.db.ksbCatalogMetadata(database, ids)));
      const byObjectKey = new Map(metadata.flat().map(row => [this.key(row), row]));
      const objects = pending.map(({ key, object }, index) => {
        const meta = byObjectKey.get(key);
        if (!meta || meta.kind !== object.kind) throw new ConflictException("A source object changed. Refresh the catalog.");
        return { index, database: object.databaseName, schema: object.schemaName, name: object.name,
          kind: object.kind, columns: meta.columns, parameters: meta.parameters };
      });

      let drafts: Tag[];
      const runId = randomUUID();
      const secret = randomUUID() + randomUUID();
      await this.event(actor, runId, "started", pending.length);
      try {
        const base = this.config.get<string>("OPENJARVIS_INTERNAL_URL") ?? "http://127.0.0.1:8000";
        this.handoff = { id: runId, secret, payload: { ...choices, objects }, used: false };
        const response = await fetch(new URL("/table-catalog/" + runId, base), {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(98_000),
          headers: { Authorization: "Bearer " + secret },
        });
        if (!response.ok || !this.handoff.used) throw new Error("Model request failed");
        const parsed = await response.json() as { items?: Array<Record<string, unknown>> };
        if (!Array.isArray(parsed.items) || parsed.items.length !== pending.length) throw new Error("Incomplete batch");
        const byIndex = new Map(parsed.items.map(item => [item.index, item]));
        drafts = pending.map((_, i) => readTag(byIndex.get(i), choices, true));
      } catch {
        await this.event(actor, runId, "failed", pending.length);
        throw new ServiceUnavailableException("The local AI did not return a valid batch. Nothing from this batch was saved. Check Ollama and retry.");
      }

      const count = await this.db.transaction(async transaction => {
        let inserted = 0;
        for (const [i, { key }] of pending.entries()) {
          const result = await transaction.request().query`
            INSERT INTO dbo.it_catalog_classifications (object_key, draft_run_id, draft, updated_by)
            SELECT ${key}, ${runId}, ${JSON.stringify(drafts[i])}, ${actor}
            WHERE NOT EXISTS (
              SELECT 1 FROM dbo.it_catalog_classifications WITH (UPDLOCK, HOLDLOCK) WHERE object_key = ${key}
            )
          `;
          inserted += result.rowsAffected[0] ?? 0;
        }
        await transaction.request().query`
          INSERT INTO dbo.audit_log (user_id, entity, entity_id, action, detail)
          VALUES (${actor}, 'table_catalog', ${runId}, 'completed', ${JSON.stringify({ count: inserted })});
        `;
        return inserted;
      }).catch(async error => {
        await this.event(actor, runId, "save_failed", pending.length).catch(() => undefined);
        throw error;
      });
      return { saved: count, runId };
    } finally {
      this.handoff = undefined;
    }
  }

  async review(key: string, version: number, tags: unknown, actor: number) {
    const { objects } = await this.db.discoverKsbCatalog();
    const object = objects.find(o => this.key(o) === key);
    if (!object) throw new NotFoundException("This catalog object is no longer visible.");
    const choices = await this.choices();
    let reviewed: Tag;
    try { reviewed = readTag(tags, choices, true); }
    catch { throw new BadRequestException("Use valid factory, division and role tags and provide a review note."); }
    const newClassification = version === 0;
    const result = await this.db.transaction(async transaction => {
      const stored = newClassification
        ? await transaction.request().query<{ draft_run_id: string }>`
            INSERT INTO dbo.it_catalog_classifications (object_key, draft_run_id, draft, reviewed, updated_by)
            OUTPUT INSERTED.draft_run_id
            SELECT ${key}, ${randomUUID()}, NULL, ${JSON.stringify(reviewed)}, ${actor}
            WHERE NOT EXISTS (
              SELECT 1 FROM dbo.it_catalog_classifications WITH (UPDLOCK, HOLDLOCK) WHERE object_key = ${key}
            )
          `
        : await transaction.request().query<{ draft_run_id: string }>`
            UPDATE dbo.it_catalog_classifications
            SET reviewed = ${JSON.stringify(reviewed)}, version = version + 1, updated_by = ${actor}, updated_at = GETUTCDATE()
            OUTPUT INSERTED.draft_run_id
            WHERE object_key = ${key} AND version = ${version}
          `;
      const saved = stored.recordset[0];
      if (!saved) throw new ConflictException("This classification changed. Refresh before saving.");
      const note = JSON.stringify({ objectKey: key, version: version + 1, ...reviewed });
      await transaction.request().query`
        INSERT INTO dbo.audit_log (user_id, entity, entity_id, action, detail)
        VALUES (${actor}, 'table_catalog', ${saved.draft_run_id}, ${newClassification ? "manual_classified" : "reviewed"}, ${note});
      `;
      return { reviewed, version: version + 1 };
    });
    if (newClassification && this.job?.state === "running") {
      const progress = this.job.databases.find(source => source.name === object.databaseName);
      if (progress) progress.classified++;
    }
    return result;
  }
}


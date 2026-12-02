import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { CollectionObject, CollectionPreview, DbService } from "../db/db.service";

const entity = "collection_run";
const runTimeoutMs = 90_000;

type Metadata = { tables: number; views: number };
type CollectionRun = {
  id: string;
  userId: number;
  user: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  status: "running" | "completed" | "partial" | "failed" | "interrupted";
  commands: number;
  apiCalls: number;
  filesCreated: number;
  metadata: Metadata | null;
  objectId?: number;
  sample?: { object: CollectionObject; rowCount: number; columns: string[] };
  summary: string | null;
  summarySource: "ollama" | "system" | null;
};
type ActiveRun = {
  run: CollectionRun;
  capability: string;
  stage: "started" | "collecting" | "summarizing";
  preview?: CollectionPreview;
  sourceError?: string;
};

@Injectable()
export class CollectionService {
  private active: ActiveRun | undefined;

  constructor(private readonly db: DbService, private readonly config: ConfigService) {}

  async list() {
    const rows = await (await this.db.jarvis).request().query<{ detail: string }>`
      WITH events AS (
        SELECT id, detail, ROW_NUMBER() OVER (
          PARTITION BY entity_id ORDER BY CASE WHEN action = 'finished' THEN 0 ELSE 1 END, id DESC
        ) AS revision
        FROM dbo.audit_log WHERE entity = ${entity}
      )
      SELECT TOP (25) detail FROM events WHERE revision = 1 ORDER BY id DESC;
    `;
    const runs = rows.recordset.map(({ detail }) => {
      const run: CollectionRun = JSON.parse(detail);
      if (run.status === "running" && Date.now() - Date.parse(run.startedAt) > runTimeoutMs + 30_000) {
        return { ...run, status: "interrupted" as const };
      }
      return run;
    });
    return { configured: this.db.ksbCollectionConfigured, runs };
  }

  objects() {
    return this.db.listKsbCollectionObjects();
  }

  sampleAccess(objectId: number) {
    return this.db.ksbSampleAccess(objectId);
  }

  async run(userId: number, user: string, objectId?: number): Promise<CollectionRun & { preview?: CollectionPreview }> {
    if (this.active) throw new ConflictException("A KSB collection is already running.");
    if (!this.db.ksbCollectionConfigured) {
      throw new ServiceUnavailableException("Configure a separate read-only KSB collection login.");
    }
    const started = performance.now();
    const run: CollectionRun = {
      id: randomUUID(), userId, user, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null,
      status: "running", commands: 0, apiCalls: 1, filesCreated: 0,
      metadata: null, summary: null, summarySource: null,
      ...(objectId !== undefined && { objectId }),
    };
    const active: ActiveRun = { run, capability: randomUUID(), stage: "started" };
    this.active = active;
    try {
      await this.record(run, "started");
      let summary: string | undefined;
      try {
        const base = this.config.get<string>("OPENJARVIS_INTERNAL_URL") ?? "http://127.0.0.1:8000";
        const reply = await fetch(new URL(`/collections/${run.id}`, base), {
          method: "POST",
          headers: { Authorization: `Bearer ${active.capability}` },
          redirect: "error",
          signal: AbortSignal.timeout(runTimeoutMs),
        });
        if (reply.ok && active.stage === "summarizing") {
          const result: { summary?: unknown } = await reply.json();
          if (typeof result.summary === "string") summary = result.summary.trim().slice(0, 2000);
        }
      } catch {
        // Persist the facts already collected if OpenJarvis fails or times out.
      }
      run.status = run.metadata || run.sample ? (summary ? "completed" : "partial") : "failed";
      run.summarySource = summary ? "ollama" : "system";
      run.summary = summary || active.sourceError || this.systemSummary(run);
      run.finishedAt = new Date().toISOString();
      run.durationMs = Math.round(performance.now() - started);
      await this.record(run, "finished");
      return active.preview ? { ...run, preview: active.preview } : run;
    } finally {
      this.active = undefined;
    }
  }

  async readSource(id: string, authorization?: string) {
    const active = this.requireActive(id, authorization, "started");
    active.stage = "collecting";
    active.run.apiCalls++;
    await this.record(active.run, "collecting");
    this.requireActive(id, authorization, "collecting");
    const beforeQuery = async () => {
      this.requireActive(id, authorization, "collecting");
      active.run.commands++;
      await this.record(active.run, "querying");
      this.requireActive(id, authorization, "collecting");
    };
    const { run } = active;
    if (run.objectId !== undefined) {
      let preview: CollectionPreview;
      try {
        preview = await this.db.collectKsbSample(run.objectId, beforeQuery);
      } catch (error) {
        if (error instanceof ForbiddenException || error instanceof NotFoundException) {
          active.sourceError = error.message;
        }
        throw error;
      }
      this.requireActive(id, authorization, "collecting");
      active.preview = preview;
      run.sample = { object: preview.object, rowCount: preview.rows.length, columns: preview.columns };
      await this.record(run, "collected");
      return {
        kind: "sample",
        object: preview.object,
        rowCount: preview.rows.length,
        columns: preview.columns.map((name, index) => ({
          name,
          populated: preview.rows.filter(row => row[index] !== null).length,
        })),
      };
    }
    const metadata = await this.db.collectKsbMetadata(beforeQuery);
    this.requireActive(id, authorization, "collecting");
    active.run.metadata = metadata;
    await this.record(active.run, "collected");
    return active.run.metadata;
  }

  async startSummary(id: string, authorization?: string) {
    const active = this.requireActive(id, authorization, "collecting");
    if (!active.run.metadata && !active.run.sample) throw new ConflictException();
    active.stage = "summarizing";
    active.run.apiCalls += 2;
    await this.record(active.run, "summarizing");
    this.requireActive(id, authorization, "summarizing");
    return { ready: true };
  }

  private requireActive(id: string, authorization: string | undefined, stage: ActiveRun["stage"]): ActiveRun {
    const active = this.active;
    const token = /^Bearer ([0-9a-f-]{36})$/.exec(authorization ?? "")?.[1];
    if (!active || active.run.id !== id || !token ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(active.capability))) {
      throw new UnauthorizedException();
    }
    if (active.stage !== stage || active.run.finishedAt) throw new ConflictException();
    return active;
  }

  private async record(run: CollectionRun, action: string) {
    const detail = JSON.stringify(run);
    await (await this.db.jarvis).request().query`
      INSERT INTO dbo.audit_log (user_id, entity, entity_id, action, detail)
      VALUES (${run.userId}, ${entity}, ${run.id}, ${action}, ${detail});
    `;
  }

  private systemSummary(run: CollectionRun): string {
    if (run.sample) {
      return `DB1 returned ${run.sample.rowCount} sample rows from ${run.sample.object.schemaName}.${run.sample.object.name}. AI summary unavailable.`;
    }
    if (run.metadata) {
      return `KSB reported ${run.metadata.tables} visible tables and ${run.metadata.views} visible views. AI summary unavailable.`;
    }
    return "DB1 collection failed. Verify the read-only SQL connection and OpenJarvis service.";
  }
}

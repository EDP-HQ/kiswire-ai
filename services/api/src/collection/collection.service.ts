import { ConflictException, Injectable, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { DbService } from "../db/db.service";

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
  summary: string | null;
  summarySource: "ollama" | "system" | null;
};
type ActiveRun = {
  run: CollectionRun;
  capability: string;
  stage: "started" | "collecting" | "summarizing";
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

  async run(userId: number, user: string): Promise<CollectionRun> {
    if (this.active) throw new ConflictException("A KSB collection is already running.");
    if (!this.db.ksbCollectionConfigured) {
      throw new ServiceUnavailableException("Configure a separate read-only KSB collection login.");
    }
    const started = performance.now();
    const run: CollectionRun = {
      id: randomUUID(), userId, user, startedAt: new Date().toISOString(), finishedAt: null, durationMs: null,
      status: "running", commands: 0, apiCalls: 1, filesCreated: 0,
      metadata: null, summary: null, summarySource: null,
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
      run.status = run.metadata ? (summary ? "completed" : "partial") : "failed";
      run.summarySource = summary ? "ollama" : "system";
      run.summary = summary || (run.metadata
        ? `KSB reported ${run.metadata.tables} visible tables and ${run.metadata.views} visible views. AI summary unavailable.`
        : "KSB metadata collection failed. Verify the read-only SQL connection and OpenJarvis service.");
      run.finishedAt = new Date().toISOString();
      run.durationMs = Math.round(performance.now() - started);
      await this.record(run, "finished");
      return run;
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
    const metadata = await this.db.collectKsbMetadata(async () => {
      this.requireActive(id, authorization, "collecting");
      active.run.commands++;
      await this.record(active.run, "querying");
      this.requireActive(id, authorization, "collecting");
    });
    this.requireActive(id, authorization, "collecting");
    active.run.metadata = metadata;
    await this.record(active.run, "collected");
    return active.run.metadata;
  }

  async startSummary(id: string, authorization?: string) {
    const active = this.requireActive(id, authorization, "collecting");
    if (!active.run.metadata) throw new ConflictException();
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
}

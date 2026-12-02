import { Controller, Get, Header, Req, Res, ServiceUnavailableException, UnauthorizedException, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { requireGlobalAdmin } from "./admin/admin-access";
import { AuthenticatedRequest, JwtAuthGuard } from "./auth/jwt-auth.guard";
import { DbService } from "./db/db.service";

type AgentStatus = { id: string; state: "ready" | "processing" | "offline" };

function isAgentStatus(value: unknown): value is AgentStatus {
  if (!value || typeof value !== "object" || !("id" in value) || !("state" in value)) return false;
  return typeof value.id === "string" && /^[A-Z][A-Z_]{0,31}$/.test(value.id) &&
    (value.state === "ready" || value.state === "processing" || value.state === "offline");
}

@Controller()
export class AppController {
  constructor(private readonly db: DbService, private readonly config: ConfigService) {}

  private openJarvisUrl(path: string) {
    return new URL(path, this.config.get<string>("OPENJARVIS_INTERNAL_URL") ?? "http://127.0.0.1:8000");
  }

  private statusAuthorization(request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    if (!request.sessionToken) throw new UnauthorizedException();
    return { Authorization: `Bearer ${request.sessionToken}` };
  }

  @Get()
  getRoot() {
    return {
      name: "Factory AI Hub API",
      status: "running",
      version: "1.0.0",
    };
  }

  @Get("hub-status")
  @UseGuards(JwtAuthGuard)
  @Header("Cache-Control", "no-store")
  async getHubStatus(@Req() request: AuthenticatedRequest) {
    const headers = this.statusAuthorization(request);
    try {
      const response = await fetch(this.openJarvisUrl("/status"), {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) throw new Error("Status unavailable");
      const { modelReady, agents } = await response.json() ?? {};
      if (typeof modelReady !== "boolean" || !Array.isArray(agents) || !agents.every(isAgentStatus)) {
        throw new Error("Invalid OpenJarvis status");
      }
      return {
        jarvis: "online",
        openJarvis: "online",
        model: modelReady ? "ready" : "offline",
        agents: agents.map(({ id, state }) => ({ id, state })),
      };
    } catch {
      return { jarvis: "online", openJarvis: "offline", model: "unknown", agents: [] };
    }
  }

  @Get("hub-status/events")
  @UseGuards(JwtAuthGuard)
  async streamHubStatus(@Req() request: AuthenticatedRequest, @Res() response: ServerResponse) {
    const headers = this.statusAuthorization(request);
    const abort = new AbortController();
    const disconnect = () => abort.abort();
    response.once("close", disconnect);
    const timeout = setTimeout(disconnect, 4000);

    try {
      const upstream = await fetch(this.openJarvisUrl("/status/events"), {
        headers,
        redirect: "error",
        signal: abort.signal,
      });
      if (!upstream.ok || !upstream.body || !upstream.headers.get("content-type")?.startsWith("text/event-stream")) {
        response.writeHead(503).end();
        return;
      }
      clearTimeout(timeout);
      response.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      });
      response.flushHeaders();
      await pipeline(Readable.fromWeb(upstream.body as import("node:stream/web").ReadableStream), response);
    } catch {
      if (!response.headersSent && !response.destroyed) response.writeHead(503).end();
    } finally {
      clearTimeout(timeout);
      abort.abort();
      response.off("close", disconnect);
    }
  }

  @Get("health")
  async getHealth() {
    try {
      await (await this.db.jarvis).request().query("SELECT 1 AS healthy");
    } catch {
      throw new ServiceUnavailableException("JARVIS_DB is unavailable");
    }

    return {
      status: "ok",
      service: "Factory AI Hub API",
      database: "JARVIS_DB",
      databaseStatus: "connected",
      timestamp: new Date().toISOString(),
    };
  }
}

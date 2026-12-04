import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };
const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });

async function reply(response: Response) {
  const body = await response.text();
  return new NextResponse(body || null, {
    status: response.status,
    headers: { ...headers, "Content-Type": response.headers.get("content-type") ?? "application/json" },
  });
}

function workflowPath(request: NextRequest) {
  const suffix = request.nextUrl.pathname.slice("/api/workflows".length).replace(/^\/+|\/+$/g, "");
  if (!suffix) return "";
  if (suffix === "context") return suffix;
  if (suffix === "request") return suffix;
  if (/^\d+(?:\/versions(?:\/\d+(?:\/(?:submit|publish))?)?)?$/.test(suffix)) return suffix;
  return null;
}

async function proxy(request: NextRequest) {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return fail("Sign in again.", 401);
  const suffix = workflowPath(request);
  if (suffix === null) return fail("Invalid workflow path.", 400);
  const write = request.method !== "GET";
  if (write && (request.headers.get("origin") !== requestOrigin(request) ||
      request.headers.get("x-jarvis-workflow") !== "1")) {
    return fail("Workflow changes must come from the Maintenance portal.", 403);
  }

  try {
    let apiPath = "/workflows" + (suffix ? `/${suffix}` : "");
    let body: string | undefined;

    if (request.method === "GET" && suffix === "context") {
      const sessionResponse = await fetch(authApiUrl("/auth/me"), {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!sessionResponse.ok) return reply(sessionResponse);
      const session = await sessionResponse.json() as { roles: string[]; divisionCode: string | null };
      return NextResponse.json({ roles: session.roles, divisionCode: session.divisionCode }, { headers });
    }

    if (request.method === "POST" && suffix === "request") {
      const raw = await request.text();
      if (raw.length > 1_000_000) return fail("Workflow request is too large.", 413);
      let requestBody: Record<string, unknown>;
      try {
        requestBody = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return fail("Workflow request must contain valid JSON.", 400);
      }
      if (!requestBody.definition || typeof requestBody.definition !== "object" || Array.isArray(requestBody.definition)) {
        return fail("A workflow definition is required.", 400);
      }
      body = raw;
    } else if (request.method === "GET" && suffix === "request") {
      return fail("Unsupported workflow operation.", 405);
    } else if (request.method === "POST" && /^\d+\/versions\/\d+\/submit$/.test(suffix)) {
      body = "{}";
    } else if (request.method === "POST" && /^\d+\/versions\/\d+\/publish$/.test(suffix)) {
      body = "{}";
    } else if (request.method !== "GET") {
      return fail("Unsupported workflow operation.", 405);
    }

    const apiUrl = authApiUrl(apiPath);
    if (request.method === "GET") apiUrl.search = request.nextUrl.search;
    const upstream = await fetch(apiUrl, {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(write && { "Content-Type": "application/json" }) },
      body: write ? body : undefined,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000),
    });

    return reply(upstream);
  } catch {
    return fail("Workflow service is unavailable. Reload to check whether your change was saved.", 502);
  }
}

export const GET = proxy;
export const POST = proxy;

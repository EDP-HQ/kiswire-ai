import { authApiUrl, COOKIE, requestOrigin } from "@factory_ai/auth";
import { NextRequest, NextResponse } from "next/server";

const headers = { "Cache-Control": "no-store" };
const directories = {
  factories: { record: "Factory", page: "Factories" },
  divisions: { record: "Division", page: "Divisions" },
} as const;

export function adminDirectoryProxy(directory: keyof typeof directories) {
  const { record, page } = directories[directory];
  return async function proxy(request: NextRequest, { params }: { params: { id?: string[] } }) {
    const fail = (message: string, status: number) => NextResponse.json({ message }, { status, headers });
    const token = request.cookies.get(COOKIE)?.value;
    if (!token) return fail("Sign in again.", 401);

    const { method } = request;
    const id = params.id ?? [];
    const editing = method === "PATCH";
    if (editing ? id.length !== 1 || !/^[1-9]\d{0,9}$/.test(id[0]) : id.length !== 0) {
      return fail(`Unknown ${record.toLowerCase()} action.`, 404);
    }
    if (method !== "GET" && (request.headers.get("origin") !== requestOrigin(request) ||
        request.headers.get(`x-jarvis-${directory}`) !== "1")) return fail(`Use the IT ${page} page.`, 403);

    try {
      const body = method === "GET" ? undefined : await request.text();
      if (body !== undefined && body.length > 4096) return fail(`${record} request is too large.`, 400);
      const url = new URL(authApiUrl(`/admin/data/${directory}${editing ? `/${id[0]}` : ""}`));
      if (method === "GET") {
        url.searchParams.set("limit", "25");
        url.searchParams.set("offset", request.nextUrl.searchParams.get("offset") ?? "0");
      }
      const upstream = await fetch(url, {
        method, body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
      });
      return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
    } catch {
      return fail(`${record} management is unavailable.`, 502);
    }
  };
}

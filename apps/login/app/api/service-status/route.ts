import { authApiUrl } from "@factory_ai/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function probe<T>(url: () => URL): Promise<T | null> {
  try {
    const response = await fetch(url(), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    return response.ok ? await response.json() as T : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const jarvisBase = process.env.OPENJARVIS_INTERNAL_URL ?? "http://127.0.0.1:8000";
  const [api, jarvis, ollama] = await Promise.all([
    probe<{ status: string }>(() => authApiUrl("/health")),
    probe<{ ok: boolean }>(() => new URL("/health", jarvisBase)),
    probe<{ ready: boolean }>(() => new URL("/health/model", jarvisBase)),
  ]);
  return NextResponse.json({
    api: api?.status === "ok" ? "Online" : "Unavailable",
    jarvis: jarvis?.ok === true ? "Online" : "Unavailable",
    ollama: ollama?.ready === true ? "Ready" : ollama?.ready === false ? "Unavailable" : "Unknown",
  }, { headers: { "Cache-Control": "no-store" } });
}

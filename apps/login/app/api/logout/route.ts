import { NextResponse } from "next/server";
import { authJson, forwardSessionCookie, isSameOrigin, postAuth } from "../auth-upstream";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return authJson({ error: "forbidden" }, 403);
  try {
    const response = await postAuth("/auth/logout", {});
    if (!response.ok) return authJson({ error: "unavailable" }, 503);
    return forwardSessionCookie(response, new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    }));
  } catch {
    return authJson({ error: "unavailable" }, 503);
  }
}

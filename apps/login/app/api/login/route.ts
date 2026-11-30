import { requestOrigin } from "@factory_ai/auth";
import { divisionHome } from "../../divisions";
import { authJson, forwardSessionCookie, isSameOrigin, postAuth } from "../auth-upstream";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return authJson({ error: "forbidden" }, 403);
  if (req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return authJson({ error: "invalid_request" }, 415);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return authJson({ error: "invalid_request" }, 400);
  }
  try {
    const response = await postAuth("/auth/login", body);
    if (response.status === 400) return authJson({ error: "invalid_request" }, 400);
    if (response.status === 401) return authJson({ error: "invalid" }, 401);
    if (!response.ok) return authJson({ error: "unavailable" }, 503);
    const { user } = await response.json();
    return forwardSessionCookie(response, authJson({
      ok: true,
      divisionHome: divisionHome(user.divisionCode, requestOrigin(req)),
    }));
  } catch {
    return authJson({ error: "unavailable" }, 503);
  }
}

import { requireLogin } from "@factory_ai/auth";
export const middleware = requireLogin();
export const config = { matcher: ["/((?!_next|favicon.ico).*)"] };

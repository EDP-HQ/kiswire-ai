import { authApiUrl } from "@factory_ai/auth";

export type FactoryGroup = { id: string; name: string };

export async function loadFactoryGroups(): Promise<FactoryGroup[] | null> {
  try {
    const response = await fetch(authApiUrl("/auth/factory-groups"), {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const groups = await response.json();
    return Array.isArray(groups) ? groups : null;
  } catch {
    return null;
  }
}

const divisionPorts: Record<string, string> = {
  MAINTENANCE: "4001",
  FINANCE: "4002",
  PRODUCTION: "4003",
  QUALITY: "4004",
  INVENTORY: "4005",
  HR: "4006",
  IT: "4099",
};

export function divisionHome(code: string | null, requestUrl: string): string | undefined {
  if (!code || !Object.hasOwn(divisionPorts, code)) return undefined;
  const destination = new URL("/", requestUrl);
  destination.port = divisionPorts[code];
  return destination.href;
}

export function loginDestination(value: string | null, currentUrl: string): string | undefined {
  if (!value) return undefined;
  const current = new URL(currentUrl);
  try {
    const destination = new URL(value, current.origin);
    const validPort = destination.port === current.port || Object.values(divisionPorts).includes(destination.port);
    const path = destination.pathname.replace(/\/+$/, "");
    if (destination.origin === current.origin && ["", "/login", "/login/test"].includes(path)) {
      return undefined;
    }
    if (validPort && destination.protocol === current.protocol && destination.hostname === current.hostname &&
        !destination.username && !destination.password) {
      return destination.href;
    }
  } catch {
    return undefined;
  }
}

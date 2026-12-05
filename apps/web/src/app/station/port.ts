export function readStationPort(value: string | null | undefined) {
  if (!value || !/^40\d{2}$/.test(value)) return undefined;
  const port = Number(value);
  return port >= 4001 && port <= 4099 ? port : undefined;
}

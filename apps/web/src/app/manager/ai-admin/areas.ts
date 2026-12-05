export const areas = ['agents', 'assignments', 'catalog', 'databases'] as const;
export type Area = (typeof areas)[number];
export function isArea(value: unknown): value is Area {
  return typeof value === 'string' && areas.some(area => area === value);
}

export function adminUrl(area: Area, search: string, page: number, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ area, ...extra });
  if (search) query.set('q', search);
  if (page > 1) query.set('page', String(page));
  return `/manager/ai-admin?${query}`;
}

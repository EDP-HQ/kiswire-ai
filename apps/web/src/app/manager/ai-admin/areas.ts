export const areas = ['agents', 'assignments', 'catalog', 'databases'] as const;
export type Area = (typeof areas)[number];
export const agentTypes = ['orchestrator', 'department', 'specialist'] as const;
export const catalogCategories = ['table', 'view', 'function', 'procedure'] as const;
export const catalogStatuses = ['draft', 'reviewed', 'unclassified'] as const;

function filterIds(value: unknown) {
  const ids = typeof value === 'string' ? value.split(',', 128) : Array.isArray(value) ? value.slice(0, 128) : [];
  return [...new Set(ids.filter(id => typeof id === 'string' && /^\d{1,10}$/.test(id))
    .map(Number).filter(id => id > 0 && id <= 2147483647))].join(',');
}

export function adminFilters(area: Area, input: Record<string, unknown>): Record<string, string> {
  const filters: Record<string, string> = {};
  const { type, status, database, object, category, version } = input;
  if (area === 'agents') {
    const selectedType = agentTypes.find(agentType => agentType === type);
    if (selectedType) filters.type = selectedType;
    if (status === 'active' || status === 'inactive') filters.status = status;
  }
  if (area === 'catalog' || area === 'databases') {
    if (typeof database === 'string' && database.trim()) filters.database = database.trim().slice(0, 128);
  }
  if (area === 'databases') {
    for (const field of ['factoryIds', 'divisionIds']) {
      const ids = filterIds(input[field]);
      if (ids) filters[field] = ids;
    }
  }
  if (area === 'catalog') {
    if (typeof object === 'string' && object.trim()) filters.object = object.trim().slice(0, 257);
    const selectedCategory = catalogCategories.find(option => option === category);
    const selectedStatus = catalogStatuses.find(option => option === status);
    if (selectedCategory) filters.category = selectedCategory;
    if (selectedStatus) filters.status = selectedStatus;
    if (typeof version === 'string' && /^\d{1,10}$/.test(version) && Number(version) > 0 &&
        Number(version) <= 2147483647) filters.version = String(Number(version));
  }
  return filters;
}

export function isArea(value: unknown): value is Area {
  return typeof value === 'string' && areas.some(area => area === value);
}

export function adminUrl(area: Area, search: string, page: number, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ area, ...extra });
  if (search) query.set('q', search);
  if (page > 1) query.set('page', String(page));
  return `/manager/ai-admin?${query}`;
}

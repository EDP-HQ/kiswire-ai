'use server';

import { redirect } from 'next/navigation';
import { getHubIdentity, hubRequest } from '../../hub-session';
import { adminFilters, adminUrl, isArea } from './areas';

export async function saveAiRecord(form: FormData) {
  const identity = getHubIdentity();
  if (!identity) redirect('/');
  const area = form.get('area');
  if (!isArea(area)) redirect('/manager/ai-admin');
  const key = form.get('key');
  const revision = form.get('revision');
  const search = String(form.get('q') ?? '').slice(0, 128);
  const page = Number(form.get('page')) || 1;
  const filters = adminFilters(area, Object.fromEntries(form));
  const adding = area === 'databases' && form.get('mode') === 'add';
  const [factoryId, divisionId] = area === 'databases' && form.has('assignmentFactory')
    ? [Number(form.get('assignmentFactory')), Number(form.get('assignmentDivision'))]
    : String(form.get('scope') ?? '').split(':').map(Number);
  const databaseName = form.get('databaseName');
  const result = await hubRequest(adding ? 'ai-admin/add' : 'ai-admin/edit', {
    ...identity, area, key, revision,
    values: {
      name: form.get('name'), description: form.get('description'), agentType: form.get('agentType'),
      parentId: form.get('parentId') ? Number(form.get('parentId')) : null,
      active: form.get('active') === 'on', agentId: Number(form.get('agentId')),
      databaseName, factoryId, divisionId,
      factories: form.getAll('factories').map(Number), divisions: form.getAll('divisions').map(Number),
      roles: form.getAll('roles').map(Number), reason: form.get('reason'),
    },
  }).catch(() => undefined);
  if (result?.status === 403) redirect('/manager');
  const state = result?.ok ? 'saved' : result?.status === 409 ? 'conflict' : result?.status === 400 ? 'invalid' : 'error';
  if (adding) {
    if (state === 'saved') redirect(adminUrl(area, '', 1, { database: String(databaseName), state }));
    redirect(adminUrl(area, search, page, { ...filters, state, add: '1' }));
  }
  redirect(adminUrl(area, search, page, { ...filters, state, ...(state === 'saved' ? {} : { edit: String(key ?? '') }) }));
}

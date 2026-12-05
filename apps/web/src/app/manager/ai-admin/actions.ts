'use server';

import { redirect } from 'next/navigation';
import { getHubIdentity, hubRequest } from '../../hub-session';
import { adminUrl, isArea } from './areas';

export async function saveAiRecord(form: FormData) {
  const identity = getHubIdentity();
  if (!identity) redirect('/');
  const area = form.get('area');
  if (!isArea(area)) redirect('/manager/ai-admin');
  const key = form.get('key');
  const revision = form.get('revision');
  const search = String(form.get('q') ?? '').slice(0, 128);
  const page = Number(form.get('page')) || 1;
  const [factoryId, divisionId] = String(form.get('scope') ?? '').split(':').map(Number);
  const result = await hubRequest('ai-admin/edit', {
    ...identity, area, key, revision,
    values: {
      name: form.get('name'), description: form.get('description'), agentType: form.get('agentType'),
      parentId: form.get('parentId') ? Number(form.get('parentId')) : null,
      active: form.get('active') === 'on', agentId: Number(form.get('agentId')),
      databaseName: form.get('databaseName'), factoryId, divisionId,
      factories: form.getAll('factories').map(Number), divisions: form.getAll('divisions').map(Number),
      roles: form.getAll('roles').map(Number), reason: form.get('reason'),
    },
  }).catch(() => undefined);
  if (result?.status === 403) redirect('/manager');
  const state = result?.ok ? 'saved' : result?.status === 409 ? 'conflict' : result?.status === 400 ? 'invalid' : 'error';
  redirect(adminUrl(area, search, page, state === 'saved' ? { state } : { state, edit: String(key ?? '') }));
}

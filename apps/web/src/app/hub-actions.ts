'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { endHubSession, getHubIdentity, hubRequest, startHubSession } from './hub-session';

export async function signIn(form: FormData) {
  const factory = form.get('factory');
  const userId = form.get('userId');
  const password = form.get('password');
  let result = 'unavailable';
  try {
    const response = await hubRequest('sign-in', { factory, userId, password });
    if (response.status === 400 || response.status === 403) result = 'invalid';
    if (response.ok && startHubSession(await response.json(), headers().get('x-forwarded-proto') === 'https')) result = 'ok';
  } catch { /* The login page displays the service-unavailable error. */ }
  redirect(result === 'ok' ? '/' : `/?login=${result}`);
}

export async function signOut() {
  const identity = getHubIdentity();
  endHubSession();
  if (identity) {
    try { await hubRequest('sign-out', identity); } catch { /* Cookie is already cleared. */ }
  }
  redirect('/');
}

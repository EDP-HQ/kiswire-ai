import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

const cookieName = 'kiswire-hub-session';
const maxAge = 8 * 60 * 60;

export type HubIdentity = { accountId: number; factory: string };
export type HubAccess = HubIdentity & {
  manager: boolean; kiosk: boolean;
  scopes?: { role: string; factoryId: number | null; divisionId: number | null }[];
};
export type FactoryOption = { id: string; name: string; available: boolean };

export function isGlobalItAdmin(access: HubAccess) {
  return !!access.scopes?.some(scope => scope.role === 'it_admin' && scope.factoryId === null && scope.divisionId === null);
}

export async function hubRequest(path: string, body?: object) {
  const token = process.env.KISWIRE_INTERNAL_TOKEN;
  if (!token) throw new Error('Hub API unavailable');
  const base = process.env.PAPA_API_URL || 'http://127.0.0.1:9000';
  return fetch(new URL(`/internal/hub/${path}`, base), {
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store', signal: AbortSignal.timeout(20000),
  });
}

function sign(value: string, secret: string) {
  return createHmac('sha256', secret).update(value).digest();
}

export function getHubIdentity(): HubIdentity | undefined {
  const secret = process.env.KISWIRE_HUB_SESSION_SECRET;
  const token = cookies().get(cookieName)?.value;
  if (!secret || secret.length < 32 || !token) return;
  const parts = token.split('.');
  if (parts.length !== 4) return;
  const [expires, account, factory, signature] = parts;
  if (!/^\d{10,}$/.test(expires) || Number(expires) <= Date.now() ||
      !/^[1-9]\d{0,9}$/.test(account) || Number(account) > 2147483647 ||
      !/^\d{2}$/.test(factory) || !/^[a-f0-9]{64}$/.test(signature)) return;
  if (timingSafeEqual(sign(`${expires}.${account}.${factory}`, secret), Buffer.from(signature, 'hex'))) {
    return { accountId: Number(account), factory };
  }
}

export async function getHubAccess(identity = getHubIdentity()): Promise<HubAccess | undefined> {
  if (!identity) return;
  try {
    const response = await hubRequest('access', identity);
    if (response.ok) return await response.json();
  } catch { /* Access stays closed if JARVIS_DB cannot confirm it. */ }
}

function managerStatusSignature() {
  const secret = process.env.KISWIRE_HUB_SESSION_SECRET;
  const session = cookies().get(cookieName)?.value;
  if (secret && secret.length >= 32 && session) return sign(`manager-status:${session}`, secret);
}

// Issue only after checking the live manager role. This proof is scoped to status reads.
export function issueManagerStatusToken() {
  return managerStatusSignature()?.toString('hex');
}

export async function getManagerStatusAccess(token: string | null): Promise<{ db1Analysis: boolean } | undefined> {
  const identity = getHubIdentity();
  if (!identity) return;
  try {
    const response = await hubRequest('access', identity);
    if (response.ok) {
      const access: HubAccess = await response.json();
      if (!access.manager) return;
      return { db1Analysis: isGlobalItAdmin(access) };
    }
    if (response.status < 500) return;
  } catch { /* The current manager dashboard can still show an outage. */ }
  const expected = managerStatusSignature();
  if (expected && token && /^[a-f0-9]{64}$/.test(token) &&
      timingSafeEqual(expected, Buffer.from(token, 'hex'))) return { db1Analysis: false };
}

export function startHubSession({ accountId, factory }: HubIdentity, secure: boolean) {
  const secret = process.env.KISWIRE_HUB_SESSION_SECRET;
  if (!secret || secret.length < 32) return false;
  const value = `${Date.now() + maxAge * 1000}.${accountId}.${factory}`;
  cookies().set(cookieName, `${value}.${sign(value, secret).toString('hex')}`, {
    path: '/', maxAge, httpOnly: true, sameSite: 'lax', secure,
  });
  return true;
}

export function endHubSession() {
  cookies().delete(cookieName);
}

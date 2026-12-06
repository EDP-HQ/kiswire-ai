import { randomBytes } from 'node:crypto';

const lifetime = 30 * 60 * 1000;
const sessions = new Map<string, { port: number; expires: number }>();

function tokenFrom(header: string | undefined) {
  return /^Bearer ([a-f0-9]{64})$/.exec(header ?? '')?.[1];
}

export function openStationSession(port: number) {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expires <= now) sessions.delete(token);
  }
  if (sessions.size >= 256) {
    const oldest = sessions.keys().next().value;
    if (oldest) sessions.delete(oldest);
  }
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { port, expires: now + lifetime });
  return token;
}

export function getStationPort(header: string | undefined) {
  const token = tokenFrom(header);
  if (!token) return;
  const session = sessions.get(token);
  if (!session) return;
  if (session.expires <= Date.now()) {
    sessions.delete(token);
    return;
  }
  session.expires = Date.now() + lifetime;
  return session.port;
}

export function closeStationSession(header: string | undefined) {
  const token = tokenFrom(header);
  if (token) sessions.delete(token);
}

import { createHash, timingSafeEqual } from 'node:crypto';
import sql from 'mssql';
import type { Db1Source } from './db1-sources';

export const factoryChoices = [
  { id: '40', code: 'KSB', name: 'KSB' },
  { id: '41', code: 'KCSB', name: 'KCSB' },
  { id: '42', code: 'KNSB', name: 'KNSB' },
  { id: '48', code: 'RDSB', name: 'KRDSB' },
];

const pools = new Map<string, Promise<sql.ConnectionPool>>();

function connectPool(key: string, credentials: {
  server: string; user: string; password: string; port?: number; database: string;
}) {
  const existing = pools.get(key);
  if (existing) return existing;
  const pool = new sql.ConnectionPool({
    ...credentials,
    connectionTimeout: 6000, requestTimeout: 6000, pool: { max: 4 },
    options: { encrypt: process.env.HUB_SQL_ENCRYPT === 'true', trustServerCertificate: process.env.HUB_SQL_ENCRYPT !== 'true' },
  });
  pool.on('error', () => { pools.delete(key); void pool.close().catch(() => undefined); });
  const pending = pool.connect().catch((err: unknown) => { pools.delete(key); throw err; });
  pools.set(key, pending);
  return pending;
}

export function connectSql(prefix: 'KSB' | 'JARVIS') {
  const server = process.env[`${prefix}_SERVER`];
  const user = process.env[`${prefix}_USER`];
  const password = process.env[`${prefix}_PASS`];
  const port = process.env[`${prefix}_PORT`];
  if (!server || !user || !password) throw new Error('SQL connection is unconfigured');
  const database = prefix === 'KSB' ? process.env.LOGIN_DATABASE || 'ksbcimdb' : process.env.JARVIS_DATABASE || 'JARVIS_DB';
  return connectPool(prefix, { server, user, password, port: port ? Number(port) : undefined, database });
}

export function connectDb1(source: Db1Source, database = source.database) {
  const { server, user, password } = source;
  const port = source.port ? Number(source.port) : undefined;
  if (!/^(sql server|sqlserver|mssql)$/i.test(source.type) || !server || !user || !password || !database ||
      (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535))) {
    throw new Error('Collection source is unconfigured or unsupported');
  }
  if (['sa', process.env.KSB_USER, process.env.JARVIS_USER].some(login => login?.trim().toLowerCase() === user.toLowerCase())) {
    throw new Error('DB1 requires a separate reader');
  }
  return connectPool(`${source.id}:${database}`, { server, user, password, port, database });
}

export async function closeLoginPools() {
  await Promise.allSettled([...pools.values()].map(async pending => (await pending).close()));
}

export async function checkJarvisConnection() {
  await (await connectSql('JARVIS')).request().query('SELECT 1 AS connected');
}

export async function listHubFactories() {
  const { recordset } = await (await connectSql('JARVIS')).request().query<{ code: string; name: string; groupId: string }>(
    'SELECT code, name, sign_in_group_id AS groupId FROM dbo.factories WHERE is_active = 1',
  );
  return factoryChoices.map(({ id, code, name }) => {
    const matches = recordset.filter(row => row.groupId === id);
    const match = matches.find(row => row.code === code);
    return { id, name: match?.name ?? name, available: /^\d{2}$/.test(id) && matches.length === 1 && !!match };
  });
}

function digest(value: string) { return createHash('sha256').update(value).digest(); }

export async function checkFactoryCredential(factory: string, userId: string, password: string) {
  const { recordset } = await (await connectSql('KSB')).request()
    .input('groupId', sql.Char(2), factory).input('userId', sql.VarChar(20), userId)
    .query<{ userId: string; password: string | null }>(`
      SELECT TOP (2) RTRIM(UserID) AS userId, PWord AS password
      FROM dbo.tblZUser WHERE GroupID = @groupId AND UserID = @userId AND UseYN = 'Y'`);
  const credential = recordset.length === 1 ? recordset[0] : undefined;
  const matches = timingSafeEqual(digest(password), digest(credential?.password ?? ''));
  return matches && credential?.password ? credential.userId : undefined;
}

const managerRoles = new Set(['it_admin', 'division_editor', 'division_approver', 'cross_division_editor']);
const kioskRoles = new Set([...managerRoles, 'division_viewer', 'operator']);

export async function readHubAccess(groupId: string, account: { userId: string } | { accountId: number }) {
  const choice = factoryChoices.find(factory => factory.id === groupId);
  if (!choice || !/^\d{2}$/.test(groupId)) return;
  const request = (await connectSql('JARVIS')).request()
    .input('groupId', sql.NVarChar(2), groupId)
    .input('factoryCode', sql.NVarChar(10), choice.code)
    .input('userId', sql.NVarChar(20), 'userId' in account ? account.userId : null)
    .input('accountId', sql.Int, 'accountId' in account ? account.accountId : null);
  const { recordset } = await request.query<{ accountId: number; role: string; factoryId: number | null; divisionId: number | null }>(`
    SELECT u.id AS accountId, r.code AS role, ur.factory_id AS factoryId, ur.division_id AS divisionId
    FROM dbo.user_identities ui
    JOIN dbo.users u ON u.id = ui.jarvis_user_id AND u.is_active = 1
    JOIN dbo.factories f ON f.code = @factoryCode AND f.sign_in_group_id = ui.group_id AND f.is_active = 1
    JOIN dbo.user_roles ur ON ur.user_id = u.id
    JOIN dbo.roles r ON r.id = ur.role_id
    WHERE ui.group_id = @groupId AND (ui.user_id = @userId OR u.id = @accountId)
      AND NOT EXISTS (SELECT 1 FROM dbo.factories alias
                      WHERE alias.is_active = 1 AND alias.sign_in_group_id = @groupId AND alias.id <> f.id)
      AND (
        (r.code = 'it_admin' AND ur.factory_id IS NULL AND ur.division_id IS NULL)
        OR (ur.factory_id = f.id AND (
          ur.division_id IS NULL OR EXISTS (
            SELECT 1 FROM dbo.factory_divisions fd
            JOIN dbo.divisions d ON d.id = fd.division_id AND d.is_active = 1
            WHERE fd.factory_id = f.id AND fd.division_id = ur.division_id
          )
        ))
      )`);
  const accountId = recordset[0]?.accountId;
  if (!accountId || recordset.some(row => row.accountId !== accountId)) return;
  const manager = recordset.some(row => managerRoles.has(row.role));
  const kiosk = recordset.some(row => kioskRoles.has(row.role));
  if (manager || kiosk) {
    const scopes = recordset.map(({ role, factoryId, divisionId }) => ({ role, factoryId, divisionId }));
    return { accountId, factory: groupId, manager, kiosk, scopes };
  }
}

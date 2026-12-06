import { connectDb1 } from './sql-login';
import { db1Sources, type Db1Source } from './db1-sources';
import { createHash } from 'node:crypto';

const readerGuard = `
  IF IS_SRVROLEMEMBER('sysadmin') = 1 OR IS_MEMBER('db_owner') = 1
    OR IS_MEMBER('db_datawriter') = 1 OR IS_MEMBER('db_ddladmin') = 1
    OR HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CONTROL') = 1
  BEGIN
    RAISERROR ('DB1 reader has elevated privileges', 16, 1);
    RETURN;
  END;
`;

type ObjectCounts = { tables: number; views: number; functions: number; procedures: number };
type Database = { name: string; source: Db1Source; status: 'ready' | 'unavailable' | 'failed' };
type ScannedDatabase = { name: string; source: string } & ObjectCounts;

export async function checkCollectionConnections() {
  const sources = db1Sources();
  const results = await Promise.allSettled(sources.map(async source =>
    (await connectDb1(source)).request().query(`${readerGuard} SELECT 1 AS connected`)));
  return Object.fromEntries(sources.map((source, index) => [source.id, results[index].status === 'fulfilled']));
}

async function countObjects({ source, name }: Database): Promise<ObjectCounts | undefined> {
  try {
    const { recordset } = await (await connectDb1(source, name)).request().query<ObjectCounts>(`
      ${readerGuard}
      SELECT COUNT(CASE WHEN type = 'U' THEN 1 END) AS tables,
             COUNT(CASE WHEN type = 'V' THEN 1 END) AS [views],
             COUNT(CASE WHEN type IN ('FN','IF','TF','FS','FT','AF') THEN 1 END) AS functions,
             COUNT(CASE WHEN type IN ('P','PC','XP') THEN 1 END) AS procedures
      FROM sys.objects WHERE is_ms_shipped = 0;`);
    return recordset[0];
  } catch {
    return undefined;
  }
}

async function listDatabases() {
  const configured = await Promise.all(db1Sources().map(async (source): Promise<{ databases: Database[]; failedSource?: string }> => {
    if (!source.discover) return { databases: [{ source, name: source.database, status: 'ready' }] };
    try {
      const { recordset } = await (await connectDb1(source)).request().query<{ name: string; accessible: number; state: string }>(`
        ${readerGuard}
        SELECT name, HAS_DBACCESS(name) AS accessible, state_desc AS state
        FROM sys.databases WHERE database_id > 4 ORDER BY name;`);
      const catalog = new Map(recordset.map(row => [row.name.toLowerCase(), row]));
      const selected = source.databaseNames ?? [...catalog.keys()];
      return { databases: selected.map(name => {
        const row = catalog.get(name);
        return { source, name: row?.name ?? name, status: row?.accessible === 1 && row.state === 'ONLINE' ? 'ready' : 'unavailable' };
      }) };
    } catch {
      return {
        databases: (source.databaseNames ?? []).map(name => ({ source, name, status: 'failed' })),
        failedSource: source.id,
      };
    }
  }));
  const unique = new Map<string, Database>();
  for (const { databases } of configured) {
    for (const database of databases) {
      const { source, name } = database;
      const key = JSON.stringify([source.server.toLowerCase(), source.port || '1433', name.toLowerCase()]);
      const previous = unique.get(key);
      const explicit = !source.discover || !!source.databaseNames;
      const previousDiscoversAll = previous?.source.discover && !previous.source.databaseNames;
      if (!previous || (database.status === 'ready' && (previous.status !== 'ready' || (explicit && previousDiscoversAll)))) {
        unique.set(key, database);
      }
    }
  }
  const discoveryFailures = configured.flatMap(result => result.failedSource ? [result.failedSource] : []);
  return {
    listed: [...unique.values()],
    candidates: [...unique.values()].filter(database => database.status === 'ready'),
    discoveryFailures,
  };
}

export async function scanDb1Metadata() {
  const { listed, candidates, discoveryFailures } = await listDatabases();
  const databases: ScannedDatabase[] = [];
  const issues = listed.filter(row => row.status !== 'ready').map(({ name, source, status }) => ({ name, source: source.id, status }));
  const failedSources = new Set(discoveryFailures);
  for (let index = 0; index < candidates.length; index += 4) {
    const batch = candidates.slice(index, index + 4);
    const results = await Promise.all(batch.map(countObjects));
    for (const [position, { name, source }] of batch.entries()) {
      const counts = results[position];
      if (counts) {
        databases.push({ name, source: source.id, ...counts });
      } else {
        failedSources.add(source.id);
        issues.push({ name, source: source.id, status: 'failed' });
      }
    }
  }
  const sources = db1Sources().map(({ id }) => {
    const rows = databases.filter(row => row.source === id);
    const skipped = issues.filter(row => row.source === id);
    return {
      id, visible: rows.length + skipped.length, scanned: rows.length,
      inaccessible: skipped.filter(row => row.status === 'unavailable').length,
      failed: skipped.filter(row => row.status === 'failed').length,
      discoveryFailed: discoveryFailures.includes(id), totals: sumCounts(rows),
    };
  });
  return {
    visible: listed.length, scanned: databases.length,
    inaccessible: issues.filter(row => row.status === 'unavailable').length,
    failed: issues.filter(row => row.status === 'failed').length,
    failedSources: [...failedSources].sort(), totals: sumCounts(databases), databases, sources, issues,
  };
}

function sumCounts(databases: ScannedDatabase[]) {
  return databases.reduce((total, row) => ({
    tables: total.tables + row.tables, views: total.views + row.views,
    functions: total.functions + row.functions, procedures: total.procedures + row.procedures,
  }), { tables: 0, views: 0, functions: 0, procedures: 0 });
}

type CatalogObject = { id: number; database_name: string; schema_name: string; object_name: string; object_kind: string; createdAt: string };

export async function matchDb1ObjectLabels(keys: Set<string>) {
  const { candidates, discoveryFailures } = await listDatabases();
  const labels = new Map<string, { object_key: string; database_name: string; schema_name: string; object_name: string; object_kind: string }>();
  const failed = [...discoveryFailures];
  for (const { name, source } of candidates) {
    try {
      const { recordset } = await (await connectDb1(source, name)).request().query<CatalogObject>(`
        ${readerGuard}
        SELECT o.object_id AS id, DB_NAME() AS database_name, s.name AS schema_name, o.name AS object_name,
               CASE WHEN o.type = 'U' THEN 'table' WHEN o.type = 'V' THEN 'view'
                    WHEN o.type IN ('P','PC','XP') THEN 'procedure' ELSE 'function' END AS object_kind,
               CONVERT(varchar(23), o.create_date, 121) AS createdAt
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        WHERE o.is_ms_shipped = 0 AND o.type IN ('U','V','FN','IF','TF','FS','FT','AF','P','PC','XP');`);
      for (const { id, database_name, schema_name, object_name, object_kind, createdAt } of recordset) {
        const endpoints = [[source.server, source.port]];
        // The archived catalog used the KSB endpoint when hashing DB1 objects.
        if (source.legacy || source.id.toLowerCase() === 'db1') {
          endpoints.push([process.env.KSB_SERVER ?? '', process.env.KSB_PORT ?? '']);
        }
        for (const endpoint of endpoints) {
          const object_key = createHash('sha256').update(JSON.stringify([
            ...endpoint, database_name, schema_name, object_name, id, createdAt,
          ])).digest('hex');
          if (keys.has(object_key)) labels.set(object_key, { object_key, database_name, schema_name, object_name, object_kind });
        }
      }
    } catch {
      failed.push(name);
    }
  }
  return { labels: [...labels.values()], failed };
}

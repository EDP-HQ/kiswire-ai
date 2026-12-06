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
type Database = { name: string; source: Db1Source; accessible: boolean };

export async function checkDb1Connection() {
  await Promise.any(db1Sources().map(async source =>
    (await connectDb1(source)).request().query(`${readerGuard} SELECT 1 AS connected`)));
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
  const configured = await Promise.all(db1Sources().map(async (source) => {
    if (!source.discover) return { databases: [{ source, name: source.database, accessible: true }] };
    try {
      const { recordset } = await (await connectDb1(source)).request().query<{ name: string; accessible: number; state: string }>(`
        ${readerGuard}
        SELECT name, HAS_DBACCESS(name) AS accessible, state_desc AS state
        FROM sys.databases WHERE database_id > 4 ORDER BY name;`);
      const selected = source.databaseNames
        ? recordset.filter(row => source.databaseNames?.includes(row.name.toLowerCase()))
        : recordset;
      return { databases: selected.map(row => ({
        source, name: row.name, accessible: row.accessible === 1 && row.state === 'ONLINE',
      })) };
    } catch {
      return { databases: [], failedSource: source.id };
    }
  }));
  const unique = new Map<string, Database>();
  for (const { databases } of configured) {
    for (const database of databases) {
      const { source, name } = database;
      const key = JSON.stringify([source.server.toLowerCase(), source.port || '1433', name.toLowerCase()]);
      const previous = unique.get(key);
      if (!previous || (database.accessible && (!previous.accessible || (previous.source.discover && !source.discover)))) {
        unique.set(key, database);
      }
    }
  }
  const discoveryFailures = configured.flatMap(result => result.failedSource ? [result.failedSource] : []);
  return {
    visible: unique.size,
    candidates: [...unique.values()].filter(database => database.accessible),
    discoveryFailures,
  };
}

export async function scanDb1Metadata() {
  const { visible, candidates, discoveryFailures } = await listDatabases();
  const databases: ({ name: string; source: string } & ObjectCounts)[] = [];
  const failedSources = new Set(discoveryFailures);
  for (let index = 0; index < candidates.length; index += 4) {
    const batch = await Promise.all(candidates.slice(index, index + 4).map(async database => {
      const counts = await countObjects(database);
      if (counts) return { name: database.name, source: database.source.id, ...counts };
      failedSources.add(database.source.id);
    }));
    databases.push(...batch.filter(row => row !== undefined));
  }
  const totals = databases.reduce((total, row) => ({
    tables: total.tables + row.tables, views: total.views + row.views,
    functions: total.functions + row.functions, procedures: total.procedures + row.procedures,
  }), { tables: 0, views: 0, functions: 0, procedures: 0 });
  return {
    visible, scanned: databases.length, inaccessible: visible - candidates.length,
    failed: candidates.length - databases.length,
    failedSources: [...failedSources].sort(), totals, databases,
  };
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

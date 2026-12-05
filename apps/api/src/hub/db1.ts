import { connectSql } from './sql-login';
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

export async function checkDb1Connection() {
  await (await connectSql('DB1')).request().query(`${readerGuard} SELECT 1 AS connected`);
}

async function countObjects(database: string): Promise<ObjectCounts | undefined> {
  try {
    const { recordset } = await (await connectSql('DB1', database)).request().query<ObjectCounts>(`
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
  const { recordset } = await (await connectSql('DB1')).request().query<{ name: string; accessible: number; state: string }>(`
    ${readerGuard}
    SELECT name, HAS_DBACCESS(name) AS accessible, state_desc AS state
    FROM sys.databases WHERE database_id > 4 ORDER BY name;`);
  return { visible: recordset.length, candidates: recordset.filter(database => database.accessible === 1 && database.state === 'ONLINE') };
}

export async function scanDb1Metadata() {
  const { visible, candidates } = await listDatabases();
  const databases: ({ name: string } & ObjectCounts)[] = [];
  for (let index = 0; index < candidates.length; index += 4) {
    const batch = await Promise.all(candidates.slice(index, index + 4).map(async ({ name }) => {
      const counts = await countObjects(name);
      return counts ? { name, ...counts } : undefined;
    }));
    databases.push(...batch.filter(row => row !== undefined));
  }
  const totals = databases.reduce((total, row) => ({
    tables: total.tables + row.tables, views: total.views + row.views,
    functions: total.functions + row.functions, procedures: total.procedures + row.procedures,
  }), { tables: 0, views: 0, functions: 0, procedures: 0 });
  return {
    visible, scanned: databases.length, inaccessible: visible - candidates.length,
    failed: candidates.length - databases.length, totals, databases,
  };
}

type CatalogObject = { id: number; database_name: string; schema_name: string; object_name: string; object_kind: string; createdAt: string };

export async function matchDb1ObjectLabels(keys: Set<string>) {
  const { candidates } = await listDatabases();
  const labels = [];
  const failed: string[] = [];
  for (const { name } of candidates) {
    try {
      const { recordset } = await (await connectSql('DB1', name)).request().query<CatalogObject>(`
        ${readerGuard}
        SELECT o.object_id AS id, DB_NAME() AS database_name, s.name AS schema_name, o.name AS object_name,
               CASE WHEN o.type = 'U' THEN 'table' WHEN o.type = 'V' THEN 'view'
                    WHEN o.type IN ('P','PC','XP') THEN 'procedure' ELSE 'function' END AS object_kind,
               CONVERT(varchar(23), o.create_date, 121) AS createdAt
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        WHERE o.is_ms_shipped = 0 AND o.type IN ('U','V','FN','IF','TF','FS','FT','AF','P','PC','XP');`);
      for (const { id, database_name, schema_name, object_name, object_kind, createdAt } of recordset) {
        // Match the archived Table Catalog key so labels attach to the imported classifications.
        const object_key = createHash('sha256').update(JSON.stringify([
          process.env.KSB_SERVER ?? '', process.env.KSB_PORT ?? '',
          database_name, schema_name, object_name, id, createdAt,
        ])).digest('hex');
        if (keys.has(object_key)) labels.push({ object_key, database_name, schema_name, object_name, object_kind });
      }
    } catch {
      failed.push(name);
    }
  }
  return { labels, failed };
}

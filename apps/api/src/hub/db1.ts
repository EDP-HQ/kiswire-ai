import { connectSql } from './sql-login';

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

export async function scanDb1Metadata() {
  const { recordset } = await (await connectSql('DB1')).request().query<{ name: string; accessible: number; state: string }>(`
    ${readerGuard}
    SELECT name, HAS_DBACCESS(name) AS accessible, state_desc AS state
    FROM sys.databases WHERE database_id > 4 ORDER BY name;`);
  const candidates = recordset.filter(database => database.accessible === 1 && database.state === 'ONLINE');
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
    visible: recordset.length, scanned: databases.length, inaccessible: recordset.length - candidates.length,
    failed: candidates.length - databases.length, totals, databases,
  };
}

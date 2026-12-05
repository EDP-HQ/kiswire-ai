import assert from 'node:assert/strict';
import sql from 'mssql';
import { Pool } from 'pg';
import { closeLoginPools, connectSql } from '../src/hub/sql-login';

type SourceRow = Record<string, unknown>;
const datasets = [
  { source: 'ai_agent_registry', target: 'agent_registry', key: 'id',
    columns: 'id, code, name, description, agent_type, parent_agent_id, is_active, created_at' },
  { source: 'ai_agent_assignments', target: 'agent_assignments', key: 'id',
    columns: 'id, agent_id, factory_id, division_id, is_active, assigned_at' },
  { source: 'it_catalog_classifications', target: 'db1_catalog_classifications', key: 'object_key',
    columns: 'object_key, LOWER(draft_run_id) AS draft_run_id, draft, reviewed, version, updated_by, updated_at' },
  { source: 'it_database_assignments', target: 'database_assignments', key: 'id',
    columns: 'id, source_key, database_name, factory_id, division_id, created_by, created_at' },
] as const;

async function readSource() {
  const transaction = (await connectSql('JARVIS')).transaction();
  await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const snapshots = [];
    for (const dataset of datasets) {
      const { recordset } = await transaction.request().query<SourceRow>(
        `SELECT ${dataset.columns} FROM dbo.${dataset.source} ORDER BY ${dataset.key}`,
      );
      if (dataset.target === 'db1_catalog_classifications') {
        for (const row of recordset) {
          for (const field of ['draft', 'reviewed']) {
            if (typeof row[field] === 'string') row[field] = JSON.parse(row[field]);
          }
        }
      }
      snapshots.push({ ...dataset, rows: recordset });
    }
    await transaction.commit();
    return snapshots;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function main() {
  const connectionString = process.env.JARVIS_AI_IMPORT_DATABASE_URL;
  if (!connectionString) throw new Error('Set JARVIS_AI_IMPORT_DATABASE_URL to a PostgreSQL import account.');
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 6000, statement_timeout: 15000 });
  try {
    const snapshots = await readSource();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const verified = [];
      for (const { source, target, key, rows } of snapshots) {
        const keys = rows.map(row => row[key]);
        const insert = await client.query(`INSERT INTO ai.${target}
          SELECT * FROM jsonb_populate_recordset(NULL::ai.${target}, $1::jsonb)
          ON CONFLICT (${key}) DO NOTHING`, [JSON.stringify(rows)]);
        const saved = await client.query<SourceRow>(
          `SELECT * FROM ai.${target} WHERE ${key} = ANY($1) ORDER BY ${key}`, [keys],
        );
        const byKey = new Map(saved.rows.map(row => [row[key], row]));
        if (saved.rows.length !== rows.length) throw new Error(`Record count mismatch for ${target}`);
        for (const row of rows) {
          try { assert.deepStrictEqual(byKey.get(row[key]), { ...row }); }
          catch { throw new Error(`Data differs for ${target} at key ${String(row[key])}; existing PostgreSQL values were not replaced.`); }
        }
        verified.push({ source, target: `ai.${target}`, sourceRows: rows.length, inserted: insert.rowCount, verified: saved.rows.length });
      }
      await client.query('COMMIT');
      console.table(verified);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
    await closeLoginPools();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'JARVIS AI import failed');
  process.exitCode = 1;
});

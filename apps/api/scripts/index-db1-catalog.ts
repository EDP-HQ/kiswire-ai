import { Pool } from 'pg';
import { closeLoginPools } from '../src/hub/sql-login';
import { matchDb1ObjectLabels } from '../src/hub/db1';

async function main() {
  const connectionString = process.env.JARVIS_AI_IMPORT_DATABASE_URL;
  if (!connectionString) throw new Error('Set JARVIS_AI_IMPORT_DATABASE_URL to a PostgreSQL import account.');
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 6000, statement_timeout: 15000 });
  try {
    const { rows } = await pool.query<{ object_key: string }>('SELECT object_key FROM ai.db1_catalog_classifications');
    const { labels, failed } = await matchDb1ObjectLabels(new Set(rows.map(row => row.object_key)));
    await pool.query(`INSERT INTO ai.db1_object_labels
      SELECT * FROM jsonb_populate_recordset(NULL::ai.db1_object_labels, $1::jsonb)
      ON CONFLICT (object_key) DO NOTHING`, [JSON.stringify(labels)]);
    const saved = await pool.query<{ count: number }>('SELECT count(*)::int AS count FROM ai.db1_object_labels');
    console.log(`DB1 catalog labels: ${saved.rows[0].count}/${rows.length}; databases skipped after query failure: ${failed.length}.`);
  } finally {
    await pool.end();
    await closeLoginPools();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'DB1 catalog indexing failed');
  process.exitCode = 1;
});

import type { Pool } from 'pg';

type AgentContext = {
  code: string;
  activeAssignments: number;
  assignedDatabases: string[];
  classifications: number;
  reviewed: number;
};

export async function readDb1AgentContext(db: Pool) {
  const code = process.env.DB1_AGENT_CODE?.trim() || 'SQL_AGENT';
  const { rows } = await db.query<AgentContext>(`
    WITH agent AS (
      SELECT id, code FROM ai.agent_registry WHERE code = $1 AND is_active
    ), scopes AS (
      SELECT factory_id, division_id FROM ai.agent_assignments
      JOIN agent ON agent.id = ai.agent_assignments.agent_id
      WHERE is_active
    ), assigned_databases AS (
      SELECT DISTINCT lower(trim(assignment.database_name)) AS name
      FROM ai.database_assignments assignment JOIN scopes USING (factory_id, division_id)
    )
    SELECT agent.code,
           (SELECT count(*)::int FROM scopes) AS "activeAssignments",
           ARRAY(SELECT name FROM assigned_databases ORDER BY name) AS "assignedDatabases",
           (SELECT count(*)::int FROM ai.db1_catalog_classifications) AS classifications,
           (SELECT count(reviewed)::int FROM ai.db1_catalog_classifications) AS reviewed
    FROM agent`, [code]);
  const context = rows[0];
  return context?.activeAssignments ? context : undefined;
}

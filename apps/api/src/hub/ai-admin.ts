import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { connectSql, readHubAccess } from './sql-login';
import { db1SourceForDatabase, db1Sources } from './db1-sources';

const resources = {
  agents: { table: 'agent_registry', key: 'id', search: "concat(r.code, ' ',r.name)", order: 'r.code', join: '', extra: '' },
  assignments: {
    table: 'agent_assignments', key: 'id', search: "concat(a.code, ' ', a.name, ' ', r.factory_id, ' ', r.division_id)", order: 'a.code,r.id',
    join: 'JOIN ai.agent_registry a ON a.id=r.agent_id', extra: ',a.code AS agent_code'
  },
  catalog: {
    table: 'db1_catalog_classifications', key: 'object_key', search: "concat(o.database_name, '.', o.schema_name, '.', o.object_name, ' ', r.object_key)", order: 'o.database_name,o.schema_name,o.object_name,r.object_key',
    join: 'LEFT JOIN ai.db1_object_labels o ON o.object_key=r.object_key', extra: ',o.database_name,o.schema_name,o.object_name,o.object_kind'
  },
  databases: { table: 'database_assignments', key: 'id', search: "concat(r.database_name, ' ', r.factory_id, ' ', r.division_id)", order: 'r.database_name,r.id', join: '', extra: '' },
} as const;

type Area = keyof typeof resources;
type Row = Record<string, unknown>;
type Choice = { id: number; name: string };
type Scope = { factoryId: number; divisionId: number };
type Directory = { factories: Choice[]; divisions: Choice[]; roles: Choice[]; scopes: Scope[] };
type AdminRequest = { factory?: unknown; accountId?: unknown; area?: unknown; key?: unknown; revision?: unknown; page?: unknown; search?: unknown; values?: unknown; type?: unknown; status?: unknown; database?: unknown; object?: unknown; category?: unknown; version?: unknown; factoryIds?: unknown; divisionIds?: unknown };
const agentTypes = ['orchestrator', 'department', 'specialist'];
const catalogCategories = ['table', 'view', 'function', 'procedure'];
const pageSize = 20;

class EditError extends Error {
  constructor(readonly status: number) { super('AI administration request rejected'); }
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;
}

function assignmentFilterIds(value: unknown) {
  if (typeof value !== 'string') return null;
  const ids = value.split(',', 128).filter(id => /^\d{1,10}$/.test(id)).map(Number).filter(integer);
  return ids.length ? [...new Set(ids)] : null;
}

function text(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new EditError(400);
  return value.trim();
}

function tags(value: unknown, choices: Choice[]) {
  if (!Array.isArray(value) || value.length > 128 ||
    value.some(id => !integer(id) || !choices.some(choice => choice.id === id))) throw new EditError(400);
  return [...new Set(value)];
}

async function directory(): Promise<Directory> {
  const { recordsets } = await (await connectSql('JARVIS')).request().query(`
    SELECT id, name FROM dbo.factories WHERE is_active = 1 ORDER BY name;
    SELECT id, name FROM dbo.divisions WHERE is_active = 1 ORDER BY name;
    SELECT id, code AS name FROM dbo.roles ORDER BY code;
    SELECT fd.factory_id AS factoryId, fd.division_id AS divisionId FROM dbo.factory_divisions fd
    JOIN dbo.factories f ON f.id = fd.factory_id AND f.is_active = 1
    JOIN dbo.divisions d ON d.id = fd.division_id AND d.is_active = 1;`);
  const [factories, divisions, roles, scopes] = recordsets as unknown as [Choice[], Choice[], Choice[], Scope[]];
  return { factories, divisions, roles, scopes };
}

function queryForEdit(area: Area, value: Row, row: Row, choices: Directory, actor: number) {
  if (area === 'catalog') {
    const reviewed = {
      factories: tags(value.factories, choices.factories),
      divisions: tags(value.divisions, choices.divisions),
      roles: tags(value.roles, choices.roles),
      reason: text(value.reason, 600),
    };
    return { set: 'reviewed=$1::jsonb, updated_by=$2, updated_at=now(), version=version+1', args: [JSON.stringify(reviewed), actor] };
  }
  if (area === 'agents') {
    const { name, description, agentType, parentId, active } = value;
    if (typeof description !== 'string' || description.length > 1000 || typeof agentType !== 'string' ||
      !agentTypes.includes(agentType) || (parentId !== null && !integer(parentId)) || typeof active !== 'boolean') throw new EditError(400);
    return {
      set: 'name=$1, description=$2, agent_type=$3, parent_agent_id=$4, is_active=$5',
      args: [text(name, 100), description.trim() || null, agentType, parentId, active]
    };
  }
  const { factoryId, divisionId } = value;
  if (!integer(factoryId) || !integer(divisionId) || (
    (factoryId !== row.factory_id || divisionId !== row.division_id) &&
    !choices.scopes.some(scope => scope.factoryId === factoryId && scope.divisionId === divisionId))) throw new EditError(400);
  if (area === 'databases') {
    return { set: 'database_name=$1, factory_id=$2, division_id=$3', args: [text(value.databaseName, 128), factoryId, divisionId] };
  }
  if (!integer(value.agentId) || typeof value.active !== 'boolean') throw new EditError(400);
  return { set: 'agent_id=$1, factory_id=$2, division_id=$3, is_active=$4', args: [value.agentId, factoryId, divisionId, value.active] };
}

async function checkParent(client: PoolClient, key: string, parentId: unknown) {
  if (parentId === null) return;
  const { rows } = await client.query<{ valid: boolean }>(`
    WITH RECURSIVE chain AS (
      SELECT id,parent_agent_id FROM ai.agent_registry WHERE id=$1
      UNION
      SELECT a.id,a.parent_agent_id FROM ai.agent_registry a JOIN chain ON chain.parent_agent_id=a.id
    )
    SELECT count(*) > 0 AND count(*) FILTER (WHERE id=$2)=0 AS valid FROM chain`, [parentId, key]);
  if (!rows[0]?.valid) throw new EditError(400);
}

async function addDatabaseAssignment(client: PoolClient, values: Row, choices: Directory, actor: number) {
  const { factoryId, divisionId } = values;
  const databaseName = text(values.databaseName, 128);
  if (!integer(factoryId) || !integer(divisionId) ||
      !choices.scopes.some(scope => scope.factoryId === factoryId && scope.divisionId === divisionId)) throw new EditError(400);
  const connection = db1SourceForDatabase(databaseName);
  if (!connection?.server) throw new EditError(400);
  const source = createHash('sha256').update(JSON.stringify([connection.server.toLowerCase(), connection.port || '1433'])).digest('hex');
  const { rows: [saved] } = await client.query<Row>(`
    INSERT INTO ai.database_assignments (source_key, database_name, factory_id, division_id, created_by, created_at)
    SELECT $1::varchar,$2::varchar,$3::integer,$4::integer,$5::integer,now()
    WHERE $6::boolean OR EXISTS (SELECT 1 FROM ai.db1_object_labels WHERE database_name=$2)
       OR EXISTS (SELECT 1 FROM ai.database_assignments WHERE database_name=$2 AND source_key=$1)
    RETURNING *`, [source, databaseName, factoryId, divisionId, actor, !connection.discover]);
  if (!saved) throw new EditError(400);
  return saved;
}

export async function aiAdminRoutes(server: FastifyInstance, { db }: { db?: Pool }) {
  server.post<{ Body: AdminRequest; Params: { action: string } }>('/ai-admin/:action', { bodyLimit: 16 * 1024 }, async (request, reply) => {
    const { factory, accountId, area, key, revision, page, search, values, type, status, database, object, category, version, factoryIds, divisionIds } = request.body ?? {};
    if (typeof factory !== 'string' || !/^\d{2}$/.test(factory) || !integer(accountId)) return reply.code(403).send();
    const access = await readHubAccess(factory, { accountId });
    if (!access?.scopes.some(scope => scope.role === 'it_admin' && scope.factoryId === null && scope.divisionId === null)) {
      return reply.code(403).send();
    }
    if (!db) return reply.code(503).send();
    if (typeof area !== 'string' || !Object.hasOwn(resources, area)) return reply.code(400).send();
    const kind = area as Area;
    const resource = resources[kind];
    const table = `ai.${resource.table}`;
    const action = request.params.action;
    reply.header('Cache-Control', 'no-store');

    if (action === 'list') {
      const currentPage = integer(page) && page <= 10000 ? page : 1;
      const term = typeof search === 'string' ? search.trim().slice(0, 128) : '';
      const params: (string | number | boolean | number[] | null)[] = [`%${term}%`, pageSize + 1, (currentPage - 1) * pageSize];
      const databaseName = typeof database === 'string' ? database.trim().slice(0, 128) || null : null;
      let filters = '';
      if (kind === 'agents') {
        filters = 'AND ($4::text IS NULL OR r.agent_type = $4) AND ($5::boolean IS NULL OR r.is_active = $5)';
        params.push(typeof type === 'string' && agentTypes.includes(type) ? type : null,
          status === 'active' ? true : status === 'inactive' ? false : null);
      }
      if (kind === 'catalog') {
        filters = `AND ($4::text IS NULL OR o.database_name = $4)
          AND ($5::text IS NULL OR strpos(lower(concat_ws('.', o.schema_name, o.object_name)), lower($5)) > 0)
          AND ($6::text IS NULL OR o.object_kind = $6)
          AND ($7::text IS NULL OR $7 = CASE
            WHEN r.reviewed IS NOT NULL THEN 'reviewed'
            WHEN r.draft IS NOT NULL THEN 'draft' ELSE 'unclassified' END)
          AND ($8::integer IS NULL OR r.version = $8)`;
        const selectedVersion = typeof version === 'string' && /^\d{1,10}$/.test(version) ? Number(version) : null;
        params.push(databaseName,
          typeof object === 'string' ? object.trim().slice(0, 257) || null : null,
          typeof category === 'string' && catalogCategories.includes(category) ? category : null,
          status === 'draft' || status === 'reviewed' || status === 'unclassified' ? status : null,
          integer(selectedVersion) ? selectedVersion : null);
      }
      if (kind === 'databases') {
        filters = `AND ($4::text IS NULL OR r.database_name = $4)
          AND ($5::integer[] IS NULL OR r.factory_id = ANY($5))
          AND ($6::integer[] IS NULL OR r.division_id = ANY($6))`;
        params.push(databaseName, assignmentFilterIds(factoryIds), assignmentFilterIds(divisionIds));
      }
      const [result, { rows: agents }, choices, databaseNames] = await Promise.all([
        db.query(`SELECT r.*, r.xmin::text AS revision ${resource.extra} FROM ${table} r ${resource.join}
          WHERE ${resource.search} ILIKE $1 ${filters} ORDER BY ${resource.order} LIMIT $2 OFFSET $3`, params),
        db.query('SELECT id, code || \' · \' || name AS name FROM ai.agent_registry ORDER BY code'),
        directory(),
        kind === 'catalog' || kind === 'databases'
          ? db.query<{ name: string }>(`
            SELECT database_name AS name FROM ai.db1_object_labels
            UNION
            SELECT database_name AS name FROM ai.database_assignments
            ORDER BY name`)
            .then(result => result.rows.map(row => row.name))
          : [],
      ]);
      const configuredNames = kind === 'databases' ? db1Sources().filter(
        source => source.server && source.database && !source.discover,
      ).map(source => source.database) : [];
      return { rows: result.rows.slice(0, pageSize), more: result.rows.length > pageSize, agents, ...choices,
        databaseNames: [...new Set([...databaseNames, ...configuredNames])].sort((a, b) => a.localeCompare(b)) };
    }

    const adding = action === 'add' && kind === 'databases';
    const editKey = typeof key === 'string' ? key : '';
    if (!values || typeof values !== 'object' || Array.isArray(values)) return reply.code(400).send();
    if (!adding && (action !== 'edit' ||
        !(kind === 'catalog' ? /^[a-f0-9]{64}$/i.test(editKey) : /^[1-9]\d{0,9}$/.test(editKey)) ||
        typeof revision !== 'string' || !/^\d{1,10}$/.test(revision))) return reply.code(400).send();
    const choices = await directory();
    const client = await db.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const value = values as Row;
      let previous: Row = {};
      let saved: Row;
      if (adding) {
        saved = await addDatabaseAssignment(client, value, choices, accountId);
      } else {
        const { rows: [row] } = await client.query<Row>(
          `SELECT *, xmin::text AS revision FROM ${table} WHERE ${resource.key}::text=$1 FOR UPDATE`, [editKey]);
        if (!row) throw new EditError(404);
        if (row.revision !== revision) throw new EditError(409);
        previous = row;
        const { set, args } = queryForEdit(kind, value, row, choices, accountId);
        if (kind === 'agents') await checkParent(client, editKey, value.parentId);
        const update = await client.query<Row>(
          `UPDATE ${table} SET ${set} WHERE ${resource.key}::text=$${args.length + 1} RETURNING *`, [...args, editKey]);
        saved = update.rows[0];
      }
      await client.query(`INSERT INTO ai.admin_changes (jarvis_user_id, resource, record_key, previous, updated)
        VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)`,
      [accountId, kind, String(saved[resource.key]), JSON.stringify(previous), JSON.stringify(saved)]);
      await client.query('COMMIT');
      return reply.code(adding ? 201 : 204).send();
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof EditError) return reply.code(error.status).send();
      const code = (error as { code?: string }).code;
      if (code === '40001' || code === '23505') return reply.code(409).send();
      if (code === '23503' || code === '23514') return reply.code(400).send();
      throw error;
    } finally {
      client.release();
    }
  });
}

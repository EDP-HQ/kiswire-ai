import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { checkFactoryCredential, checkJarvisConnection, closeLoginPools, listHubFactories, readHubAccess } from './sql-login';
import { checkCollectionConnections, scanDb1Metadata } from './db1';
import { readDb1AgentContext } from './ai-catalog';
import { aiAdminRoutes } from './ai-admin';

function accepts(request: FastifyRequest, token: string | undefined) {
  if (!token || token.length < 32 || !request.headers.authorization) return false;
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(request.headers.authorization), hash(`Bearer ${token}`));
}

export async function hubRoutes(fastify: FastifyInstance, { db }: { db?: Pool }) {
  fastify.addHook('onClose', closeLoginPools);
  async function record(event: string, outcome: string, values: {
    factory?: string; accountId?: number; model?: string; plant?: string; duration?: number;
  } = {}) {
    if (!db) throw new Error('Transaction log database unavailable');
    await db.query(`INSERT INTO kiosk.hub_transactions
      (event_type, outcome, factory_group, jarvis_user_id, model, plant_id, duration_ms)
      VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [event, outcome, values.factory, values.accountId, values.model, values.plant, values.duration]);
  }

  await fastify.register(async hub => {
    hub.addHook('onRequest', async (request, reply) => {
      if (!accepts(request, process.env.KISWIRE_INTERNAL_TOKEN)) return reply.code(401).send();
    });
    hub.setErrorHandler((error, request, reply) => {
      request.log.error({ code: error.code }, 'Hub login or transaction store unavailable');
      return reply.code(503).send();
    });
    await hub.register(aiAdminRoutes, { db });
    hub.get('/factories', () => listHubFactories());
    hub.get('/active-agents', async (_request, reply) => {
      if (!db) return reply.code(503).send();
      const { rows } = await db.query(`
        SELECT code, name, agent_type AS type
        FROM ai.agent_registry
        WHERE is_active
        ORDER BY code`);
      return reply.header('Cache-Control', 'no-store').send(rows);
    });
    hub.get('/databases', async (_request, reply) => {
      const [jarvis, postgres, collection] = await Promise.allSettled([
        checkJarvisConnection(),
        db?.query('SELECT 1 AS connected'),
        checkCollectionConnections(),
      ]);
      const sources = collection.status === 'fulfilled' ? collection.value : {};
      return reply.header('Cache-Control', 'no-store').send({
        jarvis: jarvis.status === 'fulfilled',
        postgres: !!db && postgres.status === 'fulfilled',
        db1: sources.db1 === true,
        db2: sources.db2 === true,
      });
    });
    hub.get('/db1-analysis', async (_request, reply) => {
      if (!db) return reply.code(503).send();
      const { rows } = await db.query(`SELECT recorded_at AS "recordedAt", model, summary
        FROM kiosk.db1_analysis ORDER BY id DESC LIMIT 1`);
      return reply.header('Cache-Control', 'no-store').send(rows[0] ?? null);
    });
    hub.post<{ Body: { factory?: unknown; userId?: unknown; password?: unknown } }>('/sign-in', async (request, reply) => {
      const { factory, userId, password } = request.body ?? {};
      if (typeof factory !== 'string' || !/^\d{2}$/.test(factory) || typeof userId !== 'string' ||
          !userId.trim() || userId.trim().length > 20 || typeof password !== 'string' || !password || password.length > 20) {
        return reply.code(400).send();
      }
      const selected = (await listHubFactories()).find(row => row.id === factory);
      const verified = selected?.available ? await checkFactoryCredential(factory, userId.trim(), password) : undefined;
      const access = verified ? await readHubAccess(factory, { userId: verified }) : undefined;
      await record('hub.sign_in', access ? 'success' : 'denied', { factory, accountId: access?.accountId });
      return access ?? reply.code(403).send();
    });
    hub.post<{ Body: { factory?: unknown; accountId?: unknown } }>('/access', async (request, reply) => {
      const { factory, accountId } = request.body ?? {};
      if (typeof factory !== 'string' || typeof accountId !== 'number' ||
          !Number.isInteger(accountId) || accountId < 1 || accountId > 2147483647) return reply.code(400).send();
      return (await readHubAccess(factory, { accountId })) ?? reply.code(403).send();
    });
    hub.post<{ Body: { factory?: unknown; accountId?: unknown } }>('/sign-out', async (request, reply) => {
      const { factory, accountId } = request.body ?? {};
      if (typeof factory !== 'string' || !/^\d{2}$/.test(factory) || typeof accountId !== 'number' ||
          !Number.isInteger(accountId) || accountId < 1 || accountId > 2147483647) return reply.code(400).send();
      await record('hub.sign_out', 'success', { factory, accountId });
      return reply.code(204).send();
    });
  }, { prefix: '/internal/hub' });

  fastify.get('/internal/ai/db1-metadata', async (request, reply) => {
    if (!accepts(request, process.env.KISWIRE_AGENT_TOKEN)) return reply.code(401).send();
    if (!db) return reply.code(503).send();
    try {
      const agent = await readDb1AgentContext(db);
      if (!agent) return reply.code(503).send();
      const metadata = await scanDb1Metadata();
      const assigned = new Set(agent.assignedDatabases);
      const scannedNames = new Set(metadata.databases.map(row => row.name.toLowerCase()));
      const scannedAssigned = [...assigned].filter(name => scannedNames.has(name)).length;
      return { ...metadata, agent: { ...agent, scannedAssigned } };
    }
    catch { return reply.code(503).send(); }
  });

  fastify.post<{ Body: { summary?: unknown; model?: unknown; metadata?: unknown } }>(
    '/internal/ai/db1-analysis', { bodyLimit: 64 * 1024 }, async (request, reply) => {
      if (!accepts(request, process.env.KISWIRE_AGENT_TOKEN)) return reply.code(401).send();
      const { summary, model, metadata } = request.body ?? {};
      if (typeof summary !== 'string' || !summary.trim() || summary.length > 2000 ||
          typeof model !== 'string' || !model.trim() || model.length > 100 ||
          !metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return reply.code(400).send();
      if (!db) return reply.code(503).send();
      try {
        await db.query('INSERT INTO kiosk.db1_analysis (model, summary, metadata) VALUES ($1, $2, $3::jsonb)',
          [model, summary, JSON.stringify(metadata)]);
        return reply.code(204).send();
      } catch {
        return reply.code(503).send();
      }
    },
  );

  fastify.post<{ Body: { outcome?: unknown; model?: unknown; plant?: unknown; duration?: unknown } }>(
    '/internal/ai/transactions', async (request, reply) => {
      if (!accepts(request, process.env.KISWIRE_AGENT_TOKEN)) return reply.code(401).send();
      const { outcome, model, plant, duration } = request.body ?? {};
      if ((outcome !== 'success' && outcome !== 'error') || typeof model !== 'string' || !model || model.length > 100 ||
          typeof plant !== 'string' || !plant || plant.length > 30 || typeof duration !== 'number' ||
          !Number.isInteger(duration) || duration < 0 || duration > 2147483647) return reply.code(400).send();
      try {
        await record('ai.summary', outcome, { model, plant, duration });
      } catch {
        return reply.code(503).send();
      }
      return reply.code(204).send();
    },
  );
}

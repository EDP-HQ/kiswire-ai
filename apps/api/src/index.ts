import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Pool } from 'pg';
import { authRoutes } from './routes/auth';
import { hubRoutes } from './hub/routes';
import { workplaceRoutes } from './routes/workplace';

const fastify = Fastify({ logger: true });

async function startServer() {
  const connectionString = process.env.DATABASE_URL?.trim();
  const db = connectionString ? new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 3000,
    max: 5,
  }) : undefined;
  if (db) {
    db.on('error', (err) => fastify.log.error({ err }, 'Idle PostgreSQL connection failed'));
    fastify.addHook('onClose', async () => db.end());
  }

  await fastify.register(cors, { origin: true, credentials: true });
  await fastify.register(authRoutes, { db });
  await fastify.register(hubRoutes, { db });
  await fastify.register(workplaceRoutes);

  const port = Number(process.env.PORT ?? 9000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  fastify.get('/health', async (request, reply) => {
    let database = db ? 'unavailable' : 'unconfigured';
    if (db) {
      try {
        const { rows } = await db.query<{ writable: boolean | null }>(
          "SELECT has_table_privilege(to_regclass('kiosk.station_login_events'), 'INSERT') AS writable",
        );
        if (rows[0]?.writable) database = 'connected';
      } catch (err) {
        request.log.warn({ err }, 'PostgreSQL readiness check failed');
      }
    }
    const ready = database === 'connected';
    return reply.code(ready ? 200 : 503).send({
      status: ready ? 'OK' : 'UNAVAILABLE', database, port, timestamp: new Date().toISOString(),
    });
  });

  await fastify.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
  fastify.log.info(`Kiswire Factory AI Hub API ready on port ${port}`);
}

startServer().catch((err) => {
  fastify.log.error(err);
  process.exit(1);
});

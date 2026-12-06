import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { closeStationSession, openStationSession } from './station-session';

interface AuthRequestBody {
  stesenPort: number;
  purpose: 'LOGIN' | 'SUPERVISOR_OVERRIDE';
  rfidCardId?: string;
  pin?: string;
}

export async function authRoutes(fastify: FastifyInstance, { db }: { db?: Pool }) {
  fastify.post<{ Body: AuthRequestBody }>('/api/v1/auth/station-access', async (request, reply) => {
    const { stesenPort, purpose, rfidCardId, pin } = request.body ?? {};

    if (!Number.isInteger(stesenPort) || stesenPort < 4001 || stesenPort > 4099 ||
        (purpose !== 'LOGIN' && purpose !== 'SUPERVISOR_OVERRIDE')) {
      return reply.status(400).send({ message: 'Stesen atau jenis pengesahan tidak sah.' });
    }

    if (!(typeof rfidCardId === 'string' && rfidCardId.trim()) &&
        !(typeof pin === 'string' && /^[0-9]{4}$/.test(pin))) {
      return reply.status(400).send({ message: 'Sila tekap kad RFID atau masukkan PIN.' });
    }

    const supervisor = purpose === 'SUPERVISOR_OVERRIDE';
    if (supervisor && pin !== '9999' && rfidCardId !== 'ADMIN_RFID_001') {
      return reply.status(403).send({ message: 'Akses penyelia dinafikan.' });
    }

    const identity = supervisor
      ? { workerId: 'SPV-001', name: 'En. Razak (Penyelia QC)', role: 'SUPERVISOR' }
      : { workerId: 'OPR-104', name: 'Azman Ali', role: 'OPERATOR' };
    if (!db) {
      return reply.code(503).send({ message: 'Pangkalan data log masuk belum dikonfigurasi.' });
    }

    const loginId = randomUUID();
    const timestamp = new Date().toISOString();
    try {
      await db.query(
        `INSERT INTO kiosk.station_login_events
           (login_id, station_port, worker_id, worker_role, purpose, auth_mode, logged_in_at)
         VALUES ($1, $2, $3, $4, $5, 'DEMO', $6)`,
        [loginId, stesenPort, identity.workerId, identity.role, purpose, timestamp],
      );
    } catch (err) {
      request.log.error({ err }, 'Could not save kiosk login');
      return reply.code(503).send({ message: 'Rekod log masuk tidak dapat disimpan. Sila cuba lagi.' });
    }

    closeStationSession(request.headers.authorization);
    return reply.header('Cache-Control', 'no-store').send({
      success: true, ...identity, stesenPort, loginId, timestamp, sessionToken: openStationSession(stesenPort),
    });
  });

  fastify.post('/api/v1/auth/station-logout', async (request, reply) => {
    closeStationSession(request.headers.authorization);
    return reply.send({ success: true, message: 'Log keluar demo berjaya.' });
  });
}

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isBenignIdleDisconnect(err: Error & { code?: string }): boolean {
  const msg = (err.message || '').toLowerCase();
  const code = (err.code || '').toUpperCase();
  return (
    msg.includes('connection terminated unexpectedly') ||
    msg.includes('connection terminated') ||
    msg.includes('terminating connection due to administrator command') ||
    msg.includes('the database system is shutting down') ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03'
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 30000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    // pg.Pool automatically evicts disconnected idle clients and opens fresh ones on demand.
    // Attach an error listener so idle disconnects (e.g. Cloud SQL scale-to-zero) never crash Node.
    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      if (isBenignIdleDisconnect(err)) {
        console.warn(`Idle SQL pool client closed (${err.code || err.message}); pool will reconnect on next query.`);
        return;
      }
      console.error(`Unexpected SQL pool client error: ${err.message}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

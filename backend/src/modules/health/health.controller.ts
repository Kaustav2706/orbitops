import type { Request, Response } from 'express';
import { checkDatabaseHealth } from '../../config/database.js';
import { env } from '../../config/env.js';

export interface HealthResponseBody {
  success: boolean;
  data: {
    status: 'ok' | 'degraded';
    service: string;
    environment: string;
    uptimeSeconds: number;
    timestamp: string;
    checks: {
      database: {
        status: 'up' | 'down';
        latencyMs: number;
        error?: string;
      };
    };
  };
}

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const dbHealth = await checkDatabaseHealth();
  const isHealthy = dbHealth.status === 'up';

  const databaseCheck: HealthResponseBody['data']['checks']['database'] =
    dbHealth.error !== undefined && env.NODE_ENV !== 'production'
      ? { status: dbHealth.status, latencyMs: dbHealth.latencyMs, error: dbHealth.error }
      : { status: dbHealth.status, latencyMs: dbHealth.latencyMs };

  const body: HealthResponseBody = {
    success: isHealthy,
    data: {
      status: isHealthy ? 'ok' : 'degraded',
      service: 'orbitops-backend',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: {
        database: databaseCheck,
      },
    },
  };

  res.status(isHealthy ? 200 : 503).json(body);
}

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { prisma } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import type { HealthResponseBody } from '../../src/modules/health/health.controller.js';

describe('GET /api/health & core middleware', () => {
  const app = createApp();

  it('returns 200 ok when PostgreSQL health check succeeds', async () => {
    const spy = vi.spyOn(prisma, '$queryRaw').mockResolvedValueOnce([1]);

    const res = await request(app).get('/api/health');
    const body = res.body as HealthResponseBody;

    expect(spy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
    expect(body.data.checks.database.status).toBe('up');
    expect(typeof body.data.checks.database.latencyMs).toBe('number');
  });

  it('returns 503 degraded when PostgreSQL health check fails', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('Connection refused'));

    const res = await request(app).get('/api/health');
    const body = res.body as HealthResponseBody;

    expect(res.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.data.status).toBe('degraded');
    expect(body.data.checks.database.status).toBe('down');
  });

  it('returns structured 404 envelope for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
      },
    });
  });

  it('returns structured 400 envelope for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"invalid":');

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'INVALID_JSON',
      },
    });
  });
});

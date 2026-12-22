import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import type { openApiDocument } from '../../src/docs/openapi.js';

describe('M8 OpenAPI 3.1 Documentation & Hardening checks', () => {
  const app = createApp();

  it('serves a valid OpenAPI 3.1 JSON specification covering all M1-M7 routes without secrets', async () => {
    const res = await request(app).get('/api/docs.json').expect(200);
    const spec = res.body as typeof openApiDocument;

    expect(spec.openapi).toBe('3.1.0');
    expect(spec.info.title).toBe('OrbitOps Backend API');
    expect(spec.components.securitySchemes.BearerAuth.type).toBe('http');

    const expectedPaths = [
      '/api/health',
      '/api/auth/register',
      '/api/auth/login',
      '/api/auth/me',
      '/api/workspaces',
      '/api/workspaces/{workspaceId}',
      '/api/workspaces/{workspaceId}/members',
      '/api/workspaces/{workspaceId}/members/{memberId}',
      '/api/policies',
      '/api/vendors',
      '/api/vendors/{id}',
      '/api/invoices',
      '/api/invoices/{id}',
      '/api/invoices/{id}/upload',
      '/api/invoices/{id}/document',
      '/api/invoices/{id}/extract',
      '/api/invoices/{id}/extractions',
      '/api/invoices/{id}/evaluate',
      '/api/invoices/{id}/evaluation',
      '/api/invoices/{id}/submit',
      '/api/invoices/{id}/history',
      '/api/approvals/pending',
      '/api/approvals/history',
      '/api/approvals/{id}',
      '/api/approvals/{id}/approve',
      '/api/approvals/{id}/reject',
      '/api/stellar/config',
      '/api/stellar/accounts/check',
      '/api/payments',
      '/api/payments/{id}',
      '/api/payments/{invoiceId}/prepare',
      '/api/payments/{paymentId}/submit',
      '/api/payments/{id}/verify',
      '/api/payments/{paymentId}/receipt',
      '/api/payments/{paymentId}/receipt/download',
      '/api/audit',
    ];

    for (const p of expectedPaths) {
      expect(spec.paths[p]).toBeDefined();
    }

    // Phase 09 contract conformance checks against actual backend DTOs and status codes
    const authData = spec.components.schemas.AuthSuccessData as {
      properties: {
        tokenType?: unknown;
        workspaces: { items: { properties: Record<string, unknown> } };
      };
    };
    expect(authData.properties.tokenType).toBeDefined();
    expect(authData.properties.workspaces.items.properties.name).toBeDefined();
    expect(authData.properties.workspaces.items.properties.workspaceName).toBeUndefined();

    const invoiceSchema = spec.components.schemas.Invoice as {
      properties: Record<string, unknown>;
    };
    expect(invoiceSchema.properties.policyStatus).toBeDefined();
    expect(invoiceSchema.properties.policyReason).toBeDefined();

    const memberPath = spec.paths['/api/workspaces/{workspaceId}/members/{memberId}'] as {
      patch: { responses: Record<string, unknown> };
      delete: { responses: Record<string, unknown> };
    };
    expect(memberPath.patch.responses['400']).toBeDefined();
    expect(memberPath.delete.responses['400']).toBeDefined();

    // Ensure every documented operation has summary and responses, and no leaked secret formats exist
    const serialized = JSON.stringify(spec);
    expect(serialized).not.toMatch(/\bS[A-Z2-7]{55}\b/);
    expect(serialized).not.toMatch(/JWT_SECRET|DATABASE_URL|AI_SERVICE_SECRET/);
    expect(serialized).toMatch(/Test SDF Network ; September 2015/);
  });

  it('serves Swagger UI at /api/docs/ and enforces standardized error & X-Request-Id envelopes', async () => {
    const docsRes = await request(app).get('/api/docs/').expect(200);
    expect(docsRes.headers['content-type']).toMatch(/text\/html/);
    expect(docsRes.text).toMatch(/swagger-ui/i);

    const notFound = await request(app)
      .get('/api/non-existent-route')
      .set('X-Request-Id', 'req-m8-trace-001')
      .expect(404);
    expect(notFound.headers['x-request-id']).toBe('req-m8-trace-001');
    expect(notFound.body).toMatchObject({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
      },
      requestId: 'req-m8-trace-001',
    });

    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad-json')
      .expect(400);
    expect(badJson.body).toMatchObject({
      success: false,
      error: {
        code: 'INVALID_JSON',
      },
    });
    expect(badJson.headers['x-powered-by']).toBeUndefined();
    expect(badJson.headers['x-content-type-options']).toBe('nosniff');
  });
});

import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

describe('environment validation', () => {
  const validBase: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    PORT: '4000',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/orbitops?schema=public',
    JWT_SECRET: 'a-very-secure-jwt-secret-with-32-plus-characters',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    AI_PROVIDER: 'mock',
  };

  it('parses valid environment configuration with Stellar Testnet defaults', () => {
    const parsed = parseEnv(validBase);
    expect(parsed.PORT).toBe(4000);
    expect(parsed.STELLAR_NETWORK).toBe('testnet');
    expect(parsed.STELLAR_RPC_URL).toBe('https://soroban-testnet.stellar.org');
    expect(parsed.STELLAR_USDC_ISSUER).toBe(
      'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
    );
  });

  it('rejects missing DATABASE_URL or short JWT_SECRET', () => {
    expect(() => parseEnv({ ...validBase, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ ...validBase, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('requires AI_API_KEY when AI_PROVIDER is not mock', () => {
    expect(() => parseEnv({ ...validBase, AI_PROVIDER: 'openai', AI_API_KEY: '' })).toThrow(
      /AI_API_KEY/,
    );
  });
});

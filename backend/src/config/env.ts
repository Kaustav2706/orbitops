import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_EXPIRES_IN: z.string().min(1).default('1d'),
    FRONTEND_ORIGIN: z
      .string()
      .url('FRONTEND_ORIGIN must be a valid URL')
      .default('http://localhost:5173'),

    STELLAR_NETWORK: z
      .literal('testnet', {
        errorMap: () => ({
          message: "Only 'testnet' is supported in this environment; Mainnet is disabled",
        }),
      })
      .default('testnet'),
    STELLAR_RPC_URL: z.string().url().default('https://soroban-testnet.stellar.org'),
    STELLAR_HORIZON_URL: z.string().url().default('https://horizon-testnet.stellar.org'),
    STELLAR_NETWORK_PASSPHRASE: z
      .literal('Test SDF Network ; September 2015', {
        errorMap: () => ({
          message:
            "STELLAR_NETWORK_PASSPHRASE must match Stellar Testnet ('Test SDF Network ; September 2015')",
        }),
      })
      .default('Test SDF Network ; September 2015'),
    STELLAR_USDC_ASSET_CODE: z.literal('USDC').default('USDC'),
    STELLAR_USDC_ISSUER: z
      .string()
      .length(56, 'STELLAR_USDC_ISSUER must be a 56-character Stellar public key')
      .default('GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'),
    STELLAR_USDC_ASSET_ID: z
      .string()
      .min(1)
      .default('CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'),
    STELLAR_TX_TIMEOUT_SECONDS: z.coerce.number().int().min(30).max(600).default(180),
    STELLAR_MAX_FEE_BASE_UNITS: z.coerce.number().int().min(100).max(10_000_000).default(100_000),
    STELLAR_HTTP_TIMEOUT_MS: z.coerce.number().int().min(2000).max(60_000).default(15_000),
    STELLAR_CONFIRM_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).max(60_000).default(5000),
    STELLAR_CONFIRM_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(12),
    STELLAR_CONFIRMATION_WORKER_ENABLED: z.enum(['true', 'false']).default('false'),

    AI_DRIVER: z.enum(['mock', 'fastapi']).default('mock'),
    AI_PROVIDER: z.enum(['mock', 'openai', 'gemini']).default('mock'),
    AI_API_KEY: z.string().optional().default(''),
    AI_MODEL: z.string().optional().default(''),
    AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
    AI_SERVICE_SECRET: z.string().optional().default(''),
    AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(45_000),

    STORAGE_DRIVER: z.enum(['local']).default('local'),
    UPLOAD_DIR: z.string().min(1).default('./uploads'),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(50).default(10),
  })
  .superRefine((data, ctx) => {
    if (
      data.AI_DRIVER === 'mock' &&
      data.AI_PROVIDER !== 'mock' &&
      data.AI_API_KEY.trim().length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_API_KEY'],
        message: `AI_API_KEY is required when AI_PROVIDER is '${data.AI_PROVIDER}'`,
      });
    }
    if (data.AI_DRIVER === 'fastapi' && data.AI_SERVICE_SECRET.trim().length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_SERVICE_SECRET'],
        message: 'AI_SERVICE_SECRET must be at least 32 characters when AI_DRIVER is fastapi',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export const env: Env = parseEnv();

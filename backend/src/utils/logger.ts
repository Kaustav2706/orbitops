import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-internal-service-key"]',
      '*.password',
      '*.passwordHash',
      '*.secret',
      '*.jwtSecret',
      '*.aiServiceSecret',
      '*.aiApiKey',
      '*.databaseUrl',
      '*.privateKey',
      '*.seedPhrase',
      '*.signedXdr',
      '*.unsignedXdr',
      '*.xdr',
      '*.token',
      '*.apiKey',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'orbitops-backend',
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

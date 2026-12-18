import dotenv from 'dotenv';

dotenv.config({ quiet: true });

process.env['NODE_ENV'] = 'test';
process.env['DATABASE_URL'] =
  process.env['DATABASE_URL'] ??
  'postgresql://postgres:postgres@localhost:5432/orbitops_test?schema=public';
process.env['JWT_SECRET'] =
  process.env['JWT_SECRET'] ?? 'orbitops-test-jwt-secret-minimum-32-chars-long';
process.env['FRONTEND_ORIGIN'] = process.env['FRONTEND_ORIGIN'] ?? 'http://localhost:5173';
process.env['AI_PROVIDER'] = 'mock';

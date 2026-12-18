import { env } from '../../config/env.js';
import type { AIExtractionProvider } from './ai.provider.js';
import { FastApiAIProvider } from './fastapi-ai.client.js';
import { MockAIProvider } from './mock-ai.provider.js';

export function getAIExtractionProvider(
  driver: 'mock' | 'fastapi' = env.AI_DRIVER,
): AIExtractionProvider {
  if (driver === 'fastapi') {
    return new FastApiAIProvider();
  }
  return new MockAIProvider();
}

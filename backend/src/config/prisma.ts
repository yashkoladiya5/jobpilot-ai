import { PrismaClient } from '@prisma/client';
import { config } from './index';

/**
 * Shared Prisma Client instance for database interactions.
 * Development logs queries for debugging; production logs errors only so
 * query payloads (which may contain personal data) never hit the logs.
 * Tests run fully silent to keep output readable.
 */
const prisma = new PrismaClient({
  log:
    config.nodeEnv === 'development'
      ? ['query', 'error', 'warn']
      : ['error'],
});

export default prisma;

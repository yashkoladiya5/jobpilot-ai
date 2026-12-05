import { PrismaClient } from '@prisma/client';
import { config } from './index';
import { logger } from '../utils/logger';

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

// Surface slow queries (>200ms) during development so N+1 patterns and
// missing indexes get noticed before they reach production.
const SLOW_QUERY_MS = 200;
if (config.nodeEnv === 'development') {
  prisma.$use(async (params, next) => {
    const startedAt = Date.now();
    const result = await next(params);
    const elapsed = Date.now() - startedAt;
    if (elapsed >= SLOW_QUERY_MS) {
      logger.warn(
        `[prisma] slow query ${elapsed}ms on ${params.model}.${params.action}`
      );
    }
    return result;
  });
}

export default prisma;

/**
 * Cheap connectivity check used by readiness probes. Returns false instead of
 * throwing so callers can decide how to respond.
 */
export const checkDatabaseConnection = async (): Promise<boolean> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    logger.error("[prisma] connectivity check failed", { error });
    return false;
  }
};

/** Closes the Prisma connection pool; safe to call during shutdown. */
export const disconnectPrisma = async (): Promise<void> => {
  try {
    await prisma.$disconnect();
  } catch (error) {
    logger.warn("[prisma] disconnect failed", { error });
  }
};

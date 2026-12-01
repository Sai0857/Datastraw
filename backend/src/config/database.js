import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__datastrawPrisma ||
  new PrismaClient({
    log: env.nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
  });

if (!env.isProduction) {
  globalForPrisma.__datastrawPrisma = prisma;
}

export async function checkDatabaseHealth() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, status: 'connected' };
  } catch (error) {
    return {
      ok: false,
      status: 'disconnected',
      error: error instanceof Error ? error.message : 'Unknown database error',
    };
  }
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
}

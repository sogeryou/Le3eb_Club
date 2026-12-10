import { PrismaClient } from '@prisma/client';

/** Readiness only. Business persistence continues to use JSON. */
export function createPgProbe(databaseUrl: string | undefined) {
  let client: PrismaClient | undefined;
  if (databaseUrl) {
    const url = new URL(databaseUrl);
    url.searchParams.set('connect_timeout', '2');
    url.searchParams.set('pool_timeout', '2');
    url.searchParams.set('socket_timeout', '2');
    url.searchParams.set('connection_limit', '1');
    client = new PrismaClient({ datasources: { db: { url: url.toString() } }, log: [] });
  }
  return {
    async ping(): Promise<boolean> {
      if (!client) return false;
      try { await client.$queryRaw`SELECT 1`; return true; }
      catch { return false; }
    },
    async close() { await client?.$disconnect(); },
  };
}

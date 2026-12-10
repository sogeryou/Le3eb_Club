import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { importSnapshot, validateSnapshot } from './pg-import.js';

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--source' || !args[1]) throw new Error('Usage: pnpm db:import-json --source /absolute/path/storage.json');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
  const state = validateSnapshot(JSON.parse(await readFile(resolve(args[1]), 'utf8')));
  const client = new PrismaClient({ log: [] });
  try {
    console.log(JSON.stringify({ schemaVersion: state.schemaVersion, counts: await importSnapshot(client, state) }));
  } finally { await client.$disconnect(); }
}

main().catch(() => {
  // Prisma errors can contain source records or connection strings.
  console.error('JSON import failed: snapshot validation, database conflict, or connectivity error; no partial import committed.');
  process.exitCode = 1;
});

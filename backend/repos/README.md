# Repository layer

The running API uses JSON storage. Prisma is migration groundwork; setting `DATABASE_URL` alone does not change the business data store.

Runtime continues to use `backend/data/storage.json` (schema v12). Use `scripts/migrate-json-to-pg.ts` only after Postgres is provisioned.

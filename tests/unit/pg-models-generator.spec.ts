import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const outputs = ['prisma/schema.prisma', 'scripts/pg-snapshot-schema.ts', 'docs/postgres-field-inventory.md'];
// prisma format re-aligns columns and moves @@ attributes to the end of a model, so compare the
// whitespace-collapsed lines as a sorted list.
const normalized = (text: string) => text.split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).sort();

describe('scripts/generate-pg-models.mjs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-models-'));
  execFileSync(process.execPath, ['scripts/generate-pg-models.mjs'], { env: { ...process.env, PG_MODELS_OUT: dir } });

  it.each(outputs)('regenerates %s exactly as committed', file => {
    expect(normalized(fs.readFileSync(path.join(dir, file), 'utf8'))).toEqual(normalized(fs.readFileSync(file, 'utf8')));
  });

  it('gives the derived Wallet diamond fields no column, snapshot field or inventory entry', () => {
    const schema = fs.readFileSync(path.join(dir, 'prisma/schema.prisma'), 'utf8');
    const wallet = schema.slice(schema.indexOf('model Wallet {'), schema.indexOf('}', schema.indexOf('model Wallet {')));
    expect(wallet).not.toMatch(/diamondAvailable|diamondFrozen/);
    const snapshot = fs.readFileSync(path.join(dir, 'scripts/pg-snapshot-schema.ts'), 'utf8');
    expect(snapshot.split('\n').find(line => line.startsWith('  wallets:'))).not.toMatch(/diamondAvailable|diamondFrozen/);
    const inventory = fs.readFileSync(path.join(dir, 'docs/postgres-field-inventory.md'), 'utf8');
    expect(inventory.split('\n').find(line => line.startsWith('| wallets |'))).not.toMatch(/diamondAvailable|diamondFrozen/);
  });
});

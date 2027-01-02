import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { acquireJsonWriter } from '../storage/jsonWriter.js';
import { DATA_DIR, DATA_FILE, loadState, saveState } from '../state/jsonState.js';
import { switchSessionFormat } from './sessionCutover.js';

// Offline only. Use the outgoing image and current volume, never a pre-upgrade snapshot.
if (process.argv.length !== 3 || process.argv[2] !== '--confirm-offline' ||
    !isAbsolute(process.env.STORAGE_DATA_DIR ?? '') || !existsSync(DATA_FILE)) {
  throw Error('Expected --confirm-offline and an absolute STORAGE_DATA_DIR containing storage.json');
}
acquireJsonWriter(DATA_DIR);
const state = loadState();
const changed = switchSessionFormat(state, 'legacy');
if (changed) saveState(state);
console.log(changed ? 'Session rollback prepared' : 'Session rollback already prepared');

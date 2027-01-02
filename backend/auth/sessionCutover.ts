import type { PersistedState } from '../domain/types.js';

/** Called under the JSON writer lock. Persist the marker, epochs and cleared
 * legacy sessions in the same snapshot, before either server accepts traffic. */
export function switchSessionFormat(state: PersistedState, target: 'bound-v1' | 'legacy') {
  if (state.sessionFormat === target) return false;
  const previous = target === 'legacy' ? 'bound-v1' : 'legacy';
  if ((state.sessionFormat ?? 'legacy') !== previous) throw Error('SESSION_FORMAT_UNEXPECTED');
  for (const user of state.users) {
    const epoch = user.tokenEpoch ?? 0;
    if (!Number.isSafeInteger(epoch) || epoch < 0 || !Number.isSafeInteger(epoch + 1)) {
      throw Error('INVALID_SESSION_EPOCH');
    }
  }
  for (const user of state.users) user.tokenEpoch = (user.tokenEpoch ?? 0) + 1;
  state.sessions = {};
  delete state.localRefreshBindings;
  state.sessionFormat = target;
  return true;
}

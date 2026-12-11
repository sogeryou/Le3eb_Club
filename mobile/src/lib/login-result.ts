import type { WelcomeResult } from '../../../shared/contracts';

/** #46 may add restricted cancellation credentials; the app never treats them as a session. */
export function loginDestination(result: WelcomeResult): 'web' | 'session' | 'profile' | 'email' {
  if (result.kind === 'deletion') return 'web';
  if (result.kind === 'session') return 'session';
  return result.kind === 'profile' ? 'profile' : 'email';
}

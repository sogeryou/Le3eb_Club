import type { WelcomeResult } from '../../../shared/contracts';

/**
 * #46 restricted responses carry cancellationToken / deletionToken for web workflows.
 * The app never stores or treats restricted credentials as a normal session:
 * - `deletion`: guides the user to the website to cancel deletion.
 * - `deletion-request`: blocks normal app sign-in without saving tokens.
 */
export function loginDestination(result: WelcomeResult): 'web' | 'blocked' | 'session' | 'profile' | 'email' {
  if (result.kind === 'deletion') return 'web';
  if (result.kind === 'deletion-request') return 'blocked';
  if (result.kind === 'session') return 'session';
  return result.kind === 'profile' ? 'profile' : 'email';
}

export function deletionDeadline(result: WelcomeResult): number | undefined {
  return result.kind === 'deletion' && Number.isFinite(result.executeAfter) ? result.executeAfter : undefined;
}

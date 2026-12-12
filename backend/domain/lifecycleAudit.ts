import { createHash, randomUUID } from 'node:crypto';
import type { PersistedState } from './types.js';

export function appendLifecycleAudit(state: Pick<PersistedState, 'auditLogs'>, actorUserId: string, action: string,
  targetType: PersistedState['auditLogs'][number]['targetType'], targetId: string, metadata: Record<string, unknown>, timestamp: number) {
  const prevHash = state.auditLogs[0]?.hash || 'GENESIS';
  const hash = createHash('sha256').update(`${prevHash}:${actorUserId}:${action}:${targetType}:${targetId}:${timestamp}:${JSON.stringify(metadata)}`).digest('hex');
  state.auditLogs.unshift({ id: 'audit_' + randomUUID(), actorUserId, action, targetType, targetId, metadata, timestamp, prevHash, hash });
}

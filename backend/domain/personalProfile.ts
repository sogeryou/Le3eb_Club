import type { AppContext } from '../app/context.js';
import type { UserEntity } from './types.js';

export function profileBio(ctx: Pick<AppContext, 'companions'>, user: UserEntity): string {
  return user.profileBio ?? ctx.companions.find(row => row.userId === user.id && row.status === 'APPROVED')?.intro ?? '';
}

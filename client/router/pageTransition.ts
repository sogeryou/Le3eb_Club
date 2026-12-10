import type { View } from './routes';

const mainViews = new Set<View>(['HOME', 'COMMUNITY', 'IM', 'ME']);

export type PageDirection = 'instant' | 'forward' | 'back';

export function getPageDirection(from: View, to: View, goingBack = false): PageDirection {
  if (from === to) return 'instant';
  if (goingBack) return 'back';
  return mainViews.has(to) ? 'instant' : 'forward';
}

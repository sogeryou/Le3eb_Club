import { useSyncExternalStore } from 'react';

// Starred games last for the session, as on the web, where they are page state and not saved.
let starred: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
export function toggleGameFavorite(id: string) {
  const next = new Set(starred);
  if (!next.delete(id)) next.add(id);
  starred = next;
  listeners.forEach(listener => listener());
}
export const useGameFavorites = () => useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => starred);

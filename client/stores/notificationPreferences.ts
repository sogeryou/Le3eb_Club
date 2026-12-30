import { useEffect } from 'react';
import { create } from 'zustand';
import { notificationPreferences, type NotificationCategory, type NotificationPreferences } from '@shared/notificationPreferences';
import { businessApi } from '../services/businessApi';

interface PreferenceState {
  /** The account the switches below belong to. */
  token: string | null;
  preferences: NotificationPreferences;
  /** Switches with a save in flight. */
  saving: Partial<Record<NotificationCategory, boolean>>;
  load: (token: string | null) => void;
  /** Shows the new position at once; puts the old one back and answers false when the save fails. */
  change: (token: string, category: NotificationCategory, on: boolean) => Promise<boolean>;
}

const allOn = notificationPreferences();

export const useNotificationPreferenceStore = create<PreferenceState>((set, get) => ({
  token: null,
  preferences: allOn,
  saving: {},
  load(token) {
    if (get().token === token) return;
    // Until the account's own switches arrive nothing is hidden.
    set({ token, preferences: allOn, saving: {} });
    if (!token) return;
    void businessApi.getNotificationPreferences(token)
      .then(preferences => { if (get().token === token && !Object.keys(get().saving).length) set({ preferences }); })
      .catch(() => { /* keep everything on; the settings page reads again when opened */ });
  },
  async change(token, category, on) {
    if (get().saving[category]) return true;
    const before = get().preferences[category];
    set(state => ({ token, preferences: { ...state.preferences, [category]: on }, saving: { ...state.saving, [category]: true } }));
    const done = (value: boolean) => set(state => {
      const { [category]: _finished, ...saving } = state.saving;
      return state.token === token ? { preferences: { ...state.preferences, [category]: value }, saving } : {};
    });
    try {
      const saved = await businessApi.updateNotificationPreferences(token, { [category]: on });
      done(saved[category]);
      return true;
    } catch {
      done(before);
      return false;
    }
  },
}));

/** The signed-in account's notification switches; everything is on while signed out or not yet read. */
export function useNotificationPreferences(token: string | null | undefined) {
  const load = useNotificationPreferenceStore(state => state.load);
  useEffect(() => { load(token ?? null); }, [load, token]);
  return useNotificationPreferenceStore(state => state.preferences);
}

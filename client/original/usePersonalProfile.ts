import { publicPlaylinks } from '@shared/games';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState } from 'react';
import type { PersonalProfile, PlaylinkFields, ProfileChanges } from '@shared/personalProfile';
import { useApp } from '../app/AppContext';
import { personalProfileApi } from '../services/personalProfileApi';
import { useActiveSessionGuard } from './useActiveSessionGuard';

export function usePersonalProfile() {
 const localizeStatic = useSourceCopy();
  const { authToken, authUser, currentView, setAuthUser, setSelectedEPal, notify } = useApp();
  const [profile, setProfile] = useState<PersonalProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const lock = useRef<string | null>(null);
  const revision = useRef(0);
  const [retry, setRetry] = useState(0);
  const captureSession = useActiveSessionGuard();
  const isOwnerView = ['SETTINGS_EDIT_PROFILE', 'MANAGE_PLAYLINKS', 'ADD_PLAYLINK'].includes(currentView);

  useEffect(() => {
    if (!isOwnerView || !authToken) return;
    let active = true;
    const reading = revision.current;
    setFailed(false);
    personalProfileApi.read(authToken).then(value => {
      if (active && reading === revision.current) setProfile(value);
    }).catch(() => { if (active && reading === revision.current) setFailed(true); });
    return () => { active = false; };
  }, [authToken, isOwnerView, retry]);

  const current = profile && profile.id === authUser?.id ? profile : null;

  async function write(action: (token: string, previous: PersonalProfile) => Promise<PersonalProfile>) {
    if (!authToken || !current || lock.current === authToken) return false;
    lock.current = authToken;
    setBusyToken(authToken);
    const stillCurrent = captureSession();
    try {
      const updated = await action(authToken, current);
      if (!stillCurrent()) return false;
      revision.current += 1;
      setProfile(updated);
      setAuthUser(user => user?.id === updated.id ? { ...user, username: updated.username } : user);
      setSelectedEPal(person => person?.userId === updated.id
        ? { ...person, name: updated.username, bio: updated.bio, playlinks: publicPlaylinks(updated.playlinks) }
        : person);
      return true;
    } catch {
      if (stillCurrent()) notify(localizeStatic("Could not save your changes. Try again.", "تعذر حفظ التغييرات. حاول مجددًا."));
      return false;
    } finally {
      if (lock.current === authToken) {
        lock.current = null;
        setBusyToken(null);
      }
    }
  }

  return {
    profile: current,
    failed,
    busy: !!authToken && busyToken === authToken,
    reload: () => setRetry(value => value + 1),
    save: (changes: ProfileChanges) => write(token => personalProfileApi.save(token, changes)),
    savePlaylink: (gameId: string, fields: PlaylinkFields) =>
      write(token => personalProfileApi.savePlaylink(token, gameId, fields)),
    removePlaylink: (gameId: string) => write(async (token, previous) => {
      await personalProfileApi.removePlaylink(token, gameId);
      return { ...previous, playlinks: previous.playlinks.filter(card => card.id !== gameId) };
    }),
  };
}

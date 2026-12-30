import { publicPlaylinks } from '@shared/games';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState } from 'react';
import { playStyleLimit, type PersonalProfile, type PlaylinkFields, type ProfileChanges } from '@shared/personalProfile';
import { useApp } from '../app/AppContext';
import { personalProfileApi } from '../services/personalProfileApi';
import { useActiveSessionGuard } from './useActiveSessionGuard';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '@shared/moderation';
import { wordlistBlock, wordlistMessage } from '../i18n/wordlistCopy';

/** How saving the profile went. After a failure `code` is the server's error code, empty when nothing was sent. */
/** `field` is the field the server named when it refused the wording (CONTENT_WORDLIST_BLOCKED). */
export type ProfileSaveResult = { ok: boolean; code?: string; field?: string };

export function usePersonalProfile() {
 const localizeStatic = useSourceCopy();
  const { authToken, authUser, currentView, setAuthUser, setSelectedEPal, notify, locale } = useApp();
  // The field named by the last refused save, for the page that shows the message next to it.
  const refusedField = useRef<string | undefined>(undefined);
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

  /**
   * Runs one change. Resolves to null once it is saved, otherwise to the server's error code
   * (empty when nothing was sent). A code listed in `shownByCaller` gets no toast here: the
   * page shows its own message next to the field.
   */
  async function write(action: (token: string, previous: PersonalProfile) => Promise<PersonalProfile>, shownByCaller: readonly string[] = []) {
    if (!authToken || !current || lock.current === authToken) return '';
    lock.current = authToken;
    refusedField.current = undefined;
    setBusyToken(authToken);
    const stillCurrent = captureSession();
    try {
      const updated = await action(authToken, current);
      if (!stillCurrent()) return '';
      revision.current += 1;
      setProfile(updated);
      setAuthUser(user => user?.id === updated.id ? { ...user, username: updated.username } : user);
      setSelectedEPal(person => person?.userId === updated.id
        ? { ...person, name: updated.username, bio: updated.bio, playlinks: publicPlaylinks(updated.playlinks) }
        : person);
      return null;
    } catch (error) {
      const code = (error as Error).message;
      const blocked = wordlistBlock(error);
      refusedField.current = blocked?.field;
      // A refused wording is said next to its field; without a field the page can place, it is a toast.
      const placed = blocked?.field !== undefined && shownByCaller.includes(CONTENT_WORDLIST_BLOCKED_CODE + ':' + blocked.field);
      if (stillCurrent() && blocked && !placed) notify(wordlistMessage(locale, 'any'));
      else if (stillCurrent() && !blocked && !shownByCaller.includes(code)) {
        notify(code === 'PLAYLINK_STYLE_INVALID'
          ? localizeStatic("Play style can be up to {limit} characters.", "أسلوب اللعب لا يتجاوز {limit} حرفًا.", { limit: playStyleLimit })
          : localizeStatic("Could not save your changes. Try again.", "تعذر حفظ التغييرات. حاول مجددًا."));
      }
      return code;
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
    save: async (changes: ProfileChanges): Promise<ProfileSaveResult> => {
      // A refused date of birth is explained beside the birthday field, not in a toast.
      const code = await write(token => personalProfileApi.save(token, changes),
        ['PROFILE_BIRTHDATE_INVALID', CONTENT_WORDLIST_BLOCKED_CODE + ':username', CONTENT_WORDLIST_BLOCKED_CODE + ':bio']);
      return code === null ? { ok: true } : { ok: false, code, field: refusedField.current };
    },
    savePlaylink: async (gameId: string, fields: PlaylinkFields): Promise<ProfileSaveResult> => {
      const code = await write(token => personalProfileApi.savePlaylink(token, gameId, fields),
        [CONTENT_WORDLIST_BLOCKED_CODE + ':nickname', CONTENT_WORDLIST_BLOCKED_CODE + ':style']);
      return code === null ? { ok: true } : { ok: false, code, field: refusedField.current };
    },
    removePlaylink: async (gameId: string) => await write(async (token, previous) => {
      await personalProfileApi.removePlaylink(token, gameId);
      return { ...previous, playlinks: previous.playlinks.filter(card => card.id !== gameId) };
    }) === null,
  };
}

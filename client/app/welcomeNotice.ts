/**
 * A one-time message for the login screen, written just before the app signs itself out.
 * Kept in sessionStorage so it survives the switch from the signed-in app to the welcome screen.
 */
const KEY = 'le3eb_welcome_notice';
const NOTICES = ['googleUnlinked'] as const;
export type WelcomeNotice = typeof NOTICES[number];

export function setWelcomeNotice(notice: WelcomeNotice) {
  try { sessionStorage.setItem(KEY, notice); } catch { /* storage blocked: the login still opens */ }
}

export function readWelcomeNotice(): WelcomeNotice | null {
  try {
    const value = sessionStorage.getItem(KEY);
    return (NOTICES as readonly string[]).includes(value ?? '') ? value as WelcomeNotice : null;
  } catch { return null; }
}

export function clearWelcomeNotice() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

/** Greetings an approved companion can send to a new user: fixed lines only, never free text. */
export const GREETING_TEXT_IDS = ['welcome', 'play', 'help', 'team'] as const;
export type GreetingTextId = (typeof GREETING_TEXT_IDS)[number];

/** People one companion can greet in a day; a day runs midnight to midnight in Riyadh. */
export const GREETING_DAILY_LIMIT = 10;
/** Greetings one new user can receive in a day, from all companions together; same Riyadh day. */
export const GREETING_DAILY_RECEIVE_LIMIT = 5;
/** A user counts as new for this long after signing up. */
export const NEW_USER_DAYS = 7;
export const NEW_USER_WINDOW_MS = NEW_USER_DAYS * 24 * 60 * 60 * 1000;
/** Most rows one read of the list returns, newest sign-ups first. */
export const NEW_USER_LIST_LIMIT = 50;

type GreetingLocale = 'en' | 'ar' | 'tr';
const texts: Record<GreetingLocale, Record<GreetingTextId, string>> = {
  en: {
    welcome: 'Hi, welcome! 👋',
    play: 'Hi! Want to play a match together?',
    help: 'Hello! If you need help finding a game or a teammate, just ask.',
    team: 'Hey! I am online and looking for a teammate. Join me?',
  },
  ar: {
    welcome: 'أهلاً وسهلاً بك! 👋',
    play: 'مرحباً! ما رأيك أن نلعب مباراة معاً؟',
    help: 'مرحباً! إذا احتجت مساعدة في اختيار لعبة أو زميل لعب فاسألني.',
    team: 'أهلاً! أنا متصل الآن وأبحث عن زميل لعب. تنضم إليّ؟',
  },
  tr: {
    welcome: 'Merhaba, hoş geldin! 👋',
    play: 'Selam! Birlikte bir maç oynayalım mı?',
    help: 'Merhaba! Oyun ya da takım arkadaşı bulmakta yardım gerekirse sorabilirsin.',
    team: 'Selam! Şu an çevrimiçiyim ve takım arkadaşı arıyorum. Katılır mısın?',
  },
};

/** The line as the reader's language shows it. Stored messages keep the English line for older clients. */
export function greetingText(locale: string, id: GreetingTextId): string {
  return (texts[locale as GreetingLocale] ?? texts.en)[id] ?? texts.en[id];
}

export const isGreetingTextId = (value: unknown): value is GreetingTextId =>
  typeof value === 'string' && (GREETING_TEXT_IDS as readonly string[]).includes(value);

/** The Riyadh calendar day (YYYY-MM-DD) a moment falls on. Riyadh is UTC+3 all year. */
export function riyadhDay(timestamp: number): string {
  return new Date(timestamp + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type NewUserRow = { id: string; name: string; avatarUrl: string | null };
export type NewUserList = { users: NewUserRow[]; limit: number; remaining: number };
export type GreetingSettings = { allowGreetings: boolean };

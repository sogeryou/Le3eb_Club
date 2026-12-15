export const gameFields = ['rank', 'server', 'role', 'platform', 'style'] as const;
export type GameField = typeof gameFields[number];
export type GameOptions = Partial<Record<GameField, readonly string[]>>;
export type GameGroup = 'competitive' | 'sports' | 'casual' | 'strategy';

/** Play style is free text. The catalog's style lists are suggestions, and values saved from them stay valid. */
export const playStyleLimit = 20;

// Invisible characters that change how the visible ones around them look, so they stay:
// the joiners (ZWNJ U+200C in Persian words, ZWJ U+200D inside emoji such as a family) and the
// variation selectors U+FE00–FE0F (the emoji form of a heart, and keycaps such as 1️⃣).
const isJoiner = (char: string | undefined) => char === '\u200C' || char === '\u200D';
const isSelector = (char: string | undefined) => char !== undefined && char >= '\uFE00' && char <= '\uFE0F';

/**
 * Removes control characters and invisible characters that do nothing for the reader, collapses
 * whitespace and trims. Joiners and variation selectors are kept only where they have something
 * to act on. The result is what gets stored; an empty result means no play style.
 */
export function cleanPlayStyle(value: string) {
  const text = value.normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, char => isJoiner(char) || isSelector(char) ? char : '')
    .replace(/\s+/gu, ' ');
  const kept: string[] = [];
  // A joiner needs a character on each side.
  const dropDanglingJoiners = () => { while (isJoiner(kept[kept.length - 1])) kept.pop(); };
  for (const char of text) {
    const before = kept[kept.length - 1];
    const afterVisible = before !== undefined && before !== ' ' && !isJoiner(before);
    if (isSelector(char)) {
      // One selector, directly after the character it styles.
      if (afterVisible && !isSelector(before)) kept.push(char);
    } else if (isJoiner(char)) {
      if (afterVisible) kept.push(char);
    } else {
      if (char === ' ') dropDanglingJoiners();
      kept.push(char);
    }
  }
  dropDanglingJoiners();
  return kept.join('').trim();
}

/**
 * Length in code points, so a 20-character Arabic style is not cut short. Kept joiners and variation
 * selectors count too: a family emoji made of four people is 7, a keycap such as 1️⃣ is 3.
 */
export function playStyleLength(value: string) {
  return Array.from(value).length;
}

// Stable English keys are also persisted values. Never persist a translated caption.
const translations: Record<string, [string, string]> = {
  rank: ['الرتبة', 'Rütbe'], server: ['الخادم', 'Sunucu'], role: ['الدور', 'Rol'],
  platform: ['المنصة', 'Platform'], style: ['أسلوب اللعب', 'Oyun tarzı'],
  Iron: ['حديدي','Demir'], Bronze: ['برونزي','Bronz'], Silver: ['فضي','Gümüş'], Gold: ['ذهبي','Altın'],
  Platinum: ['بلاتيني','Platin'], Diamond: ['ماسي','Elmas'], Crown: ['التاج','Taç'],
  Ace: ['الآس','As'], 'Ace Master': ['الآس الماهر','As Ustası'], 'Ace Dominator': ['الآس المهيمن','As Hâkimi'],
  Conqueror: ['الغازي','Fatih'], Heroic: ['بطولي','Kahraman'], Master: ['أستاذ','Ustalık'],
  Grandmaster: ['أستاذ أعظم','Üstatlık'], 'Grand Master': ['أستاذ أعظم','Büyük Usta'],
  Rookie: ['مبتدئ','Çaylak'], Veteran: ['مخضرم','Kıdemli'], Elite: ['نخبة','Seçkin'],
  Pro: ['محترف','Profesyonel'], Legendary: ['أسطوري','Efsanevi'],
  Ascendant: ['صاعد','Yücelik'], Immortal: ['خالد','Ölümsüz'], Radiant: ['راديانت','Radyant'],
  Emerald: ['زمردي','Zümrüt'], Challenger: ['متحدٍّ','Şampiyonluk'],
  'Middle East': ['الشرق الأوسط','Orta Doğu'], Europe: ['أوروبا','Avrupa'], Asia: ['آسيا','Asya'],
  'North America': ['أمريكا الشمالية','Kuzey Amerika'], 'South America': ['أمريكا الجنوبية','Güney Amerika'],
  'Asia Pacific': ['آسيا والمحيط الهادئ','Asya Pasifik'], Brazil: ['البرازيل','Brezilya'],
  'Latin America': ['أمريكا اللاتينية','Latin Amerika'], Korea: ['كوريا','Kore'], Türkiye: ['تركيا','Türkiye'],
  'Southeast Asia': ['جنوب شرق آسيا','Güneydoğu Asya'], India: ['الهند','Hindistan'],
  'Europe West': ['أوروبا الغربية','Batı Avrupa'], 'Europe Nordic & East': ['شمال وشرق أوروبا','Kuzey ve Doğu Avrupa'],
  Oceania: ['أوقيانوسيا','Okyanusya'], America: ['أمريكا','Amerika'],
  Assault: ['مهاجم','Hücum'], Support: ['دعم','Destek'], Sniper: ['قناص','Keskin nişancı'],
  'In-game Leader': ['قائد الفريق','Takım lideri'], Objective: ['تركيز على الهدف','Hedef oyuncusu'],
  Duelist: ['مبارز','Düellocu'], Initiator: ['مبادر','Öncü'], Controller: ['متحكم','Kontrol Uzmanı'],
  Sentinel: ['حارس','Gözcü'], Top: ['المسار العلوي','Üst koridor'], Jungle: ['الأدغال','Ormancı'],
  Mid: ['المسار الأوسط','Orta koridor'], ADC: ['رامي (ADC)','Nişancı (ADC)'],
  Aggressive: ['هجومي','Agresif'], Steady: ['متزن','Dengeli'], 'Team-player': ['لاعب جماعي','Takım oyuncusu'], Carry: ['حامل الفريق','Taşıyıcı'],
  PC: ['حاسوب','PC'], Mobile: ['جوال','Mobil'], Console: ['جهاز ألعاب','Konsol'],
  Tank: ['دبابة','Tank'], Damage: ['ضرر','Hasar'], Vanguard: ['طليعة','Öncü'], Strategist: ['استراتيجي','Stratejist'],
  'Hard Support': ['دعم رئيسي','Tam destek'], 'Soft Support': ['دعم ثانوي','Yarı destek'], Offlane: ['المسار الصعب','Zor koridor'],
  'Gold Lane': ['مسار الذهب','Altın koridoru'], 'EXP Lane': ['مسار الخبرة','Tecrübe koridoru'], Roam: ['تجوال','Gezgin'],
  'Clash Lane': ['مسار الاشتباك','Çatışma koridoru'], 'Farm Lane': ['مسار التطوير','Gelişim koridoru'],
  Champion: ['بطل','Şampiyon'], 'Grand Champion': ['بطل عظيم','Büyük şampiyon'], 'Supersonic Legend': ['أسطورة خارقة','Süpersonik efsane'],
  'Apex Predator': ['مفترس القمة','Apex Yırtıcısı'], Unreal: ['خيالي','Gerçeküstü'],
  Copper: ['نحاسي','Bakır'], Crimson: ['قرمزي','Kızıl'],
  Iridescent: ['متقزح','Yanardöner'], 'Top 250': ['أفضل 250','İlk 250'],
  Herald: ['بشير','Haberci'], Guardian: ['حارس','Muhafız'], Crusader: ['محارب','Haçlı'],
  Archon: ['أركون','Arkon'], Legend: ['أسطورة','Efsane'], Ancient: ['عتيق','Kadim'], Divine: ['سماوي','İlahi'],
  Warrior: ['محارب','Savaşçı'], Epic: ['ملحمي','Destansı'], Mythic: ['خرافي','Mistik'],
  'Mythical Honor': ['الشرف الخرافي','Mistik Onur'], 'Mythical Glory': ['المجد الخرافي','Mistik Zafer'],
  'Mythical Immortal': ['الخلود الخرافي','Mistik Ölümsüz'],
  Celestial: ['سماوي','Göksel'], Eternity: ['الأبدية','Sonsuzluk'], 'One Above All': ['فوق الجميع','Her şeyin üstünde'],
};

export function gameLabel(key: string, locale: 'en' | 'ar' | 'tr') {
  if (locale === 'en') {
    const labels: Partial<Record<GameField, string>> = { rank: 'Rank', server: 'Server', role: 'Position', platform: 'Platform', style: 'Play style' };
    return labels[key as GameField] ?? key;
  }
  return translations[key]?.[locale === 'ar' ? 0 : 1] ?? key;
}

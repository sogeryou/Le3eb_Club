




















import React from 'react';
import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import type { Locale } from '../../i18n/locale';
import { SourceLabel } from '../SourceLabel';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** Locales with complete product copy that users can choose in Settings. */
const SETTINGS_LANGUAGES: readonly { locale: Locale; label: string }[] = [
  { locale: 'en', label: 'English' }, { locale: 'ar', label: 'العربية' }, { locale: 'tr', label: 'Türkçe' },
];

export function LanguageSettingsPage() {
  const {
    handleBack,
    appLocale,
    t,
    setPendingLanguage,
    setShowLanguageConfirm,
  } = usePresentation();
  return (
            <motion.div
              key="settings_language"
            >
              <SettingsSubPage flush title={t('language')} onBack={handleBack}>
                <FlatRows>
                  {SETTINGS_LANGUAGES.map(({ locale: lang, label }) => (
                    <li key={lang}>
                      <button
                        lang={lang}
                        aria-current={appLocale === lang ? 'true' : undefined}
                        onClick={() => {
                          if (lang !== appLocale) {
                            setPendingLanguage(lang);
                            setShowLanguageConfirm(true);
                          } else {
                            handleBack();
                          }
                        }}
                        className={`${flatRowClass} justify-between active:bg-white/5`}
                      >
                        <span className="text-[15px] font-semibold text-white"><SourceLabel text={label} /></span>
                        {appLocale === lang && <Check aria-hidden="true" className="size-6 shrink-0 text-purple-300" />}
                      </button>
                    </li>
                  ))}
                </FlatRows>
              </SettingsSubPage>
            </motion.div>
  );
}

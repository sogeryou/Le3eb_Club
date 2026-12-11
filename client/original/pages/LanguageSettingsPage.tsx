




















import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import type { Locale } from '../../i18n/locale';
import { SourceLabel } from '../SourceLabel';
import { SettingsSubPage } from '../presentationPrimitives';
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
              <SettingsSubPage title={t('language')} onBack={handleBack}>
                <div className="space-y-2 pt-4">
                  {SETTINGS_LANGUAGES.map(({ locale: lang, label }) => (
                    <button
                      key={lang}
                      lang={lang}
                      onClick={() => {
                        if (lang !== appLocale) {
                          setPendingLanguage(lang);
                          setShowLanguageConfirm(true);
                        } else {
                          handleBack();
                        }
                      }}
                      className={`w-full p-5 flex items-center justify-between rounded-2xl border transition-all ${
                        appLocale === lang
                          ? 'bg-purple-600/10 border-purple-500/50 text-white'
                          : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      <span className="font-bold"><SourceLabel text={label} /></span>
                      {appLocale === lang && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                    </button>
                  ))}
                </div>
              </SettingsSubPage>
            </motion.div>
  );
}

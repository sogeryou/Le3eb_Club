




















import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';






import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function LanguageSettingsPage() {
  const {
    handleBack,
    selectedLanguage,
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
                  {(['English', 'Arabic'] as const).map(lang => (
                    <button
                      key={lang}
                      onClick={() => {
                        if (lang !== selectedLanguage) {
                          setPendingLanguage(lang);
                          setShowLanguageConfirm(true);
                        } else {
                          handleBack();
                        }
                      }}
                      className={`w-full p-5 flex items-center justify-between rounded-2xl border transition-all ${
                        selectedLanguage === lang
                          ? 'bg-purple-600/10 border-purple-500/50 text-white'
                          : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      <span className="font-bold">{lang === 'Arabic' ? 'العربية' : 'English'}</span>
                      {selectedLanguage === lang && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                    </button>
                  ))}
                </div>
              </SettingsSubPage>
            </motion.div>
  );
}

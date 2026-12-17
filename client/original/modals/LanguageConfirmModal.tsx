



























import React from 'react';
import { Languages } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function LanguageConfirmModal() {
  const {
    handleBack,
    setLocale,
    t,
    pendingLanguage,
    setPendingLanguage,
    showLanguageConfirm,
    setShowLanguageConfirm,
  } = usePresentation();
  return (
      <AnimatePresence>
        {showLanguageConfirm && pendingLanguage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[2000] flex items-center justify-center p-6 bg-scrim"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs raised border border-line rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-brand-soft flex items-center justify-center text-brand-ink">
                  <Languages className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-ink">
                    {t('changeLanguageTitle')}
                  </h3>
                  <p className="text-xs text-ink-2 leading-relaxed font-medium px-2">
                    {t('changeLanguageDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    setLocale(pendingLanguage);
                    setPendingLanguage(null);
                    setShowLanguageConfirm(false);
                    handleBack();
                  }}
                  className="w-full py-4 bg-brand text-white rounded-2xl font-black shadow-lg active:scale-95 transition-all"
                >
                  {t('confirm')}
                </button>
                <button
                  onClick={() => {
                    setShowLanguageConfirm(false);
                    setPendingLanguage(null);
                  }}
                  className="w-full py-4 bg-surface-1 text-ink rounded-2xl font-bold transition-all"
                >
                  {t('cancel')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}





























import React from 'react';
import { Languages } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function LanguageConfirmModal() {
  const {
    handleBack,
    setSelectedLanguage,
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
            className="fixed inset-0 z-[2000] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs bg-[#1a0b2e] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-500">
                  <Languages className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    {t('changeLanguageTitle')}
                  </h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
                    {t('changeLanguageDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    setSelectedLanguage(pendingLanguage);
                    setPendingLanguage(null);
                    setShowLanguageConfirm(false);
                    handleBack();
                  }}
                  className="w-full py-4 bg-purple-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg active:scale-95 transition-all"
                >
                  {t('confirm')}
                </button>
                <button
                  onClick={() => {
                    setShowLanguageConfirm(false);
                    setPendingLanguage(null);
                  }}
                  className="w-full py-4 bg-white/5 text-gray-400 hover:text-white rounded-2xl font-bold uppercase tracking-widest transition-all"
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

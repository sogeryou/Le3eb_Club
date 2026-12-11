




















import React from 'react';

import { motion } from 'motion/react';






import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function TermsPage() {
  const {
    handleBack,
    selectedLanguage,
  } = usePresentation();
  return (
            <motion.div
              key="settings_terms"
            >
              <SettingsSubPage title="Terms of Service" onBack={handleBack}>
                <div className="p-6 bg-white/5 border border-white/10 rounded-3xl text-gray-400">{selectedLanguage === 'Arabic' ? 'لم يتم نشر نص معتمد لهذه السياسة بعد.' : 'Approved policy content has not been published yet.'}</div>
              </SettingsSubPage>
            </motion.div>
  );
}

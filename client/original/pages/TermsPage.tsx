




















import React from 'react';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function TermsPage() {
  const localizeStatic = useSourceCopy();
  const {
    handleBack,
  } = usePresentation();
  return (
            <motion.div
              key="settings_terms"
            >
              <SettingsSubPage title={localizeStatic("Terms of Service")} onBack={handleBack}>
                <div className="p-6 bg-white/5 border border-white/10 rounded-3xl text-gray-400">{localizeStatic("Approved policy content has not been published yet.", "لم يتم نشر نص معتمد لهذه السياسة بعد.")}</div>
              </SettingsSubPage>
            </motion.div>
  );
}

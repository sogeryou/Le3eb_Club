import React from 'react';
import { motion } from 'motion/react';
import { LegalBody, useLegalTitle } from '../../views/LegalPage';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** In-app terms page: the published legal text under the standard title bar and back arrow. */
export function TermsPage() {
  const title = useLegalTitle('terms');
  const {
    handleBack,
  } = usePresentation();
  return (
            <motion.div
              key="settings_terms"
            >
              <SettingsSubPage flush stickyHeader title={title} onBack={handleBack}>
                <div className="px-4 pb-4"><LegalBody kind="terms" /></div>
              </SettingsSubPage>
            </motion.div>
  );
}

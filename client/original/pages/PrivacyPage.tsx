import React from 'react';
import { motion } from 'motion/react';
import { LegalBody, useLegalTitle } from '../../views/LegalPage';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** In-app privacy page: the published legal text under the standard title bar and back arrow. */
export function PrivacyPage() {
  const title = useLegalTitle('privacy');
  const {
    handleBack,
  } = usePresentation();
  return (
            <motion.div
              key="settings_privacy"
            >
              <SettingsSubPage flush stickyHeader title={title} onBack={handleBack}>
                <div className="px-4 pb-4"><LegalBody kind="privacy" /></div>
              </SettingsSubPage>
            </motion.div>
  );
}

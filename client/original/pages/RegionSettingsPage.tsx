import { motion } from 'motion/react';
import { useApp } from '../../app/AppContext';
import { RegionChangePanel, useRegionCopy } from '../../components/RegionChangePanel';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** Settings › Account › Community region: the region change request page. */
export function RegionSettingsPage() {
  const { authToken } = useApp();
  const { handleBack } = usePresentation();
  const c = useRegionCopy();
  return (
    <motion.div key="settings_region">
      <SettingsSubPage title={c.title} onBack={handleBack}>
        {authToken && <RegionChangePanel token={authToken} />}
      </SettingsSubPage>
    </motion.div>
  );
}

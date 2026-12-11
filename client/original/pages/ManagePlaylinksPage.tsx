




















import React from 'react';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { ManagePlaylinksView } from '../PlaylinkViews';
import { ProfileLoadState, SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ManagePlaylinksPage() {
  const localizeStatic = useSourceCopy();
  const {
    navigateTo,
    handleBack,
    personal,
    myPlaylinks,
    setEditingPlaylinkId,
    setPlaylinkToDelete,
  } = usePresentation();
  return (
            <motion.div
              key="manage_playlinks"
            >
              {personal.profile ? <ManagePlaylinksView
                playlinks={myPlaylinks}
                onAdd={() => {
                  setEditingPlaylinkId(null);
                  navigateTo('ADD_PLAYLINK');
                }}
                onEdit={(id) => {
                  setEditingPlaylinkId(id);
                  navigateTo('ADD_PLAYLINK');
                }}
                onDelete={(id) => {
                  setPlaylinkToDelete(id);
                }}
                onBack={handleBack}
              /> : <SettingsSubPage title={localizeStatic("Playlinks")} onBack={handleBack}><ProfileLoadState failed={personal.failed} retry={personal.reload} /></SettingsSubPage>}
            </motion.div>
  );
}

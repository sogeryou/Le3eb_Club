import React from 'react';

import { motion } from 'motion/react';

import { AddPlaylinkView } from '../PlaylinkViews';

import { usePresentation } from '../presentationModel';

export function AddPlaylinkPage() {
  const {
    handleBack,
    GAMES,
    personal,
    myPlaylinks,
    editingPlaylinkId,
  } = usePresentation();
  return (
            <motion.div
              key="add_playlink"
            >
              <AddPlaylinkView
                games={GAMES.filter(game => game.category === 'GAMES')}
                links={myPlaylinks}
                busy={personal.busy}
                onBack={handleBack}
                initialData={editingPlaylinkId ? myPlaylinks.find(l => l.id === editingPlaylinkId) : undefined}
                onSave={async (gameId, fields) => {
                  const result = await personal.savePlaylink(gameId, fields);
                  if (result.ok) handleBack();
                  return result.field;
                }}
              />
            </motion.div>
  );
}

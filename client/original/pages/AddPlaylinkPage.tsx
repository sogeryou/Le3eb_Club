




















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
                games={GAMES.filter(game => game.category === 'GAMES' && (game.id === editingPlaylinkId || !myPlaylinks.some(link => link.id === game.id)))}
                busy={personal.busy}
                onBack={handleBack}
                initialData={editingPlaylinkId ? myPlaylinks.find(l => l.id === editingPlaylinkId) : undefined}
                onSave={async (gameId, fields) => {
                  if (await personal.savePlaylink(gameId, fields)) handleBack();
                }}
              />
            </motion.div>
  );
}

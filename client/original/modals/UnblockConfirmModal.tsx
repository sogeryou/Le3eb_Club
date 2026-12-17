



















import { SourceLabel } from '../SourceLabel';








import React from 'react';
import { Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function UnblockConfirmModal() {
  const {
    changeRelationship,
    pendingRelations,
    relationshipLabels,
    isUnblockConfirmOpen,
    setIsUnblockConfirmOpen,
    userToUnblock,
    setUserToUnblock,
  } = usePresentation();
  return (
      <AnimatePresence>
        {isUnblockConfirmOpen && userToUnblock && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-scrim"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs raised border border-line rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-brand-soft flex items-center justify-center text-brand-ink">
                  <Ban className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-ink">{relationshipLabels.confirmUnblock}</h3>
                  <p className="text-xs text-ink-2 leading-relaxed font-medium px-2">
                    {relationshipLabels.unblockEffects}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    setIsUnblockConfirmOpen(false);
                    setUserToUnblock(null);
                  }}
                  className="py-4 rounded-2xl bg-surface-1 border border-line text-xs font-black text-ink active:scale-95 transition-all"
                ><SourceLabel text="Cancel" /></button>
                <button
                  disabled={pendingRelations.size > 0}
                  onClick={async () => {
                    if (!await changeRelationship(userToUnblock, 'unblock')) return;
                    setIsUnblockConfirmOpen(false);
                    setUserToUnblock(null);
                  }}
                  className="py-4 rounded-2xl bg-brand text-xs font-black text-white active:scale-95 transition-all"
                ><SourceLabel text="Confirm" /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

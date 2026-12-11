



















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
            className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs bg-[#1a0b2e] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-400">
                  <Ban className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">{relationshipLabels.confirmUnblock}</h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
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
                  className="py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                ><SourceLabel text="Cancel" /></button>
                <button
                  disabled={pendingRelations.size > 0}
                  onClick={async () => {
                    if (!await changeRelationship(userToUnblock, 'unblock')) return;
                    setIsUnblockConfirmOpen(false);
                    setUserToUnblock(null);
                  }}
                  className="py-4 rounded-2xl bg-purple-600 text-xs font-black text-white uppercase tracking-widest active:scale-95 transition-all shadow-[0_0_20px_rgba(168,85,247,0.3)]"
                ><SourceLabel text="Confirm" /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

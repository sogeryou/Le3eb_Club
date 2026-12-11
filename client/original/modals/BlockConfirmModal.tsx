



















import { SourceLabel } from '../SourceLabel';








import React from 'react';
import { Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function BlockConfirmModal() {
  const {
    selectedEPal,
    handleBack,
    handleBlockUser,
    blockedUsers,
    relationshipLabels,
    isBlockConfirmOpen,
    setIsBlockConfirmOpen,
  } = usePresentation();
  return (
      <AnimatePresence>
        {isBlockConfirmOpen && selectedEPal && (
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
                <div className={`w-16 h-16 rounded-full flex items-center justify-center ${blockedUsers.has(selectedEPal.id) ? 'bg-purple-500/10 text-purple-400' : 'bg-red-500/10 text-red-500'}`}>
                  <Ban className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    {blockedUsers.has(selectedEPal.id) ? relationshipLabels.confirmUnblock : relationshipLabels.confirmBlock}
                  </h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
                    {blockedUsers.has(selectedEPal.id) ? relationshipLabels.unblockEffects : relationshipLabels.blockEffects}
                  </p>
                </div>
              </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setIsBlockConfirmOpen(false)}
                    className="flex-1 py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                  ><SourceLabel text="Cancel" /></button>
                  <button
                    onClick={async () => {
                      const changed = await handleBlockUser(selectedEPal.id);
                      if (!changed) return;
                      setIsBlockConfirmOpen(false);
                      if (!blockedUsers.has(selectedEPal.id)) handleBack();
                    }}
                    className={`flex-1 py-4 rounded-2xl text-xs font-black text-white uppercase tracking-widest transition-all active:scale-95 shadow-lg ${
                      blockedUsers.has(selectedEPal.id) ? 'bg-purple-600 shadow-purple-900/40' : 'bg-red-600 shadow-red-900/40'
                    }`}
                  ><SourceLabel text="Confirm" /></button>
                </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

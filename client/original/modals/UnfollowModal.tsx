



















import { SourceLabel } from '../SourceLabel';


import { ResilientImage } from '../../components/ResilientImage';





import React from 'react';

import { motion, AnimatePresence } from 'motion/react';






import { GlassCard } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function UnfollowModal() {
  const {
    showUnfollowModal,
    setShowUnfollowModal,
    epalToUnfollow,
    confirmUnfollow,
    t,
  } = usePresentation();
  return (
        <AnimatePresence>
          {showUnfollowModal && epalToUnfollow && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowUnfollowModal(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="fixed inset-0 flex items-center justify-center z-[201] p-6 pointer-events-none"
              >
                <GlassCard className="w-full max-w-xs p-6 space-y-6 pointer-events-auto shadow-2xl border-white/20 bg-[#1a0b2e]/90">
                  <div className="space-y-2 text-center">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden mx-auto border-2 border-purple-500/30">
                      <ResilientImage kind="avatar" src={epalToUnfollow.avatarUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                    <h3 className="text-lg font-bold"><SourceLabel text={"Unfollow"} /> {epalToUnfollow.name}?</h3>
                    <p className="text-xs text-gray-400">{t('unfollowConfirm')}</p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={confirmUnfollow}
                      className="w-full py-3 rounded-xl bg-red-500/20 border border-red-500/50 text-red-400 font-bold text-sm active:scale-95 transition-all"
                    >
                      <SourceLabel text={"Unfollow"} />
                    </button>
                    <button
                      onClick={() => setShowUnfollowModal(false)}
                      className="w-full py-3 rounded-xl bg-white/5 border border-white/10 text-white font-bold text-sm active:scale-95 transition-all"
                    ><SourceLabel text="Cancel" /></button>
                  </div>
                </GlassCard>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}

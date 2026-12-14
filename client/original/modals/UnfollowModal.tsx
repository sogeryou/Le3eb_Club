import { useSourceCopy } from '../../i18n/sourceCopy';
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePresentation } from '../presentationModel';

/** Second confirmation before unfollowing: a title and two actions, nothing else. */
export function UnfollowModal() {
  const copy = useSourceCopy();
  const {
    showUnfollowModal,
    setShowUnfollowModal,
    epalToUnfollow,
    confirmUnfollow,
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
                className="fixed inset-0 bg-black/60 z-[200]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="fixed inset-0 flex items-center justify-center z-[201] p-6 pointer-events-none"
              >
                <div role="alertdialog" aria-modal="true" aria-labelledby="unfollow-title"
                  className="pointer-events-auto w-full max-w-xs rounded-2xl bg-[#1a0b2e] p-5">
                  <h3 id="unfollow-title" className="text-center text-[17px] font-bold [overflow-wrap:anywhere]">
                    {copy('Unfollow {0}?', 'إلغاء متابعة {0}؟', { 0: epalToUnfollow.name })}
                  </h3>
                  <div className="mt-5 flex gap-2.5">
                    <button
                      onClick={() => setShowUnfollowModal(false)}
                      className="h-12 flex-1 rounded-[14px] bg-white/[0.08] font-bold text-white"
                    >{copy('Cancel', 'إلغاء')}</button>
                    <button
                      onClick={confirmUnfollow}
                      className="h-12 flex-1 rounded-[14px] bg-red-500 font-bold text-white"
                    >{copy('Unfollow', 'إلغاء المتابعة')}</button>
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}





















import { SourceLabel } from '../SourceLabel';








import React from 'react';
import { Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function ClearCacheModal() {
  const {
    unavailable,
    isClearCacheConfirmOpen,
    setIsClearCacheConfirmOpen,
  } = usePresentation();
  return (
      <AnimatePresence>
        {isClearCacheConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-scrim z-[200] flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm raised border border-line rounded-[32px] p-8 space-y-8"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
                  <Trash2 className="w-8 h-8 text-red-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-ink"><SourceLabel text={"Clear Cache?"} /></h3>
                  <p className="text-xs text-ink-2 leading-relaxed font-bold">
                    <SourceLabel text={"This will remove temporary files and free up space. This action cannot be undone."} />
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setIsClearCacheConfirmOpen(false)}
                  className="py-4 rounded-2xl bg-surface-1 border border-line text-xs font-black text-ink active:scale-95 transition-all"
                ><SourceLabel text="Cancel" /></button>
                <button
                  onClick={unavailable}
                  className="py-4 rounded-2xl bg-red-600 text-xs font-black text-white active:scale-95 transition-all"
                ><SourceLabel text="Confirm" /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

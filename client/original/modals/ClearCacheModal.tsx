



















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
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[200] flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm bg-[#1a0f2e] border border-white/10 rounded-[32px] p-8 space-y-8"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
                  <Trash2 className="w-8 h-8 text-red-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-white"><SourceLabel text={"Clear Cache?"} /></h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-bold">
                    <SourceLabel text={"This will remove temporary files and free up space. This action cannot be undone."} />
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setIsClearCacheConfirmOpen(false)}
                  className="py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                ><SourceLabel text="Cancel" /></button>
                <button
                  onClick={unavailable}
                  className="py-4 rounded-2xl bg-red-600 text-xs font-black text-white uppercase tracking-widest active:scale-95 transition-all shadow-[0_0_20px_rgba(220,38,38,0.3)]"
                ><SourceLabel text="Confirm" /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

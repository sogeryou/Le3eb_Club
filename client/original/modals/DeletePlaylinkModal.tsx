



















import { SourceLabel } from '../SourceLabel';








import React from 'react';
import { Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function DeletePlaylinkModal() {
  const {
    personal,
    playlinkToDelete,
    setPlaylinkToDelete,
  } = usePresentation();
  return (
      <AnimatePresence>
        {playlinkToDelete && (
          <div className="fixed inset-0 z-[3000] flex items-center justify-center p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPlaylinkToDelete(null)}
              className="absolute inset-0 bg-scrim"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm raised border border-line rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-8 text-center space-y-6">
                <div className="w-20 h-20 bg-red-500/20 rounded-3xl flex items-center justify-center text-red-500 mx-auto">
                  <Trash2 className="w-10 h-10" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-ink"><SourceLabel text="Delete Playlink?" /></h3>
                  <p className="text-ink-2 text-sm leading-relaxed">
                    <SourceLabel text="This game card will be removed from your profile." />
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-2">
                  <button
                    disabled={personal.busy}
                    onClick={async () => {
                      if (playlinkToDelete && await personal.removePlaylink(playlinkToDelete)) setPlaylinkToDelete(null);
                    }}
                    className="w-full py-4 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black text-xs transition-all active:scale-95"
                  >
                    <SourceLabel text="Delete" />
                  </button>
                  <button
                    onClick={() => setPlaylinkToDelete(null)}
                    className="w-full py-4 bg-surface-1 hover:bg-surface-2 text-ink rounded-2xl font-black text-xs transition-all"
                  ><SourceLabel text="Cancel" /></button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
  );
}

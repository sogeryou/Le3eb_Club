



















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
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm bg-[#1a0b2e] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-8 text-center space-y-6">
                <div className="w-20 h-20 bg-red-500/20 rounded-3xl flex items-center justify-center text-red-500 mx-auto">
                  <Trash2 className="w-10 h-10" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-white uppercase tracking-wider"><SourceLabel text="Delete Playlink?" /></h3>
                  <p className="text-gray-400 text-sm leading-relaxed">
                    <SourceLabel text="This game card will be removed from your profile." />
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-2">
                  <button
                    disabled={personal.busy}
                    onClick={async () => {
                      if (playlinkToDelete && await personal.removePlaylink(playlinkToDelete)) setPlaylinkToDelete(null);
                    }}
                    className="w-full py-4 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black uppercase tracking-[0.2em] text-xs shadow-lg shadow-red-900/20 transition-all active:scale-95"
                  >
                    <SourceLabel text="Delete" />
                  </button>
                  <button
                    onClick={() => setPlaylinkToDelete(null)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-black uppercase tracking-[0.2em] text-xs transition-all"
                  ><SourceLabel text="Cancel" /></button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
  );
}

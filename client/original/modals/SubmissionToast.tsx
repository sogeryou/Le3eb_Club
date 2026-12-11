



























import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function SubmissionToast() {
  const {
    showSubmissionToast,
  } = usePresentation();
  return (
      <AnimatePresence>
        {showSubmissionToast.show && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed bottom-24 left-6 right-6 z-[2000]"
          >
            <div className="max-w-xs mx-auto bg-[#1a0b2e]/90 backdrop-blur-xl border border-white/10 p-3 rounded-2xl shadow-2xl flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-500 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-bold text-white truncate">{showSubmissionToast.message}</h4>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

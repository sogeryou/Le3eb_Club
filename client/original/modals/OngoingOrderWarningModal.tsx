



























import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { usePresentation } from '../presentationModel';

export function OngoingOrderWarningModal() {
  const {
    showOngoingOrderWarning,
    setShowOngoingOrderWarning,
  } = usePresentation();
  return (
        <AnimatePresence>
          {showOngoingOrderWarning && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowOngoingOrderWarning(false)}
                className="fixed inset-0 bg-scrim z-[600]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85%] max-w-sm raised rounded-[32px] border border-line z-[601] p-8 text-center space-y-6 shadow-2xl"
              >
                <div className="w-20 h-20 rounded-3xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-10 h-10 text-gold" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-ink"><SourceLabel text={"Ongoing Order"} /></h3>
                  <p className="text-sm text-ink-2 leading-relaxed">
                    <SourceLabel text={"You already have an ongoing order with this EPal. Please complete or cancel it before placing a new one."} />
                  </p>
                </div>
                <button
                  onClick={() => setShowOngoingOrderWarning(false)}
                  className="w-full py-4 bg-surface-1 border border-line rounded-2xl font-bold text-ink hover:bg-surface-2 active:scale-95 transition-all"
                >
                  <SourceLabel text={"Got it"} />
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}

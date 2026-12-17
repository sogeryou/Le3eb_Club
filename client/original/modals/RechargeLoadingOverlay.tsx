



























import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { CoinIcon } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function RechargeLoadingOverlay() {
  const {
    isRecharging,
  } = usePresentation();
  return (
        <AnimatePresence>
          {isRecharging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-canvas/95 z-[1000] flex flex-col items-center justify-center gap-6"
            >
              <div className="relative">
                <div className="w-20 h-20 rounded-full border-4 border-brand/20 border-t-brand animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <CoinIcon className="w-8 h-8 animate-bounce" />
                </div>
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-xl font-bold text-ink"><SourceLabel text={"Processing Payment"} /></h3>
                <p className="text-ink-2 text-sm"><SourceLabel text={"Please do not close the app or refresh the page..."} /></p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
  );
}

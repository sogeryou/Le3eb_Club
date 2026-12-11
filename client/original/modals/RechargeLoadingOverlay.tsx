



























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
              className="fixed inset-0 bg-black/80 backdrop-blur-md z-[1000] flex flex-col items-center justify-center gap-6"
            >
              <div className="relative">
                <div className="w-20 h-20 rounded-full border-4 border-purple-500/20 border-t-purple-500 animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <CoinIcon className="w-8 h-8 animate-bounce" />
                </div>
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-xl font-bold text-white"><SourceLabel text={"Processing Payment"} /></h3>
                <p className="text-gray-400 text-sm"><SourceLabel text={"Please do not close the app or refresh the page..."} /></p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
  );
}

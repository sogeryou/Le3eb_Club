

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

import { usePresentation } from '../presentationModel';
import { toastSurface } from '../../components/ui/Toast';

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
            className="fixed inset-x-4 bottom-24 z-[2000]"
          >
            <div role="status" className={toastSurface}>{showSubmissionToast.message}</div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

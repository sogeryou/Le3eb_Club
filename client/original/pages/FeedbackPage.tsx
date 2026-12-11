




















import React from 'react';

import { motion } from 'motion/react';



import { FeedbackView } from '../FeedbackView';




import { usePresentation } from '../presentationModel';

export function FeedbackPage() {
  const {
    handleBack,
    feedbackTime,
    setDatePickerTarget,
  } = usePresentation();
  return (
            <motion.div
              key="feedback"
            >
              <FeedbackView
                onBack={handleBack}
                onOpenDatePicker={(id, val, title) => setDatePickerTarget({ id, value: val, title })}
                selectedTime={feedbackTime}
              />
            </motion.div>
  );
}

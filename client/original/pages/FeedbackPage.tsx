import React from 'react';
import { motion } from 'motion/react';
import { FeedbackView } from '../FeedbackView';
import { usePresentation } from '../presentationModel';

export function FeedbackPage() {
  const {
    handleBack,
    feedbackTime,
    setFeedbackTime,
    setDatePickerTarget,
    feedbackRouteTarget,
  } = usePresentation();
  return (
    <motion.div key="feedback">
      <FeedbackView
        onBack={handleBack}
        onOpenDatePicker={(id, val, title) => setDatePickerTarget({ id, value: val, title })}
        selectedTime={feedbackTime}
        onClearTime={() => setFeedbackTime('')}
        initialTarget={feedbackRouteTarget}
      />
    </motion.div>
  );
}

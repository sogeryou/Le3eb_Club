













import { RechargeView } from '../../views/RechargeView';







import React from 'react';

import { motion } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function RechargePage() {
  const {
    rechargePackages,
    handleRecharge,
    handleBack,
  } = usePresentation();
  return (
            <motion.div
              key="recharge"
              className="min-h-screen pb-20"
            >
              <RechargeView
                packages={rechargePackages}
                onSelect={handleRecharge}
                onBack={handleBack}
              />
            </motion.div>
  );
}

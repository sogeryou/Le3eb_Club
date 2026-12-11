




















import React from 'react';

import { motion } from 'motion/react';




import { WalletView } from '../WalletView';


import { usePresentation } from '../presentationModel';

export function WalletPage() {
  const {
    wallet,
    transactions,
    rechargePackages,
    handleRecharge,
    userDiamonds,
    userRole,
    navigateTo,
    handleBack,
    walletStartDate,
    setWalletStartDate,
    walletEndDate,
    setWalletEndDate,
    setDatePickerTarget,
  } = usePresentation();
  return (
            <motion.div
              key="wallet"
              className="min-h-screen pb-20"
            >
              <WalletView
                wallet={wallet}
                transactions={transactions}
                packages={rechargePackages}
                onSelectPackage={handleRecharge}
                onBack={handleBack}
                userRole={userRole}
                userDiamonds={userDiamonds}
                onWithdraw={() => navigateTo('WITHDRAW')}
                onExchange={() => navigateTo('EXCHANGE_DIAMONDS')}
                onOpenDatePicker={(id, val, title) => setDatePickerTarget({ id, value: val, title })}
                startDate={walletStartDate}
                endDate={walletEndDate}
                onResetDates={() => {
                  setWalletStartDate('');
                  setWalletEndDate('');
                }}
              />
            </motion.div>
  );
}

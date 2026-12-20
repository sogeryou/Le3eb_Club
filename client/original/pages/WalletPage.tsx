




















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
                startDate={walletStartDate}
                endDate={walletEndDate}
                onDatesChange={range => {
                  setWalletStartDate(range.start);
                  setWalletEndDate(range.end);
                }}
              />
            </motion.div>
  );
}

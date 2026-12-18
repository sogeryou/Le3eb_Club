




















import { PageHeader } from '../../components/PageHeader';
import React from 'react';
import { ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { usePresentation } from '../presentationModel';

export function ApplyPlayerCategoryPage() {
  const {
    selectedGame,
    selectedServiceCategory,
    setSelectedServiceCategory,
    navigateTo,
    handleBack,
  } = usePresentation();
  return (
            <motion.div
              key="apply_player_category"
              className="min-h-screen pb-20 bg-canvas p-6 space-y-8"
            >
              <div className="-mx-6 -mt-6">
                <PageHeader title={<SourceLabel text={"Select Category"} />} onBack={handleBack} />
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <h2 className="text-2xl font-black text-ink"><SourceLabel text={"Service Category"} /></h2>
                  <p className="text-sm text-ink-2"><SourceLabel text={"What kind of service will you provide for"} /> {selectedGame?.name}?</p>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {['Ranked Carry', 'Normal Play', 'Coaching', 'Leveling', 'Fun & Casual'].map(cat => (
                    <button
                      key={cat}
                      onClick={() => {
                        setSelectedServiceCategory(cat);
                        navigateTo('APPLY_PLAYER_DETAILS');
                      }}
                      className={`w-full p-6 rounded-[24px] border transition-all flex items-center justify-between group ${
                        selectedServiceCategory === cat
                          ? 'bg-brand-soft border-brand/50 text-ink'
                          : 'bg-surface-1 border-line text-ink-2 hover:bg-surface-2'
                      }`}
                    >
                      <span className="font-bold text-lg"><SourceLabel text={cat} /></span>
                      <ChevronRight className="w-5 h-5 text-ink-3 group-hover:translate-x-1 transition-transform" />
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
  );
}

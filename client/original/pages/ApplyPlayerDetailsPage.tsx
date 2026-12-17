import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';











import { PageHeader } from '../../components/PageHeader';
import React from 'react';
import { motion } from 'motion/react';






import { CoinIcon } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ApplyPlayerDetailsPage() {
  const localizeStatic = useSourceCopy();
  const {
    applicationDetails,
    setApplicationDetails,
    handleBack,
    submitApplication,
  } = usePresentation();
  return (
            <motion.div
              key="apply_player_details"
              className="min-h-screen pb-20 bg-canvas p-6 space-y-8"
            >
              <div className="-mx-6 -mt-6">
                <PageHeader title={<SourceLabel text={"Service Details"} />} onBack={handleBack} />
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <p className="text-[10px] font-black text-ink-2 px-2"><SourceLabel text={"Rank / Level"} /></p>
                  <input
                    type="text"
                    value={applicationDetails.rank}
                    onChange={(e) => setApplicationDetails(prev => ({ ...prev, rank: e.target.value }))}
                    placeholder={localizeStatic("e.g. Diamond IV, Level 100")}
                    className="w-full p-5 bg-surface-1 border border-line rounded-2xl text-ink font-bold placeholder:text-ink-3 focus:border-brand/50 outline-none transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-black text-ink-2 px-2"><SourceLabel text={"Platform"} /></p>
                  <div className="grid grid-cols-3 gap-2">
                    {['PC', 'Mobile', 'Console'].map(p => (
                      <button
                        key={`apply-platform-choice-${p}`}
                        onClick={() => setApplicationDetails(prev => ({ ...prev, platform: p }))}
                        className={`py-3 rounded-xl border text-xs font-bold transition-all ${
                          applicationDetails.platform === p
                            ? 'bg-brand border-brand text-white'
                            : 'bg-surface-1 border-line text-ink-2'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-black text-ink-2 px-2"><SourceLabel text={"Style"} /></p>
                  <input
                    type="text"
                    value={applicationDetails.style}
                    onChange={(e) => setApplicationDetails(prev => ({ ...prev, style: e.target.value }))}
                    placeholder={localizeStatic("e.g. Aggressive, Chill, Pro")}
                    className="w-full p-5 bg-surface-1 border border-line rounded-2xl text-ink font-bold placeholder:text-ink-3 focus:border-brand/50 outline-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-ink-2 px-2"><SourceLabel text={"Price (Coins/hr)"} /></p>
                    <div className="relative">
                      <input
                        type="number"
                        value={applicationDetails.price}
                        onChange={(e) => setApplicationDetails(prev => ({ ...prev, price: e.target.value }))}
                        placeholder="e.g. 5"
                        className="w-full p-5 bg-surface-1 border border-line rounded-2xl text-ink font-bold placeholder:text-ink-3 focus:border-brand/50 outline-none transition-all"
                      />
                      <div className="absolute right-5 top-1/2 -translate-y-1/2">
                        <CoinIcon />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-ink-2 px-2"><SourceLabel text={"Discount (%)"} /></p>
                    <input
                      type="number"
                      value={applicationDetails.discount}
                      onChange={(e) => setApplicationDetails(prev => ({ ...prev, discount: e.target.value }))}
                      placeholder="e.g. 10"
                      className="w-full p-5 bg-surface-1 border border-line rounded-2xl text-ink font-bold placeholder:text-ink-3 focus:border-brand/50 outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              <button
                onClick={() => submitApplication()}
                className="w-full py-5 bg-brand rounded-2xl font-black text-white active:scale-95 transition-all text-xs"
              ><SourceLabel text={"Submit Application"} /></button>
            </motion.div>
  );
}

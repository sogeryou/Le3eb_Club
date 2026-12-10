import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';











import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';






import { CoinIcon } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ApplyPlayerDetailsPage() {
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    applicationDetails,
    setApplicationDetails,
    handleBack,
    submitApplication,
  } = usePresentation();
  return (
            <motion.div
              key="apply_player_details"
              className="min-h-screen pb-20 bg-[#0f071a] p-6 space-y-8"
            >
              <div className="flex items-center gap-4">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold"><SourceLabel text={"Service Details"} /></h1>
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Rank / Level"} /></p>
                  <input
                    type="text"
                    value={applicationDetails.rank}
                    onChange={(e) => setApplicationDetails(prev => ({ ...prev, rank: e.target.value }))}
                    placeholder={localizeStatic("e.g. Diamond IV, Level 100")}
                    className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Platform"} /></p>
                  <div className="grid grid-cols-3 gap-2">
                    {['PC', 'Mobile', 'Console'].map(p => (
                      <button
                        key={`apply-platform-choice-${p}`}
                        onClick={() => setApplicationDetails(prev => ({ ...prev, platform: p }))}
                        className={`py-3 rounded-xl border text-xs font-bold transition-all ${
                          applicationDetails.platform === p
                            ? 'bg-purple-600 border-purple-500 text-white'
                            : 'bg-white/5 border-white/10 text-gray-500'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Style"} /></p>
                  <input
                    type="text"
                    value={applicationDetails.style}
                    onChange={(e) => setApplicationDetails(prev => ({ ...prev, style: e.target.value }))}
                    placeholder={localizeStatic("e.g. Aggressive, Chill, Pro")}
                    className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Price (Coins/hr)"} /></p>
                    <div className="relative">
                      <input
                        type="number"
                        value={applicationDetails.price}
                        onChange={(e) => setApplicationDetails(prev => ({ ...prev, price: e.target.value }))}
                        placeholder="e.g. 5"
                        className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                      />
                      <div className="absolute right-5 top-1/2 -translate-y-1/2">
                        <CoinIcon />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Discount (%)"} /></p>
                    <input
                      type="number"
                      value={applicationDetails.discount}
                      onChange={(e) => setApplicationDetails(prev => ({ ...prev, discount: e.target.value }))}
                      placeholder="e.g. 10"
                      className="w-full p-5 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-600 focus:border-purple-500/50 outline-none transition-all"
                    />
                  </div>
                </div>
              </div>

              <button
                onClick={() => submitApplication()}
                className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 transition-all uppercase tracking-widest text-xs"
              ><SourceLabel text={"Submit Application"} /></button>
            </motion.div>
  );
}

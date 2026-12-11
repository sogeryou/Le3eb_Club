import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';




import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { Gamepad2, Copy, Check, Plus, Monitor, Smartphone } from 'lucide-react';
import { motion } from 'motion/react';






import { GlassCard } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function PlaylinkModal() {
  const localizeStatic = useSourceCopy();
  const {
    selectedEPal,
    selectedPlaylinkId,
    showPlaylinkModal,
    setShowPlaylinkModal,
    copied,
    copyToClipboard,
    profileUnavailable,
  } = usePresentation();
  if (!(showPlaylinkModal && selectedEPal && !profileUnavailable && selectedPlaylinkId)) return null;
  return (
            <motion.div
              role="dialog" aria-modal="true" aria-label={localizeStatic("Playlink Details", "تفاصيل رابط اللعب")}
              onKeyDown={event => { if (event.key === 'Escape') setShowPlaylinkModal(false); }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex items-center justify-center p-6"
              onClick={() => setShowPlaylinkModal(false)}
            >
              <button
                autoFocus aria-label={localizeStatic("Close", "إغلاق")}
                className="absolute top-10 end-6 w-11 h-11 bg-white/10 rounded-full flex items-center justify-center text-white z-[110] active:scale-90 transition-transform"
                onClick={() => setShowPlaylinkModal(false)}
              >
                <Plus className="w-6 h-6 rotate-45" />
              </button>

              <div
                className="w-full max-w-sm overflow-x-auto flex snap-x snap-mandatory no-scrollbar gap-6"
                onClick={(e) => e.stopPropagation()}
              >
                {selectedEPal.playlinks?.map((pl) => (
                  <div
                    key={pl.id}
                    id={`pl-card-${pl.id}`}
                    className="min-w-full snap-center"
                  >
                    <GlassCard className="overflow-hidden border-white/20 shadow-2xl bg-[#0f071a] flex flex-col w-full relative">
                      {/* Top Rank Highlight */}
                      <div className="bg-purple-600 px-6 py-4 flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-white animate-pulse" />
                          <span className="text-[10px] font-bold text-purple-100 uppercase tracking-widest"><SourceLabel text={"Current Rank"} /></span>
                        </div>
                        <span className="text-xl font-black text-white italic"><SourceLabel text={pl.rank || '—'} /></span>
                      </div>

                      {/* Info Grid */}
                      <div className="p-6 grid grid-cols-2 gap-y-6 gap-x-4 bg-white/2">
                        <div className="space-y-1.5">
                          <p className="text-[9px] text-gray-500 font-bold uppercase tracking-[0.2em]"><SourceLabel text={"Platform"} /></p>
                          <div className="flex items-center gap-2">
                            {pl.platform === 'PC' && <Monitor className="w-3.5 h-3.5 text-purple-400" />}
                            {pl.platform === 'PS' && <Gamepad2 className="w-3.5 h-3.5 text-purple-400" />}
                            {pl.platform === 'Mobile' && <Smartphone className="w-3.5 h-3.5 text-purple-400" />}
                            <span className="text-sm font-bold text-white"><SourceLabel text={pl.platform || '—'} /></span>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[9px] text-gray-500 font-bold uppercase tracking-[0.2em]"><SourceLabel text={"Server"} /></p>
                          <p className="text-sm font-bold text-white"><SourceLabel text={pl.server || '—'} /></p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[9px] text-gray-500 font-bold uppercase tracking-[0.2em]"><SourceLabel text={"Position"} /></p>
                          <p className="text-sm font-bold text-white"><SourceLabel text={pl.role || '—'} /></p>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[9px] text-gray-500 font-bold uppercase tracking-[0.2em]"><SourceLabel text={"Style"} /></p>
                          <p className="text-sm font-bold text-white"><SourceLabel text={pl.style || '—'} /></p>
                        </div>
                      </div>

                      {/* Game Image at bottom */}
                      <div className="relative aspect-video overflow-hidden group">
                        <ResilientImage
                          src={pl.posterUrl}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0f071a] via-transparent to-transparent" />

                        <div className="absolute inset-x-6 bottom-4 text-start">
                          <h3 className="break-words text-2xl font-black text-white tracking-tighter normal-case">{pl.gameName}</h3>
                          <div className="flex items-center gap-2">
                            <bdi className="min-w-0 truncate text-xs font-bold text-purple-400 tracking-widest">{pl.nickname}</bdi>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                copyToClipboard(pl.nickname);
                              }}
                              className="shrink-0 p-1 bg-white/5 hover:bg-white/10 rounded-md border border-white/10 transition-colors group/copy"
                            >
                              {copied ? (
                                <Check className="w-2.5 h-2.5 text-purple-400" />
                              ) : (
                                <Copy className="w-2.5 h-2.5 text-purple-400 group-hover/copy:text-purple-300" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </GlassCard>
                  </div>
                ))}
              </div>
            </motion.div>
  );
}

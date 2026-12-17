import { gameFields, gameLabel } from '@shared/gameOptions';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';

import { ResilientImage } from '../../components/ResilientImage';

import React from 'react';
import { Copy, Check, Plus } from 'lucide-react';
import { motion } from 'motion/react';

import { GlassCard } from '../presentationPrimitives';
import { playStyleLabel } from '../playStyleInput';
import { usePresentation } from '../presentationModel';

export function PlaylinkModal() {
  const { locale } = useI18n();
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
                className="w-full max-w-sm overflow-x-auto flex items-center snap-x snap-mandatory no-scrollbar gap-6"
                onClick={(e) => e.stopPropagation()}
              >
                {selectedEPal.playlinks?.map((pl) => (
                  <div
                    key={pl.id}
                    id={`pl-card-${pl.id}`}
                    className="min-w-full snap-center"
                  >
                    <GlassCard className="overflow-hidden border-white/20 shadow-2xl bg-[#0f071a] flex flex-col w-full relative">
                      <dl className="divide-y divide-white/10 px-6">
                        {gameFields.map(key => pl[key] && (
                          <div key={key} className="flex items-center justify-between gap-4 py-4 text-sm">
                            <dt className="text-gray-300">{gameLabel(key, locale)}</dt>
                            <dd className="min-w-0 text-end font-bold text-white [overflow-wrap:anywhere]"><bdi>{key === 'style' ? playStyleLabel(pl[key], locale) : gameLabel(pl[key], locale)}</bdi></dd>
                          </div>
                        ))}
                      </dl>
                      {/* Game Image at bottom */}
                      <div className="relative aspect-video overflow-hidden group">
                        <ResilientImage
                          src={pl.posterUrl}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0f071a] via-transparent to-transparent" />

                        <div className="absolute inset-x-6 bottom-4 text-start">
                          <h3 className="break-words text-2xl font-black text-white tracking-tighter normal-case"><bdi>{pl.gameName}</bdi></h3>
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

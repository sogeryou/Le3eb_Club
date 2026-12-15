





















import { IdLabel } from '../../components/IdLabel';
import { ResilientImage } from '../../components/ResilientImage';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { formatChatMessageTime } from '../../lib/chatTime';
import React, { useRef } from 'react';
import { Search, ChevronRight, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { usePresentation } from '../presentationModel';

export function FullSearchModal() {
  const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    currentView,
    chatSessions,
    showFullSearch,
    setShowFullSearch,
    fullSearchQuery,
    setFullSearchQuery,
    fullSearchResults,
    setFullSearchResults,
    navigateTo,
    EPALS,
    t,
  } = usePresentation();
  const input = useRef<HTMLInputElement>(null);
  return (
      <AnimatePresence>
        {showFullSearch && (
          <motion.div
            initial={{ opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: '100%' }}
            transition={{ type: 'tween', duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
            // Focusing while the sheet is still sliding makes the keyboard and the
            // animation fight each other; focus once the page has settled.
            onAnimationComplete={definition => {
              if (typeof definition === 'object' && 'y' in definition && definition.y === 0) input.current?.focus({ preventScroll: true });
            }}
            className="fixed inset-0 z-[200] bg-[#0f071a] flex flex-col"
          >
            {/* Search Header */}
            <div className="flex items-center gap-1 px-2 py-3">
              <button aria-label={backLabel}
                onClick={() => {
                  setShowFullSearch(false);
                  setFullSearchQuery('');
                  setFullSearchResults([]);
                }}
                className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
              </button>
              <div className="relative me-2 flex-1">
                <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  ref={input}
                  type="text"
                  placeholder={localizeStatic("Search by ID or Name", "ابحث بالمعرّف أو الاسم")}
                  value={fullSearchQuery}
                  onChange={(e) => {
                    const query = e.target.value;
                    setFullSearchQuery(query);
                    if (query.trim()) {
                      const results = EPALS.filter(epal =>
                        epal.id.toLowerCase().includes(query.toLocaleLowerCase(intlLocale(displayLocale))) ||
                        epal.name.toLocaleLowerCase(intlLocale(displayLocale)).includes(query.toLocaleLowerCase(intlLocale(displayLocale)))
                      );
                      setFullSearchResults(results);
                    } else {
                      setFullSearchResults([]);
                    }
                  }}
                  className="h-11 w-full rounded-full border border-white/10 bg-white/5 pe-5 ps-11 text-[15px] text-white placeholder:text-gray-500 focus:border-purple-500/50 focus:outline-none"
                />
              </div>
            </div>

            {/* Search Results */}
            <div className="flex-1 overflow-y-auto px-6 py-6">
              {fullSearchQuery.trim() === '' ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-4">
                  <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center border border-white/5">
                    <Search className="w-10 h-10 text-gray-700" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-gray-400 font-bold">{t('searchForEPals')}</p>
                    <p className="text-xs text-gray-600">{localizeStatic("Enter an ID or nickname to find someone", "أدخل معرّفًا أو اسمًا مستعارًا للعثور على شخص")}</p>
                  </div>
                </div>
              ) : fullSearchResults.length === 0 ? (
                <div className="py-20 text-center space-y-4">
                  <p className="text-gray-500 font-bold">{localizeStatic('No results found for "{0}"', 'لا توجد نتائج لـ "{0}"', { 0: fullSearchQuery })}</p>
                </div>
              ) : (
                <div className="space-y-6">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">{localizeStatic("Search Results", "نتائج البحث")}</p>
                  <div className="space-y-4">
                    {fullSearchResults.map(epal => {
                      const session = currentView === 'IM' ? chatSessions.find(s => s.participantId === epal.id) : null;

                      return (
                          <div
                            key={`search-result-epal-${epal.id}`}
                            onClick={() => {
                              setShowFullSearch(false);
                              if (currentView === 'IM') {
                                navigateTo('IM_DETAIL', epal);
                              } else {
                                navigateTo('PROFILE', epal);
                              }
                            }}
                            className="flex items-center gap-4 p-2 hover:bg-white/5 transition-all cursor-pointer rounded-xl"
                          >
                            <ResilientImage kind="avatar" src={epal.avatarUrl} className="w-14 h-14 rounded-full object-cover border border-white/10" referrerPolicy="no-referrer" />
                            <div className="flex-1 min-w-0">
                              <h4 className="font-bold text-white truncate">{epal.name}</h4>
                              {session ? (
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <p className="text-[11px] text-gray-500 truncate flex-1">{session.lastMessage}</p>
                                  <span className="text-[9px] text-gray-700 shrink-0">{formatChatMessageTime(session.lastTimestamp, undefined, intlLocale(displayLocale))}</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[10px] text-gray-500 font-mono"><IdLabel value={epal.id} /></span>
                                  <span className="text-gray-700 text-[10px]">•</span>
                                  <span className="text-[10px] text-purple-400 font-bold">{epal.game}</span>
                                </div>
                              )}
                            </div>
                            <ChevronRight className="w-5 h-5 text-gray-700 rtl:rotate-180" />
                          </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
  );
}

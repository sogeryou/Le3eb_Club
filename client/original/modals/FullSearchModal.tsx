





















import { IdLabel } from '../../components/IdLabel';
import { ResilientImage } from '../../components/ResilientImage';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { formatChatMessageTime } from '../../lib/chatTime';
import React from 'react';
import { Search, ChevronRight, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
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
  return (
      <AnimatePresence>
        {showFullSearch && (
          <motion.div
            initial={{ opacity: 0, y: '100%' }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed inset-0 z-[200] bg-[#0f071a] flex flex-col"
          >
            {/* Search Header */}
            <div className="px-6 py-4 flex items-center gap-4 border-b border-white/5">
              <button aria-label={backLabel}
                onClick={() => {
                  setShowFullSearch(false);
                  setFullSearchQuery('');
                  setFullSearchResults([]);
                }}
                className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
              <div className="flex-1 relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  autoFocus
                  type="text"
                  placeholder={localizeStatic("Search by ID or Name")}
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
                  className="w-full bg-white/5 border border-white/10 rounded-full py-2.5 pl-11 pr-6 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-purple-500/50 transition-all"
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
                    <p className="text-xs text-gray-600"><SourceLabel text={"Enter an ID or nickname to find someone"} /></p>
                  </div>
                </div>
              ) : fullSearchResults.length === 0 ? (
                <div className="py-20 text-center space-y-4">
                  <p className="text-gray-500 font-bold"><SourceLabel text={"No results found for \""} />{fullSearchQuery}"</p>
                </div>
              ) : (
                <div className="space-y-6">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest"><SourceLabel text={"Search Results"} /></p>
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
                            <ChevronRight className="w-5 h-5 text-gray-700" />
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

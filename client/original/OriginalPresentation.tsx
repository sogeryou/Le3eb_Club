import { IdLabel } from '../components/IdLabel';
import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import type { Locale } from '../i18n/locale';
import { useSourceCopy } from '../i18n/sourceCopy';
import { ApplyPlayerPage } from './pages/ApplyPlayerPage';
import { CompanionProfilePage } from './pages/CompanionProfilePage';
import { PlayerServiceFormPage } from './pages/PlayerServiceFormPage';
import { PlayerServicesPage } from './pages/PlayerServicesPage';
import { MePage } from './pages/MePage';
import { AllReviewsPage } from './pages/AllReviewsPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { CategoryServicesPage } from './pages/CategoryServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { CommunityPage } from './pages/CommunityPage';
import { PlaylinkModal } from './pages/PlaylinkModal';
import { ApplyPlayerDetailsPage } from './pages/ApplyPlayerDetailsPage';
import { HomeFeedPage } from './pages/HomeFeedPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { LinkedAccountsPage } from './pages/LinkedAccountsPage';
import { ContactsPage } from './pages/ContactsPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { PostDetailPage } from './pages/PostDetailPage';
import { usePresentationModel, PresentationContext } from './presentationModel';

import { PersonalProfileEditor } from './PersonalProfileEditor';

import { AppPageTransition } from '../components/AppPageTransition';

import { SectionTitleBar } from '../components/SectionNavigation';
import { SourceLabel } from './SourceLabel';
import { RechargeView } from '../views/RechargeView';
import { OriginalOrders } from './OriginalOrders';

import { OriginalAuthModal as AuthModal, OriginalPlayerCenter, OriginalWithdraw, OriginalExchange } from './SupportingPages';
import { ResilientImage } from '../components/ResilientImage';
import { OrderConfirmView } from '../views/OrderConfirmView';

import { CommunityComposer } from './CommunityComposer';

import { CommunityGamePicker } from './CommunityGamePicker';

import { playsGame } from '../app/companionDiscovery';
import { ImView } from '../views/ImView';
import { ImDetailView } from '../views/ImDetailView';
import { CompanionLevelDashboard, TaskCenter, LevelBenefits, DecayExplainerModal, IncomeReview, CustomerReview, IcebreakerPoolView } from './SupportingPages';
import React from 'react';
import { Search, Star, Home, MessageSquare, User, ChevronRight, ArrowLeft, CheckCircle2, Users, Bell, AlertTriangle, CheckCheck, Languages, X, Globe, Ban, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { ReportModal } from './ReportModal';
import { AccountBindModal } from './AccountBindModal';

import { DatePickerModal } from './DatePickerModal';
import { FeedbackView } from './FeedbackView';
import { AddPlaylinkView, ManagePlaylinksView } from './PlaylinkViews';

import { WalletView } from './WalletView';
import { EPalCard, LegendEPalCard } from './companionCards';
import { LANGUAGES_DATA } from './languages';
import { formatChatMessageTime } from '../lib/chatTime';
import { CoinIcon, GlassCard, NavButton, ProfileLoadState, SettingsSubPage } from './presentationPrimitives';
// Presentation extracted from supplied src/App.tsx. Original layout, not original business state.

// --- Components ---

type View = 'HOME' | 'COMMUNITY' | 'POST_DETAIL' | 'GAME_DETAIL' | 'PROFILE' | 'ORDER_CONFIRM' | 'LEGEND_LIST' | 'ALL_REVIEWS' | 'CATEGORY_SERVICES' | 'IM' | 'IM_DETAIL' | 'NOTIFICATIONS' | 'CONTACTS' | 'ME' | 'WALLET' | 'RECHARGE' | 'WITHDRAW' | 'EXCHANGE_DIAMONDS' | 'APPLY_PLAYER' | 'APPLY_PLAYER_CATEGORY' | 'APPLY_PLAYER_DETAILS' | 'APPLY_PLAYER_SERVICE_FORM' | 'SETTINGS' | 'PURCHASE_HISTORY' | 'PLAYER_ORDERS' | 'ORDER_DETAIL' | 'SETTINGS_EDIT_PROFILE' | 'SETTINGS_CHANGE_PASSWORD' | 'SETTINGS_LINKED_ACCOUNTS' | 'SETTINGS_LANGUAGE' | 'SETTINGS_PRIVACY' | 'SETTINGS_TERMS' | 'PLAYER_CENTER' | 'RANKING_CENTER' | 'PLAYER_SERVICES' | 'COMPANION_LEVEL_DASHBOARD' | 'TASK_CENTER' | 'LEVEL_BENEFITS' | 'INCOME_REVIEW' | 'CUSTOMER_REVIEW' | 'SETTINGS_NOTIFICATIONS' | 'SETTINGS_BLACKLIST' | 'FEEDBACK' | 'MANAGE_PLAYLINKS' | 'ADD_PLAYLINK' | 'NEW_USERS' | 'NEW_EPALS_LIST';

/** Locales with complete product copy that users can choose in Settings. */
const SETTINGS_LANGUAGES: readonly { locale: Locale; label: string }[] = [
  { locale: 'en', label: 'English' }, { locale: 'ar', label: 'العربية' }, { locale: 'tr', label: 'Türkçe' },
];

export default function OriginalPresentation() {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
  const model = usePresentationModel();
  const {
    backLabel,
    pageDirection,
    toastMessage,
    currentView,
    wallet,
    transactions,
    rechargePackages,
    isRecharging,
    handleRecharge,
    selectedGame,
    setSelectedGame,
    selectedServiceCategory,
    setSelectedServiceCategory,
    selectedEPal,
    selectedPost,
    showGiftPanel,
    setShowGiftPanel,
    userDiamonds,
    userRole,
    playerApplicationData,
    setPlayerApplicationData,
    showApplySelectionModal,
    setShowApplySelectionModal,
    showGameSelectorModal,
    setShowGameSelectorModal,
    playingEPalId,
    selectedPlaylinkId,
    showPlaylinkModal,
    showUnfollowModal,
    setShowUnfollowModal,
    epalToUnfollow,
    reviewSortOrder,
    setReviewSortOrder,
    selectedRatingFilter,
    setSelectedRatingFilter,
    showReviewFilterModal,
    setShowReviewFilterModal,
    epalFilters,
    setEpalFilters,
    showEpalFilterModal,
    setShowEpalFilterModal,
    showRankSelectorModal,
    setShowRankSelectorModal,
    showServerSelectorModal,
    setShowServerSelectorModal,
    showPlatformSelectorModal,
    setShowPlatformSelectorModal,
    chatSessions,
    showOngoingOrderWarning,
    setShowOngoingOrderWarning,
    viewHistory,
    showFullSearch,
    setShowFullSearch,
    fullSearchQuery,
    setFullSearchQuery,
    fullSearchResults,
    setFullSearchResults,
    publishCommunityPost,
    confirmUnfollow,
    navigateTo,
    handleBack,
    handlePlayToggle,
    EPALS,
    GAMES,
    selectedLanguage,
    appLocale,
    setLocale,
    playerRanking,
    handleSendCode,
    handleVerifyBind,
    handleUnbind,
    handleBlockUser,
    handleReportSubmit,
    unavailable,
    blockedUsers,
    blockedAccounts,
    relationshipStatus,
    retryRelationships,
    newEPals,
    changeRelationship,
    pendingRelations,
    personal,
    myPlaylinks,
    profileUnavailable,
    relationshipLabels,
    homePullStart,
    refreshHome,
    t,
    pendingLanguage,
    setPendingLanguage,
    showLanguageConfirm,
    setShowLanguageConfirm,
    notificationSettings,
    showDecayExplainer,
    setShowDecayExplainer,
    editingPlaylinkId,
    setEditingPlaylinkId,
    playlinkToDelete,
    setPlaylinkToDelete,
    bindType,
    bindValue,
    setBindValue,
    verificationCode,
    setVerificationCode,
    verificationStep,
    setVerificationStep,
    selectedCountryCode,
    setSelectedCountryCode,
    resendCooldown,
    showBindModal,
    setShowBindModal,
    walletStartDate,
    setWalletStartDate,
    walletEndDate,
    setWalletEndDate,
    isReportModalOpen,
    setIsReportModalOpen,
    reportContext,
    isBlockConfirmOpen,
    setIsBlockConfirmOpen,
    isUnblockConfirmOpen,
    setIsUnblockConfirmOpen,
    isClearCacheConfirmOpen,
    setIsClearCacheConfirmOpen,
    userToUnblock,
    setUserToUnblock,
    showSubmissionToast,
    isMarkReadConfirmOpen,
    setIsMarkReadConfirmOpen,
    feedbackTime,
    datePickerTarget,
    setDatePickerTarget,
    showCreatePost,
    setShowCreatePost,
    showCommunityGames,
    setShowCommunityGames,
    community,
    handleDateChange,
  } = model;
return (
    <PresentationContext.Provider value={model}>
    <div
      data-view={currentView} dir={LANGUAGES_DATA[selectedLanguage].dir}
      onTouchStart={event => {
        const touch = event.touches[0];
        homePullStart.current = currentView === 'HOME' && window.scrollY <= 1 && event.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY, id: touch.identifier } : null;
      }}
      onTouchEnd={event => {
        const start = homePullStart.current;
        homePullStart.current = null;
        const end = event.changedTouches[0];
        if (!start || !end || start.id !== end.identifier || event.touches.length > 0 ||
          currentView !== 'HOME' || window.scrollY > 1) return;
        const distance = end.clientY - start.y;
        if (distance >= 72 && distance > Math.abs(end.clientX - start.x) * 1.3) refreshHome();
      }}
      onTouchCancel={() => { homePullStart.current = null; }}
      className={`min-h-screen bg-[#0f071a] text-white font-sans selection:bg-purple-500/30 ${selectedLanguage === 'Arabic' ? 'text-start' : 'text-start'}`}
    >
      <AuthModal />
      {toastMessage && <div role="status" className="fixed bottom-24 inset-x-4 z-[300] rounded-2xl border border-purple-400/30 bg-[#211034] px-5 py-4 text-center">{toastMessage}</div>}
      {/* Header */}
      {['HOME', 'IM', 'ME'].includes(currentView) && (
        <header className={`sticky top-0 z-50 flex items-center justify-between backdrop-blur-md ${currentView === 'IM' ? 'bg-[#0f071a]/95 px-4 sm:px-6' : 'bg-[#0f071a]/80 px-6 py-4'}`}>
          {currentView === 'HOME' ? (
            <div className="flex-1 max-w-xs">
              <button
                onClick={() => setShowFullSearch(true)}
                className="flex min-h-11 w-full items-center bg-white/5 rounded-full px-4 py-2 border border-white/10 hover:border-purple-500/50 transition-all text-start"
              >
                <Search className="w-4 h-4 text-gray-400" />
                <span className="ms-2 text-sm text-gray-500">{t('search')}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-4 w-full">
              {viewHistory.length > 1 && (
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full">
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
              )}
              {currentView === 'IM' ? (
                <SectionTitleBar title={t('messages')}>
                  <button type="button" aria-label={t('search')} onClick={() => setShowFullSearch(true)} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400">
                    <Search aria-hidden="true" className="size-5" />
                  </button>
                  <button type="button" aria-label={localizeStatic("Contacts", "جهات الاتصال")} onClick={() => navigateTo('CONTACTS')} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400">
                    <Users aria-hidden="true" className="size-5" />
                  </button>
                  <button type="button" aria-label={localizeStatic("Notifications", "الإشعارات")} onClick={() => navigateTo('NOTIFICATIONS')} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400">
                    <Bell aria-hidden="true" className="size-5" />
                  </button>
                </SectionTitleBar>
              ) : (
                <h2 className={`text-lg font-bold flex-1 min-w-0 ${viewHistory.length === 1 ? 'text-center' : ''}`}>{t('me')}</h2>
              )}
            </div>
          )}
        </header>
      )}

      <main className="pb-20">
        {/* Full-screen Search Modal */}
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

      <AppPageTransition view={currentView} direction={pageDirection}>
          {currentView === 'HOME' && <HomeFeedPage />}

          {currentView === 'COMMUNITY' && <CommunityPage />}

          {currentView === 'CATEGORY_SERVICES' && <CategoryServicesPage />}

          {currentView === 'POST_DETAIL' && !selectedPost && (
            <section className="mx-auto max-w-2xl px-4 py-3">
              <button type="button" onClick={handleBack} aria-label={community.back} className="grid size-11 place-items-center rounded-xl hover:bg-white/5">
                <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
              </button>
              <p role="status" className="py-12 text-center text-sm text-gray-400">{localizeStatic("This post is unavailable.", "هذا المنشور غير متاح.")}</p>
            </section>
          )}
          {currentView === 'POST_DETAIL' && selectedPost && <PostDetailPage />}

          {currentView === 'LEGEND_LIST' && (
            <motion.div
              key="legend_list"
              className="min-h-screen pb-20"
            >
              {/* Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md px-6 py-4 flex items-center gap-4 border-b border-white/5 mb-6">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors">
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
                <h2 className="text-lg font-bold">{t('legendEPals')}</h2>
              </div>

              <div className="px-6 grid grid-cols-2 gap-4">
                {EPALS.filter(e => e.isLegend).map(epal => (
                  <LegendEPalCard
                    key={`legend-list-epal-${epal.id}`}
                    epal={epal}
                    onProfileClick={() => navigateTo('PROFILE', epal)}
                    isPlaying={playingEPalId === epal.id}
                    onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                    variant="stacked"
                  />
                ))}
              </div>
            </motion.div>
          )}

          {currentView === 'GAME_DETAIL' && <GameDetailPage />}

          {currentView === 'PROFILE' && profileUnavailable && (
            <SettingsSubPage title={localizeStatic("Profile")} onBack={handleBack}><p role="status" className="px-4 py-8 text-gray-400">
              <SourceLabel text={"This account is unavailable."} />
            </p></SettingsSubPage>
          )}
          {currentView === 'PROFILE' && selectedEPal && !profileUnavailable && <CompanionProfilePage />}

          {currentView === 'ALL_REVIEWS' && selectedEPal && <AllReviewsPage />}

          {currentView === 'IM' && <ImView />}

          {currentView === 'CONTACTS' && <ContactsPage />}

          {currentView === 'IM_DETAIL' && <ImDetailView />}

          {currentView === 'ME' && <MePage />}

          {(currentView === 'PURCHASE_HISTORY' || currentView === 'MY_ORDERS') && <OriginalOrders key="purchase_history" />}

          {currentView === 'PLAYER_ORDERS' && <OriginalOrders key="player_orders" mode="player" />}

          {currentView === 'ORDER_DETAIL' && <OriginalOrders key="order_detail" mode="detail" />}

          {currentView === 'RECHARGE' && (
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
          )}

          {currentView === 'APPLY_PLAYER' && <ApplyPlayerPage />}

          {/* Selection Modal for Player Application */}
          <AnimatePresence>
            {showApplySelectionModal.show && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6"
              >
                <div
                  className="absolute inset-0 bg-black/80 backdrop-blur-md"
                  onClick={() => setShowApplySelectionModal(prev => ({ ...prev, show: false }))}
                />
                <motion.div
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  className="relative w-full max-w-md bg-[#1a102d] rounded-t-[40px] sm:rounded-[40px] border-t sm:border border-white/10 overflow-hidden shadow-2xl"
                >
                  <div className="p-8 space-y-8">
                    <div className="flex items-center justify-between">
                      <h2 className="text-2xl font-black text-white">{showApplySelectionModal.title}</h2>
                      <button
                        onClick={() => setShowApplySelectionModal(prev => ({ ...prev, show: false }))}
                        className="p-2 bg-white/5 rounded-xl border border-white/10"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
                      {showApplySelectionModal.options.map((option) => (
                        <button
                          key={option}
                          onClick={() => {
                            const type = showApplySelectionModal.type;
                            setPlayerApplicationData(prev => ({
                              ...prev,
                              rank: type === 'RANK' ? option : prev.rank,
                              mainPosition: type === 'MAIN' ? option : prev.mainPosition,
                              server: type === 'SERVER' ? option : prev.server,
                              platform: type === 'PLATFORM' ? option : prev.platform,
                            }));
                            setShowApplySelectionModal(prev => ({ ...prev, show: false }));
                          }}
                          className={`w-full p-5 rounded-2xl text-start border transition-all flex items-center justify-between group ${
                            (showApplySelectionModal.type === 'RANK' && playerApplicationData.rank === option) ||
                            (showApplySelectionModal.type === 'MAIN' && playerApplicationData.mainPosition === option) ||
                            (showApplySelectionModal.type === 'SERVER' && playerApplicationData.server === option) ||
                            (showApplySelectionModal.type === 'PLATFORM' && playerApplicationData.platform === option)
                              ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)]'
                              : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-bold"><SourceLabel text={option} /></span>
                          {((showApplySelectionModal.type === 'RANK' && playerApplicationData.rank === option) ||
                            (showApplySelectionModal.type === 'MAIN' && playerApplicationData.mainPosition === option) ||
                            (showApplySelectionModal.type === 'SERVER' && playerApplicationData.server === option) ||
                            (showApplySelectionModal.type === 'PLATFORM' && playerApplicationData.platform === option)) && (
                            <CheckCircle2 className="w-5 h-5 text-white" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {currentView === 'APPLY_PLAYER_CATEGORY' && (
            <motion.div
              key="apply_player_category"
              className="min-h-screen pb-20 bg-[#0f071a] p-6 space-y-8"
            >
              <div className="flex items-center gap-4">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold"><SourceLabel text={"Select Category"} /></h1>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <h2 className="text-2xl font-black text-white"><SourceLabel text={"Service Category"} /></h2>
                  <p className="text-sm text-gray-500"><SourceLabel text={"What kind of service will you provide for"} />{selectedGame?.name}?</p>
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
                          ? 'bg-purple-600/20 border-purple-500/50 text-white'
                          : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      <span className="font-bold text-lg"><SourceLabel text={cat} /></span>
                      <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {currentView === 'APPLY_PLAYER_DETAILS' && <ApplyPlayerDetailsPage />}

          {currentView === 'SETTINGS' && <SettingsPage />}

          {currentView === 'RANKING_CENTER' && <CompanionLevelDashboard ranking={playerRanking} onBack={handleBack} onNavigate={navigateTo} />}

          {currentView === 'PLAYER_CENTER' && <OriginalPlayerCenter ranking={playerRanking} />}

          {currentView === 'COMPANION_LEVEL_DASHBOARD' && (
            <CompanionLevelDashboard
              ranking={playerRanking}
              onBack={handleBack}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'TASK_CENTER' && (
            <TaskCenter
              ranking={playerRanking}
              onBack={handleBack}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'LEVEL_BENEFITS' && (
            <LevelBenefits
              ranking={playerRanking}
              onBack={handleBack}
            />
          )}

          {currentView === 'INCOME_REVIEW' && (
            <IncomeReview onBack={handleBack} />
          )}

          {currentView === 'CUSTOMER_REVIEW' && (
            <CustomerReview
              onBack={handleBack}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'PLAYER_SERVICES' && <PlayerServicesPage />}

          {currentView === 'APPLY_PLAYER_SERVICE_FORM' && <PlayerServiceFormPage />}

          {currentView === 'WITHDRAW' && <OriginalWithdraw />}

          {currentView === 'EXCHANGE_DIAMONDS' && <OriginalExchange />}

          {currentView === 'SETTINGS_EDIT_PROFILE' && (
            personal.profile ? <PersonalProfileEditor profile={personal.profile} busy={personal.busy}
              onSave={personal.save} onBack={handleBack} onPlaylinks={() => navigateTo('MANAGE_PLAYLINKS')} />
              : <SettingsSubPage title={localizeStatic("Edit Profile")} onBack={handleBack}>
                <ProfileLoadState failed={personal.failed} retry={personal.reload} />
              </SettingsSubPage>
          )}

          {currentView === 'SETTINGS_CHANGE_PASSWORD' && <ChangePasswordPage />}

          {currentView === 'SETTINGS_LINKED_ACCOUNTS' && <LinkedAccountsPage />}

          {currentView === 'SETTINGS_LANGUAGE' && (
            <motion.div
              key="settings_language"
            >
              <SettingsSubPage title={t('language')} onBack={handleBack}>
                <div className="space-y-2 pt-4">
                  {SETTINGS_LANGUAGES.map(({ locale: lang, label }) => (
                    <button
                      key={lang}
                      lang={lang}
                      onClick={() => {
                        if (lang !== appLocale) {
                          setPendingLanguage(lang);
                          setShowLanguageConfirm(true);
                        } else {
                          handleBack();
                        }
                      }}
                      className={`w-full p-5 flex items-center justify-between rounded-2xl border transition-all ${
                        appLocale === lang
                          ? 'bg-purple-600/10 border-purple-500/50 text-white'
                          : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      <span className="font-bold"><SourceLabel text={label} /></span>
                      {appLocale === lang && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                    </button>
                  ))}
                </div>
              </SettingsSubPage>
            </motion.div>
          )}

          {currentView === 'SETTINGS_PRIVACY' && (
            <motion.div
              key="settings_privacy"
            >
              <SettingsSubPage title={localizeStatic("Privacy Policy")} onBack={handleBack}>
                <div className="p-6 bg-white/5 border border-white/10 rounded-3xl text-gray-400">{localizeStatic("Approved policy content has not been published yet.", "لم يتم نشر نص معتمد لهذه السياسة بعد.")}</div>
              </SettingsSubPage>
            </motion.div>
          )}

          {currentView === 'SETTINGS_TERMS' && (
            <motion.div
              key="settings_terms"
            >
              <SettingsSubPage title={localizeStatic("Terms of Service")} onBack={handleBack}>
                <div className="p-6 bg-white/5 border border-white/10 rounded-3xl text-gray-400">{localizeStatic("Approved policy content has not been published yet.", "لم يتم نشر نص معتمد لهذه السياسة بعد.")}</div>
              </SettingsSubPage>
            </motion.div>
          )}

          {currentView === 'SETTINGS_NOTIFICATIONS' && (
            <motion.div
              key="settings_notifications"
            >
              <SettingsSubPage title={localizeStatic("Notifications")} onBack={handleBack}>
                <div className="px-6 space-y-4">
                  {[
                    { key: 'message', label: 'Message Messages' },
                    { key: 'order', label: 'Order Messages' },
                    { key: 'system', label: 'System Messages' },
                    { key: 'post', label: 'Post Messages' }
                  ].map(({ key, label }) => (
                    <div key={key} className="w-full flex items-center justify-between p-6 bg-white/[0.02] border border-white/5 rounded-3xl">
                      <span className="font-bold text-gray-300"><SourceLabel text={label} /></span>
                      <button
                        onClick={unavailable}
                        className={`w-10 h-5 rounded-full relative transition-colors ${notificationSettings[key as keyof typeof notificationSettings] ? 'bg-purple-600' : 'bg-white/10'}`}
                      >
                        <motion.div
                          animate={{ x: notificationSettings[key as keyof typeof notificationSettings] ? 24 : 4 }}
                          className="absolute top-1 w-3 h-3 rounded-full bg-white"
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </SettingsSubPage>
            </motion.div>
          )}

          {currentView === 'SETTINGS_BLACKLIST' && (
            <SettingsSubPage title={localizeStatic("Blacklist", "الحسابات المحظورة")} onBack={handleBack}>
              <div className="mx-auto max-w-lg space-y-4">
                <p className="text-sm text-gray-300">{localizeStatic("Only accounts you’ve blocked appear here.", "تظهر هنا الحسابات التي حظرتها أنت.")}</p>
                {relationshipStatus === 'loading' ? (
                  <p role="status" className="text-sm text-gray-400">{localizeStatic("Loading blocked accounts…", "جارٍ التحميل…")}</p>
                ) : relationshipStatus === 'error' ? (
                  <p role="alert" className="text-sm text-gray-300">
                    {localizeStatic("Could not load blocked accounts.", "تعذر تحميل القائمة.")}{' '}
                    <button type="button" onClick={retryRelationships} className="min-h-11 text-purple-300 underline">{localizeStatic("Retry", "إعادة المحاولة")}</button>
                  </p>
                ) : blockedAccounts.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-12 text-center text-gray-400">
                    <Ban aria-hidden="true" className="size-9" />
                    <p>{localizeStatic("You haven’t blocked anyone.", "لم تحظر أي حساب.")}</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/10">{blockedAccounts.map(person => (
                    <li key={person.id} className="flex items-center gap-3 py-3">
                      <ResilientImage kind="avatar" src={person.avatarUrl} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
                      <bdi className="min-w-0 flex-1 truncate font-semibold">{person.name}</bdi>
                      <button type="button" className="min-h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm"
                        onClick={() => { setUserToUnblock(person.id); setIsUnblockConfirmOpen(true); }}>
                        {localizeStatic("Unblock", "إلغاء الحظر")}
                      </button>
                    </li>
                  ))}</ul>
                )}
              </div>
            </SettingsSubPage>
          )}

          {currentView === 'NEW_USERS' && (
            <motion.div
              key="new_users-view"
            >
              <IcebreakerPoolView onBack={handleBack} />
            </motion.div>
          )}

          {currentView === 'NEW_EPALS_LIST' && (
            <motion.div
              key="new_epals-page"
              className="min-h-screen pb-20"
            >
              {/* Sticky Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md border-b border-white/5 px-6 pt-12 pb-6 flex items-center gap-4">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-black text-white italic tracking-tighter uppercase">{t('newEPals')}</h1>
              </div>

              {/* New EPals List */}
              <div className="px-6 space-y-4 pt-6">
                {!newEPals.length && <p className="p-6 text-sm text-gray-500">{localizeStatic("No new companions yet.", "لا يوجد لاعبون جدد بعد.")}</p>}
                {newEPals.slice(0, 15).map(epal => (
                  <EPalCard
                    key={`new_epals-page-epal-${epal.id}`}
                    epal={epal}
                    onProfileClick={() => navigateTo('PROFILE', epal)}
                    onOrderClick={() => navigateTo('ORDER_CONFIRM', { epal })}
                    isPlaying={playingEPalId === epal.id}
                    onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                  />
                ))}
              </div>
            </motion.div>
          )}

          {currentView === 'WALLET' && (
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
          )}

          {currentView === 'FEEDBACK' && (
            <motion.div
              key="feedback"
            >
              <FeedbackView
                onBack={handleBack}
                onOpenDatePicker={(id, val, title) => setDatePickerTarget({ id, value: val, title })}
                selectedTime={feedbackTime}
              />
            </motion.div>
          )}

          {currentView === 'MANAGE_PLAYLINKS' && (
            <motion.div
              key="manage_playlinks"
            >
              {personal.profile ? <ManagePlaylinksView
                playlinks={myPlaylinks}
                onAdd={() => {
                  setEditingPlaylinkId(null);
                  navigateTo('ADD_PLAYLINK');
                }}
                onEdit={(id) => {
                  setEditingPlaylinkId(id);
                  navigateTo('ADD_PLAYLINK');
                }}
                onDelete={(id) => {
                  setPlaylinkToDelete(id);
                }}
                onBack={handleBack}
              /> : <SettingsSubPage title={localizeStatic("Playlinks")} onBack={handleBack}><ProfileLoadState failed={personal.failed} retry={personal.reload} /></SettingsSubPage>}
            </motion.div>
          )}

          {currentView === 'ADD_PLAYLINK' && (
            <motion.div
              key="add_playlink"
            >
              <AddPlaylinkView
                games={GAMES.filter(game => game.category === 'GAMES' && (game.id === editingPlaylinkId || !myPlaylinks.some(link => link.id === game.id)))}
                busy={personal.busy}
                onBack={handleBack}
                initialData={editingPlaylinkId ? myPlaylinks.find(l => l.id === editingPlaylinkId) : undefined}
                onSave={async (gameId, fields) => {
                  if (await personal.savePlaylink(gameId, fields)) handleBack();
                }}
              />
            </motion.div>
          )}

          {currentView === 'NOTIFICATIONS' && <NotificationsPage />}

          {/* Mark All as Read Confirmation Modal */}
          <AnimatePresence>
            {isMarkReadConfirmOpen && (
              <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsMarkReadConfirmOpen(false)}
                  className="absolute inset-0 bg-black/80 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.9, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 20 }}
                  className="w-full max-w-sm bg-[#1a0b2e] border border-white/10 rounded-[32px] p-8 space-y-6 relative z-10"
                >
                  <div className="flex flex-col items-center text-center space-y-4">
                    <div className="w-16 h-16 bg-purple-500/20 rounded-full flex items-center justify-center">
                      <CheckCheck className="w-8 h-8 text-purple-400" />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-xl font-bold text-white text-center">{localizeStatic("Mark all as read?", "تحديد كل الإشعارات كمقروءة؟")}</h3>
                      <p className="text-sm text-gray-400 leading-relaxed px-4 text-center">
                        {localizeStatic("All notifications in this category will be marked as read.", "سيتم تحديد كل إشعارات هذه الفئة كمقروءة.")}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => unavailable()}
                      className="flex-1 px-6 py-4 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl font-black uppercase tracking-widest text-xs transition-all shadow-lg shadow-purple-900/40 active:scale-95"
                    ><SourceLabel text={"Confirm"} /></button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {currentView === 'ORDER_CONFIRM' && <OrderConfirmView />}
      </AppPageTransition>

        {/* Unfollow Confirmation Modal */}
        <AnimatePresence>
          {showUnfollowModal && epalToUnfollow && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowUnfollowModal(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="fixed inset-0 flex items-center justify-center z-[201] p-6 pointer-events-none"
              >
                <GlassCard className="w-full max-w-xs p-6 space-y-6 pointer-events-auto shadow-2xl border-white/20 bg-[#1a0b2e]/90">
                  <div className="space-y-2 text-center">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden mx-auto border-2 border-purple-500/30">
                      <ResilientImage kind="avatar" src={epalToUnfollow.avatarUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                    <h3 className="text-lg font-bold"><SourceLabel text={"Unfollow"} />{epalToUnfollow.name}?</h3>
                    <p className="text-xs text-gray-400">{t('unfollowConfirm')}</p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      onClick={confirmUnfollow}
                      className="w-full py-3 rounded-xl bg-red-500/20 border border-red-500/50 text-red-400 font-bold text-sm active:scale-95 transition-all"
                    >
                      <SourceLabel text={"Unfollow"} /></button>
                    <button
                      onClick={() => setShowUnfollowModal(false)}
                      className="w-full py-3 rounded-xl bg-white/5 border border-white/10 text-white font-bold text-sm active:scale-95 transition-all"
                    ><SourceLabel text={"Cancel"} /></button>
                  </div>
                </GlassCard>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Playlink Gallery Modal */}
        <AnimatePresence>
          {currentView === 'PROFILE' && showPlaylinkModal && selectedEPal && !profileUnavailable && selectedPlaylinkId && <PlaylinkModal />}
        </AnimatePresence>

        {/* Review Filter Modal */}
        <AnimatePresence>
          {showReviewFilterModal && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowReviewFilterModal(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="fixed bottom-0 left-0 right-0 bg-[#1a0b2e] rounded-t-[32px] border-t border-white/10 z-[201] max-w-md mx-auto p-6 pb-12 space-y-8"
              >
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-bold"><SourceLabel text={"Filter & Sort"} /></h2>
                  <button
                    onClick={() => setShowReviewFilterModal(false)}
                    className="text-gray-500 hover:text-white font-bold"
                  >
                    <SourceLabel text={"Close"} /></button>
                </div>

                {/* Sort Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Sort By"} /></h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: 'DEFAULT', label: 'Default' },
                      { id: 'NEWEST', label: 'Newest' },
                      { id: 'OLDEST', label: 'Oldest' },
                      { id: 'RATING_HIGH', label: 'Highest Rating' },
                      { id: 'RATING_LOW', label: 'Lowest Rating' }
                    ].map((sort) => (
                      <button
                        key={sort.id}
                        onClick={() => setReviewSortOrder(sort.id as any)}
                        className={`p-4 rounded-2xl border flex items-center justify-between transition-all text-start ${
                          reviewSortOrder === sort.id
                            ? 'bg-purple-600/20 border-purple-500/50'
                            : 'bg-white/5 border-white/10'
                        }`}
                      >
                        <span className={`text-sm font-bold ${reviewSortOrder === sort.id ? 'text-purple-400' : 'text-gray-300'}`}>
                          <SourceLabel text={sort.label} />
                        </span>
                        {reviewSortOrder === sort.id && <CheckCircle2 className="w-4 h-4 text-purple-400" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rating Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Filter by Rating"} /></h3>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      onClick={() => setSelectedRatingFilter(null)}
                      className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                        selectedRatingFilter === null
                          ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                          : 'bg-white/5 border-white/10 text-gray-400'
                      }`}
                    >
                      <span className="text-sm font-bold"><SourceLabel text={"All"} /></span>
                    </button>
                    {[5, 4, 3, 2, 1].map((star) => (
                      <button
                        key={`rating-filter-star-${star}`}
                        onClick={() => setSelectedRatingFilter(star === selectedRatingFilter ? null : star)}
                        className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                          selectedRatingFilter === star
                            ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        <span className="text-sm font-bold">{star}</span>
                        <Star className={`w-3.5 h-3.5 ${selectedRatingFilter === star ? 'text-yellow-500 fill-current' : 'text-gray-600'}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => setShowReviewFilterModal(false)}
                  className="w-full py-4 rounded-2xl bg-purple-600 font-bold text-lg shadow-[0_0_30px_rgba(168,85,247,0.4)] active:scale-95 transition-all text-white"
                >
                  <SourceLabel text={"Apply Filters"} /></button>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Gift Panel */}
        <AnimatePresence>
          {showGiftPanel && <motion.div key="gift-unavailable" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-md flex items-end"><div className="w-full p-8 rounded-t-[32px] bg-[#1a0b2e] border-t border-white/10 space-y-4"><button aria-label={localizeStatic("Close gifts")} onClick={()=>setShowGiftPanel(false)}><X/></button><h2 className="text-xl font-bold">{localizeStatic('Gifts', 'الهدايا')}</h2><p className="text-gray-400">{localizeStatic('Gifting is not available yet.', 'إرسال الهدايا غير متاح بعد.')}</p></div></motion.div>}
        </AnimatePresence>

        {/* Game Selector Modal */}
        <AnimatePresence>
          {showGameSelectorModal && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowGameSelectorModal(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="fixed inset-6 bg-[#1a0b2e] rounded-[32px] border border-white/10 z-[201] max-w-md mx-auto p-6 overflow-hidden flex flex-col"
              >
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-xl font-bold"><SourceLabel text={"All Communities"} /></h2>
                  <button onClick={() => setShowGameSelectorModal(false)} className="text-gray-500 hover:text-white font-bold"><SourceLabel text={"Close"} /></button>
                </div>
                <div className="flex-1 overflow-y-auto no-scrollbar space-y-4">
                  <button
                    onClick={() => {
                      setSelectedGame(null);
                      setShowGameSelectorModal(false);
                      if (currentView !== 'COMMUNITY') navigateTo('COMMUNITY');
                    }}
                    className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all ${
                      selectedGame === null ? 'bg-purple-600/20 border-purple-500/50' : 'bg-white/5 border-white/10'
                    }`}
                  >
                    <span className="font-bold"><SourceLabel text={"All Communities"} /></span>
                    {selectedGame === null && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                  </button>
                  {GAMES.map(game => (
                    <button
                      key={`selector-game-${game.id}`}
                      onClick={() => {
                        setSelectedGame(game);
                        setShowGameSelectorModal(false);
                        if (currentView === 'APPLY_PLAYER') {
                          navigateTo('APPLY_PLAYER_CATEGORY');
                        } else if (currentView !== 'COMMUNITY') {
                          navigateTo('COMMUNITY');
                        }
                      }}
                      className={`w-full p-4 rounded-2xl border flex items-center gap-4 transition-all ${
                        selectedGame?.id === game.id ? 'bg-purple-600/20 border-purple-500/50' : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <ResilientImage src={game.imageUrl} className="w-12 h-12 rounded-xl object-cover" referrerPolicy="no-referrer" />
                      <span className="font-bold flex-1 text-start">{game.name}</span>
                      {selectedGame?.id === game.id && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                    </button>
                  ))}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
        {/* Ongoing Order Warning Modal */}
        <AnimatePresence>
          {showOngoingOrderWarning && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowOngoingOrderWarning(false)}
                className="fixed inset-0 bg-black/60 z-[600]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[85%] max-w-sm bg-[#1a0b2e] rounded-[32px] border border-white/10 z-[601] p-8 text-center space-y-6 shadow-2xl"
              >
                <div className="w-20 h-20 rounded-3xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-10 h-10 text-yellow-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold text-white"><SourceLabel text={"Ongoing Order"} /></h3>
                  <p className="text-sm text-gray-400 leading-relaxed">
                    <SourceLabel text={"You already have an ongoing order with this EPal. Please complete or cancel it before placing a new one."} /></p>
                </div>
                <button
                  onClick={() => setShowOngoingOrderWarning(false)}
                  className="w-full py-4 bg-white/5 border border-white/10 rounded-2xl font-bold text-white hover:bg-white/10 active:scale-95 transition-all"
                >
                  <SourceLabel text={"Got it"} /></button>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Order Detail Modal */}
        <AnimatePresence>

        </AnimatePresence>

        {/* Review Modal */}
        <AnimatePresence>

        </AnimatePresence>
      </main>

        {/* EPal Filter Modal */}
        <AnimatePresence>
          {showEpalFilterModal && (
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-0 bg-[#0f071a] z-[401] flex flex-col"
            >
              {/* Header */}
              <div className="px-6 pt-12 pb-6 flex items-center gap-4 shrink-0 border-b border-white/5">
                <button aria-label={backLabel}
                  onClick={() => setShowEpalFilterModal(false)}
                  className="p-2 rounded-full bg-white/5 border border-white/10 text-white"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-white"><SourceLabel text={"Filters"} /></h2>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto no-scrollbar px-6 py-8 space-y-10">
                {/* Status */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Status"} /></h3>
                  <div className="flex gap-3">
                    {['ALL', 'ONLINE'].map(s => (
                      <button
                        key={`epal-status-filter-${s}`}
                        onClick={() => setEpalFilters(prev => ({ ...prev, status: s as any }))}
                        className={`px-6 py-3 rounded-2xl text-xs font-bold transition-all border ${
                          epalFilters.status === s
                            ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        {s === 'ALL' ? <SourceLabel text={"All"} /> : <SourceLabel text={"Online Only"} />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Gender */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Gender"} /></h3>
                  <div className="flex gap-3">
                    {['ALL', 'Male', 'Female'].map(g => (
                      <button
                        key={`epal-gender-filter-${g}`}
                        onClick={() => setEpalFilters(prev => ({ ...prev, gender: g as any }))}
                        className={`px-6 py-3 rounded-2xl text-xs font-bold transition-all border ${
                          epalFilters.gender === g
                            ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        <SourceLabel text={g === 'ALL' ? 'All' : g} />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Price Range */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Price Range"} /></h3>
                    <span className="text-xs font-bold text-white">{epalFilters.priceRange[0]} - {epalFilters.priceRange[1]} <SourceLabel text={"Coins"} /></span>
                  </div>
                  <div className="px-2">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={epalFilters.priceRange[1]}
                      onChange={(e) => setEpalFilters(prev => ({ ...prev, priceRange: [prev.priceRange[0], parseInt(e.target.value)] }))}
                      className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-purple-600"
                    />
                  </div>
                </div>

                {/* Dynamic Filters (Server, Platform, Rank) */}
                {(() => {
                  const gameEpals = EPALS.filter(e => playsGame(e.game, selectedGame));
                  const playlinks = gameEpals.flatMap(e => e.playlinks || []).filter(pl => playsGame(pl.gameName, selectedGame));

                  const servers = Array.from(new Set(playlinks.map(pl => pl.server).filter(Boolean)));
                  const platforms = Array.from(new Set(playlinks.map(pl => pl.platform).filter(Boolean)));
                  const ranks = Array.from(new Set(playlinks.map(pl => pl.rank).filter(Boolean)));

                  return (
                    <div className="space-y-10">
                      {servers.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Server"} /></h3>
                          <button
                            onClick={() => setShowServerSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.server === 'ALL' ? <SourceLabel text={"All Servers"} /> : epalFilters.server}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}

                      {platforms.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Platform"} /></h3>
                          <button
                            onClick={() => setShowPlatformSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.platform === 'ALL' ? <SourceLabel text={"All Platforms"} /> : epalFilters.platform}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}

                      {ranks.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Rank"} /></h3>
                          <button
                            onClick={() => setShowRankSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.rank === 'ALL' ? <SourceLabel text={"All Ranks"} /> : epalFilters.rank}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Fixed Footer */}
              <div className="p-6 border-t border-white/5 bg-[#0f071a] flex gap-4 shrink-0">
                <button
                  onClick={() => setEpalFilters({
                    status: 'ALL',
                    gender: 'ALL',
                    priceRange: [0, 100],
                    server: 'ALL',
                    platform: 'ALL',
                    rank: 'ALL',
                  })}
                  className="flex-1 py-5 bg-white/5 border border-white/10 rounded-2xl font-black text-gray-400 uppercase tracking-widest text-xs active:scale-95 transition-all"
                >
                  <SourceLabel text={"Reset All"} /></button>
                <button
                  onClick={() => setShowEpalFilterModal(false)}
                  className="flex-[2] py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 transition-all uppercase tracking-widest text-xs"
                >
                  <SourceLabel text={"Apply Filters"} /></button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Rank Selector Modal */}
        <AnimatePresence>
          {showRankSelectorModal && (
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-0 bg-[#0f071a] z-[500] flex flex-col"
            >
              <div className="px-6 pt-12 pb-6 flex items-center gap-4 shrink-0">
                <button aria-label={backLabel}
                  onClick={() => setShowRankSelectorModal(false)}
                  className="p-2 rounded-full bg-white/5 border border-white/10 text-white"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-white"><SourceLabel text={"Select Rank"} /></h2>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar px-6 pb-12">
                <div className="space-y-2">
                  <button
                    onClick={() => {
                      setEpalFilters(prev => ({ ...prev, rank: 'ALL' }));
                      setShowRankSelectorModal(false);
                    }}
                    className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                      epalFilters.rank === 'ALL' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                    }`}
                  >
                    <span className="font-bold"><SourceLabel text={"All Ranks"} /></span>
                    {epalFilters.rank === 'ALL' && <CheckCircle2 className="w-5 h-5" />}
                  </button>

                  {(() => {
                    const gameEpals = EPALS.filter(e => playsGame(e.game, selectedGame));
                    const playlinks = gameEpals.flatMap(e => e.playlinks || []).filter(pl => playsGame(pl.gameName, selectedGame));
                    const ranks = Array.from(new Set(playlinks.map(pl => pl.rank).filter(Boolean)));

                    const RANK_ORDER = [
                      'Unranked', 'Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Challenger',
                      'Ascendant', 'Immortal', 'Radiant', 'Predator', 'AR', 'Level'
                    ];

                    const sortedRanks = ranks.sort((a, b) => {
                      const aIndex = RANK_ORDER.findIndex(r => String(a).includes(r));
                      const bIndex = RANK_ORDER.findIndex(r => String(b).includes(r));
                      if (aIndex === -1 && bIndex === -1) return String(a).localeCompare(String(b), intlLocale(displayLocale));
                      if (aIndex === -1) return 1;
                      if (bIndex === -1) return -1;
                      return aIndex - bIndex;
                    });

                    return sortedRanks.map(r => (
                      <button
                        key={`rank-selector-option-${r}`}
                        onClick={() => {
                          setEpalFilters(prev => ({ ...prev, rank: r as string }));
                          setShowRankSelectorModal(false);
                        }}
                        className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                          epalFilters.rank === r ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                        }`}
                      >
                        <span className="font-bold">{r}</span>
                        {epalFilters.rank === r && <CheckCircle2 className="w-5 h-5" />}
                      </button>
                    ));
                  })()}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Server Selector Modal */}
        <AnimatePresence>
          {showServerSelectorModal && (
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-0 bg-[#0f071a] z-[500] flex flex-col"
            >
              <div className="px-6 pt-12 pb-6 flex items-center gap-4 shrink-0">
                <button aria-label={backLabel}
                  onClick={() => setShowServerSelectorModal(false)}
                  className="p-2 rounded-full bg-white/5 border border-white/10 text-white"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-white"><SourceLabel text={"Select Server"} /></h2>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar px-6 py-8">
                <div className="space-y-3">
                  {(() => {
                    const gameEpals = EPALS.filter(e => playsGame(e.game, selectedGame));
                    const playlinks = gameEpals.flatMap(e => e.playlinks || []).filter(pl => playsGame(pl.gameName, selectedGame));
                    const servers = Array.from(new Set(playlinks.map(pl => pl.server).filter(Boolean)));

                    return (
                      <>
                        <button
                          onClick={() => {
                            setEpalFilters(prev => ({ ...prev, server: 'ALL' }));
                            setShowServerSelectorModal(false);
                          }}
                          className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                            epalFilters.server === 'ALL' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-bold"><SourceLabel text={"All Servers"} /></span>
                          {epalFilters.server === 'ALL' && <CheckCircle2 className="w-5 h-5" />}
                        </button>
                        {servers.map(s => (
                          <button
                            key={`server-selector-option-${s}`}
                            onClick={() => {
                              setEpalFilters(prev => ({ ...prev, server: s as string }));
                              setShowServerSelectorModal(false);
                            }}
                            className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                              epalFilters.server === s ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                            }`}
                          >
                            <span className="font-bold">{s}</span>
                            {epalFilters.server === s && <CheckCircle2 className="w-5 h-5" />}
                          </button>
                        ))}
                      </>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Platform Selector Modal */}
        <AnimatePresence>
          {showPlatformSelectorModal && (
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-0 bg-[#0f071a] z-[500] flex flex-col"
            >
              <div className="px-6 pt-12 pb-6 flex items-center gap-4 shrink-0">
                <button aria-label={backLabel}
                  onClick={() => setShowPlatformSelectorModal(false)}
                  className="p-2 rounded-full bg-white/5 border border-white/10 text-white"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-white"><SourceLabel text={"Select Platform"} /></h2>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar px-6 py-8">
                <div className="space-y-3">
                  {(() => {
                    const gameEpals = EPALS.filter(e => playsGame(e.game, selectedGame));
                    const playlinks = gameEpals.flatMap(e => e.playlinks || []).filter(pl => playsGame(pl.gameName, selectedGame));
                    const platforms = Array.from(new Set(playlinks.map(pl => pl.platform).filter(Boolean)));

                    return (
                      <>
                        <button
                          onClick={() => {
                            setEpalFilters(prev => ({ ...prev, platform: 'ALL' }));
                            setShowPlatformSelectorModal(false);
                          }}
                          className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                            epalFilters.platform === 'ALL' ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-bold"><SourceLabel text={"All Platforms"} /></span>
                          {epalFilters.platform === 'ALL' && <CheckCircle2 className="w-5 h-5" />}
                        </button>
                        {platforms.map(p => (
                          <button
                            key={`platform-selector-option-${p}`}
                            onClick={() => {
                              setEpalFilters(prev => ({ ...prev, platform: p as string }));
                              setShowPlatformSelectorModal(false);
                            }}
                            className={`w-full flex items-center justify-between px-6 py-5 rounded-2xl transition-all ${
                              epalFilters.platform === p ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                            }`}
                          >
                            <span className="font-bold">{p}</span>
                            {epalFilters.platform === p && <CheckCircle2 className="w-5 h-5" />}
                          </button>
                        ))}
                      </>
                    );
                  })()}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Recharge Loading Overlay */}
        <AnimatePresence>
          {isRecharging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/80 backdrop-blur-md z-[1000] flex flex-col items-center justify-center gap-6"
            >
              <div className="relative">
                <div className="w-20 h-20 rounded-full border-4 border-purple-500/20 border-t-purple-500 animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <CoinIcon className="w-8 h-8 animate-bounce" />
                </div>
              </div>
              <div className="text-center space-y-2">
                <h3 className="text-xl font-bold text-white"><SourceLabel text={"Processing Payment"} /></h3>
                <p className="text-gray-400 text-sm"><SourceLabel text={"Please do not close the app or refresh the page..."} /></p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      {/* Bottom Navigation */}
      {(currentView === 'HOME' || currentView === 'COMMUNITY' || currentView === 'CATEGORY_SERVICES' || currentView === 'IM' || currentView === 'ME') && (
        <nav className="fixed bottom-0 left-0 right-0 z-[100] pointer-events-none">
          <div className="grid grid-cols-4 items-center border-t border-white/5 bg-[#1a0b2e] px-4 py-0.5 shadow-2xl pointer-events-auto">
            <NavButton icon={Home} active={currentView === 'HOME' || currentView === 'CATEGORY_SERVICES'} onClick={refreshHome} label={t('home')} />
            <NavButton icon={Globe} active={currentView === 'COMMUNITY'} onClick={() => navigateTo('COMMUNITY')} label={t('community')} />
            <NavButton icon={MessageSquare} active={currentView === 'IM'} onClick={() => navigateTo('IM')} label={t('messages')} />
            <NavButton icon={User} active={currentView === 'ME'} onClick={() => navigateTo('ME')} label={t('me')} />
          </div>
        </nav>
      )}
      <AnimatePresence>
        {showDecayExplainer && (
          <DecayExplainerModal
            ranking={playerRanking}
            onClose={() => setShowDecayExplainer(false)}
            onGoToTasks={() => {
              setShowDecayExplainer(false);
              navigateTo('TASK_CENTER');
            }}
          />
        )}
      </AnimatePresence>

      {/* Block/Unblock Confirmation Modal (from Profile) */}
      <AnimatePresence>
        {isBlockConfirmOpen && selectedEPal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs bg-[#1a0b2e] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className={`w-16 h-16 rounded-full flex items-center justify-center ${blockedUsers.has(selectedEPal.id) ? 'bg-purple-500/10 text-purple-400' : 'bg-red-500/10 text-red-500'}`}>
                  <Ban className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    {blockedUsers.has(selectedEPal.id) ? relationshipLabels.confirmUnblock : relationshipLabels.confirmBlock}
                  </h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
                    {blockedUsers.has(selectedEPal.id) ? relationshipLabels.unblockEffects : relationshipLabels.blockEffects}
                  </p>
                </div>
              </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setIsBlockConfirmOpen(false)}
                    className="flex-1 py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                  ><SourceLabel text={"Cancel"} /></button>
                  <button
                    onClick={async () => {
                      const changed = await handleBlockUser(selectedEPal.id);
                      if (!changed) return;
                      setIsBlockConfirmOpen(false);
                      if (!blockedUsers.has(selectedEPal.id)) handleBack();
                    }}
                    className={`flex-1 py-4 rounded-2xl text-xs font-black text-white uppercase tracking-widest transition-all active:scale-95 shadow-lg ${
                      blockedUsers.has(selectedEPal.id) ? 'bg-purple-600 shadow-purple-900/40' : 'bg-red-600 shadow-red-900/40'
                    }`}
                  ><SourceLabel text={"Confirm"} /></button>
                </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dedicated Unblock Confirmation Modal (from Blacklist page) */}
      <AnimatePresence>
        {isUnblockConfirmOpen && userToUnblock && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs bg-[#1a0b2e] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-400">
                  <Ban className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">{relationshipLabels.confirmUnblock}</h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
                    {relationshipLabels.unblockEffects}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    setIsUnblockConfirmOpen(false);
                    setUserToUnblock(null);
                  }}
                  className="py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                ><SourceLabel text={"Cancel"} /></button>
                <button
                  disabled={pendingRelations.size > 0}
                  onClick={async () => {
                    if (!await changeRelationship(userToUnblock, 'unblock')) return;
                    setIsUnblockConfirmOpen(false);
                    setUserToUnblock(null);
                  }}
                  className="py-4 rounded-2xl bg-purple-600 text-xs font-black text-white uppercase tracking-widest active:scale-95 transition-all shadow-[0_0_20px_rgba(168,85,247,0.3)]"
                ><SourceLabel text={"Confirm"} /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clear Cache Confirmation Modal */}
      <AnimatePresence>
        {isClearCacheConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[200] flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm bg-[#1a0f2e] border border-white/10 rounded-[32px] p-8 space-y-8"
            >
              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
                  <Trash2 className="w-8 h-8 text-red-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-white"><SourceLabel text={"Clear Cache?"} /></h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-bold">
                    <SourceLabel text={"This will remove temporary files and free up space. This action cannot be undone."} /></p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => setIsClearCacheConfirmOpen(false)}
                  className="py-4 rounded-2xl bg-white/5 border border-white/10 text-xs font-black text-gray-400 uppercase tracking-widest active:scale-95 transition-all"
                ><SourceLabel text={"Cancel"} /></button>
                <button
                  onClick={unavailable}
                  className="py-4 rounded-2xl bg-red-600 text-xs font-black text-white uppercase tracking-widest active:scale-95 transition-all shadow-[0_0_20px_rgba(220,38,38,0.3)]"
                ><SourceLabel text={"Confirm"} /></button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Report Modal */}
      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        targetName={selectedEPal?.name || selectedPost?.userName || ''}
        context={reportContext}
        onSubmit={handleReportSubmit}
      />

      {/* Language Confirmation Modal */}
      <AnimatePresence>
        {showLanguageConfirm && pendingLanguage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[2000] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-xs bg-[#1a0b2e] border border-white/10 rounded-3xl overflow-hidden shadow-2xl p-6 space-y-6"
            >
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="w-16 h-16 rounded-full bg-purple-500/10 flex items-center justify-center text-purple-500">
                  <Languages className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    {t('changeLanguageTitle')}
                  </h3>
                  <p className="text-xs text-gray-500 leading-relaxed font-medium px-2">
                    {t('changeLanguageDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    setLocale(pendingLanguage);
                    setPendingLanguage(null);
                    setShowLanguageConfirm(false);
                    handleBack();
                  }}
                  className="w-full py-4 bg-purple-600 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg active:scale-95 transition-all"
                >
                  {t('confirm')}
                </button>
                <button
                  onClick={() => {
                    setShowLanguageConfirm(false);
                    setPendingLanguage(null);
                  }}
                  className="w-full py-4 bg-white/5 text-gray-400 hover:text-white rounded-2xl font-bold uppercase tracking-widest transition-all"
                >
                  {t('cancel')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {playlinkToDelete && (
          <div className="fixed inset-0 z-[3000] flex items-center justify-center p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPlaylinkToDelete(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm bg-[#1a0b2e] border border-white/10 rounded-[32px] overflow-hidden shadow-2xl"
            >
              <div className="p-8 text-center space-y-6">
                <div className="w-20 h-20 bg-red-500/20 rounded-3xl flex items-center justify-center text-red-500 mx-auto">
                  <Trash2 className="w-10 h-10" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-white uppercase tracking-wider"><SourceLabel text={"Delete Playlink?"} /></h3>
                  <p className="text-gray-400 text-sm leading-relaxed">
                    <SourceLabel text={"This game card will be removed from your profile."} />
                  </p>
                </div>
                <div className="flex flex-col gap-3 pt-2">
                  <button
                    disabled={personal.busy}
                    onClick={async () => {
                      if (playlinkToDelete && await personal.removePlaylink(playlinkToDelete)) setPlaylinkToDelete(null);
                    }}
                    className="w-full py-4 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black uppercase tracking-[0.2em] text-xs shadow-lg shadow-red-900/20 transition-all active:scale-95"
                  >
                    <SourceLabel text={"Delete"} />
                  </button>
                  <button
                    onClick={() => setPlaylinkToDelete(null)}
                    className="w-full py-4 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-black uppercase tracking-[0.2em] text-xs transition-all"
                  ><SourceLabel text={"Cancel"} /></button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <DatePickerModal
        isOpen={!!datePickerTarget}
        onClose={() => setDatePickerTarget(null)}
        value={datePickerTarget?.value || ''}
        onChange={handleDateChange}
        title={datePickerTarget?.title || 'Select Date'}
        language={selectedLanguage}
      />

      {/* Global Toast Notification */}
      <AnimatePresence>
        {showSubmissionToast.show && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed bottom-24 left-6 right-6 z-[2000]"
          >
            <div className="max-w-xs mx-auto bg-[#1a0b2e]/90 backdrop-blur-xl border border-white/10 p-3 rounded-2xl shadow-2xl flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-500 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-bold text-white truncate">{showSubmissionToast.message}</h4>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {showCommunityGames && (
        <CommunityGamePicker
          games={GAMES}
          selected={selectedGame}
          defaultLabel={community.allGames}
          language={selectedLanguage}
          onSelect={setSelectedGame}
          onClose={() => setShowCommunityGames(false)}
        />
      )}
      <CommunityComposer
        open={showCreatePost}
        onClose={() => setShowCreatePost(false)}
        games={GAMES}
        initialGame={selectedGame}
        language={selectedLanguage}
        onPublish={publishCommunityPost}
      />

        <AccountBindModal
          isOpen={showBindModal}
          onClose={() => setShowBindModal(false)}
          type={bindType}
          value={bindValue}
          onValueChange={setBindValue}
          step={verificationStep}
          onSendCode={handleSendCode}
          onVerify={handleVerifyBind}
          code={verificationCode}
          onCodeChange={setVerificationCode}
          resendCooldown={resendCooldown}
          selectedCountryCode={selectedCountryCode}
          onSelectedCountryCodeChange={setSelectedCountryCode}
          setVerificationStep={setVerificationStep}
          handleUnbind={handleUnbind}
        />
    </div>
    </PresentationContext.Provider>
  );
}

const Toast = ({ message, type, onClose }: { message: string, type: 'SUCCESS' | 'ERROR' | 'INFO', onClose: () => void }) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 50 }}
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[200] w-[90%] max-w-sm"
    >
      <div className={`px-6 py-4 rounded-3xl backdrop-blur-xl border border-white/10 shadow-2xl flex items-center justify-between gap-4 ${
        type === 'SUCCESS' ? 'bg-purple-500/20' :
        type === 'ERROR' ? 'bg-red-500/20' : 'bg-purple-600/20'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
            type === 'SUCCESS' ? 'bg-purple-500/20 text-purple-400' :
            type === 'ERROR' ? 'bg-red-500/20 text-red-400' : 'bg-purple-500/20 text-purple-400'
          }`}>
            {type === 'SUCCESS' ? <CheckCheck className="w-4 h-4" /> :
             type === 'ERROR' ? <X className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          </div>
          <p className="text-white text-sm font-bold">{message}</p>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>
    </motion.div>
  );
};

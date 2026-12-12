import { useSourceCopy } from '../i18n/sourceCopy';
import { FullSearchModal } from './modals/FullSearchModal';
import { ApplySelectionModal } from './modals/ApplySelectionModal';
import { MarkAllReadModal } from './modals/MarkAllReadModal';
import { UnfollowModal } from './modals/UnfollowModal';
import { ReviewFilterModal } from './modals/ReviewFilterModal';
import { GameSelectorModal } from './modals/GameSelectorModal';
import { OngoingOrderWarningModal } from './modals/OngoingOrderWarningModal';
import { EpalFilterModal } from './modals/EpalFilterModal';
import { RankSelectorModal } from './modals/RankSelectorModal';
import { ServerSelectorModal } from './modals/ServerSelectorModal';
import { PlatformSelectorModal } from './modals/PlatformSelectorModal';
import { RechargeLoadingOverlay } from './modals/RechargeLoadingOverlay';
import { BlockConfirmModal } from './modals/BlockConfirmModal';
import { UnblockConfirmModal } from './modals/UnblockConfirmModal';
import { ClearCacheModal } from './modals/ClearCacheModal';
import { LanguageConfirmModal } from './modals/LanguageConfirmModal';
import { DeletePlaylinkModal } from './modals/DeletePlaylinkModal';
import { SubmissionToast } from './modals/SubmissionToast';
import { LegendListPage } from './pages/LegendListPage';
import { RechargePage } from './pages/RechargePage';
import { ApplyPlayerCategoryPage } from './pages/ApplyPlayerCategoryPage';
import { LanguageSettingsPage } from './pages/LanguageSettingsPage';
import { RegionSettingsPage } from './pages/RegionSettingsPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';
import { NotificationSettingsPage } from './pages/NotificationSettingsPage';
import { BlacklistPage } from './pages/BlacklistPage';
import { NewEpalsListPage } from './pages/NewEpalsListPage';
import { WalletPage } from './pages/WalletPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { ManagePlaylinksPage } from './pages/ManagePlaylinksPage';
import { AddPlaylinkPage } from './pages/AddPlaylinkPage';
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

import { OriginalOrders } from './OriginalOrders';

import { OriginalAuthModal as AuthModal, OriginalPlayerCenter, OriginalWithdraw, OriginalExchange } from './SupportingPages';

import { OrderConfirmView } from '../views/OrderConfirmView';

import { CommunityComposer } from './CommunityComposer';

import { CommunityGamePicker } from './CommunityGamePicker';

import { ImView } from '../views/ImView';
import { ImDetailView } from '../views/ImDetailView';
import { CompanionLevelDashboard, TaskCenter, LevelBenefits, DecayExplainerModal, IncomeReview, CustomerReview, IcebreakerPoolView } from './SupportingPages';
import React from 'react';
import { Search, Home, MessageSquare, User, ArrowLeft, Users, Bell, CheckCheck, X, Globe } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { ReportModal } from './ReportModal';
import { AccountBindModal } from './AccountBindModal';

import { DatePickerModal } from './DatePickerModal';


import { LANGUAGES_DATA } from './languages';
import { NavButton, ProfileLoadState, SettingsSubPage } from './presentationPrimitives';
// Presentation extracted from supplied src/App.tsx. Original layout, not original business state.

// --- Components ---

type View = 'HOME' | 'COMMUNITY' | 'POST_DETAIL' | 'GAME_DETAIL' | 'PROFILE' | 'ORDER_CONFIRM' | 'LEGEND_LIST' | 'ALL_REVIEWS' | 'CATEGORY_SERVICES' | 'IM' | 'IM_DETAIL' | 'NOTIFICATIONS' | 'CONTACTS' | 'ME' | 'WALLET' | 'RECHARGE' | 'WITHDRAW' | 'EXCHANGE_DIAMONDS' | 'APPLY_PLAYER' | 'APPLY_PLAYER_CATEGORY' | 'APPLY_PLAYER_DETAILS' | 'APPLY_PLAYER_SERVICE_FORM' | 'SETTINGS' | 'PURCHASE_HISTORY' | 'PLAYER_ORDERS' | 'ORDER_DETAIL' | 'SETTINGS_EDIT_PROFILE' | 'SETTINGS_CHANGE_PASSWORD' | 'SETTINGS_LINKED_ACCOUNTS' | 'SETTINGS_LANGUAGE' | 'SETTINGS_REGION' | 'SETTINGS_PRIVACY' | 'SETTINGS_TERMS' | 'PLAYER_CENTER' | 'RANKING_CENTER' | 'PLAYER_SERVICES' | 'COMPANION_LEVEL_DASHBOARD' | 'TASK_CENTER' | 'LEVEL_BENEFITS' | 'INCOME_REVIEW' | 'CUSTOMER_REVIEW' | 'SETTINGS_NOTIFICATIONS' | 'SETTINGS_BLACKLIST' | 'FEEDBACK' | 'MANAGE_PLAYLINKS' | 'ADD_PLAYLINK' | 'NEW_USERS' | 'NEW_EPALS_LIST';

export default function OriginalPresentation() {
  const localizeStatic = useSourceCopy();
  const model = usePresentationModel();
  const {
    backLabel,
    pageDirection,
    toastMessage,
    currentView,
    selectedGame,
    setSelectedGame,
    selectedEPal,
    selectedPost,
    showGiftPanel,
    setShowGiftPanel,
    selectedPlaylinkId,
    showPlaylinkModal,
    viewHistory,
    setShowFullSearch,
    publishCommunityPost,
    navigateTo,
    handleBack,
    GAMES,
    selectedLanguage,
    playerRanking,
    handleSendCode,
    handleVerifyBind,
    handleUnbind,
    handleReportSubmit,
    personal,
    profileUnavailable,
    homePullStart,
    refreshHome,
    t,
    showDecayExplainer,
    setShowDecayExplainer,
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
    isReportModalOpen,
    setIsReportModalOpen,
    reportContext,
    datePickerTarget,
    setDatePickerTarget,
    showCreatePost,
    setShowCreatePost,
    showCommunityGames,
    setShowCommunityGames,
    community,
    handleDateChange,
    systemNotifications,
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
                  <button type="button" aria-label={localizeStatic("Notifications", "الإشعارات")} onClick={() => navigateTo('NOTIFICATIONS')} className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400">
                    <Bell aria-hidden="true" className="size-5" />
                    {systemNotifications.some(item => !item.read) && (
                      <span className="absolute top-2.5 end-2.5 size-2 rounded-full bg-red-500 ring-2 ring-[#0f071a]" />
                    )}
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
      <FullSearchModal />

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

          {currentView === 'LEGEND_LIST' && <LegendListPage />}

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

          {currentView === 'RECHARGE' && <RechargePage />}

          {currentView === 'APPLY_PLAYER' && <ApplyPlayerPage />}

          {/* Selection Modal for Player Application */}
          <ApplySelectionModal />

          {currentView === 'APPLY_PLAYER_CATEGORY' && <ApplyPlayerCategoryPage />}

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

          {currentView === 'SETTINGS_LANGUAGE' && <LanguageSettingsPage />}
          {currentView === 'SETTINGS_REGION' && <RegionSettingsPage />}

          {currentView === 'SETTINGS_PRIVACY' && <PrivacyPage />}

          {currentView === 'SETTINGS_TERMS' && <TermsPage />}

          {currentView === 'SETTINGS_NOTIFICATIONS' && <NotificationSettingsPage />}

          {currentView === 'SETTINGS_BLACKLIST' && <BlacklistPage />}

          {currentView === 'NEW_USERS' && (
            <motion.div
              key="new_users-view"
            >
              <IcebreakerPoolView onBack={handleBack} />
            </motion.div>
          )}

          {currentView === 'NEW_EPALS_LIST' && <NewEpalsListPage />}

          {currentView === 'WALLET' && <WalletPage />}

          {currentView === 'FEEDBACK' && <FeedbackPage />}

          {currentView === 'MANAGE_PLAYLINKS' && <ManagePlaylinksPage />}

          {currentView === 'ADD_PLAYLINK' && <AddPlaylinkPage />}

          {currentView === 'NOTIFICATIONS' && <NotificationsPage />}

          {/* Mark All as Read Confirmation Modal */}
          <MarkAllReadModal />

          {currentView === 'ORDER_CONFIRM' && <OrderConfirmView />}
      </AppPageTransition>

        {/* Unfollow Confirmation Modal */}
        <UnfollowModal />

        {/* Playlink Gallery Modal */}
        <AnimatePresence>
          {currentView === 'PROFILE' && showPlaylinkModal && selectedEPal && !profileUnavailable && selectedPlaylinkId && <PlaylinkModal />}
        </AnimatePresence>

        {/* Review Filter Modal */}
        <ReviewFilterModal />

        {/* Gift Panel */}
        <AnimatePresence>
          {showGiftPanel && <motion.div key="gift-unavailable" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-md flex items-end"><div className="w-full p-8 rounded-t-[32px] bg-[#1a0b2e] border-t border-white/10 space-y-4"><button aria-label={localizeStatic("Close gifts")} onClick={()=>setShowGiftPanel(false)}><X/></button><h2 className="text-xl font-bold">{localizeStatic('Gifts', 'الهدايا')}</h2><p className="text-gray-400">{localizeStatic('Gifting is not available yet.', 'إرسال الهدايا غير متاح بعد.')}</p></div></motion.div>}
        </AnimatePresence>

        {/* Game Selector Modal */}
        <GameSelectorModal />
        {/* Ongoing Order Warning Modal */}
        <OngoingOrderWarningModal />

        {/* Order Detail Modal */}
        <AnimatePresence>

        </AnimatePresence>

        {/* Review Modal */}
        <AnimatePresence>

        </AnimatePresence>
      </main>

        {/* EPal Filter Modal */}
        <EpalFilterModal />

        {/* Rank Selector Modal */}
        <RankSelectorModal />

        {/* Server Selector Modal */}
        <ServerSelectorModal />

        {/* Platform Selector Modal */}
        <PlatformSelectorModal />

        {/* Recharge Loading Overlay */}
        <RechargeLoadingOverlay />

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
      <BlockConfirmModal />

      {/* Dedicated Unblock Confirmation Modal (from Blacklist page) */}
      <UnblockConfirmModal />

      {/* Clear Cache Confirmation Modal */}
      <ClearCacheModal />

      {/* Report Modal */}
      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        targetName={selectedEPal?.name || selectedPost?.userName || ''}
        context={reportContext}
        onSubmit={handleReportSubmit}
      />

      {/* Language Confirmation Modal */}
      <LanguageConfirmModal />

      <DeletePlaylinkModal />

      <DatePickerModal
        isOpen={!!datePickerTarget}
        onClose={() => setDatePickerTarget(null)}
        value={datePickerTarget?.value || ''}
        onChange={handleDateChange}
        title={datePickerTarget?.title || 'Select Date'}
        language={selectedLanguage}
      />

      {/* Global Toast Notification */}
      <SubmissionToast />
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

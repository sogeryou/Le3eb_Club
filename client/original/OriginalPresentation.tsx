import { useNotificationPreferences } from '../stores/notificationPreferences';
import { inboxNotificationMuted } from '@shared/notificationPreferences';
import { useSourceCopy } from '../i18n/sourceCopy';
import { FullSearchModal } from './modals/FullSearchModal';
import { MarkAllReadModal } from './modals/MarkAllReadModal';
import { UnfollowModal } from './modals/UnfollowModal';
import { ReviewFilterModal } from './modals/ReviewFilterModal';
import { GameSelectorModal } from './modals/GameSelectorModal';
import { OngoingOrderWarningModal } from './modals/OngoingOrderWarningModal';
import { EpalFilterModal } from './modals/EpalFilterModal';
import { RechargeLoadingOverlay } from './modals/RechargeLoadingOverlay';
import { BlockConfirmModal } from './modals/BlockConfirmModal';
import { UnblockConfirmModal } from './modals/UnblockConfirmModal';
import { ClearCacheModal } from './modals/ClearCacheModal';
import { LanguageConfirmModal } from './modals/LanguageConfirmModal';
import { DeletePlaylinkModal } from './modals/DeletePlaylinkModal';
import { SubmissionToast } from './modals/SubmissionToast';
import { AppToast } from '../components/ui/Toast';
import { LegendListPage } from './pages/LegendListPage';
import { LanguageSettingsPage } from './pages/LanguageSettingsPage';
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
import { PlayerServicesPage } from './pages/PlayerServicesPage';
import { PlayerGameApplyPage } from './pages/PlayerGameApplyPage';
import { PlayerServiceEditPage } from './pages/PlayerServiceEditPage';
import { MePage } from './pages/MePage';
import { AllReviewsPage } from './pages/AllReviewsPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { CategoryServicesPage } from './pages/CategoryServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { CommunityPage } from './pages/CommunityPage';
import { PlaylinkModal } from './pages/PlaylinkModal';
import { HomeFeedPage } from './pages/HomeFeedPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { LoginMethodsPage } from './pages/LoginMethodsPage';
import { ContactsPage } from './pages/ContactsPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { CommunityFavoritesPage } from './pages/CommunityFavoritesPage';
import { PostDetailPage } from './pages/PostDetailPage';
import { AgencyCenterPage } from './agency/AgencyCenterPage';
import { AgencyCreatePage } from './agency/AgencyCreatePage';
import { AgencyJoinPage } from './agency/AgencyJoinPage';
import { AgencyLeavePage } from './agency/AgencyLeavePage';
import { AgencyMyApplicationsPage, AgencyMyInvitationsPage } from './agency/AgencyMyPages';
import { AgencyApplicationsPage, AgencyEditPage, AgencyInvitationsPage, AgencyMembersPage } from './agency/AgencyOwnerPages';
import { usePresentationModel, PresentationContext } from './presentationModel';

import { PersonalProfileEditor } from './PersonalProfileEditor';

import { AppPageTransition } from '../components/AppPageTransition';
import { BrandLogo } from '../components/BrandLogo';

import { SectionTitleBar } from '../components/SectionNavigation';
import { SourceLabel } from './SourceLabel';

import { OriginalOrders } from './OriginalOrders';

import { OriginalAuthModal as AuthModal, OriginalPlayerCenter, OriginalWithdraw, OriginalExchange } from './SupportingPages';

import { OrderConfirmView } from '../views/OrderConfirmView';

import { CommunityComposer } from './CommunityComposer';

import { CommunityGamePicker } from './CommunityGamePicker';

import { ImView } from '../views/ImView';
import { ImDetailView } from '../views/ImDetailView';
import { NewUsersPage } from './pages/NewUsersPage';
import { CompanionLevelDashboard, TaskCenter, LevelBenefits, DecayExplainerModal, IncomeReview, CustomerReview } from './SupportingPages';
import React from 'react';
import { Search, ArrowLeft, Users, Bell } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { ReportModal } from './ReportModal';
import { AccountBindModal } from './AccountBindModal';

import { DatePickerModal } from './DatePickerModal';


import { LANGUAGES_DATA } from './languages';
import { NavButton, ProfileLoadState, SettingsSubPage } from './presentationPrimitives';
// Presentation extracted from supplied src/App.tsx. Original layout, not original business state.

// --- Components ---

type View = 'HOME' | 'COMMUNITY' | 'POST_DETAIL' | 'GAME_DETAIL' | 'PROFILE' | 'ORDER_CONFIRM' | 'LEGEND_LIST' | 'ALL_REVIEWS' | 'CATEGORY_SERVICES' | 'IM' | 'IM_DETAIL' | 'NOTIFICATIONS' | 'CONTACTS' | 'ME' | 'WALLET' | 'WITHDRAW' | 'EXCHANGE_DIAMONDS' | 'APPLY_PLAYER' | 'SETTINGS' | 'PURCHASE_HISTORY' | 'PLAYER_ORDERS' | 'ORDER_DETAIL' | 'SETTINGS_EDIT_PROFILE' | 'SETTINGS_CHANGE_PASSWORD' | 'SETTINGS_LOGIN_METHODS' | 'SETTINGS_LANGUAGE' | 'SETTINGS_PRIVACY' | 'SETTINGS_TERMS' | 'PLAYER_CENTER' | 'RANKING_CENTER' | 'PLAYER_SERVICES' | 'PLAYER_GAME_APPLY' | 'PLAYER_SERVICE_EDIT' | 'COMPANION_LEVEL_DASHBOARD' | 'TASK_CENTER' | 'LEVEL_BENEFITS' | 'INCOME_REVIEW' | 'CUSTOMER_REVIEW' | 'SETTINGS_NOTIFICATIONS' | 'SETTINGS_BLACKLIST' | 'FEEDBACK' | 'MANAGE_PLAYLINKS' | 'ADD_PLAYLINK' | 'NEW_USERS' | 'NEW_EPALS_LIST' | 'COMMUNITY_FAVORITES';

export default function OriginalPresentation() {
  const localizeStatic = useSourceCopy();
  const model = usePresentationModel();
  const {
    backLabel,
    pageDirection,
    toastMessage,
    currentView: requestedView,
    selectedGame,
    setSelectedGame,
    selectedEPal,
    selectedPost,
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
    authToken,
  } = model;
  const currentView = requestedView.startsWith('AGENCY_') &&
    ((!model.authUser?.agencyAccess && model.authUser?.role !== 'PLAYER') ||
      (requestedView === 'AGENCY_CREATE' && model.authUser?.agencyAccess !== 'LEGACY')) ? 'ME' : requestedView;
  const notificationPreferences = useNotificationPreferences(authToken);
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
      className="min-h-screen bg-canvas font-app text-start text-ink selection:bg-brand-soft ltr:text-[15px] ltr:leading-[1.4]"
    >
      <AuthModal />
      {toastMessage && <AppToast message={toastMessage} />}
      {/* Header */}
      {['HOME', 'IM', 'ME'].includes(currentView) && (
        <header className={`sticky top-0 z-50 flex items-center justify-between backdrop-blur-md ${currentView === 'IM' ? 'bg-canvas/95 ps-4 pe-1.5 sm:px-6' : currentView === 'HOME' ? 'h-[60px] bg-canvas/80 px-4' : 'h-[52px] bg-canvas/80 px-4'}`}>
          {currentView === 'HOME' ? (
            <>
              <BrandLogo />
              <button
                onClick={() => setShowFullSearch(true)}
                className="inline-flex h-11 shrink-0 items-center"
              >
                <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-1 px-[15px] text-sm font-semibold text-ink-2">
                  <Search aria-hidden="true" className="size-[18px]" />
                  {t('search')}
                </span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1 w-full">
              {viewHistory.length > 1 && (
                <button aria-label={backLabel} onClick={handleBack} className="-ms-2.5 inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-surface-2 rounded-full">
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
              )}
              {currentView === 'IM' ? (
                <SectionTitleBar title={t('messages')}>
                  <button type="button" aria-label={t('search')} onClick={() => setShowFullSearch(true)} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
                    <Search aria-hidden="true" className="size-6" />
                  </button>
                  <button type="button" aria-label={localizeStatic("Contacts", "جهات الاتصال")} onClick={() => navigateTo('CONTACTS')} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
                    <Users aria-hidden="true" className="size-6" />
                  </button>
                  <button type="button" aria-label={localizeStatic("Notifications", "الإشعارات")} onClick={() => navigateTo('NOTIFICATIONS')} className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
                    <Bell aria-hidden="true" className="size-6" />
                    {systemNotifications.some(item => !item.read && !inboxNotificationMuted(notificationPreferences, item)) && (
                      <span className="absolute top-2.5 end-2.5 size-2 rounded-full bg-red-500 ring-2 ring-canvas" />
                    )}
                  </button>
                </SectionTitleBar>
              ) : (
                <h2 className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-tight">{t('me')}</h2>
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
              <button type="button" onClick={handleBack} aria-label={community.back} className="grid size-11 place-items-center rounded-xl hover:bg-surface-1">
                <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
              </button>
              <p role="status" className="py-12 text-center text-sm text-ink-2">{localizeStatic("This post is unavailable.", "هذا المنشور غير متاح.")}</p>
            </section>
          )}
          {currentView === 'POST_DETAIL' && selectedPost && <PostDetailPage />}

          {currentView === 'LEGEND_LIST' && <LegendListPage />}

          {currentView === 'GAME_DETAIL' && <GameDetailPage />}

          {currentView === 'PROFILE' && profileUnavailable && (
            <SettingsSubPage title={localizeStatic("Profile")} onBack={handleBack}><p role="status" className="px-4 py-8 text-ink-2">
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
          {currentView === 'COMMUNITY_FAVORITES' && <CommunityFavoritesPage />}

          {currentView === 'PLAYER_ORDERS' && <OriginalOrders key="player_orders" mode="player" />}

          {currentView === 'ORDER_DETAIL' && <OriginalOrders key="order_detail" mode="detail" />}


          {currentView === 'APPLY_PLAYER' && <ApplyPlayerPage />}

          {currentView === 'SETTINGS' && <SettingsPage />}

          {currentView === 'RANKING_CENTER' && <CompanionLevelDashboard onBack={handleBack} onNavigate={navigateTo} />}

          {currentView === 'PLAYER_CENTER' && <OriginalPlayerCenter />}

          {currentView === 'AGENCY_CENTER' && <AgencyCenterPage />}
          {currentView === 'AGENCY_CREATE' && <AgencyCreatePage />}
          {currentView === 'AGENCY_JOIN' && <AgencyJoinPage />}
          {currentView === 'AGENCY_MY_APPLICATIONS' && <AgencyMyApplicationsPage />}
          {currentView === 'AGENCY_MY_INVITATIONS' && <AgencyMyInvitationsPage />}
          {currentView === 'AGENCY_LEAVE' && <AgencyLeavePage />}
          {currentView === 'AGENCY_MEMBERS' && <AgencyMembersPage />}
          {currentView === 'AGENCY_APPLICATIONS' && <AgencyApplicationsPage />}
          {currentView === 'AGENCY_INVITATIONS' && <AgencyInvitationsPage />}
          {currentView === 'AGENCY_EDIT' && <AgencyEditPage />}

          {currentView === 'COMPANION_LEVEL_DASHBOARD' && (
            <CompanionLevelDashboard
              onBack={handleBack}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'TASK_CENTER' && (
            <TaskCenter
              onBack={handleBack}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'LEVEL_BENEFITS' && (
            <LevelBenefits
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
          {currentView === 'PLAYER_GAME_APPLY' && <PlayerGameApplyPage />}
          {currentView === 'PLAYER_SERVICE_EDIT' && <PlayerServiceEditPage />}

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

          {currentView === 'SETTINGS_LOGIN_METHODS' && <LoginMethodsPage />}

          {currentView === 'SETTINGS_LANGUAGE' && <LanguageSettingsPage />}

          {currentView === 'SETTINGS_PRIVACY' && <PrivacyPage />}

          {currentView === 'SETTINGS_TERMS' && <TermsPage />}

          {currentView === 'SETTINGS_NOTIFICATIONS' && <NotificationSettingsPage />}

          {currentView === 'SETTINGS_BLACKLIST' && <BlacklistPage />}

          {currentView === 'NEW_USERS' && (
            <motion.div
              key="new_users-view"
            >
              <NewUsersPage onBack={handleBack} />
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

        {/* Recharge Loading Overlay */}
        <RechargeLoadingOverlay />

      {/* Bottom Navigation */}
      {(currentView === 'HOME' || currentView === 'COMMUNITY' || currentView === 'IM' || currentView === 'ME') && (
        <nav className="fixed bottom-0 left-0 right-0 z-[100] pointer-events-none">
          <div className="grid grid-cols-4 items-center border-t border-line bg-canvas pointer-events-auto">
            <NavButton icon="home" active={currentView === 'HOME'} onClick={refreshHome} label={t('home')} />
            <NavButton icon="globe" active={currentView === 'COMMUNITY'} onClick={() => navigateTo('COMMUNITY')} label={t('community')} />
            <NavButton icon="chat" active={currentView === 'IM'} onClick={() => navigateTo('IM')} label={t('messages')} />
            <NavButton icon="user" active={currentView === 'ME'} onClick={() => navigateTo('ME')} label={t('me')} />
          </div>
        </nav>
      )}
      <AnimatePresence>
        {showDecayExplainer && (
          <DecayExplainerModal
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


import type { Locale } from '../i18n/locale';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { createContext, useCallback, useContext } from 'react';
import type { SystemNotification } from '@shared/tickets';
import { businessApi } from '../services/businessApi';
import { useBackLabel } from './backLabel';

import { usePersonalProfile } from './usePersonalProfile';
import { relationshipCopy } from '../lib/relationshipCopy';





import { useOriginalBridge, type PlayerServiceDraft } from './useOriginalBridge';

import { useApp } from '../app/AppContext';




import { useCommunityCopy } from './communityCopy';

import { useExposureBatch } from '../hooks/useExposure';
import { orderHomeCompanions } from '../app/companionDiscovery';


import { useState, useRef, useEffect } from 'react';


import { ReportContext } from './ReportModal';




import { LANGUAGES_DATA } from './languages';


/**
 * State and handlers shared by every page of the original presentation. One
 * instance lives in OriginalPresentation and reaches pages through context, so
 * pages never create a second copy of the bridge's local state.
 */
export function usePresentationModel() {
  const { locale } = useApp();
  const localizeStatic = useSourceCopy();
  const backLabel = useBackLabel();
 const { pageDirection, authUser, authToken, isAuthenticated, openAuthModal, handleLogout, myCompanion, toastMessage, currentView, wallet, transactions, rechargePackages, isRecharging, isRecording, setIsRecording, recordingTime, setRecordingTime, cacheSize, setCacheSize, handleRecharge, selectedCategory, setSelectedCategory, searchQuery, selectedGame, setSelectedGame, selectedServiceCategory, setSelectedServiceCategory, applicationDetails, setApplicationDetails, selectedEPal, selectedPost, showGiftPanel, setShowGiftPanel, selectedGiftId, setSelectedGiftId, giftQuantity, setGiftQuantity, showQuantitySelector, setShowQuantitySelector, userDiamonds, withdrawAmount, setWithdrawAmount, userRole, playerApplicationStatus, setPlayerApplicationStatus, playerApplicationStep, setPlayerApplicationStep, playerApplicationData, setPlayerApplicationData, applyGameSearchQuery, setApplyGameSearchQuery, showApplySelectionModal, setShowApplySelectionModal, showGameSelectorModal, setShowGameSelectorModal, favorites, playingEPalId, activeServiceId, setActiveServiceId, selectedVariant, setSelectedVariant, orderQuantity, setOrderQuantity, availableCoupons, selectedCoupon, setSelectedCoupon, showCouponModal, setShowCouponModal, showServiceTypeModal, setShowServiceTypeModal, profileTab, setProfileTab, selectedPlaylinkId, setSelectedPlaylinkId, showPlaylinkModal, setShowPlaylinkModal, showUnfollowModal, setShowUnfollowModal, epalToUnfollow, showServiceDetails, setShowServiceDetails, reviewSortOrder, setReviewSortOrder, selectedReviewTag, setSelectedReviewTag, selectedRatingFilter, setSelectedRatingFilter, showReviewFilterModal, setShowReviewFilterModal, imTab, setImTab, imSearchQuery, selectedApplyGameCategory, setSelectedApplyGameCategory, epalSortBy, setEpalSortBy, epalFilters, setEpalFilters, showEpalFilterModal, setShowEpalFilterModal, showRankSelectorModal, setShowRankSelectorModal, showServerSelectorModal, setShowServerSelectorModal, showPlatformSelectorModal, setShowPlatformSelectorModal, chatSessions, imOrders, setImOrders, showOngoingOrderWarning, setShowOngoingOrderWarning, currentMessages, setCurrentMessages, messageInput, setMessageInput, selectedOrder, setSelectedOrder, showOrderDetailModal, setShowOrderDetailModal, showImServiceCards, setShowImServiceCards, showReviewModal, setShowReviewModal, reviewRating, setReviewRating, reviewTags, setReviewTags, reviewFeedback, setReviewFeedback, orderTab, setOrderTab, userStatus, setUserStatus, showStatusModal, setShowStatusModal, viewHistory, contactsTab, setContactsTab, communityTab, setCommunityTab, showFullSearch, setShowFullSearch, fullSearchQuery, setFullSearchQuery, fullSearchResults, setFullSearchResults, copied, followedEPals, followersOfMe, mutualFollowers, filteredPosts, communityStatus, postStatus, setCommunityRefresh, setPostRefresh, publishCommunityPost, likeCommunityPost, likeCommunityComment, commentOnCommunityPost, submitModerationAppeal, toggleFollow, confirmUnfollow, copyToClipboard, legendEPals, navigateTo, handleBack, toggleFavorite, handlePlayToggle, groupedGames, EPALS, GAMES, POSTS, selectedLanguage, userProfile, playerServices, setPlayerServices, notifications, setNotifications, playerRanking, getLevelBenefits, handleExchangeDiamonds, handleWithdrawDiamonds, handleStartBind, handleSendCode, handleVerifyBind, handleUnbind, handleUpdatePassword, handleBlockUser, handleReportSubmit, processWeeklyUpdate, isInteractionBlocked, unavailable, blockedUsers, blockedAccounts, relationshipStatus, retryRelationships, newEPals, submitApplication, relationProfile, openCommunityProfile, profilesForContacts, changeRelationship, pendingRelations, profilePosts, profileReadState, retryProfileRead, communityCommentFocus } = useOriginalBridge();
 const personal = usePersonalProfile();
 const myPlaylinks = personal.profile?.playlinks ?? [];
 const ownProfile = Boolean(authUser && selectedEPal?.userId === authUser.id);
 const profileUnavailable = profileReadState === 'unavailable' || Boolean(selectedEPal && blockedUsers.has(selectedEPal.id));
 const openMyProfile = () => { if (authUser) void openCommunityProfile(authUser.id); };
 const { locale: appLocale, setLocale } = useI18n();
 const relationshipLabels = relationshipCopy(appLocale);
 const notificationLabels = { ORDER: localizeStatic('Order', 'الطلبات'), SOCIAL: localizeStatic('Social', 'التفاعلات'), SYSTEM: localizeStatic('System', 'النظام') };

 const homeExposure = useExposureBatch(authToken, authUser?.id);
 const [homeOrderSeed, setHomeOrderSeed] = useState(() => Math.floor(Math.random() * 0x1_0000_0000));
 const homePullStart = useRef<{ x: number; y: number; id: number } | null>(null);
 const refreshHome = () => {
   setHomeOrderSeed(() => Math.floor(Math.random() * 0x1_0000_0000));
   navigateTo('HOME');
 };
 useEffect(() => {
   if (currentView !== 'HOME') return;
   const rootStyle = document.documentElement.style;
   const previous = rootStyle.overscrollBehaviorY;
   rootStyle.overscrollBehaviorY = 'none';
   return () => {
     rootStyle.overscrollBehaviorY = previous;
     homePullStart.current = null;
   };
 }, [currentView]);
 const bookableHomeCompanions = currentView === 'HOME' ? orderHomeCompanions(EPALS, homeOrderSeed, myCompanion?.id) : [];
 const t = (key: keyof typeof LANGUAGES_DATA['English']) => localizeStatic(LANGUAGES_DATA.English[key], LANGUAGES_DATA.Arabic[key]);
 const [pendingLanguage, setPendingLanguage] = useState<Locale | null>(null);
const [showLanguageConfirm, setShowLanguageConfirm] = useState(false);
const [serviceSort, setServiceSort] = useState<'NAME_ASC' | 'NAME_DESC' | 'ORDERS_ASC' | 'ORDERS_DESC'>('NAME_ASC');
const [showServiceSortMenu, setShowServiceSortMenu] = useState(false);
const [serviceToToggle, setServiceToToggle] = useState<any>(null);
const [serviceToDelete, setServiceToDelete] = useState<any>(null);
const [playingServiceId, setPlayingServiceId] = useState<string | null>(null);
const [notificationSettings, setNotificationSettings] = useState({
    message: true,
    order: true,
    system: true,
    post: true
  });
const [showDecayExplainer, setShowDecayExplainer] = useState(false);
const [isEditingService, setIsEditingService] = useState(false);
const [editingPlaylinkId, setEditingPlaylinkId] = useState<string | null>(null);
const [playlinkToDelete, setPlaylinkToDelete] = useState<string | null>(null);
const [bindType, setBindType] = useState<'EMAIL' | 'PHONE' | null>(null);
const [bindValue, setBindValue] = useState('');
const [verificationCode, setVerificationCode] = useState('');
const [verificationStep, setVerificationStep] = useState<'VIEW' | 'INPUT' | 'VERIFY' | null>(null);
const [selectedCountryCode, setSelectedCountryCode] = useState('+1');
const [resendCooldown, setResendCooldown] = useState(0);
const [showBindModal, setShowBindModal] = useState(false);
const [passwordForm, setPasswordForm] = useState({
    current: '',
    new: '',
    confirm: ''
  });
const [showServiceForm, setShowServiceForm] = useState(false);
const [editingServiceIndex, setEditingServiceIndex] = useState<number | null>(null);
const [serviceForm, setServiceForm] = useState<Omit<PlayerServiceDraft, 'id'> & { id?: string }>({
    serviceName: '',
    price: 0,
    unit: 'hour',
    promotion: {
      type: 'NONE' as 'NONE' | 'FIRST_ORDER_DISCOUNT' | 'DISCOUNT' | 'BUY_X_GET_Y',
      value: 0,
      buyX: 0,
      getY: 0,
      limitType: 'NONE' as 'NONE' | 'TIME' | 'QUANTITY',
      startDate: '',
      endDate: '',
      limitValue: 0
    }
  });
const [showImOrderCard, setShowImOrderCard] = useState(false);
const [imDetailOrderTab, setImDetailOrderTab] = useState<'EPAL' | 'CUSTOMER'>('EPAL');
const [imOrderTab, setImOrderTab] = useState<'EPAL' | 'CUSTOMER'>('EPAL');
const [showImReportMenu, setShowImReportMenu] = useState(false);
const [orderSearchQuery, setOrderSearchQuery] = useState('');
const [orderStartDate, setOrderStartDate] = useState('');
const [orderEndDate, setOrderEndDate] = useState('');
const [walletStartDate, setWalletStartDate] = useState('');
const [walletEndDate, setWalletEndDate] = useState('');
const [showOrderDatePicker, setShowOrderDatePicker] = useState(false);
const [isOrderSearchExpanded, setIsOrderSearchExpanded] = useState(false);
const [exchangeAmount, setExchangeAmount] = useState<number | ''>('');
const [showRankingRules, setShowRankingRules] = useState(false);
const [rankingTab, setRankingTab] = useState<'ACTIVITY' | 'SERVICE'>('ACTIVITY');
const [isReportModalOpen, setIsReportModalOpen] = useState(false);
const [reportContext, setReportContext] = useState<ReportContext>('USER');
const [isBlockConfirmOpen, setIsBlockConfirmOpen] = useState(false);
const [isUnblockConfirmOpen, setIsUnblockConfirmOpen] = useState(false);
const [isClearCacheConfirmOpen, setIsClearCacheConfirmOpen] = useState(false);
const [userToUnblock, setUserToUnblock] = useState<string | null>(null);
const [isProfileMoreOpen, setIsProfileMoreOpen] = useState(false);
const [showSubmissionToast, setShowSubmissionToast] = useState<{ show: boolean; message: string; subtext?: string }>({ show: false, message: '' });
const [showPlaylinkSelection, setShowPlaylinkSelection] = useState(false);
 const [notificationTab, setNotificationTab] = useState<'ORDER' | 'SOCIAL' | 'SYSTEM'>('SOCIAL');
 const [isMarkReadConfirmOpen, setIsMarkReadConfirmOpen] = useState(false);
 const [systemNotifications, setSystemNotifications] = useState<SystemNotification[]>([]);
 const [systemNotificationsLoading, setSystemNotificationsLoading] = useState(false);
 const [systemNotificationsFailed, setSystemNotificationsFailed] = useState(false);
 const [systemNotificationsRevision, setSystemNotificationsRevision] = useState(0);
 const reloadSystemNotifications = useCallback(() => {
   setSystemNotificationsRevision(value => value + 1);
 }, []);
 useEffect(() => {
   if (!authToken) {
     setSystemNotifications([]);
     setSystemNotificationsLoading(false);
     setSystemNotificationsFailed(false);
     return;
   }
   let active = true;
   setSystemNotificationsLoading(true);
   setSystemNotificationsFailed(false);
   void businessApi.listSystemNotifications(authToken)
     .then(rows => {
       if (active) setSystemNotifications(rows);
     })
     .catch(() => {
       if (active) setSystemNotificationsFailed(true);
     })
     .finally(() => {
       if (active) setSystemNotificationsLoading(false);
     });
   return () => { active = false; };
 }, [authToken, currentView, systemNotificationsRevision]);
 const markSystemNotificationsRead = useCallback(async (id?: string) => {
   if (!authToken) return;
   await businessApi.markSystemNotificationsRead(authToken, id);
   setSystemNotifications(rows => rows.map(row => (!id || row.id === id) ? { ...row, read: true } : row));
 }, [authToken]);
const [feedbackTime, setFeedbackTime] = useState('');
const [datePickerTarget, setDatePickerTarget] = useState<{
    id: string;
    value: string;
    title: string;
  } | null>(null);
const [showBirthdayPicker, setShowBirthdayPicker] = useState(false);
const [showCreatePost, setShowCreatePost] = useState(false);
const [showCommunityGames, setShowCommunityGames] = useState(false);
const { restoreCommunityFeedScroll, feedbackRouteTarget } = useApp();
const community = useCommunityCopy(selectedLanguage);
const onOpenDatePicker = (id: string, value: string, title: string) => {
    let defaultValue = value;
    if (!defaultValue) {
      defaultValue = new Date().toISOString().split('T')[0];
    }
    setDatePickerTarget({ id, value: defaultValue, title });
  };
const handleDateChange = (newDate: string) => {
    if (!datePickerTarget) return;

    // Common check: Prevent future dates across all pickers (except if we ever allow future)
    const isFuture = new Date(newDate) > new Date();
    const validatedDate = isFuture ? new Date().toISOString().split('T')[0] : newDate;

    setDatePickerTarget(prev => prev ? { ...prev, value: validatedDate } : null);

    switch (datePickerTarget.id) {
      case 'WALLET_START':
        setWalletStartDate(validatedDate);
        if (new Date(validatedDate) > new Date(walletEndDate)) {
          setWalletEndDate(validatedDate);
        }
        break;
      case 'WALLET_END':
        setWalletEndDate(validatedDate);
        if (new Date(validatedDate) < new Date(walletStartDate)) {
          setWalletStartDate(validatedDate);
        }
        break;
      case 'ORDER_START':
        setOrderStartDate(validatedDate);
        if (new Date(validatedDate) > new Date(orderEndDate)) {
          setOrderEndDate(validatedDate);
        }
        break;
      case 'ORDER_END':
        setOrderEndDate(validatedDate);
        if (new Date(validatedDate) < new Date(orderStartDate)) {
          setOrderStartDate(validatedDate);
        }
        break;
      case 'PROMO_START':
        setServiceForm(prev => ({
          ...prev,
          promotion: {
            ...prev.promotion,
            startDate: validatedDate,
            endDate: new Date(validatedDate) > new Date(prev.promotion.endDate || '') ? validatedDate : prev.promotion.endDate
          }
        }));
        break;
      case 'FEEDBACK_TIME':
        setFeedbackTime(validatedDate);
        break;
      case 'PROMO_END':
        setServiceForm(prev => ({
          ...prev,
          promotion: {
            ...prev.promotion,
            endDate: validatedDate,
            startDate: new Date(validatedDate) < new Date(prev.promotion.startDate || '') ? validatedDate : prev.promotion.startDate
          }
        }));
        break;
    }
  };
  return {
    backLabel,
    pageDirection,
    authUser,
    authToken,
    isAuthenticated,
    openAuthModal,
    handleLogout,
    myCompanion,
    toastMessage,
    currentView,
    wallet,
    transactions,
    rechargePackages,
    isRecharging,
    isRecording,
    setIsRecording,
    recordingTime,
    setRecordingTime,
    cacheSize,
    setCacheSize,
    handleRecharge,
    selectedCategory,
    setSelectedCategory,
    searchQuery,
    selectedGame,
    setSelectedGame,
    selectedServiceCategory,
    setSelectedServiceCategory,
    applicationDetails,
    setApplicationDetails,
    selectedEPal,
    selectedPost,
    showGiftPanel,
    setShowGiftPanel,
    selectedGiftId,
    setSelectedGiftId,
    giftQuantity,
    setGiftQuantity,
    showQuantitySelector,
    setShowQuantitySelector,
    userDiamonds,
    withdrawAmount,
    setWithdrawAmount,
    userRole,
    playerApplicationStatus,
    setPlayerApplicationStatus,
    playerApplicationStep,
    setPlayerApplicationStep,
    playerApplicationData,
    setPlayerApplicationData,
    applyGameSearchQuery,
    setApplyGameSearchQuery,
    showApplySelectionModal,
    setShowApplySelectionModal,
    showGameSelectorModal,
    setShowGameSelectorModal,
    favorites,
    playingEPalId,
    activeServiceId,
    setActiveServiceId,
    selectedVariant,
    setSelectedVariant,
    orderQuantity,
    setOrderQuantity,
    availableCoupons,
    selectedCoupon,
    setSelectedCoupon,
    showCouponModal,
    setShowCouponModal,
    showServiceTypeModal,
    setShowServiceTypeModal,
    profileTab,
    setProfileTab,
    selectedPlaylinkId,
    setSelectedPlaylinkId,
    showPlaylinkModal,
    setShowPlaylinkModal,
    showUnfollowModal,
    setShowUnfollowModal,
    epalToUnfollow,
    showServiceDetails,
    setShowServiceDetails,
    reviewSortOrder,
    setReviewSortOrder,
    selectedReviewTag,
    setSelectedReviewTag,
    selectedRatingFilter,
    setSelectedRatingFilter,
    showReviewFilterModal,
    setShowReviewFilterModal,
    imTab,
    setImTab,
    imSearchQuery,
    selectedApplyGameCategory,
    setSelectedApplyGameCategory,
    epalSortBy,
    setEpalSortBy,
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
    imOrders,
    setImOrders,
    showOngoingOrderWarning,
    setShowOngoingOrderWarning,
    currentMessages,
    setCurrentMessages,
    messageInput,
    setMessageInput,
    selectedOrder,
    setSelectedOrder,
    showOrderDetailModal,
    setShowOrderDetailModal,
    showImServiceCards,
    setShowImServiceCards,
    showReviewModal,
    setShowReviewModal,
    reviewRating,
    setReviewRating,
    reviewTags,
    setReviewTags,
    reviewFeedback,
    setReviewFeedback,
    orderTab,
    setOrderTab,
    userStatus,
    setUserStatus,
    showStatusModal,
    setShowStatusModal,
    viewHistory,
    contactsTab,
    setContactsTab,
    communityTab,
    setCommunityTab,
    showFullSearch,
    setShowFullSearch,
    fullSearchQuery,
    setFullSearchQuery,
    fullSearchResults,
    setFullSearchResults,
    copied,
    followedEPals,
    followersOfMe,
    mutualFollowers,
    filteredPosts,
    communityStatus,
    postStatus,
    setCommunityRefresh,
    setPostRefresh,
    publishCommunityPost,
    likeCommunityPost,
    likeCommunityComment,
    commentOnCommunityPost,
    submitModerationAppeal,
    toggleFollow,
    confirmUnfollow,
    copyToClipboard,
    legendEPals,
    navigateTo,
    handleBack,
    toggleFavorite,
    handlePlayToggle,
    groupedGames,
    EPALS,
    GAMES,
    POSTS,
    selectedLanguage,
    appLocale,
    setLocale,
    userProfile,
    playerServices,
    setPlayerServices,
    notifications,
    setNotifications,
    playerRanking,
    getLevelBenefits,
    handleExchangeDiamonds,
    handleWithdrawDiamonds,
    handleStartBind,
    handleSendCode,
    handleVerifyBind,
    handleUnbind,
    handleUpdatePassword,
    handleBlockUser,
    handleReportSubmit,
    processWeeklyUpdate,
    isInteractionBlocked,
    unavailable,
    blockedUsers,
    blockedAccounts,
    relationshipStatus,
    retryRelationships,
    newEPals,
    submitApplication,
    relationProfile,
    openCommunityProfile,
    profilesForContacts,
    changeRelationship,
    pendingRelations,
    profilePosts,
    profileReadState,
    retryProfileRead,
    communityCommentFocus,
    personal,
    myPlaylinks,
    ownProfile,
    profileUnavailable,
    openMyProfile,
    relationshipLabels,
    notificationLabels,
    homeExposure,
    homeOrderSeed,
    setHomeOrderSeed,
    homePullStart,
    refreshHome,
    bookableHomeCompanions,
    t,
    pendingLanguage,
    setPendingLanguage,
    showLanguageConfirm,
    setShowLanguageConfirm,
    serviceSort,
    setServiceSort,
    showServiceSortMenu,
    setShowServiceSortMenu,
    serviceToToggle,
    setServiceToToggle,
    serviceToDelete,
    setServiceToDelete,
    playingServiceId,
    setPlayingServiceId,
    notificationSettings,
    setNotificationSettings,
    showDecayExplainer,
    setShowDecayExplainer,
    isEditingService,
    setIsEditingService,
    editingPlaylinkId,
    setEditingPlaylinkId,
    playlinkToDelete,
    setPlaylinkToDelete,
    bindType,
    setBindType,
    bindValue,
    setBindValue,
    verificationCode,
    setVerificationCode,
    verificationStep,
    setVerificationStep,
    selectedCountryCode,
    setSelectedCountryCode,
    resendCooldown,
    setResendCooldown,
    showBindModal,
    setShowBindModal,
    passwordForm,
    setPasswordForm,
    showServiceForm,
    setShowServiceForm,
    editingServiceIndex,
    setEditingServiceIndex,
    serviceForm,
    setServiceForm,
    showImOrderCard,
    setShowImOrderCard,
    imDetailOrderTab,
    setImDetailOrderTab,
    imOrderTab,
    setImOrderTab,
    showImReportMenu,
    setShowImReportMenu,
    orderSearchQuery,
    setOrderSearchQuery,
    orderStartDate,
    setOrderStartDate,
    orderEndDate,
    setOrderEndDate,
    walletStartDate,
    setWalletStartDate,
    walletEndDate,
    setWalletEndDate,
    showOrderDatePicker,
    setShowOrderDatePicker,
    isOrderSearchExpanded,
    setIsOrderSearchExpanded,
    exchangeAmount,
    setExchangeAmount,
    showRankingRules,
    setShowRankingRules,
    rankingTab,
    setRankingTab,
    isReportModalOpen,
    setIsReportModalOpen,
    reportContext,
    setReportContext,
    isBlockConfirmOpen,
    setIsBlockConfirmOpen,
    isUnblockConfirmOpen,
    setIsUnblockConfirmOpen,
    isClearCacheConfirmOpen,
    setIsClearCacheConfirmOpen,
    userToUnblock,
    setUserToUnblock,
    isProfileMoreOpen,
    setIsProfileMoreOpen,
    showSubmissionToast,
    setShowSubmissionToast,
    showPlaylinkSelection,
    setShowPlaylinkSelection,
    notificationTab,
    setNotificationTab,
    isMarkReadConfirmOpen,
    setIsMarkReadConfirmOpen,
    systemNotifications,
    systemNotificationsLoading,
    systemNotificationsFailed,
    reloadSystemNotifications,
    markSystemNotificationsRead,
    feedbackRouteTarget,
    feedbackTime,
    setFeedbackTime,
    datePickerTarget,
    setDatePickerTarget,
    showBirthdayPicker,
    setShowBirthdayPicker,
    showCreatePost,
    setShowCreatePost,
    showCommunityGames,
    setShowCommunityGames,
    restoreCommunityFeedScroll,
    community,
    onOpenDatePicker,
    handleDateChange,
    locale,
  };
}

export type PresentationModel = ReturnType<typeof usePresentationModel>;

export const PresentationContext = createContext<PresentationModel | null>(null);

/** The shared presentation model; only valid inside OriginalPresentation. */
export function usePresentation(): PresentationModel {
  const model = useContext(PresentationContext);
  if (!model) throw new Error('usePresentation must be used inside OriginalPresentation');
  return model;
}

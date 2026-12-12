import { IdLabel } from '../components/IdLabel';
import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { useSourceCopy } from '../i18n/sourceCopy';
import { localizeServiceUnit } from '../i18n/serviceUnit';
import { ApiResponseError } from '@shared/apiClient';
import { ResilientImage } from '../components/ResilientImage';
import React from 'react';
import { businessApi } from '../services/businessApi';
import { ChevronRight, ArrowLeft, CheckCircle2, Check, Plus, Minus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Coupon } from '@shared/types';

import { GlassCard } from '../components/ui/GlassCard';


import { CoinIcon } from '../components/ui/CoinIcon';








import { formatPurchasedDebtNotice, walletDisplayState } from '../components/RegionChangePanel';
import { useApp } from '../app/AppContext';
import { useActiveSessionGuard } from '../original/useActiveSessionGuard';

export function OrderConfirmView() {
  const localizeStatic = useSourceCopy();
const captureSession = useActiveSessionGuard();
const {
    deviceId, locale, setLocale, t, supportedLocales, getLocaleLabel,
    currentView, setCurrentView, wallet, setWallet, transactions, setTransactions,
    rechargePackages, setRechargePackages, isRecharging, setIsRecharging,
    isRecording, setIsRecording, recordingTime, setRecordingTime,
    pushNotificationsEnabled, setPushNotificationsEnabled, cacheSize, setCacheSize,
    isAuthenticated, setIsAuthenticated, isAuthenticatedRef, authToken, setAuthToken,
    showAuthModal, setShowAuthModal, authMode, setAuthMode, authEmail, setAuthEmail,
    authPassword, setAuthPassword, authUsername, setAuthUsername, authStatus, setAuthStatus, authUser,
    toastMessage, setToastMessage, companionRankings, setCompanionRankings,
    rankingsLoading, setRankingsLoading, rankingsError, setRankingsError,
    rankingSortBy, setRankingSortBy, showRankingModal, setShowRankingModal,
    expandedRankingId, setExpandedRankingId, pendingNavigationRef, authTokenRef,
    fetchWallet, fetchTransactions, fetchPackages, fetchCompanionRankings, sortedRankings,
    openAuthModal, notify, requireAuthAction, handleLogout, handleAuthSubmit, handleRecharge,
    selectedCategory, setSelectedCategory, searchQuery, setSearchQuery, selectedGame, setSelectedGame,
    selectedServiceCategory, setSelectedServiceCategory, applicationDetails, setApplicationDetails,
    selectedEPal, setSelectedEPal, selectedPost, setSelectedPost, showGiftPanel, setShowGiftPanel,
    selectedGiftId, setSelectedGiftId, giftQuantity, setGiftQuantity, showQuantitySelector, setShowQuantitySelector,
    userCoins, setUserCoins, userDiamonds, setUserDiamonds, withdrawAmount, setWithdrawAmount,
    withdrawAddress, setWithdrawAddress, withdrawSubmitting, setWithdrawSubmitting,
    userRole, setUserRole, isPlayerOnline, setIsPlayerOnline, playerApplicationStatus, setPlayerApplicationStatus,
    playerApplicationStep, setPlayerApplicationStep, playerApplicationData, setPlayerApplicationData,
    applyGameSearchQuery, setApplyGameSearchQuery, showApplySelectionModal, setShowApplySelectionModal,
    showGameSelectorModal, setShowGameSelectorModal, focusCommentInput, setFocusCommentInput, commentInputRef,
    handleWithdrawSubmit, moreEPals, setMoreEPals, loadingMore, setLoadingMore, favorites, setFavorites,
    playingEPalId, setPlayingEPalId, activeServiceId, setActiveServiceId, selectedVariant, setSelectedVariant,
    orderQuantity, setOrderQuantity, availableCoupons, setAvailableCoupons, selectedCoupon, setSelectedCoupon,
    showCouponModal, setShowCouponModal, showServiceTypeModal, setShowServiceTypeModal,
    profileTab, setProfileTab, selectedPlaylinkId, setSelectedPlaylinkId, showPlaylinkModal, setShowPlaylinkModal,
    showUnfollowModal, setShowUnfollowModal, epalToUnfollow, setEpalToUnfollow, showServiceDetails, setShowServiceDetails,
    reviewSortOrder, setReviewSortOrder, selectedReviewTag, setSelectedReviewTag, selectedRatingFilter, setSelectedRatingFilter,
    showReviewFilterModal, setShowReviewFilterModal, imTab, setImTab, imSearchQuery, setImSearchQuery,
    walletTab, setWalletTab, walletDate, setWalletDate, selectedApplyGameCategory, setSelectedApplyGameCategory,
    epalSortBy, setEpalSortBy, epalFilters, setEpalFilters, showEpalFilterModal, setShowEpalFilterModal,
    showRankSelectorModal, setShowRankSelectorModal, showServerSelectorModal, setShowServerSelectorModal,
    showPlatformSelectorModal, setShowPlatformSelectorModal, isImSearchExpanded, setIsImSearchExpanded,
    chatSessions, setChatSessions, imOrders, setImOrders, showOngoingOrderWarning, setShowOngoingOrderWarning,
    currentMessages, setCurrentMessages, messageInput, setMessageInput, selectedOrder, setSelectedOrder,
    showOrderDetailModal, setShowOrderDetailModal, showImServiceCards, setShowImServiceCards,
    showReviewModal, setShowReviewModal, reviewRating, setReviewRating, reviewTags, setReviewTags, reviewFeedback, setReviewFeedback,
    orderTab, setOrderTab, userStatus, setUserStatus, showStatusModal, setShowStatusModal, viewHistory, setViewHistory,
    contactsTab, setContactsTab, communityTab, setCommunityTab, showFullSearch, setShowFullSearch,
    fullSearchQuery, setFullSearchQuery, fullSearchResults, setFullSearchResults,
    copied, setCopied, followedEPals, followersOfMe, mutualFollowers,
    filteredPosts, toggleFollow, confirmUnfollow, copyToClipboard, observer, lastElementRef, legendEPals,
    navigateTo, handleBack, loadMore, toggleFavorite, handlePlayToggle, allSortedGames, favoritedGames, alphabet, groupedGames,
    EPALS, GAMES, POSTS,
  } = useApp();
  const submitting = React.useRef(false);
  const pendingOrder = React.useRef<{ token: string; signature: string; requestId: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [submitError, setSubmitError] = React.useState('');
  const [debtNoticeOverride, setDebtNoticeOverride] = React.useState('');
  const [createdOrderId, setCreatedOrderId] = React.useState('');
  const confirmation = React.useRef<HTMLDialogElement>(null);
  const confirmationTitle = React.useId();
  const confirmationDescription = React.useId();
  const ar = locale === 'ar';
  const displayWallet = walletDisplayState(wallet);
  const debtNotice = displayWallet.blocked ? formatPurchasedDebtNotice(locale, displayWallet.debt) : debtNoticeOverride;
  const isDebtBlocked = Boolean(debtNotice);
  const dialogAlert = debtNotice || submitError;
  const displayUnit = localizeServiceUnit(selectedVariant.unit, locale);
  const heldCoins = Math.floor(selectedVariant.price * orderQuantity);
  const matchesVariant = (variant: typeof selectedVariant) =>
    variant.name === selectedVariant.name && variant.price === selectedVariant.price && variant.unit === selectedVariant.unit;
  const listedVariants = (selectedEPal.services ?? []).flatMap(service =>
    (service.variants ?? []).map(variant => ({ serviceId: service.id, variant })));
  const currentChoice = listedVariants.find(choice => choice.serviceId === activeServiceId && matchesVariant(choice.variant))
    ?? (activeServiceId == null ? listedVariants.find(choice => matchesVariant(choice.variant)) : undefined)
    ?? { serviceId: activeServiceId, variant: selectedVariant };
  const serviceChoices = [currentChoice, ...listedVariants.filter(choice => choice !== currentChoice)];

  function openConfirmation() {
    if (!selectedEPal || !selectedVariant || submitting.current || selectedCoupon || createdOrderId) return;
    if (!authToken) { openAuthModal(t('auth.loginRequiredFeature')); return; }
    setSubmitError('');
    setDebtNoticeOverride('');
    confirmation.current?.showModal();
  }

  async function placeOrder() {
    if (!confirmation.current?.open || !authToken || !selectedEPal || !selectedVariant || submitting.current || selectedCoupon || createdOrderId || isDebtBlocked) return;
    submitting.current = true;
    setBusy(true);
    setSubmitError('');
    const stillCurrent = captureSession();
    try {
      const signature = JSON.stringify([selectedEPal.id, activeServiceId, selectedVariant.name, orderQuantity]);
      let attempt = pendingOrder.current;
      if (attempt?.token !== authToken || attempt.signature !== signature) {
        const orders = await businessApi.listOrders(authToken);
        if (!stillCurrent()) return;
        if (orders.some(order => order.userId === authUser?.id && order.companionId === selectedEPal.id &&
          ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION'].includes(order.status))) {
          confirmation.current?.close();
          setShowOngoingOrderWarning(true);
          return;
        }
        attempt = { token: authToken, signature, requestId: crypto.randomUUID() };
        pendingOrder.current = attempt;
      }
      const order = await businessApi.createOrder(authToken, selectedEPal.id, selectedVariant.name, orderQuantity, attempt.requestId, activeServiceId ?? undefined);
      if (!stillCurrent()) return;
      confirmation.current?.close();
      setCreatedOrderId(order.id);
      setSelectedOrder({ id: order.id, epalId: order.companionId, serviceName: order.serviceName, status: 'PENDING', price: order.totalPrice, timestamp: order.createdAt ?? 0 });
      void fetchWallet();
      void fetchTransactions();
      navigateTo('IM_DETAIL', { orderId: order.id });
    } catch (error) {
      if (!stillCurrent()) return;
      if (error instanceof ApiResponseError && error.message === 'WALLET_PURCHASED_DEBT_BLOCKED') {
        const debt = typeof error.details?.purchasedDebt === 'number' ? error.details.purchasedDebt : undefined;
        setDebtNoticeOverride(formatPurchasedDebtNotice(locale, debt));
        void fetchWallet();
        return;
      }
      const shortfall = error instanceof ApiResponseError && error.message === 'WALLET_INSUFFICIENT_BALANCE'
        ? error.details?.shortfallCoins : undefined;
      if (typeof shortfall === 'number') {
        setSubmitError(localizeStatic("You need {0} more coins to confirm this order.", "تحتاج إلى {0} عملة إضافية لتأكيد الطلب.", {0: shortfall}));
      } else if (error instanceof ApiResponseError && error.message === 'ORDER_RELATION_UNAVAILABLE') {
        setSubmitError(localizeStatic("This companion is unavailable for new orders.", "هذا الرفيق غير متاح للطلبات الجديدة."));
      } else {
        setSubmitError(localizeStatic("Could not create the order. Check your balance and companion availability before retrying.", "تعذر إنشاء الطلب. تحقق من الرصيد وتوفر الرفيق وحاول مجدداً."));
      }
    } finally {
      submitting.current = false;
      if (stillCurrent()) setBusy(false);
    }
  }

  return (
            <motion.div 
              key="order"
              className="min-h-screen pb-32 pt-6 px-6 space-y-6"
            >
              {/* Header */}
              <div className="flex items-center gap-4">
                <button aria-label={localizeStatic("Back", "رجوع")} onClick={handleBack} className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold">{t('order.confirmTitle')}</h1>
              </div>

              {/* Service Info */}
              <GlassCard className="p-4 flex gap-4">
                <div className="w-20 h-28 rounded-xl overflow-hidden shrink-0 border border-white/10">
                  <ResilientImage kind="avatar"
                    src={selectedEPal.services?.find(s => s.id === activeServiceId)?.posterUrl || selectedEPal.avatarUrl} 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="flex flex-col justify-center space-y-1">
                  <h2 className="text-lg font-bold">{selectedEPal.services?.find(s => s.id === activeServiceId)?.name || selectedEPal.game}</h2>
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-white leading-tight">{selectedEPal.name}</p>
                    <p className="text-sm font-bold text-white opacity-60 leading-tight">
                      <IdLabel value={selectedEPal.id.slice(0, 8)} />
                    </p>
                  </div>
                </div>
              </GlassCard>

              {/* Service Types */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1">{t('order.serviceType')}</h3>
                <button 
                  onClick={() => setShowServiceTypeModal(true)}
                  className="w-full flex justify-between items-center p-4 bg-white/5 rounded-2xl border border-white/10 hover:bg-white/10 active:scale-[0.98] transition-all text-start"
                >
                  <div className="space-y-0.5">
                    <span className="text-sm font-bold text-white block">{selectedVariant.name}</span>
                    <span className="text-[10px] text-purple-400 font-bold uppercase tracking-tight flex items-center gap-1">
                      {selectedVariant.price} <CoinIcon /> / {displayUnit}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-500 rtl:rotate-180" />
                </button>
              </div>

              {/* Quantity */}
              <div className="space-y-3">
                <div className="flex justify-between items-center px-1">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest">{t('order.quantity')}</h3>
                  <div className="flex items-center gap-2 text-purple-400 font-bold text-sm">
                    {(() => {
                      const unit = selectedVariant.unit.toLowerCase();
                      if (unit.includes('min')) {
                        const mins = parseInt(unit) || 0;
                        return t('order.totalMinutes', { n: mins * orderQuantity });
                      }
                      if (unit.includes('game')) {
                        return t('order.totalGames', { n: orderQuantity });
                      }
                      if (unit.includes('time')) {
                        return t('order.totalTimes', { n: orderQuantity });
                      }
                      return t('order.totalUnits', { n: orderQuantity, unit: displayUnit });
                    })()}
                  </div>
                </div>
                <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/10">
                  <span className="text-sm font-bold text-gray-300">{t('order.selectUnits')}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    <button 
                      aria-label={localizeStatic("Decrease quantity", "تقليل الكمية")}
                      onClick={() => setOrderQuantity(Math.max(1, orderQuantity - 1))}
                      className="size-11 shrink-0 rounded-full bg-white/5 border border-white/10 flex items-center justify-center active:scale-90 transition-all"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="text-lg font-bold w-4 text-center">{<LocalizedNumber value={orderQuantity} />}</span>
                    <button 
                      aria-label={localizeStatic("Increase quantity", "زيادة الكمية")}
                      onClick={() => setOrderQuantity(orderQuantity + 1)}
                      className="size-11 shrink-0 rounded-full bg-purple-600 flex items-center justify-center active:scale-90 transition-all"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Price Summary */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1">{t('order.priceSummary')}</h3>
                <GlassCard className="p-5 space-y-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">{t('order.subtotal')}</span>
                    <span className="font-bold flex items-center gap-1">
                      {selectedVariant.price * orderQuantity} <CoinIcon />
                    </span>
                  </div>
                  <button 
                    disabled={availableCoupons.length === 0}
                    onClick={() => setShowCouponModal(true)}
                    className={`w-full flex justify-between items-center text-sm transition-all ${
                      availableCoupons.length > 0 ? 'hover:opacity-70 active:scale-[0.98]' : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <span className="text-gray-400">{t('order.coupon')}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`font-bold flex items-center gap-1 ${selectedCoupon ? 'text-purple-400' : 'text-gray-500'}`}>
                        {selectedCoupon ? (
                          <>
                            -{selectedCoupon.type === 'FIXED' 
                              ? selectedCoupon.discount 
                              : Math.floor((selectedVariant.price * orderQuantity) * (selectedCoupon.discount / 100))} <CoinIcon />
                          </>
                        ) : (availableCoupons.length > 0 ? t('order.selectCoupon') : t('order.noCoupons'))}
                      </span>
                      {availableCoupons.length > 0 && <ChevronRight className="w-3.5 h-3.5 text-gray-500 rtl:rotate-180" />}
                    </div>
                  </button>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-400">{t('order.discount')}</span>
                    <span className="font-bold text-purple-400 flex items-center gap-1">
                      -{selectedCoupon ? (selectedCoupon.type === 'FIXED' ? selectedCoupon.discount : Math.floor((selectedVariant.price * orderQuantity) * (selectedCoupon.discount / 100))) : 0} <CoinIcon />
                    </span>
                  </div>
                  <div className="h-px bg-white/10" />
                  <div className="flex justify-between items-center">
                    <span className="font-bold">{t('order.finalPrice')}</span>
                    <span className="text-2xl font-bold text-purple-400 flex items-center gap-1.5">
                      {(() => {
                        const subtotal = selectedVariant.price * orderQuantity;
                        let discount = 0;
                        if (selectedCoupon) {
                          discount = selectedCoupon.type === 'FIXED' 
                            ? selectedCoupon.discount 
                            : Math.floor(subtotal * (selectedCoupon.discount / 100));
                        }
                        return Math.max(0, subtotal - discount);
                      })()} <CoinIcon className="w-5 h-5" textClassName="text-[10px]" />
                    </span>
                  </div>
                </GlassCard>
              </div>

              {/* Action Buttons */}
              <div className="fixed bottom-0 left-0 right-0 z-50 px-6 pb-8 pt-4 bg-gradient-to-t from-[#0f071a] to-transparent">
                <div className="max-w-md mx-auto">
                  {selectedCoupon && <p role="status">{localizeStatic("Remove the preview coupon to continue.", "أزل القسيمة للمتابعة.")}</p>}
                  {createdOrderId && <p role="status">{localizeStatic("Order created", "تم إنشاء الطلب")}: <bdi>{createdOrderId}</bdi></p>}
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    disabled={busy || !!selectedCoupon || !!createdOrderId}
                    onClick={openConfirmation}
                    className="w-full py-4 rounded-2xl bg-purple-600 font-bold text-lg shadow-[0_0_30px_rgba(168,85,247,0.4)] active:scale-95 transition-all text-white"
                  >
                    {localizeStatic("Confirm order", "تأكيد الطلب")}
                  </button>
                </div>
              </div>

              <dialog
                ref={confirmation}
                aria-labelledby={confirmationTitle}
                aria-describedby={confirmationDescription}
                dir={ar ? 'rtl' : 'ltr'}
                onCancel={event => { if (submitting.current) event.preventDefault(); }}
                className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[28px] border border-white/10 bg-[#1a0b2e] p-6 text-white shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-sm"
              >
                <h2 id={confirmationTitle} className="text-center text-xl font-bold">{localizeStatic("Confirm this order", "تأكيد هذا الطلب")}</h2>
                <p id={confirmationDescription} className="mt-3 text-center text-sm leading-relaxed text-gray-300">
                  {localizeStatic("{0} coins held until completion.", "تُجمّد {0} عملة حتى إكمال الطلب.", {0: heldCoins})}
                </p>
                {dialogAlert && (
                  <p role="alert" className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-sm leading-relaxed text-rose-200">
                    {dialogAlert}
                  </p>
                )}
                {busy && <p role="status" className="mt-3 text-sm text-gray-300">{localizeStatic("Creating order…", "جارٍ إنشاء الطلب…")}</p>}
                <div className="mt-6 grid grid-cols-2 gap-3">
                  <button type="button" disabled={busy} onClick={() => confirmation.current?.close()}
                    className="rounded-2xl border border-white/10 bg-white/5 px-3 py-3 font-bold disabled:opacity-60">
                    {localizeStatic("Back", "رجوع")}
                  </button>
                  <button type="button" disabled={busy || !!createdOrderId || isDebtBlocked} onClick={placeOrder}
                    className="rounded-2xl bg-purple-600 px-3 py-3 font-bold disabled:opacity-45 disabled:cursor-not-allowed">
                    {localizeStatic("Place order", "إرسال الطلب")}
                  </button>
                </div>
              </dialog>

              {/* Coupon Modal */}
              <AnimatePresence>
                {showCouponModal && (
                  <>
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setShowCouponModal(false)}
                      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
                    />
                    <motion.div 
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                      className="fixed bottom-0 left-0 right-0 bg-[#1a0b2e] rounded-t-[32px] border-t border-white/10 z-[101] max-w-md mx-auto p-6 pb-12 space-y-6"
                    >
                      <div className="flex justify-between items-center">
                        <h2 className="text-xl font-bold">{t('order.couponModalTitle')}</h2>
                        <button 
                          onClick={() => setShowCouponModal(false)}
                          className="text-gray-500 hover:text-white font-bold"
                        >
                          {t('order.close')}
                        </button>
                      </div>

                      <div className="space-y-3">
                        <button 
                          onClick={() => {
                            setSelectedCoupon(null);
                            setShowCouponModal(false);
                          }}
                          className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all ${
                            selectedCoupon === null 
                              ? 'bg-purple-600/20 border-purple-500/50' 
                              : 'bg-white/5 border-white/10'
                          }`}
                        >
                          <span className="font-bold">{t('order.noCouponOption')}</span>
                          {selectedCoupon === null && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                        </button>

                        {availableCoupons.map(coupon => {
                          const subtotal = selectedVariant.price * orderQuantity;
                          const isDisabled = coupon.minSpend ? subtotal < coupon.minSpend : false;
                          
                          return (
                            <button 
                              key={coupon.id}
                              disabled={isDisabled}
                              onClick={() => {
                                setSelectedCoupon(coupon);
                                setShowCouponModal(false);
                              }}
                              className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all text-start ${
                                selectedCoupon?.id === coupon.id 
                                  ? 'bg-purple-600/20 border-purple-500/50' 
                                  : isDisabled ? 'bg-white/5 border-white/5 opacity-40 cursor-not-allowed' : 'bg-white/5 border-white/10'
                              }`}
                            >
                              <div className="space-y-1">
                                <p className="font-bold">{coupon.name}</p>
                                <p className="text-xs text-gray-500 flex items-center gap-1">
                                  {coupon.type === 'FIXED' ? <>{coupon.discount} <CoinIcon /> {localizeStatic("OFF", "خصم")}</> : (localizeStatic("{0}% OFF", "خصم {0}٪", {0: coupon.discount}))}
                                  {coupon.minSpend && <> · {localizeStatic("Min spend", "الحد الأدنى للشراء")} {<LocalizedNumber value={coupon.minSpend} />} <CoinIcon /></>}
                                </p>
                              </div>
                              {selectedCoupon?.id === coupon.id && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>

              {/* Service Type Modal */}
              <AnimatePresence>
                {showServiceTypeModal && (
                  <>
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setShowServiceTypeModal(false)}
                      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
                    />
                    <motion.div 
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                      className="fixed bottom-0 left-0 right-0 bg-[#1a0b2e] rounded-t-[32px] border-t border-white/10 z-[101] max-w-md mx-auto p-6 pb-12 space-y-6"
                    >
                      <div className="flex justify-between items-center">
                        <h2 className="text-xl font-bold">{localizeStatic("Select Service Type", "اختر نوع الخدمة")}</h2>
                        <button 
                          onClick={() => setShowServiceTypeModal(false)}
                          className="text-gray-500 hover:text-white font-bold"
                        >
                          {localizeStatic("Close", "إغلاق")}
                        </button>
                      </div>

                      <div className="max-h-[55dvh] space-y-3 overflow-y-auto">
                        {serviceChoices.map(({ serviceId, variant: v }, idx) => (
                          <button 
                            key={idx}
                            type="button"
                            aria-pressed={idx === 0}
                            onClick={() => {
                              setActiveServiceId(serviceId);
                              setSelectedVariant(v);
                              setShowServiceTypeModal(false);
                            }}
                            className={`w-full p-4 rounded-2xl border flex items-center justify-between transition-all text-start ${
                              idx === 0
                                ? 'bg-purple-600/20 border-purple-500/50' 
                                : 'bg-white/5 border-white/10'
                            }`}
                          >
                            <div className="space-y-1">
                              <p className="font-bold">{v.name}</p>
                              <p className="text-xs text-purple-400 font-bold uppercase tracking-tight">
                                <span className="flex items-center gap-1">
                                  {<LocalizedNumber value={v.price} />} <CoinIcon /> / {localizeServiceUnit(v.unit, locale)}
                                </span>
                              </p>
                            </div>
                            {idx === 0 && <CheckCircle2 className="w-5 h-5 text-purple-400" aria-hidden="true" />}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </motion.div>
  );
}

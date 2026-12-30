import { IdLabel } from '../components/IdLabel';
import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { useSourceCopy } from '../i18n/sourceCopy';
import { localizeServiceUnit, serviceQuantity } from '../i18n/serviceUnit';
import { ApiResponseError } from '@shared/apiClient';
import { ResilientImage } from '../components/ResilientImage';
import React from 'react';
import { businessApi } from '../services/businessApi';
import { ChevronRight, CheckCircle2, Check, Plus, Minus } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { COUPONS_ENABLED } from '../lib/features';
import { Coupon } from '@shared/types';

import { PageHeader } from '../components/PageHeader';


import { CoinIcon } from '../components/ui/CoinIcon';








import { formatDebtNotice, walletDisplayState } from '../components/RegionChangePanel';
import { useApp } from '../app/AppContext';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { useActiveSessionGuard } from '../original/useActiveSessionGuard';

// A small grey caption above each block; the blocks themselves are flat, not cards.
const sectionLabel = 'pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2';
const summaryRow = 'flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-start';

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
    authPassword, setAuthPassword, authUsername, setAuthUsername, authStatus, setAuthStatus,
    toastMessage, setToastMessage, companionRankings, setCompanionRankings,
    rankingsLoading, setRankingsLoading, rankingsError, setRankingsError,
    rankingSortBy, setRankingSortBy, showRankingModal, setShowRankingModal,
    expandedRankingId, setExpandedRankingId, pendingNavigationRef, authTokenRef,
    fetchWallet, fetchTransactions, fetchPackages, fetchCompanionRankings, sortedRankings,
    openAuthModal, notify, requireAuthAction, handleLogout, handleAuthSubmit, handleRecharge,
    selectedCategory, setSelectedCategory, searchQuery, setSearchQuery, selectedGame, setSelectedGame,
    selectedServiceCategory, setSelectedServiceCategory, applicationDetails, setApplicationDetails,
    selectedEPal, setSelectedEPal, selectedPost, setSelectedPost,
    userCoins, setUserCoins, userDiamonds, setUserDiamonds,
    userRole, setUserRole, isPlayerOnline, setIsPlayerOnline, playerApplicationStatus, setPlayerApplicationStatus,
    playerApplicationStep, setPlayerApplicationStep, playerApplicationData, setPlayerApplicationData,
    applyGameSearchQuery, setApplyGameSearchQuery,
    showGameSelectorModal, setShowGameSelectorModal, focusCommentInput, setFocusCommentInput, commentInputRef,
    moreEPals, setMoreEPals, loadingMore, setLoadingMore, favorites, setFavorites,
    playingEPalId, setPlayingEPalId, activeServiceId, setActiveServiceId, selectedVariant, setSelectedVariant,
    orderQuantity, setOrderQuantity, availableCoupons, setAvailableCoupons, selectedCoupon, setSelectedCoupon,
    showCouponModal, setShowCouponModal, showServiceTypeModal, setShowServiceTypeModal,
    profileTab, setProfileTab, selectedPlaylinkId, setSelectedPlaylinkId, showPlaylinkModal, setShowPlaylinkModal,
    showUnfollowModal, setShowUnfollowModal, epalToUnfollow, setEpalToUnfollow, showServiceDetails, setShowServiceDetails,
    reviewSortOrder, setReviewSortOrder, selectedReviewTag, setSelectedReviewTag, selectedRatingFilter, setSelectedRatingFilter,
    showReviewFilterModal, setShowReviewFilterModal, imTab, setImTab, imSearchQuery, setImSearchQuery,
    walletTab, setWalletTab, walletDate, setWalletDate, selectedApplyGameCategory, setSelectedApplyGameCategory,
    epalSortBy, setEpalSortBy, epalFilters, setEpalFilters, showEpalFilterModal, setShowEpalFilterModal,
    isImSearchExpanded, setIsImSearchExpanded,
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
  const debtNotice = displayWallet.blocked ? formatDebtNotice(locale, displayWallet.debt) : debtNoticeOverride;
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
        // My orders that are still open; one with this companion blocks a second.
        const orders = await businessApi.listOrders(authToken, { role: 'buyer', status: ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION'] });
        if (!stillCurrent()) return;
        if (orders.some(order => order.companionId === selectedEPal.id)) {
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
      if (error instanceof ApiResponseError && error.message === 'WALLET_DEBT_BLOCKED') {
        const debt = typeof error.details?.recoverableDebt === 'number' ? error.details.recoverableDebt : undefined;
        setDebtNoticeOverride(formatDebtNotice(locale, debt));
        void fetchWallet();
        return;
      }
      if (error instanceof ApiResponseError && error.message === 'ORDER_ALREADY_IN_PROGRESS') {
        confirmation.current?.close();
        setShowOngoingOrderWarning(true);
        return;
      }
      const shortfall = error instanceof ApiResponseError && error.message === 'WALLET_INSUFFICIENT_BALANCE'
        ? error.details?.shortfallCoins : undefined;
      if (typeof shortfall === 'number') {
        setSubmitError(localizeStatic("You need {0} more coins to confirm this order.", "تحتاج إلى {0} عملة إضافية لتأكيد الطلب.", {0: shortfall}));
      } else if (restrictionMessage(locale, error)) {
        setSubmitError(restrictionMessage(locale, error)!);
      } else if (error instanceof ApiResponseError && ['ORDER_RELATION_UNAVAILABLE', 'ORDER_COMPANION_UNAVAILABLE', 'ORDER_SERVICE_UNAVAILABLE'].includes(error.message)) {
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
              className="min-h-screen pb-32"
            >
              <PageHeader sticky title={t('order.confirmTitle')} onBack={handleBack} />

              <div className="px-4">
                {/* Service Info */}
                <div className="flex items-center gap-3 pb-1 pt-1">
                  <ResilientImage kind="avatar"
                    src={selectedEPal.services?.find(s => s.id === activeServiceId)?.posterUrl || selectedEPal.avatarUrl}
                    className="size-[60px] shrink-0 rounded-[14px] object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{selectedEPal.services?.find(s => s.id === activeServiceId)?.name || selectedEPal.game}</h2>
                    <p className="truncate text-[13.5px] text-ink-2">{selectedEPal.name}</p>
                    <p className="text-xs text-ink-2">
                      <IdLabel value={selectedEPal.id.slice(0, 8)} />
                    </p>
                  </div>
                </div>

                {/* Service Types */}
                <h3 className={sectionLabel}>{t('order.serviceType')}</h3>
                <button
                  onClick={() => setShowServiceTypeModal(true)}
                  className="flex min-h-[54px] w-full items-center gap-3 py-2 text-start focus-visible:outline-2 focus-visible:outline-brand-ink"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{selectedVariant.name}</span>
                    <span className="flex items-center gap-1 text-[13.5px] text-ink-2">
                      <CoinIcon /> {selectedVariant.price} / {displayUnit}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-3 rtl:rotate-180" />
                </button>

                {/* Quantity */}
                <div className={`flex items-baseline justify-between gap-3 ${sectionLabel}`}>
                  <h3>{t('order.quantity')}</h3>
                  {/* The quantity counts hours or matches, whichever the service is priced by. */}
                  <span className="text-ink-2">{t('order.totalUnits', { quantity: serviceQuantity(orderQuantity, selectedVariant.unit, locale) })}</span>
                </div>
                <div className="flex min-h-[54px] items-center justify-between gap-3 py-1">
                  <span className="min-w-0 font-semibold">{t('order.selectUnits')}</span>
                  <div className="flex shrink-0 items-center rounded-xl bg-surface-1">
                    <button
                      aria-label={localizeStatic("Decrease quantity", "تقليل الكمية")}
                      onClick={() => setOrderQuantity(Math.max(1, orderQuantity - 1))}
                      className="grid size-11 place-items-center rounded-xl active:bg-surface-2"
                    >
                      <Minus className="size-[18px]" />
                    </button>
                    <span className="min-w-8 text-center font-bold">{<LocalizedNumber value={orderQuantity} />}</span>
                    <button
                      aria-label={localizeStatic("Increase quantity", "زيادة الكمية")}
                      onClick={() => setOrderQuantity(orderQuantity + 1)}
                      className="grid size-11 place-items-center rounded-xl active:bg-surface-2"
                    >
                      <Plus className="size-[18px]" />
                    </button>
                  </div>
                </div>

                {/* Price Summary */}
                <h3 className={sectionLabel}>{t('order.priceSummary')}</h3>
                <div className="-mx-4 divide-y divide-line text-[14.5px]">
                  <div className={summaryRow}>
                    <span className="text-ink-2">{t('order.subtotal')}</span>
                    <span className="flex items-center gap-1.5 font-bold">
                      <CoinIcon className="size-3.5" /> {selectedVariant.price * orderQuantity}
                    </span>
                  </div>
                  {COUPONS_ENABLED && <button
                    disabled={availableCoupons.length === 0}
                    onClick={() => setShowCouponModal(true)}
                    className={`${summaryRow} w-full ${availableCoupons.length > 0 ? 'active:bg-surface-1' : 'cursor-not-allowed opacity-45'}`}
                  >
                    <span className="text-ink-2">{t('order.coupon')}</span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={`flex items-center gap-1 ${selectedCoupon ? 'font-bold text-brand-ink' : 'text-ink-2'}`}>
                        {selectedCoupon ? (
                          <>
                            <CoinIcon /> -{selectedCoupon.type === 'FIXED'
                              ? selectedCoupon.discount
                              : Math.floor((selectedVariant.price * orderQuantity) * (selectedCoupon.discount / 100))}
                          </>
                        ) : (availableCoupons.length > 0 ? t('order.selectCoupon') : t('order.noCoupons'))}
                      </span>
                      {availableCoupons.length > 0 && <ChevronRight className="size-3.5 shrink-0 text-ink-3 rtl:rotate-180" />}
                    </span>
                  </button>}
                  <div className={`${summaryRow} text-[17px]`}>
                    <span>{t('order.finalPrice')}</span>
                    <span className="flex items-center gap-1.5 font-bold">
                      <CoinIcon className="size-4" /> {(() => {
                        const subtotal = selectedVariant.price * orderQuantity;
                        let discount = 0;
                        if (selectedCoupon) {
                          discount = selectedCoupon.type === 'FIXED'
                            ? selectedCoupon.discount
                            : Math.floor(subtotal * (selectedCoupon.discount / 100));
                        }
                        return Math.max(0, subtotal - discount);
                      })()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action bar: a solid strip under the page, so it never sits on top of the price. */}
              <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-canvas px-4 pb-4 pt-2.5">
                <div className="mx-auto max-w-md">
                  {selectedCoupon && <p role="status" className="pb-2 text-center text-sm text-ink-2">{localizeStatic("Remove the preview coupon to continue.", "أزل القسيمة للمتابعة.")}</p>}
                  {createdOrderId && <p role="status" className="pb-2 text-center text-sm text-ink-2">{localizeStatic("Order created", "تم إنشاء الطلب")}: <bdi>{createdOrderId}</bdi></p>}
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    disabled={busy || !!selectedCoupon || !!createdOrderId}
                    onClick={openConfirmation}
                    className="min-h-12 w-full rounded-[14px] bg-brand px-2 text-[15px] font-bold text-white disabled:opacity-50"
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
                className="m-auto w-[calc(100%-48px)] max-w-sm rounded-[20px] raised px-[18px] pb-4 pt-[22px] text-start text-ink backdrop:bg-scrim motion-safe:open:animate-dialog-pop"
              >
                <h2 id={confirmationTitle} className="text-lg font-bold">{localizeStatic("Confirm this order", "تأكيد هذا الطلب")}</h2>
                <p id={confirmationDescription} className="pt-1.5 text-[14.5px] text-ink-2">
                  {localizeStatic("{0} coins held until completion.", "تُجمّد {0} عملة حتى إكمال الطلب.", {0: heldCoins})}
                </p>
                {dialogAlert && (
                  <p role="alert" className="mt-3 rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-sm leading-relaxed text-rose-200">
                    {dialogAlert}
                  </p>
                )}
                {busy && <p role="status" className="mt-3 text-sm text-ink-2">{localizeStatic("Creating order…", "جارٍ إنشاء الطلب…")}</p>}
                <div className="mt-[18px] grid grid-cols-2 gap-2.5">
                  <button type="button" disabled={busy} onClick={() => confirmation.current?.close()}
                    className="min-h-12 rounded-[14px] bg-surface-1 px-3 font-bold disabled:opacity-60">
                    {localizeStatic("Back", "رجوع")}
                  </button>
                  <button type="button" disabled={busy || !!createdOrderId || isDebtBlocked} onClick={placeOrder}
                    className="min-h-12 rounded-[14px] bg-brand px-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-45">
                    {localizeStatic("Place order", "إرسال الطلب")}
                  </button>
                </div>
              </dialog>

              {/* Coupon Modal */}
              <AnimatePresence>
                {COUPONS_ENABLED && showCouponModal && (
                  <>
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setShowCouponModal(false)}
                      className="fixed inset-0 bg-scrim z-[100]"
                    />
                    <motion.div 
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                      className="fixed bottom-0 left-0 right-0 raised rounded-t-[32px] border-t border-line z-[101] max-w-md mx-auto p-6 pb-12 space-y-6"
                    >
                      <div className="flex justify-between items-center">
                        <h2 className="text-xl font-bold">{t('order.couponModalTitle')}</h2>
                        <button 
                          onClick={() => setShowCouponModal(false)}
                          className="text-ink-2 hover:text-white font-bold"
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
                              ? 'bg-brand-soft border-brand/50' 
                              : 'bg-surface-1 border-line'
                          }`}
                        >
                          <span className="font-bold">{t('order.noCouponOption')}</span>
                          {selectedCoupon === null && <CheckCircle2 className="w-5 h-5 text-brand-ink" />}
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
                                  ? 'bg-brand-soft border-brand/50' 
                                  : isDisabled ? 'bg-surface-1 border-line opacity-40 cursor-not-allowed' : 'bg-surface-1 border-line'
                              }`}
                            >
                              <div className="space-y-1">
                                <p className="font-bold">{coupon.name}</p>
                                <p className="text-xs text-ink-2 flex items-center gap-1">
                                  {coupon.type === 'FIXED' ? <><CoinIcon /> {coupon.discount} {localizeStatic("OFF", "خصم")}</> : (localizeStatic("{0}% OFF", "خصم {0}٪", {0: coupon.discount}))}
                                  {coupon.minSpend && <> · {localizeStatic("Min spend", "الحد الأدنى للشراء")} <CoinIcon /> {<LocalizedNumber value={coupon.minSpend} />}</>}
                                </p>
                              </div>
                              {selectedCoupon?.id === coupon.id && <CheckCircle2 className="w-5 h-5 text-brand-ink" />}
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
                      className="fixed inset-0 bg-scrim z-[100]"
                    />
                    <motion.div 
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                      className="fixed bottom-0 left-0 right-0 raised rounded-t-[20px] border-t border-line z-[101] max-w-md mx-auto px-4 pb-8 pt-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-lg font-bold">{localizeStatic("Select Service Type", "اختر نوع الخدمة")}</h2>
                        <button 
                          type="button"
                          onClick={() => setShowServiceTypeModal(false)}
                          className="min-h-11 shrink-0 ps-3 font-bold text-ink-2"
                        >
                          {localizeStatic("Close", "إغلاق")}
                        </button>
                      </div>

                      <div className="max-h-[55dvh] divide-y divide-line overflow-y-auto">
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
                            className="flex min-h-[54px] w-full items-center justify-between gap-3 py-2.5 text-start"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold">{v.name}</p>
                              <p className="text-[13.5px] text-ink-2">
                                <span className="flex items-center gap-1">
                                  <CoinIcon /> {<LocalizedNumber value={v.price} />} / {localizeServiceUnit(v.unit, locale)}
                                </span>
                              </p>
                            </div>
                            {idx === 0 && <Check className="size-5 shrink-0 text-brand-ink" aria-hidden="true" />}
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

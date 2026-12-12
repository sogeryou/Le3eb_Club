



import { useState, useEffect } from 'react';
import { EPal, EPalServiceVariant, Coupon, Message, ChatSession, IMOrder } from '@shared/types';




import { type View } from '../../router/routes';


import type { OrderListSelection } from '../useAppState';

/** Plain screen state: profile tabs and modals, review filters, chat and order lists, wallet tabs, companion filters and search. */
export function useScreenState() {
  const [loadingMore, setLoadingMore] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [playingEPalId, setPlayingEPalId] = useState<string | null>(null);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<EPalServiceVariant | null>(null);
  const [orderQuantity, setOrderQuantity] = useState(1);
  const [availableCoupons, setAvailableCoupons] = useState<Coupon[]>([]);
  const [selectedCoupon, setSelectedCoupon] = useState<Coupon | null>(null);
  const [showCouponModal, setShowCouponModal] = useState(false);
  const [showServiceTypeModal, setShowServiceTypeModal] = useState(false);
  const [profileTab, setProfileTab] = useState<'Playlink' | 'Service' | 'Post'>('Service');
  const [selectedPlaylinkId, setSelectedPlaylinkId] = useState<string | null>(null);
  const [showPlaylinkModal, setShowPlaylinkModal] = useState(false);
  const [showUnfollowModal, setShowUnfollowModal] = useState(false);
  const [epalToUnfollow, setEpalToUnfollow] = useState<EPal | null>(null);
  const [showServiceDetails, setShowServiceDetails] = useState(false);
  const [reviewSortOrder, setReviewSortOrder] = useState<'DEFAULT' | 'NEWEST' | 'OLDEST' | 'RATING_HIGH' | 'RATING_LOW'>('DEFAULT');
  const [selectedReviewTag, setSelectedReviewTag] = useState<string | null>(null);
  const [selectedRatingFilter, setSelectedRatingFilter] = useState<number | null>(null);
  const [showReviewFilterModal, setShowReviewFilterModal] = useState(false);
  const [imTab, setImTab] = useState<'MESSAGE' | 'ORDER' | 'FRIENDS'>('MESSAGE');
  const [imSearchQuery, setImSearchQuery] = useState('');
  const [walletTab, setWalletTab] = useState<'ALL' | 'RECHARGE' | 'ORDER'>('ALL');
  const [walletDate, setWalletDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [selectedApplyGameCategory, setSelectedApplyGameCategory] = useState<string>('GAMES');
  const [epalSortBy, setEpalSortBy] = useState<'DEFAULT' | 'ORDERS' | 'SCORE'>('DEFAULT');
  const [epalFilters, setEpalFilters] = useState({
    status: 'ALL' as 'ALL' | 'ONLINE',
    gender: 'ALL' as 'ALL' | 'Male' | 'Female',
    priceRange: [0, 100] as [number, number],
    server: 'ALL' as string,
    platform: 'ALL' as string,
    rank: 'ALL' as string,
  });
  const [showEpalFilterModal, setShowEpalFilterModal] = useState(false);
  const [showRankSelectorModal, setShowRankSelectorModal] = useState(false);
  const [showServerSelectorModal, setShowServerSelectorModal] = useState(false);
  const [showPlatformSelectorModal, setShowPlatformSelectorModal] = useState(false);
  const [isImSearchExpanded, setIsImSearchExpanded] = useState(false);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [chatTarget, setChatTarget] = useState<{ companionId: string } | { orderId: string } | { conversationId: string } | { userId: string } | null>(null);
  const [imOrders, setImOrders] = useState<IMOrder[]>([]);
  const [showOngoingOrderWarning, setShowOngoingOrderWarning] = useState(false);
  const [currentMessages, setCurrentMessages] = useState<Message[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<IMOrder | null>(null);
  const [showOrderDetailModal, setShowOrderDetailModal] = useState(false);
  const [showImServiceCards, setShowImServiceCards] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTags, setReviewTags] = useState<string[]>([]);
  const [reviewFeedback, setReviewFeedback] = useState('');
  useEffect(() => {
    if (showPlaylinkModal && selectedPlaylinkId) {
      setTimeout(() => {
        const element = document.getElementById(`pl-card-${selectedPlaylinkId}`);
        if (element) {
          element.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'center' });
        }
      }, 100);
    }
  }, [showPlaylinkModal, selectedPlaylinkId]);
  useEffect(() => {
    // Reset any service-related state if needed
    setShowServiceDetails(false);
  }, [activeServiceId]);
  const [orderTab, setOrderTab] = useState<'ALL' | 'PENDING' | 'ONGOING' | 'COMPLETED'>('ALL');
  const [orderListSelection, setOrderListSelection] = useState<OrderListSelection>();
  const [userStatus, setUserStatus] = useState<'ONLINE' | 'OFFLINE' | 'PLAYING' | 'RESTING'>('ONLINE');
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [viewHistory, setViewHistory] = useState<View[]>(['HOME']);
  const [contactsTab, setContactsTab] = useState<'FRIENDS' | 'FOLLOWING' | 'FOLLOWERS'>('FRIENDS');
  const [showFullSearch, setShowFullSearch] = useState(false);
  const [fullSearchQuery, setFullSearchQuery] = useState('');
  const [fullSearchResults, setFullSearchResults] = useState<EPal[]>([]);
  const [feedbackRouteTarget, setFeedbackRouteTarget] = useState<{ tab?: 'SUBMIT' | 'MY_TICKETS'; ticketId?: string } | null>(null);

  return {
    activeServiceId,
    availableCoupons,
    chatSessions,
    chatTarget,
    contactsTab,
    currentMessages,
    epalFilters,
    epalSortBy,
    epalToUnfollow,
    favorites,
    feedbackRouteTarget,
    fullSearchQuery,
    fullSearchResults,
    imOrders,
    imSearchQuery,
    imTab,
    isImSearchExpanded,
    loadingMore,
    messageInput,
    orderListSelection,
    orderQuantity,
    orderTab,
    playingEPalId,
    profileTab,
    reviewFeedback,
    reviewRating,
    reviewSortOrder,
    reviewTags,
    selectedApplyGameCategory,
    selectedCoupon,
    selectedOrder,
    selectedPlaylinkId,
    selectedRatingFilter,
    selectedReviewTag,
    selectedVariant,
    setActiveServiceId,
    setAvailableCoupons,
    setChatSessions,
    setChatTarget,
    setContactsTab,
    setCurrentMessages,
    setEpalFilters,
    setEpalSortBy,
    setEpalToUnfollow,
    setFavorites,
    setFeedbackRouteTarget,
    setFullSearchQuery,
    setFullSearchResults,
    setImOrders,
    setImSearchQuery,
    setImTab,
    setIsImSearchExpanded,
    setLoadingMore,
    setMessageInput,
    setOrderListSelection,
    setOrderQuantity,
    setOrderTab,
    setPlayingEPalId,
    setProfileTab,
    setReviewFeedback,
    setReviewRating,
    setReviewSortOrder,
    setReviewTags,
    setSelectedApplyGameCategory,
    setSelectedCoupon,
    setSelectedOrder,
    setSelectedPlaylinkId,
    setSelectedRatingFilter,
    setSelectedReviewTag,
    setSelectedVariant,
    setShowCouponModal,
    setShowEpalFilterModal,
    setShowFullSearch,
    setShowImServiceCards,
    setShowOngoingOrderWarning,
    setShowOrderDetailModal,
    setShowPlatformSelectorModal,
    setShowPlaylinkModal,
    setShowRankSelectorModal,
    setShowReviewFilterModal,
    setShowReviewModal,
    setShowServerSelectorModal,
    setShowServiceDetails,
    setShowServiceTypeModal,
    setShowStatusModal,
    setShowUnfollowModal,
    setUserStatus,
    setViewHistory,
    setWalletDate,
    setWalletTab,
    showCouponModal,
    showEpalFilterModal,
    showFullSearch,
    showImServiceCards,
    showOngoingOrderWarning,
    showOrderDetailModal,
    showPlatformSelectorModal,
    showPlaylinkModal,
    showRankSelectorModal,
    showReviewFilterModal,
    showReviewModal,
    showServerSelectorModal,
    showServiceDetails,
    showServiceTypeModal,
    showStatusModal,
    showUnfollowModal,
    userStatus,
    viewHistory,
    walletDate,
    walletTab,
  };
}

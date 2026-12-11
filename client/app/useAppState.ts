import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { getPageDirection, type PageDirection } from '../router/pageTransition';
import { useRelationships } from '../hooks/useRelationships';
import { socialApi } from '../services/socialApi';
import type { RelationshipAction, SocialPerson } from '@shared/social';
import { useState, useEffect, useMemo, useRef, useCallback, type MouseEvent } from 'react';
import {
  Category, Game, EPal, EPalServiceVariant, Coupon, Playlink, Post, Message, ChatSession, IMOrder,
  Wallet as WalletType, RechargePackage, WalletTransaction,
} from '@shared/types';
import { GAMES as BASE_GAMES } from '../constants';
import { safeAvatar, toEPal } from './companionDiscovery';
import { ApiResponseError } from '@shared/apiClient';
import { communityApi } from '../services/communityApi';
import { businessApi, type AuthUser, type CompanionProfile, type CompanionRanking } from '../services/businessApi';
import { useI18n } from '../i18n/I18nProvider';
import { useDeviceId } from '../hooks/useDeviceId';
import { type View, BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../router/routes';
import { viewRequiresAuth } from '../router/guards';
import { useUiStore } from '../stores/uiStore';
import { resolveOrderContext } from '../lib/resolveOrderContext';

export function createEmptyApplicationDraft() {
  return {
    gameId: '',
    rank: '',
    mainPosition: '',
    server: '',
    platform: '',
    style: '',
    intro: '',
    screenshots: [] as string[],
    voiceUrl: '',
    coverUrl: '',
    coverIntro: '',
    serviceName: '',
    price: 0,
    unit: 'Game',
    promotion: {
      type: 'NONE' as 'NONE' | 'FIRST_ORDER_DISCOUNT' | 'DISCOUNT' | 'BUY_X_GET_Y',
      value: 0,
      buyX: 0,
      getY: 0,
      limitType: 'NONE' as 'NONE' | 'TIME' | 'QUANTITY',
      limitValue: 0
    }
  };
}

export type OrderListSelection = {
  userId: string;
  owner?: 'buyer' | 'customer';
  status?: 'ALL' | 'CREATED' | 'IN_SERVICE' | 'DISPUTED' | 'COMPLETED';
};

export function useAppState() {
 const { locale: displayLocale } = useI18n();
 const localizeStatic = useSourceCopy();
  const [GAMES, setGames] = useState<Game[]>(BASE_GAMES);
  const deviceId = useDeviceId();
  const { locale, setLocale, t, supportedLocales, getLocaleLabel } = useI18n();
  const [currentView, setCurrentView] = useState<View>('HOME');
  const [pageDirection, setPageDirection] = useState<PageDirection>('instant');
  const [wallet, setWallet] = useState<WalletType | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [rechargePackages, setRechargePackages] = useState<RechargePackage[]>([]);
  const [isRecharging, setIsRecharging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState(true);
  const [cacheSize, setCacheSize] = useState('—');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const isAuthenticatedRef = useRef(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [authLoginMethod, setAuthLoginMethod] = useState<'PASSWORD' | 'EMAIL_CODE'>('PASSWORD');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authEmailCode, setAuthEmailCode] = useState('');
  const [authCodeCooldown, setAuthCodeCooldown] = useState(0);
  const [authCodeSending, setAuthCodeSending] = useState(false);
  const [authUsername, setAuthUsername] = useState('');
  const [authStatus, setAuthStatus] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [companionRankings, setCompanionRankings] = useState<CompanionRanking[]>([]);
  const [rankingsLoading, setRankingsLoading] = useState(false);
  const [rankingsError, setRankingsError] = useState('');
  const [rankingSortBy, setRankingSortBy] = useState<'SCORE' | 'RATING' | 'COMPLETED'>('SCORE');
  const [showRankingModal, setShowRankingModal] = useState(false);
  const [expandedRankingId, setExpandedRankingId] = useState<string | null>(null);
  const pendingNavigationRef = useRef<{ view: View; data?: any } | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const adminLoginIntentRef = useRef(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authSessionReady, setAuthSessionReady] = useState(false);

  const fetchWallet = useCallback(async () => {
    const token = authTokenRef.current;
    if (!token) {
      setWallet(null);
      return;
    }
    try {
      const data = await businessApi.getWalletBalance(token);
      if (authTokenRef.current === token) setWallet(data);
    } catch (err) {
      console.error('Failed to fetch wallet:', err);
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    const token = authTokenRef.current;
    if (!token) {
      setTransactions([]);
      return;
    }
    try {
      const data = await businessApi.listWalletTransactions(token);
      if (authTokenRef.current === token) setTransactions(data);
    } catch (err) {
      console.error('Failed to fetch transactions:', err);
    }
  }, []);

  const fetchPackages = useCallback(async () => {
    try {
      const data = await businessApi.listRechargePackages();
      setRechargePackages(data);
    } catch (err) {
      console.error('Failed to fetch packages:', err);
    }
  }, []);

  const fetchCompanionRankings = useCallback(async (token: string) => {
    setRankingsLoading(true);
    setRankingsError('');
    try {
      const list = await businessApi.listCompanionRankings(token, 10);
      setCompanionRankings(list);
    } catch (error) {
      setRankingsError((error as Error).message || t('ranking.loadFailed'));
    } finally {
      setRankingsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchPackages();
  }, [fetchPackages]);

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      const uiAuth = sessionStorage.getItem(BUSINESS_UI_AUTH_KEY) === '1';
      const onAdmin = window.location.pathname.startsWith('/admin');
      const token = uiAuth || !onAdmin ? localStorage.getItem(BUSINESS_TOKEN_KEY) : null;
      if (cancelled) return;
      setIsAuthenticated(Boolean(token));
      isAuthenticatedRef.current = Boolean(token);
      setAuthToken(token);
      authTokenRef.current = token;
      if (token) {
        try {
          const user = await businessApi.getSession(token);
          if (cancelled) return;
          setAuthUser(user);
        } catch {
          if (cancelled) return;
          localStorage.removeItem(BUSINESS_TOKEN_KEY);
          sessionStorage.removeItem(BUSINESS_UI_AUTH_KEY);
          setIsAuthenticated(false);
          isAuthenticatedRef.current = false;
          setAuthToken(null);
          authTokenRef.current = null;
          setAuthUser(null);
        }
      } else {
        setAuthUser(null);
      }
      if (!cancelled) setAuthSessionReady(true);
    };
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    if (authCodeCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setAuthCodeCooldown(value => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [authCodeCooldown]);

  useEffect(() => {
    if (!isAuthenticated || !authToken) {
      setCompanionRankings([]);
      setRankingsLoading(false);
      setRankingsError('');
      setWallet(null);
      setTransactions([]);
      return;
    }
    fetchWallet();
    fetchTransactions();
    fetchCompanionRankings(authToken);
  }, [isAuthenticated, authToken, fetchCompanionRankings, fetchWallet, fetchTransactions]);

  const sortedRankings = useMemo(() => {
    const cloned = [...companionRankings];
    if (rankingSortBy === 'RATING') {
      return cloned.sort((a, b) => b.avgRating - a.avgRating || b.rankingScore - a.rankingScore);
    }
    if (rankingSortBy === 'COMPLETED') {
      return cloned.sort((a, b) => b.completedOrderCount - a.completedOrderCount || b.rankingScore - a.rankingScore);
    }
    return cloned.sort((a, b) => b.rankingScore - a.rankingScore || b.avgRating - a.avgRating);
  }, [companionRankings, rankingSortBy]);

  const openAuthModal = (statusText = t('auth.loginRequired')) => {
    setAuthStatus(statusText);
    setAuthMode('LOGIN');
    setAuthLoginMethod('PASSWORD');
    setShowAuthModal(true);
  };

  const openAdminAuthModal = useCallback(() => {
    adminLoginIntentRef.current = true;
    setAuthMode('LOGIN');
    setAuthLoginMethod('PASSWORD');
    setAuthStatus(t('admin.login.viaUserAppHint'));
    setShowAuthModal(true);
  }, [t]);

  const notify = (message: string) => {
    setToastMessage(message);
    useUiStore.getState().setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage('');
      useUiStore.getState().setToastMessage('');
    }, 3500);
  };

  const requireAuthAction = (statusText?: string) => {
    if (isAuthenticatedRef.current) return true;
    openAuthModal(statusText || t('auth.loginRequired'));
    return false;
  };

  const handleLogout = async () => {
    const token = authToken;
    if (token) {
      try {
        await businessApi.logout(token);
      } catch {
        // Keep local logout regardless of network/session errors.
      }
    }
    localStorage.removeItem(BUSINESS_TOKEN_KEY);
    sessionStorage.removeItem(BUSINESS_UI_AUTH_KEY);
    setIsAuthenticated(false);
    isAuthenticatedRef.current = false;
    setAuthToken(null);
    authTokenRef.current = null;
    setAuthUser(null);
    setIsRecharging(false);
    setWallet(null);
    setTransactions([]);
    setSelectedOrder(null);
    setChatTarget(null);
    setCurrentMessages([]);
    setChatSessions([]);
    setImOrders([]);
    setMessageInput('');
    setShowOrderDetailModal(false);
    setShowReviewModal(false);
    setShowOngoingOrderWarning(false);
    setWithdrawAmount('');
    setWithdrawAddress('');
    setApplicationDetails({ rank: '', platform: '', style: '', price: '', discount: '' });
    setPlayerApplicationData(createEmptyApplicationDraft());
    setPlayerApplicationStep(1);
    adminLoginIntentRef.current = false;
    pendingNavigationRef.current = null;
    setCurrentView('HOME');
    setViewHistory(['HOME']);
    setShowAuthModal(false);
    setAuthStatus(t('auth.loggedOut'));
    if (window.location.pathname.startsWith('/admin')) {
      window.location.replace('/');
    }
  };

  const finishAuthSession = (
    session: Awaited<ReturnType<typeof businessApi.login>>,
    wantsAdmin: boolean,
  ) => {
    if (wantsAdmin && session.user.role !== 'ADMIN') {
      adminLoginIntentRef.current = false;
      setAuthStatus(t('admin.login.notAdmin'));
      return;
    }

    localStorage.setItem(BUSINESS_TOKEN_KEY, session.token);
    sessionStorage.setItem(BUSINESS_UI_AUTH_KEY, '1');
    setIsAuthenticated(true);
    isAuthenticatedRef.current = true;
    setAuthToken(session.token);
    authTokenRef.current = session.token;
    setAuthUser(session.user);
    setShowAuthModal(false);
    setAuthEmailCode('');
    adminLoginIntentRef.current = false;

    if (wantsAdmin) {
      setAuthStatus(t('admin.status.readyAfterLogin'));
      return;
    }

    setAuthStatus(t('auth.loggedIn'));
    const pending = pendingNavigationRef.current;
    pendingNavigationRef.current = null;
    if (pending) {
      navigateTo(pending.view, pending.data);
    } else {
      setCurrentView('HOME');
      setViewHistory(['HOME']);
    }
  };

  const enterFromWelcome = (session: Awaited<ReturnType<typeof businessApi.login>>) => {
    pendingNavigationRef.current = null;
    finishAuthSession(session, false);
  };

  useEffect(() => {
    if (!authToken) return;
    let expiresAt: number;
    try {
      const payload = authToken.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
      expiresAt = JSON.parse(atob(payload)).exp * 1000;
      if (!Number.isFinite(expiresAt)) return;
    } catch { return; }
    const expire = () => {
      if (Date.now() >= expiresAt && authTokenRef.current === authToken) void handleLogout();
    };
    const timeout = window.setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    window.addEventListener('focus', expire);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', expire);
    };
  }, [authToken]);

  const handleSendAuthEmailCode = async () => {
    if (!authEmail.trim()) {
      setAuthStatus(t('auth.emailRequired'));
      return;
    }
    if (authCodeCooldown > 0 || authCodeSending) return;

    setAuthCodeSending(true);
    setAuthStatus(t('auth.sendingCode'));
    try {
      const result = await businessApi.sendEmailCode(authEmail, 'login', deviceId || undefined, locale);
      setAuthCodeCooldown(result.cooldownSec);
      setAuthStatus(t('auth.codeSent'));
    } catch (error) {
      setAuthStatus((error as Error).message);
    } finally {
      setAuthCodeSending(false);
    }
  };

  const handleAuthSubmit = async () => {
    setAuthStatus(authMode === 'LOGIN' ? t('auth.loggingIn') : t('auth.registering'));
    try {
      const wantsAdmin =
        adminLoginIntentRef.current || window.location.pathname.startsWith('/admin');
      const shouldUseEmailCode =
        authMode === 'LOGIN' && authLoginMethod === 'EMAIL_CODE' && !wantsAdmin;

      if (shouldUseEmailCode) {
        const session = await businessApi.loginWithEmailCode(
          authEmail,
          authEmailCode,
          authUsername || undefined,
          deviceId || undefined,
        );
        finishAuthSession(session, wantsAdmin);
        return;
      }

      if (authMode === 'REGISTER' && !wantsAdmin) {
        await businessApi.register(authUsername, authEmail, authPassword, deviceId || undefined);
      }
      const session = await businessApi.login(authEmail, authPassword, deviceId || undefined);
      finishAuthSession(session, wantsAdmin);
    } catch (error) {
      setAuthStatus((error as Error).message);
    }
  };

  const handleRecharge = async (pkg: RechargePackage, method: 'GOOGLE_PAY' | 'APPLE_PAY') => {
    if (!requireAuthAction(t('auth.loginRequired'))) return;
    const token = authTokenRef.current;
    if (!token) {
      openAuthModal(t('auth.loginRequired'));
      return;
    }
    setIsRecharging(true);
    const stillCurrent = () => authTokenRef.current === token;
    try {
      const policy = await businessApi.getMoneyPolicy();
      if (!stillCurrent()) return;
      if (policy.rechargeMode !== 'sandbox') throw new Error('Real recharge is not available.');
      // 1. Create Order
      const order = await businessApi.createRechargeOrder(token, pkg.id, method, pkg.moneyPolicy?.policyId);
      if (!stillCurrent()) return;

      // Explicit development sandbox only; never represents a native store payment.
      await new Promise(resolve => setTimeout(resolve, 2000));
      if (!stillCurrent()) return;
      const transactionId = `pay_${Math.random().toString(36).substr(2, 9)}`;

      // 3. Verify Payment (Callback)
      const result = await businessApi.verifyRecharge(token, order.id, transactionId, 'SUCCESS');
      if (!stillCurrent()) return;

      if (result.status === 'SUCCESS') {
        await fetchWallet();
        await fetchTransactions();
        if (stillCurrent()) navigateTo('WALLET');
      } else if (result.status === 'PENDING') {
        notify(localizeStatic('Payment is being reviewed for risk control. Please check back later.'));
        navigateTo('WALLET');
      }
    } catch (err: any) {
      if (!stillCurrent()) return;
      await fetchPackages();
      notify(err.message || 'Recharge failed');
    } finally {
      if (stillCurrent()) setIsRecharging(false);
    }
  };
  const [selectedCategory, setSelectedCategory] = useState<Category>('GAMES');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [selectedServiceCategory, setSelectedServiceCategory] = useState<string | null>(null);
  const [applicationDetails, setApplicationDetails] = useState({
    rank: '',
    platform: '',
    style: '',
    price: '',
    discount: ''
  });
  const [selectedEPal, setSelectedEPal] = useState<EPal | null>(null);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [POSTS, setPosts] = useState<Post[]>([]);
  const [profilePosts, setProfilePosts] = useState<Post[]>([]);
  const [profileReadState, setProfileReadState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [profileReadVersion, setProfileReadVersion] = useState(0);
  const retryProfileRead = () => setProfileReadVersion(value => value + 1);
  const { relationships, relationshipStatus, retryRelationships, change: writeRelationship, busy: pendingRelations } = useRelationships(authToken);
  const [communityCommentFocus, setCommunityCommentFocus] = useState<string>();
  const [communityTab, setCommunityTab] = useState<'TRENDING' | 'LATEST' | 'FOLLOWING'>('TRENDING');
  const followingFeedKey = communityTab === 'FOLLOWING' ? relationships.following.map(person => person.id).join(',') : '';
  const [communityStatus, setCommunityStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [postStatus, setPostStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [communityRefresh, setCommunityRefresh] = useState(0);
  const [postRefresh, setPostRefresh] = useState(0);
  const communityFeedScroll = useRef<number | null>(null);
  const restoreCommunityFeedScroll = useCallback((feed: HTMLDivElement | null) => {
    if (!feed || communityFeedScroll.current === null) return;
    window.scrollTo({ top: communityFeedScroll.current, behavior: 'instant' });
    communityFeedScroll.current = null;
  }, []);
  const communityRevision = useRef(0);
  const communityWrites = useRef(new Map<string, Promise<Post>>());

  useEffect(() => {
    communityFeedScroll.current = null;
    setPosts([]);
    setSelectedPost(null);
  }, [authToken]);

  useEffect(() => {
    if (currentView !== 'COMMUNITY' || !authToken) return;
    let active = true;
    const revision = communityRevision.current;
    setCommunityStatus('loading');
    void communityApi.list(authToken, communityTab === 'FOLLOWING' ? {feed:'following'} : undefined).then(posts => {
      if (!active || authTokenRef.current !== authToken) return;
      if (revision === communityRevision.current) setPosts(posts);
      setCommunityStatus('ready');
    }).catch(() => { if (active) setCommunityStatus('error'); });
    return () => { active = false; };
  }, [currentView, authToken, communityRefresh, communityTab, followingFeedKey]);

  const selectedPostId = selectedPost?.id;
  useEffect(() => {
    if (currentView !== 'POST_DETAIL' || !authToken || !selectedPostId) return;
    let active = true;
    const revision = communityRevision.current;
    setPostStatus('loading');
    void communityApi.detail(authToken, selectedPostId).then(post => {
      if (!active || authTokenRef.current !== authToken) return;
      if (revision === communityRevision.current) {
        setSelectedPost(current => current?.id === post.id ? post : current);
        setPosts(posts => posts.map(row => row.id === post.id ? post : row));
      }
      setPostStatus('ready');
    }).catch(error => {
      if (!active) return;
      if (error instanceof ApiResponseError && error.message === 'COMMUNITY_NOT_FOUND') {
        setSelectedPost(null);
        setPosts(posts => posts.filter(post => post.id !== selectedPostId));
      }
      setPostStatus('error');
    });
    return () => { active = false; };
  }, [currentView, authToken, selectedPostId, postRefresh]);

  async function applyCommunityWrite(key: string, write: (token: string) => Promise<Post>) {
    const token = authTokenRef.current;
    if (!token) throw new Error('Missing session');
    const previous = communityWrites.current.get(key);
    const pending = (async () => {
      await previous?.catch(() => undefined);
      if (authTokenRef.current !== token) throw new Error('Session changed');
      const post = await write(token);
      if (authTokenRef.current !== token) throw new Error('Session changed');
      communityRevision.current++;
      setPosts(posts => posts.some(row => row.id === post.id)
        ? posts.map(row => row.id === post.id ? { ...row, ...post } : row)
        : [post, ...posts]);
      setProfilePosts(rows => rows.map(row => row.id === post.id ? { ...row, ...post } : row));
      setSelectedPost(current => current?.id === post.id ? { ...current, ...post } : current);
      return post;
    })();
    communityWrites.current.set(key, pending);
    try { return await pending; }
    finally {
      if (communityWrites.current.get(key) === pending) communityWrites.current.delete(key);
    }
  }

  async function publishCommunityPost(clientId: string, content: string, gameId: string | null, images: File[]) {
    const post = await applyCommunityWrite(clientId, token => communityApi.publish(token, clientId, content, gameId, images));
    navigateTo('POST_DETAIL', { post });
  }

  async function deleteCommunityPost(id: string) {
    const token = authTokenRef.current;
    if (!token) throw new Error('Missing session');
    await communityWrites.current.get(id)?.catch(() => undefined);
    if (authTokenRef.current !== token) throw new Error('Session changed');
    await communityApi.remove(token, id);
    if (authTokenRef.current !== token) return;
    communityRevision.current++;
    setPosts(rows => rows.filter(post => post.id !== id));
    setProfilePosts(rows => rows.filter(post => post.id !== id));
    if (selectedPost?.id === id) handleBack();
  }

  async function likeCommunityPost(post: Post, liked: boolean) {
    await applyCommunityWrite(post.id, token => communityApi.like(token, post.id, liked));
  }

  async function deleteCommunityComment(postId: string, commentId: string) {
    await applyCommunityWrite(postId, token => communityApi.removeComment(token, postId, commentId));
  }

  async function likeCommunityComment(postId: string, commentId: string, liked: boolean) {
    await applyCommunityWrite(postId, token => communityApi.likeComment(token, postId, commentId, liked));
  }

  async function commentOnCommunityPost(postId: string, clientId: string, content: string, replyToId?: string) {
    await applyCommunityWrite(postId, token => communityApi.comment(token, postId, clientId, content, replyToId));
  }

  const [showGiftPanel, setShowGiftPanel] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState<number | null>(0);
  const [giftQuantity, setGiftQuantity] = useState(1);
  const [showQuantitySelector, setShowQuantitySelector] = useState(false);
  const [userCoins, setUserCoins] = useState(0);
  const [userDiamonds, setUserDiamonds] = useState(0);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);
  const [userRole, setUserRole] = useState<'USER' | 'PLAYER'>('USER');
  const [isPlayerOnline, setIsPlayerOnline] = useState(true);
  const [playerApplicationStatus, setPlayerApplicationStatus] = useState<'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED'>('NONE');
  const [myCompanion, setMyCompanion] = useState<CompanionProfile | null>(null);
  const [myCompanionError, setMyCompanionError] = useState(false);
  const [myCompanionLoading, setMyCompanionLoading] = useState(false);
  const [companionStatusRefresh, setCompanionStatusRefresh] = useState(0);
  const recordCompanionApplication = useCallback((record: CompanionProfile | null) => {
    setMyCompanion(record);
    setPlayerApplicationStatus(record?.status === 'PENDING_REVIEW' ? 'PENDING' : record?.status ?? 'NONE');
    if (record?.status === 'APPROVED') setUserRole('PLAYER');
  }, []);
  useEffect(() => {
    let active = true;
    setMyCompanionError(false);
    if (!authToken) {
      recordCompanionApplication(null);
      setUserRole('USER');
      setMyCompanionLoading(false);
      return;
    }
    if (authUser?.role === 'PLAYER') setUserRole('PLAYER');
    setMyCompanionLoading(true);
    businessApi.getMyCompanion(authToken)
      .then(record => { if (active) recordCompanionApplication(record); })
      .catch(() => { if (active) setMyCompanionError(true); })
      .finally(() => { if (active) setMyCompanionLoading(false); });
    return () => { active = false; };
  }, [authToken, authUser?.role, currentView, companionStatusRefresh, recordCompanionApplication]);
  const [playerApplicationStep, setPlayerApplicationStep] = useState(1);
  const [playerApplicationData, setPlayerApplicationData] = useState(createEmptyApplicationDraft);
  const [applyGameSearchQuery, setApplyGameSearchQuery] = useState('');
  const [showApplySelectionModal, setShowApplySelectionModal] = useState<{
    show: boolean;
    type: 'RANK' | 'MAIN' | 'SERVER' | 'PLATFORM' | 'NONE';
    options: string[];
    title: string;
  }>({
    show: false,
    type: 'NONE',
    options: [],
    title: ''
  });
  const [showGameSelectorModal, setShowGameSelectorModal] = useState(false);
  const [focusCommentInput, setFocusCommentInput] = useState(false);
  const commentInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentView === 'POST_DETAIL' && focusCommentInput && commentInputRef.current) {
      commentInputRef.current.focus();
    }
  }, [currentView, focusCommentInput, selectedPost?.id]);

  const handleWithdrawSubmit = async () => {
    if (!requireAuthAction(t('auth.loginRequired'))) return;
    const token = authTokenRef.current;
    const diamondAmount = Number(withdrawAmount);
    if (!token) {
      openAuthModal(t('auth.loginRequired'));
      return;
    }
    if (!Number.isFinite(diamondAmount) || diamondAmount <= 0) {
      notify(localizeStatic('Enter a valid withdrawal amount.'));
      return;
    }
    if (!withdrawAddress.trim()) {
      notify(localizeStatic('Enter your payout wallet address.'));
      return;
    }
    setWithdrawSubmitting(true);
    try {
      await businessApi.createWithdrawRequest(token, diamondAmount, `USDT_TRC20:${withdrawAddress.trim()}`);
      setWithdrawAmount('');
      setWithdrawAddress('');
      notify(localizeStatic('Withdrawal request submitted. Please wait for admin approval.'));
      handleBack();
    } catch (error) {
      notify((error as Error).message || 'Withdrawal request failed.');
    } finally {
      setWithdrawSubmitting(false);
    }
  };
  const [moreEPals, setMoreEPals] = useState<EPal[]>([]);
  const EPALS = moreEPals;
  const [discoveryStatus, setDiscoveryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [detailStatus, setDetailStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const detailRequest = useRef(0);
  const reloadDiscovery = useCallback(async () => {
    setDiscoveryStatus('loading');
    try {
      const [players, games] = await Promise.all([
        businessApi.discoverCompanions(authToken ?? undefined),
        businessApi.listGames(authToken ?? undefined).catch(() => null),
      ]);
      if (authTokenRef.current !== authToken) return;
      setMoreEPals(players.map(toEPal));
      setGames(games ?? BASE_GAMES);
      setDiscoveryStatus('ready');
    } catch {
      if (authTokenRef.current !== authToken) return;
      setMoreEPals([]);
      setDiscoveryStatus('error');
    }
  }, [authToken]);
  useEffect(() => { void reloadDiscovery(); }, [reloadDiscovery]);
  const reloadDetail = async (id: string) => {
    const request = ++detailRequest.current;
    setDetailStatus('loading');
    try {
      const detail = toEPal(await businessApi.getCompanion(id, authTokenRef.current ?? undefined));
      if (request !== detailRequest.current) return;
      setSelectedEPal(current => current?.id === detail.id ? {
        ...detail, followersCount: current.followersCount, followingCount: current.followingCount,
        ...(current.playlinks ? { name: current.name, avatarUrl: current.avatarUrl, bio: current.bio, playlinks: current.playlinks } : {}),
      } : detail);
      setActiveServiceId(detail.services?.[0]?.id ?? null);
      setDetailStatus('ready');
    } catch {
      if (request === detailRequest.current) setDetailStatus('error');
    }
  };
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

  const [copied, setCopied] = useState(false);
  const people = [...relationships.following, ...relationships.followers, ...relationships.blocked];
  const identifier = (person: SocialPerson) => person.companionId ?? person.id;
  const relationProfile = (id: string) => EPALS.find(row => row.userId === id)?.id
    ?? people.find(person => person.id === id)?.companionId ?? id;
  const relationshipUser = (id: string) => EPALS.find(row => row.id === id)?.userId
    ?? people.find(person => person.companionId === id)?.id
    ?? (selectedEPal?.id === id ? selectedEPal.userId : undefined) ?? id;
  const relationshipProfile = (person: SocialPerson): EPal => EPALS.find(row => row.id === person.companionId) ?? {
    id: identifier(person), userId: person.id, name: person.name, avatarUrl: safeAvatar(person.avatarUrl),
    game: '', price: 0, orderCount: '0', rating: 0, tags: [],
  };
  const followedEPals = new Set(relationships.following.map(identifier));
  const followersOfMe = new Set(relationships.followers.map(identifier));
  const blockedUsers = new Set(relationships.blocked.map(identifier));
  const mutualFollowers = relationships.friends.map(relationshipProfile);
  const profilesForContacts = [...new Map(people.map(person => [person.id, relationshipProfile(person)])).values()];

  async function changeRelationship(id: string, action: RelationshipAction) {
    if (!requireAuthAction(t('auth.loginRequiredFeature'))) return;
    try {
      const changed = await writeRelationship(relationshipUser(id), action);
      if (!changed) return;
      if (action === 'block' || action === 'unblock') void reloadDiscovery();
      setCommunityRefresh(value => value + 1);
      return true;
    } catch {
      notify(localizeStatic("Could not update this relationship. Try again.", "تعذر تحديث العلاقة. حاول مجددًا."));
    }
  }

  async function openCommunityProfile(id: string) {
    const token = authTokenRef.current;
    if (!token) return;
    try {
      const person = await socialApi.person(token, relationshipUser(id));
      const detail = person.companionId
        ? toEPal(await businessApi.getCompanion(person.companionId, token))
        : relationshipProfile(person);
      if (authTokenRef.current !== token) return;
      navigateTo('PROFILE', {
        ...detail, userId: person.id, name: person.name, avatarUrl: safeAvatar(person.avatarUrl),
        bio: person.bio ?? detail.bio, playlinks: person.playlinks,
        followersCount: String(person.followers), followingCount: String(person.following),
      }, {companionDetailLoaded: true});
    } catch {
      if (authTokenRef.current === token) notify(localizeStatic("This account is unavailable.", "هذا الحساب غير متاح."));
    }
  }

  const profileUserId = selectedEPal?.userId;
  const profileFollowed = relationships.following.some(person => person.id === profileUserId);
  const followsMe = relationships.followers.some(person => person.id === profileUserId);
  useEffect(() => {
    if (currentView !== 'PROFILE' || !authToken || !profileUserId) return;
    let active = true;
    setProfileReadState('loading');
    void socialApi.person(authToken, profileUserId).then(person => {
      if (!active || authTokenRef.current !== authToken) return;
      setSelectedEPal(current => current?.userId === person.id ? {
        ...current, name: person.name, avatarUrl: safeAvatar(person.avatarUrl),
        bio: person.bio ?? current.bio, playlinks: person.playlinks,
        followersCount: String(person.followers), followingCount: String(person.following),
      } : current);
      setProfileReadState('ready');
    }).catch(error => {
      if (active && authTokenRef.current === authToken) {
        setProfileReadState(error instanceof ApiResponseError && error.message === 'RELATIONSHIP_UNAVAILABLE' ? 'unavailable' : 'error');
      }
    });
    return () => { active = false; };
  }, [currentView, authToken, profileUserId, profileFollowed, followsMe, profileReadVersion]);

  useEffect(() => {
    setProfilePosts([]);
    if (currentView !== 'PROFILE' || !authToken || !profileUserId) return;
    let active = true;
    void communityApi.list(authToken, {author: profileUserId}).then(result => {
      if (active) setProfilePosts(result);
    }).catch(() => {});
    return () => { active = false; };
  }, [authToken, currentView, profileUserId]);

  const filteredPosts = useMemo(() => {
    let posts = [...POSTS];
    if (selectedGame) {
      posts = posts.filter(post => post.gameId === selectedGame.id);
    }

    switch (communityTab) {
      case 'TRENDING':
        return posts.sort((a, b) => (b.likes + b.comments) - (a.likes + a.comments));
      case 'LATEST':
        return posts.sort((a, b) => b.timestamp - a.timestamp);
      case 'FOLLOWING':
        return posts.filter(post => relationships.following.some(person => person.id === post.userId)).sort((a,b) => b.timestamp - a.timestamp);
      default:
        return posts;
    }
  }, [POSTS, communityTab, selectedGame, relationships]);

  const toggleFollow = (id: string) => changeRelationship(id, followedEPals.has(relationProfile(id)) ? 'unfollow' : 'follow');

  const confirmUnfollow = () => {
    if (epalToUnfollow) void changeRelationship(epalToUnfollow.id, 'unfollow');
    setShowUnfollowModal(false);
    setEpalToUnfollow(null);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const observer = useRef<IntersectionObserver | null>(null);
  const lastElementRef = useCallback((node: HTMLDivElement | null) => {
    if (loadingMore) return;
    if (observer.current) observer.current.disconnect();
    observer.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && currentView === 'HOME') {
        loadMore();
      }
    });
    if (node) observer.current.observe(node);
  }, [loadingMore, currentView]);

  const legendEPals = EPALS;

  const navigateTo = (view: View, data?: any, options?: { companionDetailLoaded?: boolean }) => {
    if (view === 'HOME') void reloadDiscovery();
    const requiresAuth = viewRequiresAuth(view, data);
    if (requiresAuth && !isAuthenticatedRef.current) {
      pendingNavigationRef.current = { view, data };
      openAuthModal(t('auth.loginRequiredFeature'));
      return;
    }

    // Reset focus state on every navigation unless explicitly requested for POST_DETAIL
    setFocusCommentInput(false);
    setShowImServiceCards(false);

    if (view !== 'IM') {
      setIsImSearchExpanded(false);
      setImSearchQuery('');
    }

    if (view === 'COMMUNITY') {
      communityFeedScroll.current = null;
      setSelectedGame(data || null);
      if (currentView === 'COMMUNITY') setCommunityRefresh(version => version + 1);
    }
    if (view === 'POST_DETAIL') {
      if (currentView === 'COMMUNITY') communityFeedScroll.current = window.scrollY;
      setSelectedPost(data.post);
      setCommunityCommentFocus(data.commentId);
      setFocusCommentInput(data.focusInput || false);
    }
    if (view === 'GAME_DETAIL') setSelectedGame(data);
    if (view === 'PROFILE') {
      if (!data || (!options?.companionDetailLoaded && !EPALS.some(item => item.id === data.id))) return;
      setSelectedEPal(data);
      setProfileReadState(data.playlinks ? 'ready' : 'loading');
      setShowPlaylinkModal(false);
      setProfileTab(data.services?.length ? 'Service' : 'Post');
      if (options?.companionDetailLoaded) {
        detailRequest.current += 1;
        setDetailStatus('ready');
      } else {
        void reloadDetail(data.id);
      }
      if (data.services && data.services.length > 0) {
        setActiveServiceId(data.services[0].id);
      } else {
        setActiveServiceId(null);
      }
    }
    if (view === 'ORDER_CONFIRM') {
      const epal = data?.epal || selectedEPal;
      if (!epal) return;

      const hasOngoingOrder = imOrders.some(order =>
        order.epalId === epal.id &&
        order.status !== 'COMPLETED' &&
        order.status !== 'CANCELLED',
      );
      if (hasOngoingOrder) {
        setShowOngoingOrderWarning(true);
        return;
      }

      const orderContext = resolveOrderContext(epal, {
        variant: data?.variant,
        serviceId: data?.serviceId,
        activeServiceId,
      });
      if (!orderContext) {
        notify(localizeStatic('This companion has no bookable services yet.'));
        return;
      }

      if (data?.epal) setSelectedEPal(data.epal);
      setActiveServiceId(orderContext.serviceId);
      setSelectedVariant(orderContext.variant);
      setOrderQuantity(1);
      setSelectedCoupon(null);
    }
    
    if (view === 'ALL_REVIEWS') {
      setSelectedEPal(data.epal);
      setReviewSortOrder('DEFAULT');
      setSelectedReviewTag(null);
      setSelectedRatingFilter(null);
      setShowReviewFilterModal(false);
    }

    // A placed order opens its conversation from the inbox.
    if (view === 'IM_DETAIL' && data?.orderId && currentView === 'ORDER_CONFIRM') {
      setChatTarget({ orderId: data.orderId });
      setImTab('MESSAGE');
      setViewHistory(['IM', 'IM_DETAIL']);
      setPageDirection(getPageDirection(currentView, 'IM_DETAIL'));
      setCurrentView('IM_DETAIL');
      window.scrollTo(0, 0);
      return;
    }

    if (view === 'IM_DETAIL') {
      if (!data) return;
      setChatTarget(data.conversationId ? { conversationId: data.conversationId }
        : data.orderId ? { orderId: data.orderId }
        : data.companionId || data.id ? { companionId: data.companionId || data.id } : { userId: data.userId });
    }
    
    if (view === 'HOME' || view === 'ME' || view === 'COMMUNITY' || view === 'IM') {
      setViewHistory([view]);
    } else {
      setViewHistory(prev => {
        if (view === 'IM_DETAIL' && data?.orderId && prev.at(-1) === 'ORDER_DETAIL') {
          const parent = prev.slice(0, -1);
          return parent.at(-1) === 'IM_DETAIL' ? parent : [...parent, view];
        }
        // Don't push if it's the same as the current view
        if (prev[prev.length - 1] === view) return prev;
        return [...prev, view];
      });
    }
    setPageDirection(getPageDirection(currentView, view));
    setCurrentView(view);
    window.scrollTo(0, 0);
  };


  const handleBack = () => {
    // Reset focus state when going back
    setFocusCommentInput(false);
    setShowImServiceCards(false);

    if (viewHistory.length > 1) {
      const newHistory = [...viewHistory];
      newHistory.pop(); // Remove current view
      const previousView = newHistory[newHistory.length - 1];
      setViewHistory(newHistory);
      setPageDirection(getPageDirection(currentView, previousView, true));
      setCurrentView(previousView);
      // The feed restores its position when its rows mount after the view transition.
      if (currentView !== 'POST_DETAIL' || previousView !== 'COMMUNITY' || communityFeedScroll.current === null) {
        window.scrollTo(0, 0);
      }
    } else {
      setPageDirection(getPageDirection(currentView, 'HOME', true));
      setCurrentView('HOME');
      setViewHistory(['HOME']);
    }
  };

  const loadMore = () => {
    // The public list currently returns the complete approved directory.
  };

  const toggleFavorite = (gameId: string, e: MouseEvent) => {
    e.stopPropagation();
    setFavorites(prev => 
      prev.includes(gameId) ? prev.filter(id => id !== gameId) : [...prev, gameId]
    );
  };

  const handlePlayToggle = (epalId: string, e: MouseEvent) => {
    e.stopPropagation();
    if (playingEPalId === epalId) {
      setPlayingEPalId(null);
    } else {
      setPlayingEPalId(epalId);
      // Auto stop after 5 seconds to simulate audio length
      setTimeout(() => {
        setPlayingEPalId(current => current === epalId ? null : current);
      }, 5000);
    }
  };

  const allSortedGames = useMemo(() => {
    return [...GAMES].sort((a, b) => a.name.localeCompare(b.name, intlLocale(displayLocale)));
  }, [GAMES, displayLocale]);


  // Filter EPals for the Chilling tab
  const favoritedGames = useMemo(() => {
    return allSortedGames.filter(g => favorites.includes(g.id));
  }, [allSortedGames, favorites]);

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const groupedGames = useMemo<{ [key: string]: Game[] } | null>(() => {
    if (selectedCategory !== 'GAMES') return null;
    const groups: { [key: string]: Game[] } = {};
    GAMES.filter(g => 
      g.category === 'GAMES' && 
      (searchQuery === '' || g.name.toLocaleLowerCase(intlLocale(displayLocale)).includes(searchQuery.toLocaleLowerCase(intlLocale(displayLocale))))
    ).forEach(game => {
      const letter = game.name.charAt(0).toLocaleUpperCase(intlLocale(displayLocale));
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(game);
    });
    return Object.keys(groups).sort().reduce((acc, key) => {
      acc[key] = groups[key].sort((a, b) => a.name.localeCompare(b.name, intlLocale(displayLocale)));
      return acc;
    }, {} as { [key: string]: Game[] });
  }, [selectedCategory, searchQuery, displayLocale, GAMES]);

  return {
    deviceId, locale, setLocale, t, supportedLocales, getLocaleLabel,
    currentView, setCurrentView, pageDirection, wallet, setWallet, transactions, setTransactions,
    rechargePackages, setRechargePackages, isRecharging, setIsRecharging,
    isRecording, setIsRecording, recordingTime, setRecordingTime,
    pushNotificationsEnabled, setPushNotificationsEnabled, cacheSize, setCacheSize,
    isAuthenticated, setIsAuthenticated, isAuthenticatedRef, authToken, setAuthToken,
    authUser, setAuthUser, authSessionReady,
    showAuthModal, setShowAuthModal, authMode, setAuthMode, authEmail, setAuthEmail,
    authLoginMethod, setAuthLoginMethod, authPassword, setAuthPassword,
    authEmailCode, setAuthEmailCode, authCodeCooldown, authCodeSending,
    authUsername, setAuthUsername, authStatus, setAuthStatus,
    toastMessage, setToastMessage, companionRankings, setCompanionRankings,
    rankingsLoading, setRankingsLoading, rankingsError, setRankingsError,
    rankingSortBy, setRankingSortBy, showRankingModal, setShowRankingModal,
    expandedRankingId, setExpandedRankingId, pendingNavigationRef, authTokenRef,
    fetchWallet, fetchTransactions, fetchPackages, fetchCompanionRankings, sortedRankings,
    openAuthModal, openAdminAuthModal, notify, requireAuthAction, handleLogout,
    handleSendAuthEmailCode, handleAuthSubmit, handleRecharge, enterFromWelcome,
    selectedCategory, setSelectedCategory, searchQuery, setSearchQuery, selectedGame, setSelectedGame,
    selectedServiceCategory, setSelectedServiceCategory, applicationDetails, setApplicationDetails,
    selectedEPal, setSelectedEPal, selectedPost, setSelectedPost, showGiftPanel, setShowGiftPanel,
    selectedGiftId, setSelectedGiftId, giftQuantity, setGiftQuantity, showQuantitySelector, setShowQuantitySelector,
    userCoins, setUserCoins, userDiamonds, setUserDiamonds, withdrawAmount, setWithdrawAmount,
    withdrawAddress, setWithdrawAddress, withdrawSubmitting, setWithdrawSubmitting,
    userRole, setUserRole, isPlayerOnline, setIsPlayerOnline, playerApplicationStatus, setPlayerApplicationStatus,
    myCompanion, myCompanionError, myCompanionLoading, recordCompanionApplication, setCompanionStatusRefresh,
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
    chatSessions, setChatSessions, chatTarget, imOrders, setImOrders, showOngoingOrderWarning, setShowOngoingOrderWarning,
    currentMessages, setCurrentMessages, messageInput, setMessageInput, selectedOrder, setSelectedOrder,
    showOrderDetailModal, setShowOrderDetailModal, showImServiceCards, setShowImServiceCards,
    showReviewModal, setShowReviewModal, reviewRating, setReviewRating, reviewTags, setReviewTags, reviewFeedback, setReviewFeedback,
    orderListSelection, setOrderListSelection,
    orderTab, setOrderTab, userStatus, setUserStatus, showStatusModal, setShowStatusModal, viewHistory, setViewHistory,
    contactsTab, setContactsTab, communityTab, setCommunityTab, showFullSearch, setShowFullSearch,
    fullSearchQuery, setFullSearchQuery, fullSearchResults, setFullSearchResults,
    copied, setCopied, followedEPals, followersOfMe, mutualFollowers, blockedUsers, profilesForContacts, blockedAccounts: relationships.blocked, relationshipStatus, retryRelationships,
    relationProfile, openCommunityProfile, changeRelationship, pendingRelations, profilePosts, profileReadState, retryProfileRead, communityCommentFocus,
    communityStatus, postStatus, setCommunityRefresh, setPostRefresh, restoreCommunityFeedScroll,
    publishCommunityPost, deleteCommunityPost, deleteCommunityComment, likeCommunityPost, likeCommunityComment, commentOnCommunityPost,
    filteredPosts, toggleFollow, confirmUnfollow, copyToClipboard, observer, lastElementRef, legendEPals,
    navigateTo, handleBack, loadMore, toggleFavorite, handlePlayToggle, allSortedGames, favoritedGames, alphabet, groupedGames,
    EPALS, GAMES, POSTS, discoveryStatus, reloadDiscovery, detailStatus, reloadDetail,
  };
}

export type AppState = ReturnType<typeof useAppState>;

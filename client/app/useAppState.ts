import { useSourceCopy } from '../i18n/sourceCopy';
import { RECHARGE_CLOSED, rechargeCopy, rechargeFailureText } from '../components/rechargeCopy';
import { createEmptyApplicationDraft, useWalletAndApplication } from './state/useWalletAndApplication';

export { createEmptyApplicationDraft };
import { useCompanionDiscovery } from './state/useCompanionDiscovery';
import { useScreenState } from './state/useScreenState';
import { useCompanionRankings } from './state/useCompanionRankings';
import { useGameDirectory } from './state/useGameDirectory';
import { getPageDirection, type PageDirection } from '../router/pageTransition';
import { useRelationships } from '../hooks/useRelationships';
import { socialApi } from '../services/socialApi';
import type { RelationshipAction, SocialPerson } from '@shared/social';
import { useState, useEffect, useMemo, useRef, useCallback, type MouseEvent } from 'react';
import { Category, Game, EPal, Post, Wallet as WalletType, RechargePackage, WalletTransaction } from '@shared/types';
import { GAMES as BASE_GAMES } from '../constants';
import { safeAvatar, toEPal } from './companionDiscovery';
import { ApiResponseError } from '@shared/apiClient';
import { communityApi, type CommunityPageQuery } from '../services/communityApi';
import { takeSharedPostId } from './sharedPostLink';
import type { ModerationTargetType } from '@shared/moderation';
import { moderationCopy } from '../original/moderationCopy';
import { businessApi, type AuthSession, type AuthUser } from '../services/businessApi';
import { welcomeCopy } from '../components/auth/welcomeCopy';
import { useI18n } from '../i18n/I18nProvider';
import { useDeviceId } from '../hooks/useDeviceId';
import { type View, BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../router/routes';
import { onSessionEvent, refreshDueAt, refreshSessionNow, sessionClosed, sessionEnded, sessionGuard, sessionReplaced, sessionStarted, tokenSubject } from '../services/sessionRefresh';
import { viewRequiresAuth } from '../router/guards';
import { useUiStore } from '../stores/uiStore';
import { createToast } from './toastTimer';
import { resolveOrderContext } from '../lib/resolveOrderContext';

export type OrderListSelection = {
  userId: string;
  owner?: 'buyer' | 'customer';
  /** IN_SERVICE is the "Ongoing" filter: every accepted order that has not finished. */
  status?: 'ALL' | 'IN_SERVICE' | 'DISPUTED' | 'COMPLETED';
};

export function useAppState() {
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
  const rankingState = useCompanionRankings({ t });
  const { fetchCompanionRankings, setCompanionRankings, setRankingsError, setRankingsLoading } = rankingState;
  const pendingNavigationRef = useRef<{ view: View; data?: any } | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const stopRestoreRetry = useRef<(() => void) | null>(null);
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
        // Only an answer that says the session is over clears it. When the server cannot be
        // reached or fails, the stored session is kept and tried again.
        const signedOut = (forget: boolean) => {
          if (forget) {
            localStorage.removeItem(BUSINESS_TOKEN_KEY);
            sessionStorage.removeItem(BUSINESS_UI_AUTH_KEY);
          }
          setIsAuthenticated(false);
          isAuthenticatedRef.current = false;
          setAuthToken(null);
          authTokenRef.current = null;
          setAuthUser(null);
        };
        const load = async (): Promise<'ok' | 'over' | 'retry' | 'gone'> => {
          try {
            // The fetch wrapper has already refreshed an expired token once by the time this fails.
            const used = localStorage.getItem(BUSINESS_TOKEN_KEY);
            // Signed out (here or in another tab) while this was waiting: nothing to restore.
            if (used === null) return 'gone';
            const stillCurrent = sessionGuard(used);
            const user = await businessApi.getSession(used);
            if (cancelled) return 'ok';
            // The answer describes the session as it was when the request left. If the tab signed
            // out or in since, or the browser now holds another account, it is not shown.
            if (!stillCurrent()) return isAuthenticatedRef.current && authTokenRef.current !== token ? 'ok' : 'gone';
            const current = localStorage.getItem(BUSINESS_TOKEN_KEY) ?? used;
            setIsAuthenticated(true);
            isAuthenticatedRef.current = true;
            setAuthToken(current);
            authTokenRef.current = current;
            setAuthUser(user);
            return 'ok';
          } catch (error) {
            const code = error instanceof Error ? error.message : '';
            if (sessionReplaced()) { window.location.reload(); return 'ok'; }
            return code === 'AUTH_USER_NOT_FOUND' || (code === 'AUTH_UNAUTHORIZED' && sessionEnded()) ? 'over' : 'retry';
          }
        };
        let outcome = await load();
        for (const wait of [1_000, 2_000]) {
          if (cancelled || outcome !== 'retry') break;
          await new Promise(resolve => setTimeout(resolve, wait));
          outcome = await load();
        }
        if (cancelled) return;
        if (outcome === 'over') signedOut(true);
        if (outcome === 'gone') signedOut(false);
        if (outcome === 'retry') {
          // Still unreachable: show the signed-out screen without forgetting the session, and keep
          // trying in the background and when the connection returns.
          signedOut(false);
          const retry = async () => {
            if (cancelled || isAuthenticatedRef.current || localStorage.getItem(BUSINESS_TOKEN_KEY) === null) return stop();
            const next = await load();
            if (next === 'retry') return;
            stop();
            if (next === 'over' && !cancelled) signedOut(true);
            if (next === 'gone' && !cancelled && !isAuthenticatedRef.current) signedOut(false);
          };
          const timer = window.setInterval(() => void retry(), 10_000);
          const online = () => void retry();
          const stop = () => { window.clearInterval(timer); window.removeEventListener('online', online); };
          window.addEventListener('online', online);
          stopRestoreRetry.current = stop;
        }
      } else {
        setAuthUser(null);
      }
      if (!cancelled) setAuthSessionReady(true);
    };
    void restoreSession();
    return () => {
      cancelled = true;
      stopRestoreRetry.current?.();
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
  }, [isAuthenticated, authToken, fetchCompanionRankings, fetchWallet, fetchTransactions, setCompanionRankings, setRankingsError, setRankingsLoading]);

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

  // One timer for the whole app: a new toast cancels the previous hide, so it is never cut short.
  const notify = useRef(createToast(message => {
    setToastMessage(message);
    useUiStore.getState().setToastMessage(message);
  })).current;

  const requireAuthAction = (statusText?: string) => {
    if (isAuthenticatedRef.current) return true;
    openAuthModal(statusText || t('auth.loginRequired'));
    return false;
  };

  const handleLogout = async () => {
    const token = authTokenRef.current ?? authToken;
    // The session ends now, before the server answers: no refresh for it is started or stored from
    // here on, and other tabs follow through the storage event. Whatever the browser holds after
    // this point is a later sign-in and is left alone.
    sessionClosed();
    const stored = localStorage.getItem(BUSINESS_TOKEN_KEY);
    if (stored !== null && (stored === token || tokenSubject(stored) === null || tokenSubject(stored) === tokenSubject(token))) {
      localStorage.removeItem(BUSINESS_TOKEN_KEY);
    }
    if (token) {
      try {
        await businessApi.logout(token);
      } catch {
        // Keep local logout regardless of network/session errors.
      }
    }
    // A sign-in made in this tab while the request was under way is kept.
    if (isAuthenticatedRef.current && authTokenRef.current !== token) return;
    clearLocalSession();
  };

  /** Ends the session in this tab only: no request to the server, no change to what other tabs share. */
  const clearLocalSession = () => {
    sessionClosed();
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
    setFeedbackRouteTarget(null);
    setCurrentMessages([]);
    setChatSessions([]);
    setImOrders([]);
    setMessageInput('');
    setShowOrderDetailModal(false);
    setShowReviewModal(false);
    setShowOngoingOrderWarning(false);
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
    session: AuthSession,
    wantsAdmin: boolean,
  ) => {
    if (wantsAdmin && session.user.role !== 'ADMIN') {
      adminLoginIntentRef.current = false;
      setAuthStatus(t('admin.login.notAdmin'));
      return;
    }

    sessionStarted();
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

  const enterFromWelcome = (session: AuthSession) => {
    pendingNavigationRef.current = null;
    finishAuthSession(session, false);
  };

  const applySessionUpdate = useCallback((session: AuthSession) => {
    sessionStarted();
    localStorage.setItem(BUSINESS_TOKEN_KEY, session.token);
    sessionStorage.setItem(BUSINESS_UI_AUTH_KEY, '1');
    setIsAuthenticated(true);
    isAuthenticatedRef.current = true;
    setAuthToken(session.token);
    authTokenRef.current = session.token;
    setAuthUser(session.user);
  }, []);

  const clearLocalSessionRef = useRef(clearLocalSession);
  clearLocalSessionRef.current = clearLocalSession;

  // The browser's session changed, here or in another tab.
  useEffect(() => onSessionEvent(event => {
    if (!isAuthenticatedRef.current) return;
    if (event.type === 'ended') {
      // Signed out elsewhere, or the server refused the refresh. The shared token is already gone
      // or dead, so nothing is sent: a sign-out request could end someone else's new session.
      if (localStorage.getItem(BUSINESS_TOKEN_KEY) === authTokenRef.current) localStorage.removeItem(BUSINESS_TOKEN_KEY);
      clearLocalSessionRef.current();
    } else if (event.type === 'replaced' || tokenSubject(event.token) !== tokenSubject(authTokenRef.current)) {
      // Another account now owns the browser's session. Reloading stops every pending request of
      // the old one and loads the new identity from scratch.
      window.location.reload();
    } else if (authTokenRef.current !== event.token) {
      authTokenRef.current = event.token;
      setAuthToken(event.token);
    }
  }), []);

  // Refresh shortly before the access token expires. Only a refused refresh signs the user out;
  // when the server cannot be reached the same token is tried again.
  useEffect(() => {
    if (!authToken) return;
    let stopped = false;
    let timer = 0;
    const attempt = async () => {
      if (stopped || authTokenRef.current !== authToken) return;
      // A refused refresh and a replaced session reach the listener above.
      const result = await refreshSessionNow(authToken);
      if (stopped || authTokenRef.current !== authToken) return;
      if (result.status === 'unavailable') timer = window.setTimeout(attempt, 5_000);
    };
    const schedule = () => {
      const dueAt = refreshDueAt(authToken);
      if (dueAt === null) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(attempt, Math.max(0, dueAt - Date.now()));
    };
    // Timers are throttled in background tabs, so check again when the tab is looked at.
    const wake = () => {
      if (document.visibilityState === 'visible' && (refreshDueAt(authToken) ?? Infinity) <= Date.now()) void attempt();
    };
    schedule();
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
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
        const result = await businessApi.loginWithEmailCode(
          authEmail,
          authEmailCode,
          authUsername || undefined,
          deviceId || undefined,
        );
        if ('kind' in result) {
          setAuthStatus(welcomeCopy[locale === 'ar' ? 'ar' : locale === 'tr' ? 'tr' : 'en'].accountUnavailable);
          return;
        }
        finishAuthSession(result, wantsAdmin);
        return;
      }

      if (authMode === 'REGISTER' && !wantsAdmin) {
        await businessApi.register(authUsername, authEmail, authPassword, deviceId || undefined);
      }
      const result = await businessApi.login(authEmail, authPassword, deviceId || undefined);
      if ('kind' in result) {
        setAuthStatus(welcomeCopy[locale === 'ar' ? 'ar' : locale === 'tr' ? 'tr' : 'en'].accountUnavailable);
        return;
      }
      finishAuthSession(result, wantsAdmin);
    } catch (error) {
      setAuthStatus((error as Error).message);
    }
  };

  // Set in the same tick as the tap: `isRecharging` only reaches the buttons after a render,
  // so two taps in one frame would otherwise both start a recharge.
  const rechargeInFlight = useRef(false);
  const handleRecharge = async (pkg: RechargePackage, method: 'GOOGLE_PAY' | 'APPLE_PAY') => {
    if (rechargeInFlight.current) return;
    if (!requireAuthAction(t('auth.loginRequired'))) return;
    const token = authTokenRef.current;
    if (!token) {
      openAuthModal(t('auth.loginRequired'));
      return;
    }
    rechargeInFlight.current = true;
    setIsRecharging(true);
    const stillCurrent = () => authTokenRef.current === token;
    try {
      const policy = await businessApi.getMoneyPolicy();
      if (!stillCurrent()) return;
      if (policy.rechargeMode !== 'sandbox') throw new Error(RECHARGE_CLOSED);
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
        notify(rechargeCopy[locale].held);
        navigateTo('WALLET');
      }
    } catch (err) {
      if (!stillCurrent()) return;
      await fetchPackages();
      notify(rechargeFailureText(locale, err));
    } finally {
      rechargeInFlight.current = false;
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
  const [profilePostsStatus, setProfilePostsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [profilePostsVersion, setProfilePostsVersion] = useState(0);
  const retryProfilePosts = () => setProfilePostsVersion(value => value + 1);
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
  // The feed's search box; the server matches post text and author names once typing pauses.
  const [communitySearch, setCommunitySearch] = useState('');
  const [communityQuery, setCommunityQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setCommunityQuery(communitySearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [communitySearch]);
  // The feed is read a page at a time; this is where the next one starts (null: nothing more).
  const [communityCursor, setCommunityCursor] = useState<string | null>(null);
  const [communityMore, setCommunityMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const communityPage = useRef<{ key: string; cursor: string | null; loading: boolean }>({ key: '', cursor: null, loading: false });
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

  // The server filters and orders the feed: the tab, the game and the search words.
  const communityFilter = useMemo(() => ({
    feed: ({ TRENDING: 'hot', LATEST: 'latest', FOLLOWING: 'following' } as const)[communityTab],
    ...(selectedGame ? { gameId: selectedGame.id } : {}),
    ...(communityQuery ? { q: communityQuery } : {}),
  }), [communityTab, selectedGame, communityQuery]);
  const communityKey = JSON.stringify(communityFilter);

  useEffect(() => {
    if (currentView !== 'COMMUNITY' || !authToken) return;
    let active = true;
    const revision = communityRevision.current;
    const filter = JSON.parse(communityKey) as typeof communityFilter;
    communityPage.current = { key: communityKey, cursor: null, loading: false };
    setCommunityStatus('loading');
    setCommunityMore('idle');
    void communityApi.page(authToken, filter).then(page => {
      if (!active || authTokenRef.current !== authToken) return;
      if (revision === communityRevision.current) setPosts(page.items);
      communityPage.current = { key: communityKey, cursor: page.nextCursor, loading: false };
      setCommunityCursor(page.nextCursor);
      setCommunityStatus('ready');
    }).catch(() => { if (active) setCommunityStatus('error'); });
    return () => { active = false; };
  }, [currentView, authToken, communityRefresh, communityKey, followingFeedKey]);

  /** The next page of the feed, when its end scrolls into view. */
  const loadMoreCommunity = useCallback(async () => {
    const token = authTokenRef.current;
    const { key, cursor, loading } = communityPage.current;
    if (!token || !cursor || loading || key !== communityKey) return;
    communityPage.current = { key, cursor, loading: true };
    setCommunityMore('loading');
    try {
      const page = await communityApi.page(token, { ...(JSON.parse(key) as CommunityPageQuery), cursor });
      if (communityPage.current.key !== key || authTokenRef.current !== token) return;
      setPosts(posts => [...posts, ...page.items.filter(post => !posts.some(row => row.id === post.id))]);
      communityPage.current = { key, cursor: page.nextCursor, loading: false };
      setCommunityCursor(page.nextCursor);
      setCommunityMore('idle');
    } catch (error) {
      if (communityPage.current.key !== key) return;
      communityPage.current = { key, cursor, loading: false };
      // The page the cursor pointed into has expired on the server: read the feed again from the top.
      if (error instanceof ApiResponseError && error.message === 'COMMUNITY_PAGE_INVALID') {
        setCommunityMore('idle');
        setCommunityRefresh(value => value + 1);
      } else setCommunityMore('error');
    }
  }, [communityKey]);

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

  // A shared post link opens that post once the user is signed in; one they may not read shows as unavailable.
  useEffect(() => {
    if (!authToken) return;
    const postId = takeSharedPostId();
    if (!postId) return;
    communityApi.detail(authToken, postId)
      .then(post => { if (authTokenRef.current === authToken) navigateTo('POST_DETAIL', { post }); })
      .catch(() => { if (authTokenRef.current === authToken) navigateTo('POST_DETAIL', { post: null }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  async function likeCommunityPost(post: Post, liked: boolean) {
    await applyCommunityWrite(post.id, token => communityApi.like(token, post.id, liked));
  }

  /** Adds the post to (or takes it out of) the user's own favourites; only they see the mark. */
  async function favoriteCommunityPost(post: Post, favorited: boolean) {
    const token = authTokenRef.current;
    if (!token) return;
    try {
      const result = await communityApi.favorite(token, post.id, favorited);
      const mark = (row: Post) => row.id === result.id ? { ...row, isFavorited: result.isFavorited } : row;
      setPosts(rows => rows.map(mark));
      setProfilePosts(rows => rows.map(mark));
      setSelectedPost(current => current ? mark(current) : current);
      notify(result.isFavorited ? localizeStatic('Added to favourites.', 'تمت الإضافة إلى المفضلة.') : localizeStatic('Removed from favourites.', 'تمت الإزالة من المفضلة.'));
    } catch {
      notify(localizeStatic('Could not update favourites. Try again.', 'تعذّر تحديث المفضلة. حاول مجدداً.'));
    }
  }

  /**
   * Shares a link to the post: the phone's share sheet where there is one, otherwise the link is
   * copied. The server gives the path; the address is this site's own.
   */
  async function shareCommunityPost(post: Post) {
    const token = authTokenRef.current;
    if (!token) return;
    let url: string;
    try {
      url = new URL((await communityApi.share(token, post.id)).url, window.location.origin).href;
    } catch {
      notify(localizeStatic('Could not create a link. Try again.', 'تعذّر إنشاء الرابط. حاول مجدداً.'));
      return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        // Closing the share sheet is not a failure.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      notify(localizeStatic('Link copied.', 'تم نسخ الرابط.'));
    } catch {
      notify(localizeStatic('Could not copy the link.', 'تعذّر نسخ الرابط.'));
    }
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

  async function submitModerationAppeal(input: { targetType: ModerationTargetType; targetId: string; postId: string; reason: string }) {
    const token = authTokenRef.current;
    if (!token) throw new Error('Missing session');
    await socialApi.submitAppeal(token, input);
    if (authTokenRef.current !== token) return;
    const updated = await communityApi.detail(token, input.postId);
    if (authTokenRef.current !== token) return;
    communityRevision.current++;
    setPosts(rows => rows.map(row => row.id === updated.id ? updated : row));
    setProfilePosts(rows => rows.map(row => row.id === updated.id ? updated : row));
    setSelectedPost(current => current?.id === updated.id ? updated : current);
    notify(moderationCopy(locale).appealSubmittedToast);
  }

  const walletState = useWalletAndApplication({ authToken, authUser, currentView, selectedPost });
  const { setFocusCommentInput, setPlayerApplicationData, setPlayerApplicationStep } = walletState;

  const screenState = useScreenState();
  const { activeServiceId, epalToUnfollow, favorites, imOrders, loadingMore, playingEPalId, setActiveServiceId, setChatSessions, setChatTarget, setCurrentMessages, setEpalToUnfollow, setFavorites, setFeedbackRouteTarget, setImOrders, setImSearchQuery, setImTab, setIsImSearchExpanded, setMessageInput, setOrderQuantity, setPlayingEPalId, setProfileTab, setReviewSortOrder, setSelectedCoupon, setSelectedOrder, setSelectedRatingFilter, setSelectedReviewTag, setSelectedVariant, setShowImServiceCards, setShowOngoingOrderWarning, setShowOrderDetailModal, setShowPlaylinkModal, setShowReviewFilterModal, setShowReviewModal, setShowUnfollowModal, setViewHistory, viewHistory } = screenState;
  const discoveryState = useCompanionDiscovery({ authToken, authTokenRef, setActiveServiceId, setGames, setSelectedEPal });
  const { EPALS, detailRequest, reloadDetail, reloadDiscovery, setDetailStatus } = discoveryState;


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

  // Counts page changes, so a page that loads before it opens can tell the user has since gone elsewhere.
  const navigationCount = useRef(0);

  async function openCommunityProfile(id: string) {
    const token = authTokenRef.current;
    if (!token) return;
    const startedAt = navigationCount.current;
    try {
      const person = await socialApi.person(token, relationshipUser(id));
      const detail = person.companionId
        ? toEPal(await businessApi.getCompanion(person.companionId, token))
        : relationshipProfile(person);
      // The profile is fetched first; if another page was opened meanwhile, that page stays.
      if (authTokenRef.current !== token || navigationCount.current !== startedAt) return;
      navigateTo('PROFILE', {
        ...detail, userId: person.id, name: person.name, avatarUrl: safeAvatar(person.avatarUrl),
        bio: person.bio ?? detail.bio, playlinks: person.playlinks,
        canChat: person.canChat, chatCompanionId: person.companionId ?? null,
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
        canChat: person.canChat, chatCompanionId: person.companionId ?? null,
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
    setProfilePostsStatus('loading');
    void communityApi.list(authToken, {author: profileUserId}).then(result => {
      if (!active) return;
      setProfilePosts(result);
      setProfilePostsStatus('ready');
    }).catch(() => { if (active) setProfilePostsStatus('error'); });
    return () => { active = false; };
  }, [authToken, currentView, profileUserId, profilePostsVersion]);

  // The server has already filtered and ordered the feed.
  const filteredPosts = POSTS;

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
    navigationCount.current += 1;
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
    if (view === 'GAME_DETAIL') {
      setSelectedGame(data);
      screenState.setEpalFilters(prev => ({ ...prev, rank: 'ALL', role: 'ALL', platform: 'ALL', server: 'ALL', style: 'ALL' }));
    }
    if (view === 'FEEDBACK') {
      setFeedbackRouteTarget(data && typeof data === 'object' ? { tab: data.tab, ticketId: data.ticketId } : null);
    }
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
        notify(localizeStatic('This companion has no bookable services yet.', 'لا توجد لدى هذا الرفيق خدمات قابلة للحجز بعد.'));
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
    navigationCount.current += 1;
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

  const gameDirectoryState = useGameDirectory({ GAMES, favorites, searchQuery, selectedCategory, locale });
  return {
    ...walletState,
    ...discoveryState,
    ...screenState,
    ...rankingState,
    ...gameDirectoryState,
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
    toastMessage, setToastMessage, 
    pendingNavigationRef, authTokenRef,
    fetchWallet, fetchTransactions, fetchPackages, 
    openAuthModal, openAdminAuthModal, notify, requireAuthAction, handleLogout,
    handleSendAuthEmailCode, handleAuthSubmit, handleRecharge, enterFromWelcome, applySessionUpdate,
    selectedCategory, setSelectedCategory, searchQuery, setSearchQuery, selectedGame, setSelectedGame,
    selectedServiceCategory, setSelectedServiceCategory, applicationDetails, setApplicationDetails,
    selectedEPal, setSelectedEPal, selectedPost, setSelectedPost, 
    communityTab, setCommunityTab, 
    copied, setCopied, followedEPals, followersOfMe, mutualFollowers, blockedUsers, profilesForContacts, blockedAccounts: relationships.blocked, relationshipStatus, retryRelationships,
    relationProfile, openCommunityProfile, changeRelationship, pendingRelations, profilePosts, profilePostsStatus, retryProfilePosts, profileReadState, retryProfileRead, communityCommentFocus,
    communityStatus, postStatus, setCommunityRefresh, setPostRefresh, restoreCommunityFeedScroll,
    communitySearch, setCommunitySearch, communityQuery, communityCursor, communityMore, loadMoreCommunity, favoriteCommunityPost, shareCommunityPost,
    publishCommunityPost, deleteCommunityPost, deleteCommunityComment, likeCommunityPost, likeCommunityComment, commentOnCommunityPost, submitModerationAppeal,
    filteredPosts, toggleFollow, confirmUnfollow, copyToClipboard, observer, lastElementRef, legendEPals,
    navigateTo, handleBack, loadMore, toggleFavorite, handlePlayToggle, 
    GAMES, POSTS, 
  };
}

export type AppState = ReturnType<typeof useAppState>;

import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import type { Notification, Post } from '@shared/types';
import type { ReportAttachmentInput } from '@shared/moderation';
import { normalizeServiceUnit } from '@shared/serviceUnits';
import type { createEmptyApplicationDraft } from '../app/useAppState';

export type ServicePromotion = ReturnType<typeof createEmptyApplicationDraft>['promotion'] & { startDate?: string; endDate?: string };
/** One service in a companion application draft; the form edits it without an id until it is saved. */
export type PlayerServiceDraft = { id: string; serviceName: string; price: number; unit: string; promotion: ServicePromotion };
import { walletDisplayState } from '../components/RegionChangePanel';
import { useApp } from '../app/AppContext';
import { useActiveSessionGuard } from './useActiveSessionGuard';
import { reportAttachmentErrors } from './moderationCopy';
import { safeAvatar } from '../app/companionDiscovery';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { useI18n } from '../i18n/I18nProvider';
import { stopVoice, useVoicePlayer } from '../voice/voicePlayer';
import { businessApi, type BusinessDashboard, type CompanionRanking, type PublicCompanion } from '../services/businessApi';

/** The supplied source owns presentation; only the existing backend owns domain state. */
export function useOriginalBridge() {
 const localizeStatic = useSourceCopy();
  const app = useApp();
  const captureSession = useActiveSessionGuard();
  const [dashboard, setDashboard] = useState<BusinessDashboard | null>(null);
  const [rankings, setRankings] = useState<CompanionRanking[]>([]);
  const [publicProfile, setPublicProfile] = useState<PublicCompanion | null>(null);
  // A greeting never keeps playing on the next page or under another profile.
  useEffect(() => stopVoice, [app.currentView, app.selectedEPal?.id]);
  // The play keys keep their original look, so a recording that fails to play is said in the usual toast.
  const voiceFailed = useVoicePlayer(state => state.status === 'error' ? state.id : null);
  const voiceFailure = useI18n().t('voice.failed');
  const notify = app.notify;
  useEffect(() => { if (voiceFailed) notify(voiceFailure); }, [voiceFailed, voiceFailure, notify]);
  useEffect(() => {
    let active = true;
    setPublicProfile(null);
    if (app.myCompanion?.status === 'APPROVED') businessApi.getCompanion(app.myCompanion.id, app.authToken ?? undefined)
      .then(value => { if (active) setPublicProfile(value); }).catch(() => {});
    return () => { active = false; };
  }, [app.myCompanion?.id, app.myCompanion?.status, app.currentView, app.authToken]);
  useEffect(() => { let active = true; businessApi.listCompanionRankings(app.authToken ?? '', 100).then(rows => { if (active) setRankings(rows); }).catch(() => { if (active) setRankings([]); }); return () => { active = false; }; }, [app.EPALS, app.authToken]);
  const [playerApplicationData, setPlayerApplicationData] = useState({
    ...app.playerApplicationData,
    services: [] as PlayerServiceDraft[],
  });
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    let active = true;
    setDashboard(null);
    if (app.authToken) businessApi.getDashboard(app.authToken)
      .then(value => { if (active) setDashboard(value); }).catch(() => { if (active) setDashboard(null); });
    return () => { active = false; };
  }, [app.authToken, app.currentView, app.wallet?.balance]);
  const unavailable = (..._args: unknown[]) => app.notify(localizeStatic("This feature is not available yet. No changes were saved.", "هذه الميزة غير متاحة بعد. لم يتم حفظ أي تغييرات."));
  const userProfile = useMemo(() => ({
    avatarUrl: safeAvatar(app.authUser?.avatarUrl ?? null), name: app.authUser?.username ?? (localizeStatic("Guest", "زائر")),
    gender: '', birthday: '', region: '', bio: app.myCompanion?.intro ?? '', email: app.authUser?.email ?? '', phone: '',
    linkedAccounts: { Discord: false, Google: false, Facebook: false, Apple: false },
  // eslint-disable-next-line react-hooks/exhaustive-deps -- localizeStatic is derived from app.locale
  }), [app.authUser, app.myCompanion, app.locale]);
  const playerServices = app.myCompanion ? [{
    id: app.myCompanion.id, name: app.myCompanion.gameName, coverName: app.myCompanion.intro,
    coverUrl: app.GAMES.find(game => game.name === app.myCompanion?.gameName)?.imageUrl ?? '/default-cover.svg',
    voiceUrl: '', price: app.myCompanion.hourlyRate, unit: normalizeServiceUnit(app.myCompanion.serviceUnit), rating: publicProfile?.rating ?? '—', reviews: publicProfile?.reviews?.length ?? '—',
    status: app.myCompanion.availability, orders: publicProfile?.completedOrderCount ?? '—',
  }] : [];
  const legendIds = new Set(rankings.filter(row => row.poolTag === 'HIGH_PERFORMING').map(row => row.companionId));
  const newIds = new Set(rankings.filter(row => row.poolTag === 'NEW').map(row => row.companionId));
  const EPALS = app.EPALS.map(epal => ({ ...epal, isLegend: legendIds.has(epal.id) }));
  const handleReportSubmit = async (report: { type: string; description: string; images: ReportAttachmentInput[] }) => {
    if (!app.requireAuthAction() || !app.authToken || !app.selectedEPal) return false;
    const stillCurrent = captureSession();
    try {
      const target = app.selectedEPal;
      await businessApi.submitReport(
        app.authToken,
        target.userId ? 'USER' : 'COMPANION',
        target.userId ?? target.id,
        report.description.trim() ? `${report.type}: ${report.description.trim()}` : report.type,
        report.images.length ? report.images : undefined,
      );
      if (!stillCurrent()) return false;
      app.notify(localizeStatic("Report submitted for review.", "تم إرسال البلاغ للمراجعة."));
      return true;
    } catch (error) {
      if (!stillCurrent()) return false;
      // Refused images are shown inside the report sheet, next to the images themselves.
      if (reportAttachmentErrors.includes((error as Error).message)) return 'attachments-rejected' as const;
      // Never show a raw error code or the browser's own network message.
      app.notify(restrictionMessage(app.locale, error) ?? localizeStatic("Could not submit the report. Try again.", "تعذّر إرسال البلاغ. حاول مجدداً."));
      return false;
    }
  };
  const setIsPlayerOnline = async (value: boolean) => {
    if (!app.authToken || !app.myCompanion) return unavailable();
    const stillCurrent = captureSession();
    try { const result = await businessApi.updateCompanionAvailability(app.authToken, app.myCompanion.id, value ? 'ONLINE' : 'OFFLINE'); if (stillCurrent()) app.recordCompanionApplication(result); }
    catch (error) { if (stillCurrent()) app.notify((error as Error).message); }
  };
  const setUserStatus = async (status: 'ONLINE'|'OFFLINE'|'PLAYING'|'RESTING') => {
    if (!app.authToken || !app.myCompanion || status === 'RESTING') return unavailable();
    const stillCurrent = captureSession();
    try { const result = await businessApi.updateCompanionAvailability(app.authToken,app.myCompanion.id,status==='PLAYING'?'BUSY':status); if (stillCurrent()) app.recordCompanionApplication(result); }
    catch(error) { if (stillCurrent()) app.notify((error as Error).message); }
  };
  return {
    ...app, EPALS, moreEPals: EPALS.filter(row => !row.isLegend), legendEPals: EPALS.filter(row => row.isLegend), newEPals: EPALS.filter(row => newIds.has(row.id)),
    selectedLanguage: (app.locale === 'ar' ? 'Arabic' : 'English') as 'English' | 'Arabic',
    userProfile, userCoins: walletDisplayState(app.wallet).available, userDiamonds: dashboard?.diamondWallet.balance ?? 0, cacheSize: '—',
    playerServices, setPlayerServices: unavailable,
    notifications: [] as Notification[], setNotifications: unavailable,
    playerRanking: null, getLevelBenefits: (..._args: unknown[]) => ({ exposure: 'Unavailable' }), getLevelConfig: () => null,
    setPlayerRanking: unavailable, processWeeklyUpdate: unavailable, handleExchangeDiamonds: unavailable, handleWithdrawDiamonds: unavailable,
    handleStartBind: unavailable, handleSendCode: unavailable, handleVerifyBind: unavailable, handleUnbind: unavailable,
    handleUpdatePassword: unavailable, handleCreatePost: unavailable, handleBlockUser: (id: string) => app.changeRelationship(id, app.blockedUsers.has(id) ? "unblock" : "block"), handleReportSubmit,
    isInteractionBlocked: (id: string) => app.blockedUsers.has(id), allPosts: [] as Post[], setAllPosts: unavailable,
    blockedUsers: app.blockedUsers, setBlockedUsers: unavailable, blockedMeUsers: new Set<string>(),
    toggleFollow: app.toggleFollow, confirmUnfollow: app.confirmUnfollow,
    handlePlayToggle: (_id: string, event: MouseEvent) => { event.stopPropagation(); unavailable(); },
    playerApplicationData, setPlayerApplicationData, submitting, unavailable,
    isPlayerOnline: app.myCompanion?.availability === 'ONLINE', setIsPlayerOnline,
    // A companion's status is their availability. A signed-in user who is not a companion is shown as online.
    userStatus: app.myCompanion?.availability === 'BUSY' ? 'PLAYING' : app.myCompanion?.availability ?? (app.isAuthenticated ? 'ONLINE' : 'OFFLINE'), setUserStatus,
  };
}

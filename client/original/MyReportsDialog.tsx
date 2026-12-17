import { useEffect, useState } from 'react';
import type { MyReportView } from '@shared/moderation';
import { useApp } from '../app/AppContext';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { useSourceCopy } from '../i18n/sourceCopy';
import { businessApi } from '../services/businessApi';
import { CommunityDialog } from './CommunityPostMenu';

const reportStatus = { PENDING: ['Pending', 'قيد المراجعة'], RESOLVED: ['Resolved', 'تمت المعالجة'], DISMISSED: ['Dismissed', 'مرفوض'] };
// What was reported: [English, Arabic]; Turkish comes from the shared source labels.
const reportTarget: Record<MyReportView['targetType'], [string, string]> = {
  USER: ['Account', 'حساب'], ORDER: ['Order', 'طلب'], COMPANION: ['Player', 'لاعب'],
  COMMUNITY_POST: ['Post', 'منشور'], COMMUNITY_COMMENT: ['Comment', 'تعليق'],
};

/**
 * Every report the signed-in user has filed (accounts, players, orders, posts and comments)
 * and its status, newest first. It left the notification center with the 2026-12 redesign;
 * its entry is on the Settings page.
 */
export function MyReportsDialog({ onClose }: { onClose: () => void }) {
  const localizeStatic = useSourceCopy();
  const { authToken } = useApp();
  const [reports, setReports] = useState<MyReportView[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    void businessApi.listMyReports(authToken).then(rows => { if (active) setReports(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [authToken]);

  // The list scrolls inside the dialog, so Close below it stays on screen however long the list is.
  // 9.5rem in its max height = dialog padding + title + Close.
  return <CommunityDialog title={localizeStatic("My reports", "بلاغاتي")} onClose={onClose}>
    {failed ? <p role="alert" className="text-sm text-gray-300">{localizeStatic("Could not complete the action. Try again.", "تعذر إكمال الإجراء. حاول مجددًا.")}</p>
      : !reports ? <p role="status" className="text-sm text-gray-400">{localizeStatic("Loading…", "جارٍ التحميل…")}</p>
      : reports.length === 0 ? <p className="text-sm text-gray-400">{localizeStatic("No reports submitted yet.", "لا توجد بلاغات بعد.")}</p>
      : <ul className="max-h-[calc(85dvh-9.5rem)] divide-y divide-white/10 overflow-y-auto overscroll-contain">{reports.map(report => <li key={report.id} className="flex justify-between gap-3 py-3 text-sm">
        <div>{reportTarget[report.targetType] ? localizeStatic(...reportTarget[report.targetType]) : report.targetType}
          <RelativeEventTime timestamp={report.createdAt} className="block text-xs text-gray-400" /></div>
        <span className="text-purple-200">{reportStatus[report.status] ? localizeStatic(reportStatus[report.status][0], reportStatus[report.status][1]) : report.status}</span>
      </li>)}</ul>}
    <button type="button" className="mt-3 min-h-11 w-full rounded-xl border border-white/15" onClick={onClose}>{localizeStatic("Close", "إغلاق")}</button>
  </CommunityDialog>;
}

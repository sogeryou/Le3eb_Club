import { useEffect, useState } from 'react';
import type { CommunityReport } from '@shared/social';
import { useApp } from '../app/AppContext';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { useSourceCopy } from '../i18n/sourceCopy';
import { socialApi } from '../services/socialApi';
import { CommunityDialog } from './CommunityPostMenu';

const reportStatus = { PENDING: ['Pending', 'قيد المراجعة'], RESOLVED: ['Resolved', 'تمت المعالجة'], DISMISSED: ['Dismissed', 'مرفوض'] };

/**
 * The signed-in user's submitted reports and their status. It left the notification
 * center with the 2026-12 redesign; its entry belongs on the Settings page.
 */
export function MyReportsDialog({ onClose }: { onClose: () => void }) {
  const localizeStatic = useSourceCopy();
  const { authToken } = useApp();
  const [reports, setReports] = useState<CommunityReport[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    void socialApi.reports(authToken).then(rows => { if (active) setReports(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [authToken]);

  return <CommunityDialog title={localizeStatic("My reports", "بلاغاتي")} onClose={onClose}>
    {failed ? <p role="alert" className="text-sm text-gray-300">{localizeStatic("Could not complete the action. Try again.", "تعذر إكمال الإجراء. حاول مجددًا.")}</p>
      : !reports ? <p role="status" className="text-sm text-gray-400">{localizeStatic("Loading…", "جارٍ التحميل…")}</p>
      : reports.length === 0 ? <p className="text-sm text-gray-400">{localizeStatic("No reports submitted yet.", "لا توجد بلاغات بعد.")}</p>
      : <ul className="divide-y divide-white/10">{reports.map(report => <li key={report.id} className="flex justify-between gap-3 py-3 text-sm">
        <div>{report.targetType === 'COMMUNITY_POST' ? (localizeStatic("Post", "منشور")) : report.targetType === 'COMMUNITY_COMMENT' ? (localizeStatic("Comment", "تعليق")) : (localizeStatic("Account", "حساب"))}
          <RelativeEventTime timestamp={report.createdAt} className="block text-xs text-gray-400" /></div>
        <span className="text-purple-200">{reportStatus[report.status] ? localizeStatic(reportStatus[report.status][0], reportStatus[report.status][1]) : report.status}</span>
      </li>)}</ul>}
    <button type="button" className="mt-3 min-h-11 w-full rounded-xl border border-white/15" onClick={onClose}>{localizeStatic("Close", "إغلاق")}</button>
  </CommunityDialog>;
}

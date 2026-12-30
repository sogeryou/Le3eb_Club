import { useState } from 'react';
import { regionButtonClass, regionCall, regionFieldClass } from '../client/components/RegionChangePanel';
import { regions, type Region } from '@shared/regions';
import { useAdminLocale } from './adminLocale';
import { useAdminRegionCopy } from './sharedCopy';

export function CompanionRegionControl({ token, row, onSaved }: { token: string; row: { id: string; region?: Region; updatedAt: number }; onSaved: () => Promise<void> }) {
  const c = useAdminRegionCopy(); const { locale } = useAdminLocale(); const [region, setRegion] = useState<Region>(row.region ?? 'ar');
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false);
  const title = locale === 'ar' ? 'لغة الخدمة / المنطقة' : locale === 'tr' ? 'Hizmet dili / bölge' : locale === 'zh' ? '服务语言 / 区域' : 'Service language / region';
  return <details className="whitespace-normal text-sm"><summary>{title}: {row.region ? c.names[row.region] : c.unplaced}</summary>
    <form className="mt-2 min-w-48 space-y-2" onSubmit={event => { event.preventDefault(); if (busy) return; setBusy(true); setFailed(false);
      void regionCall(token, '/api/admin/companions/' + row.id + '/service-region', { serviceLanguage: region, reason, expectedUpdatedAt: row.updatedAt })
        .then(onSaved).catch(() => setFailed(true)).finally(() => setBusy(false)); }}>
      <label>{title}<select className={regionFieldClass} value={region} onChange={e => setRegion(e.target.value as Region)}>{regions.map(r => <option key={r} value={r}>{c.names[r]}</option>)}</select></label>
      <label>{c.reason}<input className={regionFieldClass} value={reason} onChange={e => setReason(e.target.value)} required maxLength={500} /></label>
      {failed && <p role="alert">{c.failed}</p>}<button className={regionButtonClass} disabled={busy || !reason.trim()}>{c.place}</button>
    </form>
  </details>;
}

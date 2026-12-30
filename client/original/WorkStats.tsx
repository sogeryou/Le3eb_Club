import { useEffect, useState } from 'react';
import { workCopy, workMetrics, workPeriods, workSummary, type PlayerWork, type WorkPeriod } from '@shared/playerWork';
import { useApp } from '../app/AppContext';
import { formatNumber } from '../i18n/format';
import { businessApi } from '../services/businessApi';

export function WorkStats({ token }: { token: string }) {
  const { locale } = useApp();
  const copy = workCopy[locale];
  const [period, setPeriod] = useState<WorkPeriod>('7');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<PlayerWork | 'error'>();
  useEffect(() => {
    let active = true;
    setResult(undefined);
    businessApi.playerWork(token).then(work => { if (active) setResult(work); })
      .catch(() => { if (active) setResult('error'); });
    return () => { active = false; };
  }, [token, attempt]);
  const number = (value: number) => formatNumber(value, locale);
  if (!result) return <p role="status" className="mx-4 mb-3 text-sm text-ink-2">{copy.loading}</p>;
  if (result === 'error') return <button type="button" className="mx-4 mb-3 min-h-11 text-brand-ink" onClick={() => setAttempt(n => n + 1)}>{copy.retry}</button>;
  const { totals, max, points } = workSummary(result, period);
  return <section aria-label={copy.title} className="mx-4 mb-3 rounded-2xl bg-surface-1 p-4">
    <h2 className="font-bold">{copy.title}</h2>
    <div className="my-3 flex gap-1">
      {workPeriods.map(key => <button type="button" key={key} aria-pressed={period === key}
        className={'min-h-11 flex-1 rounded-xl text-sm font-semibold ' + (period === key ? 'bg-brand text-white' : 'text-ink-2 hover:bg-surface-2')}
        onClick={() => setPeriod(key)}>{copy[key]}</button>)}
    </div>
    <dl className="grid grid-cols-2 gap-3">
      {workMetrics.map(key => <div key={key}>
        <dt className="text-sm text-ink-2">{copy[key]}</dt>
        <dd className="text-xl font-bold tabular-nums"><bdi>{number(totals[key])}</bdi></dd>
      </div>)}
      <div className="col-span-2">
        <dt className="text-sm text-ink-2">{copy.diamonds}</dt>
        <dd aria-live="polite" className="text-2xl font-extrabold text-sky-400"><bdi>{number(totals.diamonds)}</bdi></dd>
      </div>
    </dl>
    {max > 0 ? <>
      <div className="mt-3 flex h-14 items-end gap-1">
        {points.map(point => <div key={point.label} title={point.label + ' · ' + number(point.value)}
          className={'max-w-6 flex-1 rounded-t ' + (point.value ? 'bg-brand' : 'bg-surface-2')}
          style={{ height: Math.max(3, point.ratio * 100) + '%' }}>
          <span className="sr-only">{point.label} · {number(point.value)}</span>
        </div>)}
      </div>
      <div className="mt-1 flex justify-between text-xs text-ink-2">
        <bdi>{points[0].label}</bdi>{points.length > 1 && <bdi>{points[points.length - 1].label}</bdi>}
      </div>
    </> : <p className="mt-2 text-sm text-ink-2">{copy.none}</p>}
    <p className="mt-3 text-xs text-ink-2">{copy.note}</p>
  </section>;
}

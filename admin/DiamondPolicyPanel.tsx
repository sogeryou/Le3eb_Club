import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useI18n } from '../client/i18n/I18nProvider';
import { adminMoney, adminNumber, adminTime } from './format';
import { useAdminLocale } from './adminLocale';
import { adminApi, type DiamondPolicyRules, type DiamondPolicyState } from './services/adminApi';
import { fill, withdrawalCopy, withdrawalErrorText } from './withdrawalCopy';

const FIELDS = ['diamondsPerUsd', 'withdrawMinUsd', 'withdrawStepUsd', 'withdrawPlatformFeeRate', 'maxWithdrawDiamonds',
  'withdrawWeeklyLimit', 'exchangeDiamonds', 'exchangeCoins'] as const satisfies readonly (keyof DiamondPolicyRules)[];
const DECIMAL = new Set<keyof DiamondPolicyRules>(['withdrawMinUsd', 'withdrawStepUsd', 'withdrawPlatformFeeRate']);
const field = 'block min-h-11 w-full rounded-xl bg-surface-1 px-3 text-[15px] text-ink outline-none focus-visible:outline-2 focus-visible:outline-brand-ink';
const asText = (rules: DiamondPolicyRules) => Object.fromEntries(FIELDS.map(key => [key, String(rules[key])])) as Record<keyof DiamondPolicyRules, string>;

/** SUPER_ADMIN only: read the diamond rules and save a change against the version that was read. */
export function DiamondPolicyPanel({ token }: { token: string }) {
  const { locale } = useAdminLocale();
  const copy = withdrawalCopy[locale];
  const [policy, setPolicy] = useState<DiamondPolicyState | null>(null);
  const [draft, setDraft] = useState<Record<keyof DiamondPolicyRules, string> | null>(null);
  const [reason, setReason] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const adopt = (value: DiamondPolicyState) => { setPolicy(value); setDraft(asText(value.rules)); };
  const load = useCallback(async () => {
    setFailed(false);
    try { adopt(await adminApi.diamondPolicy(token)); }
    catch { setFailed(true); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  if (failed) return (
    <section aria-label={copy.policyTitle} className="max-w-3xl py-10 text-center text-ink">
      <p role="alert" className="pb-3 text-ink-2">{copy.errors.FAILED}</p>
      <button type="button" className="min-h-11 rounded-xl bg-surface-2 px-4 text-sm font-bold" onClick={() => void load()}>{copy.retry}</button>
    </section>
  );
  if (!policy || !draft) return <p className="py-10 text-center text-ink-2">{copy.loading}</p>;

  // Only the values that differ from the loaded version are sent.
  const changes: Partial<DiamondPolicyRules> = {};
  let invalid = false;
  for (const key of FIELDS) {
    const text = draft[key].trim();
    const value = Number(text);
    if (!text || !Number.isFinite(value) || value < 0 || (!DECIMAL.has(key) && !Number.isInteger(value))) invalid = true;
    else if (value !== policy.rules[key]) changes[key] = value;
  }
  const changed = Object.keys(changes).length > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || invalid || !reason.trim()) return;
    if (!changed) return setNotice({ tone: 'bad', text: copy.noChanges });
    setBusy(true);
    setNotice(null);
    try {
      const saved = await adminApi.updateDiamondPolicy(token, { expectedVersion: policy.version, rules: changes, reason: reason.trim() });
      adopt(saved);
      setReason('');
      setNotice({ tone: 'ok', text: fill(copy.saved, { n: adminNumber(saved.version) }) });
    } catch (error) {
      // After a version conflict the form shows the latest rules, so nothing stale can be saved over them.
      if (error instanceof Error && error.message === 'DIAMOND_POLICY_CONFLICT') await load();
      setNotice({ tone: 'bad', text: withdrawalErrorText(copy, error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={copy.policyTitle} className="max-w-3xl text-ink">
      <h2 className="text-lg font-bold">{copy.policyTitle}</h2>
      <p data-policy-version={policy.version} className="pb-1 text-[13px] font-semibold text-ink-2">{fill(copy.policyVersion, { n: adminNumber(policy.version) })}</p>
      <p className="pb-3 text-[13px] text-ink-2">{copy.policyIntro}</p>
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(key => (
            <label key={key} className="block">
              <span className="block pb-1 text-[13px] font-semibold text-ink-2">{copy.fields[key]}</span>
              <input required dir="ltr" inputMode={DECIMAL.has(key) ? 'decimal' : 'numeric'} name={key} value={draft[key]}
                onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setNotice(null); }} className={field} />
            </label>
          ))}
        </div>
        <label className="block">
          <span className="block pb-1 text-[13px] font-semibold text-ink-2">{copy.reason}</span>
          <textarea required maxLength={500} rows={2} dir="auto" value={reason} onChange={event => setReason(event.target.value)} className={`${field} py-2.5`} />
        </label>
        <p role="status" className={`min-h-5 text-sm ${notice?.tone === 'bad' ? 'text-bad' : 'text-ok'}`}>{notice?.text}</p>
        <button type="submit" disabled={busy || invalid || !changed || !reason.trim()}
          className="min-h-11 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40">{busy ? copy.working : copy.save}</button>
      </form>
    </section>
  );
}

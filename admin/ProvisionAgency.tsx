import { useState, type FormEvent } from 'react';
import { AGENCY_INTRO_MAX, AGENCY_NAME_MAX, AGENCY_NAME_MIN, type AdminAgencySummary } from '../shared/agency';
import { agencyAdminApi } from '../client/services/agencyApi';
import { adminApi } from './services/adminApi';
import { useTx } from './text';
import { useAdminRegionCopy } from './sharedCopy';

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2';
const button = 'rounded-xl bg-purple-600 px-3 py-2 font-semibold text-white disabled:opacity-50';
type Candidate = { id: string; username: string; region: 'ar' | 'en' | 'tr' };

export function ProvisionAgency({ token, onCreated }: { token: string; onCreated: (agency: AdminAgencySummary) => void }) {
  const tx = useTx();
  const regions = useAdminRegionCopy().names;
  const [name, setName] = useState('');
  const [intro, setIntro] = useState('');
  const [id, setId] = useState('');
  const [owner, setOwner] = useState<Candidate>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'owner' | 'save'>();
  const [created, setCreated] = useState<AdminAgencySummary>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(undefined);
    setCreated(undefined);
    setBusy(true);
    try {
      if (!owner) {
        const data = await adminApi.getOperationsUser(token, encodeURIComponent(id.trim())) as {
          user: Candidate & { role: string; accountStatus: string; deletion?: unknown };
        };
        const u = data.user;
        if (!u || u.id !== id.trim() || u.role === 'ADMIN' || u.accountStatus !== 'ACTIVE' || !u.region || u.deletion) {
          setError('owner');
          return;
        }
        setOwner({ id: u.id, username: u.username, region: u.region });
        return;
      }
      const result = await agencyAdminApi.provision(token, { name: name.trim(), intro: intro.trim(), ownerId: owner.id });
      setCreated(result);
      setOwner(undefined);
      setId('');
      setName('');
      setIntro('');
      onCreated(result);
    } catch {
      setError(owner ? 'save' : 'owner');
    } finally { setBusy(false); }
  }

  return <details className="rounded-xl border border-purple-400/30 bg-purple-500/5 p-3">
    <summary className="cursor-pointer text-sm font-bold text-purple-200">{tx('平台创建公会')}</summary>
    <form className="mt-3 grid gap-3" onSubmit={submit}>
      {owner ? <>
        <strong><bdi>{name.trim()}</bdi></strong>
        <p className="break-words">{intro}</p>
        <p>{tx('指定会长的用户 ID')} · <bdi>{owner.username}</bdi> · <bdi>{owner.id}</bdi> · {regions[owner.region]}</p>
        <p>{tx('公会将使用会长所在分区。')}</p>
        <button type="button" disabled={busy} onClick={() => { setOwner(undefined); setError(undefined); }}>{tx('重新填写')}</button>
      </> : <>
        <label>{tx('公会名称')}<input className={input} required minLength={AGENCY_NAME_MIN} maxLength={AGENCY_NAME_MAX}
          value={name} onChange={e => setName(e.target.value)} disabled={busy} /></label>
        <label>{tx('公会简介')}<textarea className={input} maxLength={AGENCY_INTRO_MAX} value={intro}
          onChange={e => setIntro(e.target.value)} disabled={busy} /></label>
        <label>{tx('指定会长的用户 ID')}<input className={input} dir="ltr" required maxLength={128}
          value={id} onChange={e => setId(e.target.value)} disabled={busy} /></label>
      </>}
      {error && <p role="alert" className="text-rose-300">{error === 'owner'
        ? tx('请选择正常、已分区且未加入公会的非管理员账号。') : tx('创建失败，请核对会长资格、名称及简介后重试。')}</p>}
      {created && <p role="status" className="text-emerald-300">{tx('公会已创建')} · <bdi>{created.name}</bdi> · {created.publicId}</p>}
      <button className={button} disabled={busy || name.trim().length < AGENCY_NAME_MIN || !id.trim()}>
        {owner ? tx('确认创建并任命会长') : tx('核对会长')}
      </button>
    </form>
  </details>;
}

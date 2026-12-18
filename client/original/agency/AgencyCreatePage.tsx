import { useState } from 'react';
import type { AgencyProfile, AgencyProfileInput } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { SheetAction } from '../../components/ui/BottomSheet';
import { useI18n } from '../../i18n/I18nProvider';
import { agencyApi } from '../../services/agencyApi';
import { nonMemberState } from './agencyModel';
import { AgencyLoadState, AgencyPage, AgencyProfileForm, AgencyProfilePreview, AgencyTime, CooldownLine, agencyUi, useNow } from './AgencyParts';
import { useAgencyAction, useAgencyEntry } from './agencyState';

const emptyProfile: AgencyProfile = { name: '', coverUrl: null, intro: '' };

/**
 * Create Agency: name, cover and intro, reviewed by the platform. The same page shows a pending
 * application read-only (with Withdraw) and reopens a rejected one for editing, reason on top.
 */
export function AgencyCreatePage() {
  const { t, locale } = useI18n();
  const { handleBack, notify } = useApp();
  const agency = useAgencyEntry();
  const action = useAgencyAction();
  const [confirming, setConfirming] = useState(false);
  const now = useNow();
  const entry = agency.entry;
  const title = t('agency.create');
  if (!entry) return <AgencyPage title={title}><AgencyLoadState status={agency.status} retry={() => void agency.reload()} /></AgencyPage>;
  if (entry.role !== 'NONE') return <AgencyPage title={title}><p role="status" className={agencyUi.message}>{t('agency.unavailable')}</p></AgencyPage>;

  const token = agency.token;
  const latest = entry.latestApplication?.type === 'CREATE_AGENCY' ? entry.latestApplication : null;
  const state = nonMemberState(entry, now);

  if (latest?.status === 'PENDING_REVIEW') {
    const withdraw = async () => {
      if (!token) return;
      const failure = await action.run('withdraw', async () => {
        await agencyApi.withdrawCreation(token, latest.applicationId, latest.version);
        notify(t('agency.withdrawn'));
        await agency.reload();
      });
      setConfirming(false);
      if (!failure) handleBack();
    };
    return <AgencyPage title={title}>
      <p data-agency-status className={`px-4 pt-2 text-base font-bold ${agencyUi.waiting}`}>{t('agency.status.pending')}</p>
      <p className={`px-4 pb-4 ${agencyUi.meta}`}>{t('agency.submittedAt')} <AgencyTime value={latest.submittedAt} /></p>
      <AgencyProfilePreview profile={latest.profile} />
      {latest.allowedActions.includes('WITHDRAW') && <div className="px-4 pt-6">
        <SheetAction tone="secondary" disabled={Boolean(action.busy)} aria-haspopup="dialog" onClick={() => setConfirming(true)}>{t('agency.withdraw')}</SheetAction>
      </div>}
      <ConfirmDialog open={confirming} busy={Boolean(action.busy)} ar={locale === 'ar'} title={t('agency.withdraw.confirm')}
        onDismiss={() => setConfirming(false)} onConfirm={() => void withdraw()} />
    </AgencyPage>;
  }

  const rejected = latest?.status === 'REJECTED' && latest.allowedActions.includes('RESUBMIT') ? latest : null;
  if (!rejected && !state.canCreate) {
    return <AgencyPage title={title}>
      {state.cooldown && entry.cooldownUntil
        ? <CooldownLine until={entry.cooldownUntil} />
        : <p role="status" className={agencyUi.message}>{t('agency.unavailable')}</p>}
    </AgencyPage>;
  }

  const submit = (input: AgencyProfileInput) => action.run('submit', async () => {
    if (!token) return;
    if (rejected) await agencyApi.resubmitCreation(token, rejected.applicationId, rejected.version, input);
    else await agencyApi.submitCreation(token, input);
    notify(t('agency.create.submitted'));
    await agency.reload();
    handleBack();
  });

  return <AgencyPage title={title}>
    {rejected && <p role="status" className={`px-4 pb-3 pt-1 text-sm leading-relaxed ${agencyUi.refused}`}>
      {t('agency.create.rejected')}{rejected.decision?.reason ? <> {t('agency.reason')}: <bdi dir="auto" className="break-words">{rejected.decision.reason}</bdi></> : null}
    </p>}
    <AgencyProfileForm key={rejected?.applicationId ?? 'new'} initial={rejected?.profile ?? emptyProfile} restrictedCover={Boolean(rejected)} busy={Boolean(action.busy)}
      submitLabel={t(rejected ? 'agency.create.resubmit' : 'agency.create.submit')} onSubmit={submit} />
  </AgencyPage>;
}

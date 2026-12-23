import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { PLAYER_SERVICE_DESC_MAX, PLAYER_SERVICE_NAME_MAX, type PlayerGamePolicy } from '@shared/playerApplications';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PageHeader } from '../../components/PageHeader';
import { SheetAction } from '../../components/ui/BottomSheet';
import { useI18n } from '../../i18n/I18nProvider';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { playerApplicationApi } from '../../services/playerApplicationApi';
import { RowButton, agencyUi } from '../agency/AgencyParts';
import { playerPriceRange } from '../player/playerApplicationModel';
import { usePlayerServiceFlow } from '../player/playerGameFlow';
import {
  checkServiceForm,
  classifyServiceFailure,
  serviceFormFrom,
  servicePatch,
  type ServiceField,
  type ServiceForm,
  type ServiceFormError,
} from '../player/playerServiceModel';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; policy: PlayerGamePolicy };

/**
 * One service of an approved game: add a new one, or change, pause or delete an existing one. The
 * price is checked against the game's current range; a range that changed meanwhile reloads it.
 */
export function PlayerServiceEditPage() {
  const { t, locale } = useI18n();
  const { authToken, handleBack, notify } = useApp();
  const target = usePlayerServiceFlow(state => state.target);
  const ids = useId();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [form, setForm] = useState<ServiceForm>(() => serviceFormFrom(target?.service ?? null));
  const [error, setError] = useState<ServiceFormError | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fields = useRef<Partial<Record<ServiceField, HTMLElement | null>>>({});

  const read = useCallback(async () => {
    if (!authToken || !target) return;
    setLoad({ status: 'loading' });
    try {
      setLoad({ status: 'ready', policy: await playerApplicationApi.policy(authToken, target.gameId) });
    } catch {
      setLoad({ status: 'error' });
    }
  }, [authToken, target]);
  useEffect(() => { void read(); }, [read]);

  if (!target) return null;
  const editing = target.service;
  const ref = (field: ServiceField) => (element: HTMLElement | null) => { fields.current[field] = element; };
  const errorFor = (field: ServiceField) => error?.field === field ? t(error.message, error.values) : null;
  const update = (next: Partial<ServiceForm>, field: ServiceField) => {
    setForm(previous => ({ ...previous, ...next }));
    if (error?.field === field) setError(null);
  };
  const fail = (field: ServiceField, message: ServiceFormError) => {
    setError(message);
    fields.current[field]?.focus();
  };

  const save = async (policy: PlayerGamePolicy) => {
    if (!authToken || busy) return;
    const problem = checkServiceForm(form, policy);
    if (problem) { fail(problem.field, problem); return; }
    const patch = editing ? servicePatch(form, editing, policy) : null;
    if (editing && !patch) { notify(t('player.service.unchanged')); return; }
    setBusy('save');
    try {
      if (editing) {
        await playerApplicationApi.updateService(authToken, editing.serviceId, patch!);
        notify(t('player.service.saved'));
      } else {
        await playerApplicationApi.createService(authToken, target.gameId, {
          name: form.name.trim(), description: form.description.trim(), unit: form.unit as Exclude<ServiceForm['unit'], ''>,
          unitPrice: Number(form.price), policyVersion: policy.policyVersion,
        });
        notify(t('player.service.added'));
      }
      handleBack();
    } catch (failure) {
      const shown = classifyServiceFailure(failure);
      if (shown.kind === 'field') fail(shown.field, { field: shown.field, message: shown.message });
      else notify(t(shown.message));
      if (shown.kind === 'reload') void read();
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!authToken || !editing || busy) return;
    setBusy('delete');
    try {
      await playerApplicationApi.deleteService(authToken, editing.serviceId);
      setDeleting(false);
      notify(t('player.service.deleted'));
      handleBack();
    } catch (failure) {
      setDeleting(false);
      notify(t(classifyServiceFailure(failure).message));
    } finally {
      setBusy(null);
    }
  };

  const title = editing ? t('player.service.titleEdit') : t('player.service.titleAdd');
  return <section className="min-h-screen bg-canvas pb-12 text-ink" data-player-service-form={editing ? 'edit' : 'add'}>
    <PageHeader title={title} onBack={handleBack} sticky />
    <p className={`px-4 pt-2 ${agencyUi.meta}`}><bdi>{target.gameName}</bdi></p>

    {load.status === 'loading' && <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>}
    {load.status === 'error' && <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
      <p>{t('player.games.loadFailed')}</p>
      <RowButton onClick={() => void read()}>{t('player.games.retry')}</RowButton>
    </div>}

    {load.status === 'ready' && (() => {
      const policy = load.policy;
      const range = form.unit ? playerPriceRange(policy, form.unit) : null;
      return <form noValidate className="space-y-4 px-4 pt-4" onSubmit={event => { event.preventDefault(); void save(policy); }}>
        <Field id={ids + 'name'} label={t('player.apply.serviceName')} error={errorFor('name')}>
          <input id={ids + 'name'} ref={ref('name')} dir="auto" maxLength={PLAYER_SERVICE_NAME_MAX} value={form.name}
            aria-invalid={Boolean(errorFor('name'))} onChange={event => update({ name: event.target.value }, 'name')} className={agencyUi.field} />
        </Field>
        <Field id={ids + 'desc'} label={t('player.apply.serviceDescription')} error={errorFor('description')}>
          <textarea id={ids + 'desc'} ref={ref('description')} dir="auto" rows={3} maxLength={PLAYER_SERVICE_DESC_MAX} value={form.description}
            aria-invalid={Boolean(errorFor('description'))} onChange={event => update({ description: event.target.value }, 'description')}
            className={`${agencyUi.field} resize-none`} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id={ids + 'unit'} label={t('player.apply.unit')} error={errorFor('unit')}>
            <select id={ids + 'unit'} ref={ref('unit')} value={form.unit} aria-invalid={Boolean(errorFor('unit'))}
              onChange={event => update({ unit: event.target.value as ServiceForm['unit'] }, 'unit')} className={agencyUi.field}>
              <option value="">{t('player.apply.choose')}</option>
              {policy.allowedUnits.filter(unit => playerPriceRange(policy, unit) || unit === editing?.unit).map(unit =>
                <option key={unit} value={unit}>{localizeServiceUnit(unit, locale)}</option>)}
            </select>
          </Field>
          <Field id={ids + 'price'} label={t('player.apply.price')} error={errorFor('price')}
            hint={range ? t('player.apply.priceRange', { min: range.minCoins, max: range.maxCoins }) : undefined}>
            <input id={ids + 'price'} ref={ref('price')} inputMode="numeric" dir="ltr" value={form.price} aria-invalid={Boolean(errorFor('price'))}
              onChange={event => update({ price: event.target.value.replace(/[^\d.]/g, '') }, 'price')} className={agencyUi.field} />
          </Field>
        </div>
        <div className="pt-2">
          <SheetAction type="submit" disabled={Boolean(busy)}>{busy === 'save' ? t('player.service.saving') : t('player.service.save')}</SheetAction>
        </div>
        {editing && <button type="button" data-player-service-delete disabled={Boolean(busy)} onClick={() => setDeleting(true)}
          className="flex min-h-12 w-full items-center justify-center rounded-[14px] font-bold text-bad transition-colors hover:bg-surface-1 disabled:opacity-35">
          {t('player.service.delete')}
        </button>}
      </form>;
    })()}

    <ConfirmDialog open={deleting} busy={busy === 'delete'} danger
      title={target.lastOfGame ? t('player.service.deleteLastTitle') : t('player.service.delete')}
      description={target.lastOfGame
        ? t('player.service.deleteLastConfirm', { game: '\u2068' + target.gameName + '\u2069' })
        : t('player.service.deleteConfirm')}
      confirmLabel={t('player.service.delete')} cancelLabel={t('player.service.cancel')}
      onDismiss={() => { if (!busy) setDeleting(false); }} onConfirm={() => void remove()} />
  </section>;
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error: string | null; children: ReactNode }) {
  return <div className="space-y-2">
    <label htmlFor={id} className={agencyUi.label}>{label}</label>
    {children}
    {hint && <p className="text-xs text-ink-3">{hint}</p>}
    {error && <p role="alert" className={agencyUi.error}>{error}</p>}
  </div>;
}

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ImagePlus, X } from 'lucide-react';
import {
  PLAYER_COVER_INTRO_MAX,
  PLAYER_IMAGE_MIMES,
  PLAYER_INTRO_MAX,
  PLAYER_INTRO_MIN,
  PLAYER_MAX_SCREENSHOTS_PER_APPLICATION,
  PLAYER_PLAY_STYLE_MAX,
  PLAYER_SERVICE_DESC_MAX,
  PLAYER_SERVICE_NAME_MAX,
  type PlayerDraftDetail,
  type PlayerGamePolicy,
} from '@shared/playerApplications';
import { gameLabel } from '@shared/gameOptions';
import { useApp } from '../../app/AppContext';
import { PageHeader } from '../../components/PageHeader';
import { PrivateImage } from '../../components/PrivateImage';
import { GroupLabel } from '../../components/ui/FlatRows';
import { SheetAction } from '../../components/ui/BottomSheet';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { AgencyApiError } from '../../services/agencyApi';
import { PLAYER_RULES_VERSION, playerApplicationApi, playerOwnImagePath } from '../../services/playerApplicationApi';
import { RowButton, agencyUi } from '../agency/AgencyParts';
import {
  checkPlayerForm,
  classifyPlayerFailure,
  emptyPlayerGameForm,
  playerFormFrom,
  playerPriceRange,
  playerSubmitInput,
  type PlayerFormError,
  type PlayerFormField,
  type PlayerGameForm,
} from '../player/playerApplicationModel';
import { usePlayerGameFlow } from '../player/playerGameFlow';
import { VOICE_MAX_SECONDS, VOICE_MIN_SECONDS } from '@shared/voiceGreeting';
import { VoiceGreetingField } from '../../voice/VoiceGreetingField';

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'closed' }
  | { status: 'ready'; policy: PlayerGamePolicy; draft: PlayerDraftDetail | null; form: PlayerGameForm; coverWasMissing: boolean; hadVoice: boolean };

const notFound = (error: unknown) => error instanceof AgencyApiError && error.status === 404;

/**
 * One game's application: a new game, or an update to an approved game's profile. A refused
 * application comes back filled in from the restored draft, its screenshots included, so nothing has
 * to be uploaded again. An update never touches prices; those stay on Game Services.
 */
export function PlayerGameApplyPage() {
  const { t, locale } = useI18n();
  const { authToken, handleBack, navigateTo, notify } = useApp();
  const target = usePlayerGameFlow(state => state.target);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [form, setForm] = useState<PlayerGameForm>(emptyPlayerGameForm);
  const [error, setError] = useState<PlayerFormError | null>(null);
  const [pageMessage, setPageMessage] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState<'submit' | 'cover' | 'screenshot' | 'voice' | null>(null);
  const previews = useRef(new Map<string, string>());
  const ids = useId();
  const fieldRefs = useRef(new Map<PlayerFormField, HTMLElement>());

  useEffect(() => () => { for (const url of previews.current.values()) URL.revokeObjectURL(url); }, []);
  useEffect(() => { if (!target) navigateTo('ME'); }, [target, navigateTo]);

  const read = useCallback(async () => {
    if (!authToken || !target) return;
    setLoad({ status: 'loading' });
    try {
      const [policy, draft] = await Promise.all([
        playerApplicationApi.policy(authToken, target.gameId),
        playerApplicationApi.gameDraft(authToken, target.type, target.gameId).catch(error => { if (notFound(error)) return null; throw error; }),
      ]);
      if (!policy.enabled) { setLoad({ status: 'closed' }); return; }
      const edit = !draft && target.type === 'EDIT_GAME_PROFILE' ? await playerApplicationApi.gameEdit(authToken, target.gameId) : null;
      const next = playerFormFrom({ draft, edit });
      setForm(next);
      setError(null);
      setLoad({ status: 'ready', policy, draft, form: next, coverWasMissing: target.type === 'EDIT_GAME_PROFILE' && !next.coverImageKey,
        hadVoice: target.type === 'EDIT_GAME_PROFILE' && Boolean(edit?.presentation.voiceGreeting?.audioKey) });
    } catch (error) {
      if (error instanceof AgencyApiError && (error.status === 404 || error.code === 'PLAYER_GAME_NOT_FOUND')) setLoad({ status: 'closed' });
      else setLoad({ status: 'error' });
    }
  }, [authToken, target]);
  useEffect(() => { void read(); }, [read]);

  if (!target) return null;
  const editing = target.type === 'EDIT_GAME_PROFILE';
  const first = target.type === 'FIRST_PLAYER';
  const title = editing ? t('player.apply.titleEdit') : first ? t('player.apply.titleFirst') : t('player.apply.titleAdd');

  const focus = (field: PlayerFormField) => fieldRefs.current.get(field)?.focus();
  const ref = (field: PlayerFormField) => (node: HTMLElement | null) => { if (node) fieldRefs.current.set(field, node); else fieldRefs.current.delete(field); };
  const errorFor = (field: PlayerFormField) => error?.field === field ? t(error.message, error.values) : null;
  const update = (next: (form: PlayerGameForm) => PlayerGameForm, field?: PlayerFormField) => {
    setForm(next);
    if (field && error?.field === field) setError(null);
  };

  const upload = async (file: File | undefined, purpose: 'player_cover' | 'player_game_screenshot') => {
    if (!file || !authToken || busy) return;
    const field: PlayerFormField = purpose === 'player_cover' ? 'cover' : 'screenshots';
    setBusy(purpose === 'player_cover' ? 'cover' : 'screenshot');
    if (error?.field === field) setError(null);
    try {
      const { key } = await playerApplicationApi.uploadImage(authToken, file, purpose);
      previews.current.set(key, URL.createObjectURL(file));
      setForm(previous => purpose === 'player_cover' ? { ...previous, coverImageKey: key }
        : { ...previous, screenshotKeys: [...previous.screenshotKeys, key].slice(0, PLAYER_MAX_SCREENSHOTS_PER_APPLICATION) });
    } catch {
      setError({ field, message: 'player.error.image' });
    } finally {
      setBusy(null);
    }
  };

  const submit = async (policy: PlayerGamePolicy, draft: PlayerDraftDetail | null) => {
    if (!authToken || busy) return;
    setPageMessage(null);
    const invalid = checkPlayerForm(form, policy, target.type);
    if (invalid) { setError(invalid); focus(invalid.field); return; }
    setBusy('submit');
    try {
      await playerApplicationApi.submit(authToken, playerSubmitInput(form, { type: target.type, gameId: target.gameId, policy, draft, rulesVersion: PLAYER_RULES_VERSION }));
      notify(t('player.apply.submitted'));
      // Back to the page that opened the form (Become a Player or Game Services); it reads the new state.
      handleBack();
    } catch (failure) {
      const outcome = classifyPlayerFailure(failure);
      if (outcome.kind === 'field') {
        const field = outcome.field as PlayerFormField;
        setError({ field, message: outcome.message, ...(field === 'voice' ? { values: { min: VOICE_MIN_SECONDS, max: VOICE_MAX_SECONDS } } : {}) });
        focus(field);
      } else {
        setPageMessage(outcome.message);
        if (outcome.kind === 'reload') await read();
      }
    } finally {
      setBusy(null);
    }
  };

  return <section data-player-apply={target.gameId} className="mx-auto min-h-screen max-w-2xl bg-canvas pb-12 text-ink">
    <PageHeader title={title} onBack={handleBack} sticky />
    <p className="px-4 pt-1 text-[15px] font-semibold"><bdi>{target.gameName}</bdi></p>

    {load.status === 'loading' && <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>}
    {load.status === 'error' && <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
      <p>{t('player.games.loadFailed')}</p>
      <RowButton onClick={() => void read()}>{t('player.games.retry')}</RowButton>
    </div>}
    {load.status === 'closed' && <p role="alert" className={agencyUi.message}>{t('player.apply.closed')}</p>}

    {load.status === 'ready' && <form noValidate className="pt-1" onSubmit={event => { event.preventDefault(); void submit(load.policy, load.draft); }}>
      {target.rejectionReason && <p role="status" data-player-rejected className={`px-4 pb-1 pt-2 text-sm leading-relaxed ${agencyUi.refused}`}>
        <span className="break-words">{t('player.apply.rejectedReason', { reason: target.rejectionReason })}</span>
      </p>}
      {load.draft && <p className={`px-4 pt-1 ${agencyUi.note}`}>{t('player.apply.restored')}</p>}
      {editing && <p className={`px-4 pt-1 ${agencyUi.note}`}>{t('player.apply.editNote')}</p>}
      {pageMessage && <p role="alert" className={`px-4 pt-2 ${agencyUi.error}`}>{t(pageMessage)}</p>}

      <GroupLabel>{t('player.apply.details')}</GroupLabel>
      <div className="space-y-4 px-4">
        <Field id={ids + 'account'} label={t('player.apply.account')} optional error={errorFor('gameAccountId')}>
          <input id={ids + 'account'} ref={ref('gameAccountId')} dir="auto" maxLength={64} value={form.details.gameAccountId}
            onChange={event => update(f => ({ ...f, details: { ...f.details, gameAccountId: event.target.value } }), 'gameAccountId')} className={agencyUi.field} />
        </Field>
        {load.policy.fields.filter(rule => rule.visible).map(rule => {
          const id = ids + rule.field;
          const value = form.details[rule.field];
          const set = (next: string) => update(f => ({ ...f, details: { ...f.details, [rule.field]: next } }), rule.field);
          return <Field key={rule.field} id={id} label={gameLabel(rule.field, locale)} optional={!rule.required} error={errorFor(rule.field)}>
            {rule.options?.length && rule.field !== 'style'
              ? <select id={id} ref={ref(rule.field)} value={value} onChange={event => set(event.target.value)} className={agencyUi.field}>
                <option value="">{t('player.apply.choose')}</option>
                {[...rule.options, ...(value && !rule.options.includes(value) ? [value] : [])].map(option =>
                  <option key={option} value={option}>{gameLabel(option, locale)}</option>)}
              </select>
              : <input id={id} ref={ref(rule.field)} aria-invalid={Boolean(errorFor(rule.field)) || undefined} dir="auto" maxLength={rule.field === 'style' ? PLAYER_PLAY_STYLE_MAX : 64} value={value}
                list={rule.options?.length ? id + '-options' : undefined} onChange={event => set(event.target.value)} className={agencyUi.field} />}
            {rule.field === 'style' && rule.options?.length ? <datalist id={id + '-options'}>
              {rule.options.map(option => <option key={option} value={option}>{gameLabel(option, locale)}</option>)}
            </datalist> : null}
          </Field>;
        })}
        <Field id={ids + 'intro'} label={t('player.apply.intro')} error={errorFor('introduction')}
          hint={`${form.details.introduction.trim().length} / ${PLAYER_INTRO_MAX} · ${t('player.apply.introHint', { min: PLAYER_INTRO_MIN, max: PLAYER_INTRO_MAX })}`}>
          <textarea id={ids + 'intro'} ref={ref('introduction')} aria-invalid={Boolean(errorFor('introduction')) || undefined} dir="auto" rows={4} maxLength={PLAYER_INTRO_MAX} value={form.details.introduction}
            onChange={event => update(f => ({ ...f, details: { ...f.details, introduction: event.target.value } }), 'introduction')} className={`${agencyUi.field} resize-none`} />
        </Field>

        <div className="space-y-2" data-player-screenshots>
          <span className={agencyUi.label}>{t('player.apply.screenshots')}{load.policy.screenshotRequired ? '' : ` · ${t('player.apply.optional')}`}</span>
          <p className="text-xs text-ink-3">{t('player.apply.screenshotsHint', { max: PLAYER_MAX_SCREENSHOTS_PER_APPLICATION })}</p>
          <div className="grid grid-cols-4 gap-2">
            {form.screenshotKeys.map((key, index) => <div key={key} className="relative aspect-square overflow-hidden rounded-xl bg-surface-1">
              <OwnImage previewUrl={previews.current.get(key)} imageKey={key} token={authToken} alt={t('player.apply.screenshotAlt', { index: index + 1 })} />
              <button type="button" aria-label={t('player.apply.removeScreenshot', { index: index + 1 })} disabled={Boolean(busy)}
                onClick={() => update(f => ({ ...f, screenshotKeys: f.screenshotKeys.filter(k => k !== key) }), 'screenshots')}
                className="absolute end-1 top-1 grid size-7 place-items-center rounded-full bg-canvas/80 text-ink">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>)}
            {form.screenshotKeys.length < PLAYER_MAX_SCREENSHOTS_PER_APPLICATION && <label
              className={`grid aspect-square cursor-pointer place-items-center rounded-xl bg-surface-1 text-ink-2 outline-2 outline-offset-2 outline-transparent focus-within:outline-brand ${busy ? 'opacity-60' : ''}`}>
              <span className="flex flex-col items-center gap-1 px-1 text-center text-xs">
                <ImagePlus className="size-5" aria-hidden="true" />{busy === 'screenshot' ? t('player.apply.uploading') : t('player.apply.addScreenshot')}
              </span>
              <input ref={ref('screenshots')} type="file" accept={PLAYER_IMAGE_MIMES.join(',')} disabled={Boolean(busy)} className="sr-only"
                aria-label={t('player.apply.addScreenshot')} aria-invalid={Boolean(errorFor('screenshots'))}
                onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void upload(file, 'player_game_screenshot'); }} />
            </label>}
          </div>
          {errorFor('screenshots') && <p role="alert" className={agencyUi.error}>{errorFor('screenshots')}</p>}
        </div>
      </div>

      <GroupLabel>{t('player.apply.cover')}</GroupLabel>
      <div className="space-y-4 px-4">
        {load.coverWasMissing && !form.coverImageKey && <p role="status" data-player-cover-missing className={`text-sm ${agencyUi.waiting}`}>{t('player.apply.coverMissing')}</p>}
        <div className="space-y-2">
          <span className={agencyUi.label}>{t('player.apply.coverImage')}</span>
          <label className={`relative grid aspect-[3/4] w-40 cursor-pointer place-items-center overflow-hidden rounded-xl bg-surface-1 text-ink-2 outline-2 outline-offset-2 outline-transparent focus-within:outline-brand ${busy ? 'opacity-60' : ''}`}>
            {form.coverImageKey && <OwnImage previewUrl={previews.current.get(form.coverImageKey)} imageKey={form.coverImageKey} token={authToken} alt="" absolute />}
            <span className={`relative flex flex-col items-center gap-1 px-2 text-center text-[13px] ${form.coverImageKey ? 'rounded-xl bg-canvas/70 py-1.5 text-ink' : ''}`}>
              <ImagePlus className="size-5" aria-hidden="true" />
              {busy === 'cover' ? t('player.apply.uploading') : form.coverImageKey ? t('player.apply.changeCover') : t('player.apply.uploadCover')}
            </span>
            <input ref={ref('cover')} type="file" accept={PLAYER_IMAGE_MIMES.join(',')} disabled={Boolean(busy)} className="sr-only"
              aria-label={t('player.apply.coverImage')} aria-invalid={Boolean(errorFor('cover'))}
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void upload(file, 'player_cover'); }} />
          </label>
          {errorFor('cover') && <p role="alert" className={agencyUi.error}>{errorFor('cover')}</p>}
        </div>
        <Field id={ids + 'caption'} label={t('player.apply.coverIntro')} error={errorFor('coverIntro')} hint={`${form.coverIntro.trim().length} / ${PLAYER_COVER_INTRO_MAX}`}>
          <input id={ids + 'caption'} ref={ref('coverIntro')} aria-invalid={Boolean(errorFor('coverIntro')) || undefined} dir="auto" maxLength={PLAYER_COVER_INTRO_MAX} value={form.coverIntro}
            onChange={event => update(f => ({ ...f, coverIntro: event.target.value }), 'coverIntro')} className={agencyUi.field} />
        </Field>
        <VoiceGreetingField value={form.voice} token={authToken} required={load.policy.voiceGreetingRequired} replacing={load.hadVoice}
          disabled={Boolean(busy) && busy !== 'voice'} error={errorFor('voice')} inputRef={ref('voice')}
          onChange={voice => update(f => ({ ...f, voice }), 'voice')}
          onBusy={active => setBusy(current => active ? 'voice' : current === 'voice' ? null : current)} />
      </div>

      {!editing && <>
        <GroupLabel>{t('player.apply.service')}</GroupLabel>
        <div className="space-y-4 px-4">
          <Field id={ids + 'sname'} label={t('player.apply.serviceName')} error={errorFor('serviceName')}>
            <input id={ids + 'sname'} ref={ref('serviceName')} aria-invalid={Boolean(errorFor('serviceName')) || undefined} dir="auto" maxLength={PLAYER_SERVICE_NAME_MAX} value={form.service.name}
              onChange={event => update(f => ({ ...f, service: { ...f.service, name: event.target.value } }), 'serviceName')} className={agencyUi.field} />
          </Field>
          <Field id={ids + 'sdesc'} label={t('player.apply.serviceDescription')} error={errorFor('serviceDescription')}>
            <textarea id={ids + 'sdesc'} ref={ref('serviceDescription')} aria-invalid={Boolean(errorFor('serviceDescription')) || undefined} dir="auto" rows={3} maxLength={PLAYER_SERVICE_DESC_MAX} value={form.service.description}
              onChange={event => update(f => ({ ...f, service: { ...f.service, description: event.target.value } }), 'serviceDescription')} className={`${agencyUi.field} resize-none`} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id={ids + 'unit'} label={t('player.apply.unit')} error={errorFor('unit')}>
              <select id={ids + 'unit'} ref={ref('unit')} value={form.service.unit}
                onChange={event => update(f => ({ ...f, service: { ...f.service, unit: event.target.value as PlayerGameForm['service']['unit'] } }), 'unit')} className={agencyUi.field}>
                <option value="">{t('player.apply.choose')}</option>
                {load.policy.allowedUnits.filter(unit => playerPriceRange(load.policy, unit)).map(unit =>
                  <option key={unit} value={unit}>{localizeServiceUnit(unit, locale)}</option>)}
              </select>
            </Field>
            <Field id={ids + 'price'} label={t('player.apply.price')} error={errorFor('price')}
              hint={(() => { const range = form.service.unit ? playerPriceRange(load.policy, form.service.unit) : null; return range ? t('player.apply.priceRange', { min: range.minCoins, max: range.maxCoins }) : undefined; })()}>
              <input id={ids + 'price'} ref={ref('price')} inputMode="numeric" dir="ltr" value={form.service.price}
                onChange={event => update(f => ({ ...f, service: { ...f.service, price: event.target.value.replace(/[^\d.]/g, '') } }), 'price')} className={agencyUi.field} />
            </Field>
          </div>
        </div>
      </>}

      <div className="space-y-4 px-4 pt-6">
        <label className="flex min-h-11 items-start gap-3 text-[14.5px]">
          <input ref={ref('rules')} type="checkbox" checked={form.rulesAccepted} className="mt-1 size-4 accent-[var(--color-brand)]"
            aria-invalid={Boolean(errorFor('rules'))}
            onChange={event => update(f => ({ ...f, rulesAccepted: event.target.checked }), 'rules')} />
          <span>{t('player.apply.rules')}</span>
        </label>
        {errorFor('rules') && <p role="alert" className={agencyUi.error}>{errorFor('rules')}</p>}
        <SheetAction type="submit" disabled={Boolean(busy)}>{busy === 'submit' ? t('player.apply.submitting') : t('player.apply.submit')}</SheetAction>
      </div>
    </form>}
  </section>;
}

function Field({ id, label, optional = false, hint, error, children }: { id: string; label: string; optional?: boolean; hint?: string; error: string | null; children: ReactNode }) {
  const { t } = useI18n();
  return <div className="space-y-2">
    <label htmlFor={id} className={agencyUi.label}>{label}{optional ? ` · ${t('player.apply.optional')}` : ''}</label>
    {children}
    {hint && <p className="text-xs text-ink-3">{hint}</p>}
    {error && <p role="alert" className={agencyUi.error}>{error}</p>}
  </div>;
}

/** A picture just picked is shown from memory; one already on file is read with the sign-in token. */
function OwnImage({ previewUrl, imageKey, token, alt, absolute = false }: { previewUrl?: string; imageKey: string; token: string | null; alt: string; absolute?: boolean }) {
  const className = `${absolute ? 'absolute inset-0 ' : ''}size-full object-cover`;
  return previewUrl ? <img src={previewUrl} alt={alt} className={className} />
    : <PrivateImage src={playerOwnImagePath(imageKey)} token={token} alt={alt} className={className} />;
}

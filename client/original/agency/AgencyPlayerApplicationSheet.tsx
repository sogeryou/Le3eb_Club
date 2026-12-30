import { useEffect, useState, type ReactNode } from 'react';
import type { PlayerApplicationDetail } from '@shared/agency';
import { PrivateImage } from '../../components/PrivateImage';
import { VoiceClip } from '../../voice/VoiceKey';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { GroupLabel } from '../../components/ui/FlatRows';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { agencyApi, agencyErrorStatus } from '../../services/agencyApi';
import { AgencyTime, DetailRows, PersonCell, PersonId, TextButton, agencyUi } from './AgencyParts';

type Loaded = { status: 'loading' } | { status: 'ready'; detail: PlayerApplicationDetail } | { status: 'forbidden' } | { status: 'error' };

const gameFields: [keyof PlayerApplicationDetail['gameDetails'], AgencyMessageKey][] = [
  ['gameAccountId', 'agency.player.account'],
  ['rank', 'agency.player.rank'],
  ['role', 'agency.player.role'],
  ['server', 'agency.player.server'],
  ['platform', 'agency.player.platform'],
  ['style', 'agency.player.style'],
];

/**
 * What a member sent with a player application, for the owner who has to decide on it: the game
 * details, the screenshots and the planned services. It is read fresh each time it opens. The
 * screenshots are private, so they are fetched with the sign-in token. If the owner is no longer
 * allowed to see the application, the sheet says so and shows nothing of it.
 */
export function PlayerApplicationSheet({ token, applicationId, onClose, onGone }: {
  token: string;
  applicationId: string;
  onClose: () => void;
  /** The application can no longer be reviewed from here; the queue should be re-read. */
  onGone: () => void;
}) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    agencyApi.playerApplicationDetail(token, applicationId).then(detail => {
      if (active) setState({ status: 'ready', detail });
    }).catch(error => {
      if (!active) return;
      const status = agencyErrorStatus(error);
      setState({ status: status === 401 || status === 403 || status === 404 ? 'forbidden' : 'error' });
    });
    return () => { active = false; };
  }, [token, applicationId, attempt]);

  const close = state.status === 'forbidden' ? onGone : onClose;
  let body: ReactNode;
  if (state.status === 'loading') body = <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>;
  else if (state.status === 'forbidden') body = <p role="alert" className={agencyUi.message}>{t('agency.player.noAccess')}</p>;
  else if (state.status === 'error') body = <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
    <p>{t('agency.loadFailed')}</p>
    <TextButton className="px-3" onClick={() => setAttempt(value => value + 1)}>{t('agency.retry')}</TextButton>
  </div>;
  else {
    const { detail } = state;
    const game = detail.gameDetails;
    const rows: [string, ReactNode][] = [
      [t('agency.player.game'), <bdi key="game">{detail.gameName}</bdi>],
      ...gameFields.flatMap(([field, label]) => {
        const value = game[field];
        return typeof value === 'string' && value ? [[t(label), <bdi key={field} dir="auto">{value}</bdi>] as [string, ReactNode]] : [];
      }),
      [t('agency.submittedAt'), <AgencyTime key="submitted" value={detail.submittedAt} />],
    ];
    body = <div data-agency-player-detail>
      <div className="px-4 pb-2 pt-1"><PersonCell person={detail.applicant}><PersonId userId={detail.applicant.userId} /></PersonCell></div>
      <DetailRows rows={rows} />
      {game.introduction && <>
        <GroupLabel>{t('agency.player.intro')}</GroupLabel>
        <p dir="auto" className="whitespace-pre-wrap break-words px-4 text-[14.5px] leading-relaxed text-ink">{game.introduction}</p>
      </>}

      <GroupLabel>{t('agency.player.screenshots')}</GroupLabel>
      {game.evidenceAttachments.length === 0
        ? <p className="px-4 text-sm text-ink-2">{t('agency.player.noScreenshots')}</p>
        : <ul className="space-y-2.5 px-4">{game.evidenceAttachments.map((attachment, index) => <li key={attachment.attachmentId}>
          <PrivateImage kind="cover" src={attachment.accessPath} token={token} alt={t('agency.player.screenshotAlt', { index: index + 1 })}
            className="min-h-32 w-full rounded-xl bg-surface-1 object-contain" />
        </li>)}</ul>}

      {(detail.presentation.coverUrl || detail.presentation.coverIntro) && <>
        <GroupLabel>{t('agency.player.cover')}</GroupLabel>
        <div className="space-y-2 px-4">
          {detail.presentation.coverUrl && <PrivateImage kind="cover" src={detail.presentation.coverUrl} token={token} alt=""
            className="aspect-[3/4] w-40 max-w-full rounded-xl bg-surface-1 object-cover" />}
          {detail.presentation.coverIntro && <p dir="auto" className="whitespace-pre-wrap break-words text-[14.5px] text-ink">{detail.presentation.coverIntro}</p>}
        </div>
      </>}

      {detail.presentation.voiceGreeting && <>
        <GroupLabel>{t('voice.review')}</GroupLabel>
        <div className="px-4" data-agency-player-voice>
          <VoiceClip src={detail.presentation.voiceGreeting.accessPath} token={token} durationSec={detail.presentation.voiceGreeting.durationSec} />
        </div>
      </>}

      {detail.services.length > 0 && <>
        <GroupLabel>{t('agency.player.services')}</GroupLabel>
        <ul>{detail.services.map((service, index) => <li key={index} className={`${agencyUi.row} py-2.5`}>
          <p className="flex items-baseline justify-between gap-3 text-[15px] font-semibold">
            <bdi dir="auto" className="min-w-0 break-words">{service.name}</bdi>
            <span className="shrink-0 text-sm text-ink-2"><LocalizedNumber value={service.unitPrice} /> / {localizeServiceUnit(service.unit, locale)}</span>
          </p>
          {service.description && <p dir="auto" className={`whitespace-pre-wrap break-words ${agencyUi.meta}`}>{service.description}</p>}
        </li>)}</ul>
      </>}
    </div>;
  }

  return <BottomSheet open onClose={close} title={t('agency.player.detailTitle')} titleEnd={<TextButton onClick={close} className="px-2">{t('agency.close')}</TextButton>}>
    {body}
  </BottomSheet>;
}

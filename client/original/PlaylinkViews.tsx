import { validOptions, findCatalogGame } from '@shared/games';
import { gameFields, gameLabel } from '@shared/gameOptions';
import { useI18n } from '../i18n/I18nProvider';
import { GameFields } from './GameFields';
import { GameDirectoryGrid } from './GameDirectoryGrid';
import { useSourceCopy } from '../i18n/sourceCopy';
import { PageHeader } from '../components/PageHeader';
import { playlinkNicknameLimit, type PlaylinkFields } from '@shared/personalProfile';
import { SourceLabel } from './SourceLabel';
import { applyCopy } from './applyCopy';
import { clampPlayStyle } from './playStyleInput';
import { wordlistMessage } from '../i18n/wordlistCopy';
import { ResilientImage } from '../components/ResilientImage';
import { useState } from 'react';
import { Plus, Edit2, Send, Trash2 } from 'lucide-react';
import { SettingsSubPage } from './presentationPrimitives';
import { Game, Playlink } from '@shared/types';

export const ManagePlaylinksView = ({
  playlinks,
  onAdd,
  onEdit,
  onDelete,
  onBack
}: {
  playlinks: Playlink[],
  onAdd: () => void,
  onEdit: (id: string) => void,
  onDelete: (id: string) => void,
  onBack: () => void
}) => {
  const copy = useSourceCopy();
  return (
    <SettingsSubPage flush title={copy('Playlinks')} onBack={onBack} rightElement={
      <button
        type="button"
        onClick={onAdd}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2"
      >
        <Plus aria-hidden="true" className="size-6" /><span className="sr-only"><SourceLabel text={"Add Playlink"} /></span>
      </button>}>
      {playlinks.length === 0 ? (
        <div className="px-[30px] py-14 text-center">
          <p className="text-base font-bold text-ink"><SourceLabel text={"No Playlinks Found"} /></p>
          <button
            type="button"
            onClick={onAdd}
            className="mt-4 flex h-12 w-full items-center justify-center rounded-[14px] bg-brand font-bold text-white"
          >
            <SourceLabel text={"Add First Playlink"} />
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-line [&>li]:ms-[72px] [&>li>*]:-ms-[72px] [&>li>*]:w-[calc(100%+72px)]">
          {playlinks.map(link => (
            <li key={link.id}>
              <div className="flex min-h-[54px] items-center gap-3 py-2.5 pe-1.5 ps-4">
                <span className="block size-14 shrink-0 overflow-hidden rounded-[14px]">
                  <ResilientImage src={findCatalogGame(link.id)?.imageUrl ?? '/default-cover.svg'} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink"><bdi>{link.gameName}</bdi></span>
                  <span className="block truncate text-[13.5px] text-ink-2"><bdi>{link.nickname}</bdi></span>
                </span>
                <button
                  type="button"
                  onClick={() => onEdit(link.id)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2"
                >
                  <Edit2 aria-hidden="true" className="size-[18px]" /><span className="sr-only"><SourceLabel text={"Edit Playlink"} /></span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(link.id)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 aria-hidden="true" className="size-[18px]" /><span className="sr-only"><SourceLabel text={"Delete Playlink"} /></span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SettingsSubPage>
  );
};

export const AddPlaylinkView = ({
  links, games,
  busy,
  onSave,
  onBack,
  initialData
}: {
  links: Playlink[], games: Game[],
  busy: boolean,
  /** Resolves to the field the server refused for its wording (`nickname` or `style`), if any. */
  onSave: (gameId: string, link: PlaylinkFields) => Promise<string | undefined | void>,
  onBack: () => void,
  initialData?: Playlink
}) => {
  const copy = useSourceCopy();
  const { locale } = useI18n();
  const [game, setGame] = useState(() => games.find(row => row.id === initialData?.id));
  const existing = links.find(row => row.id === game?.id);
  const [form, setForm] = useState<PlaylinkFields>(() => ({
    nickname: initialData?.nickname ?? '', ...(game && initialData ? validOptions(game, initialData) : {}),
  }));
  // The text the server refused for its wording; the message stays under that input until it changes.
  const [blocked, setBlocked] = useState<{ nickname?: string; style?: string }>({});
  const nicknameBlocked = blocked.nickname !== undefined && blocked.nickname === form.nickname.trim();
  const styleBlocked = blocked.style !== undefined && blocked.style === (form.style ?? '');
  // Play style is free text, so only the picked options can have gone out of date.
  const invalid = existing && game && gameFields.some(key => key !== 'style' && existing[key] != null && !game.options?.[key]?.includes(existing[key]!));
  const hasChoices = !!game && gameFields.some(key => key !== 'style' && game.options?.[key]?.length);
  function select(next: Game) {
    const link = links.find(row => row.id === next.id);
    setForm({ nickname: link?.nickname ?? '', ...validOptions(next, link ?? {}) });
    setGame(next);
    window.scrollTo(0, 0);
  }
  return (
    <div className="flex min-h-screen flex-col bg-canvas pb-24">
      <PageHeader sticky title={copy(game ? 'Playlink Details' : 'Select Game')} backDisabled={busy}
        onBack={game && !initialData ? () => setGame(undefined) : onBack} />
      <div className="px-4">
        {!game ? <GameDirectoryGrid games={games} added={links.map(row => row.id)} onSelect={select} /> : <>
          <div className="flex items-center gap-3 pb-5 pt-2">
            <ResilientImage src={game.imageUrl} className="size-14 shrink-0 rounded-[14px] object-cover" />
            <bdi className="text-base font-semibold text-ink">{game.name}</bdi>
          </div>
          {invalid && <p role="alert" className="pb-4 text-sm text-amber-300">{{
            en: 'Some old options are no longer available. Please select again.',
            ar: 'بعض الخيارات السابقة لم تعد متاحة. يرجى الاختيار مجددًا.',
            tr: 'Bazı eski seçenekler artık geçerli değil. Lütfen yeniden seçin.',
          }[locale]}</p>}
          <label className="block pb-2 text-[13px] font-semibold text-ink-2">
            <SourceLabel text="Game Nickname/ID (Required)" />
            <input required disabled={busy} id="playlink-nickname" dir="auto" maxLength={playlinkNicknameLimit}
              value={form.nickname} onChange={e => setForm({ ...form, nickname: e.target.value })}
              aria-invalid={nicknameBlocked || undefined} aria-describedby={nicknameBlocked ? 'playlink-nickname-error' : undefined}
              className="mt-2 block min-h-[50px] w-full rounded-[14px] bg-surface-1 px-4 text-base font-normal text-ink" />
            {nicknameBlocked && <span role="alert" id="playlink-nickname-error" className="block pt-1.5 text-sm font-normal text-rose-300">{wordlistMessage(locale, 'field')}</span>}
          </label>
          <GameFields game={game} values={form} disabled={busy} prefix="playlink" skip={['style']}
            onChange={(key, value) => setForm({ ...form, [key]: value })} />
          {/* Every game takes a typed play style, up to 20 characters counted the way the server counts them. */}
          <label className={`flex min-h-16 items-center gap-3 text-sm ${hasChoices ? 'border-t border-line' : ''}`}>
            <span className="shrink-0 text-ink">{gameLabel('style', locale)}</span>
            <input id="playlink-style" type="text" disabled={busy} placeholder={applyCopy(locale).stylePlaceholder}
              aria-invalid={styleBlocked || undefined} aria-describedby={styleBlocked ? 'playlink-style-error' : undefined}
              value={form.style ?? ''} onChange={event => setForm({ ...form, style: clampPlayStyle(event.target.value) })}
              className="min-h-11 min-w-0 flex-1 bg-transparent text-end font-semibold text-ink outline-none placeholder:font-medium placeholder:text-ink-3" />
          </label>
          {styleBlocked && <p role="alert" id="playlink-style-error" className="pb-2 text-sm text-rose-300">{wordlistMessage(locale, 'field')}</p>}
          <div className="fixed inset-x-0 bottom-0 z-40 bg-canvas p-4">
            <button disabled={!form.nickname.trim() || busy}
              onClick={async () => {
                const sent = { nickname: form.nickname.trim(), ...validOptions(game, form) };
                const refused = await onSave(game.id, sent);
                if (refused === 'nickname') setBlocked({ nickname: sent.nickname });
                else if (refused === 'style') setBlocked({ style: sent.style ?? '' });
              }}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-brand text-[15px] font-bold text-white disabled:opacity-40">
              <Send className="size-4" /><SourceLabel text={busy ? 'Saving…' : 'Save'} />
            </button>
          </div>
        </>}
      </div>
    </div>
  );
};

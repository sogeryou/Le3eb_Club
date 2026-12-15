import { validOptions, findCatalogGame } from '@shared/games';
import { gameFields, gameLabel } from '@shared/gameOptions';
import { useI18n } from '../i18n/I18nProvider';
import { GameFields } from './GameFields';
import { GameDirectoryGrid } from './GameDirectoryGrid';
import { useBackLabel } from './backLabel';
import { playlinkNicknameLimit, type PlaylinkFields } from '@shared/personalProfile';
import { SourceLabel } from './SourceLabel';
import { applyCopy } from './applyCopy';
import { clampPlayStyle } from './playStyleInput';
import { ResilientImage } from '../components/ResilientImage';
import { useState } from 'react';
import { Gamepad2, ArrowLeft, Plus, Edit2, Send, Trash2 } from 'lucide-react';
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
  const backLabel = useBackLabel();
  return (
    <div className="flex flex-col min-h-screen bg-[#0a0514]">
      <div className="p-4 flex items-center justify-between border-b border-white/5 sticky top-0 bg-[#0a0514]/80 backdrop-blur-md z-30">
        <div className="flex items-center gap-4">
          <button aria-label={backLabel} onClick={onBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/5 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 text-white rtl:rotate-180" />
          </button>
          <h2 className="text-xl font-bold text-white"><SourceLabel text={"Playlinks"} /></h2>
        </div>
        <button
          onClick={onAdd}
          className="min-h-11 min-w-11 grid place-items-center p-2 bg-purple-600 rounded-xl text-white active:scale-95 transition-all shadow-[0_0_15px_rgba(168,85,247,0.4)]"
        >
          <Plus aria-hidden="true" className="w-6 h-6" /><span className="sr-only"><SourceLabel text={"Add Playlink"} /></span>
        </button>
      </div>

      <div className="p-6 space-y-4">
        {playlinks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
            <div className="w-20 h-20 bg-white/5 rounded-3xl flex items-center justify-center border border-white/10">
              <Gamepad2 className="w-10 h-10 text-gray-700" />
            </div>
            <div className="space-y-1">
              <p className="text-white font-bold"><SourceLabel text={"No Playlinks Found"} /></p>
            </div>
            <button
              onClick={onAdd}
              className="px-8 py-3 bg-white/5 border border-white/10 rounded-2xl text-xs font-black uppercase tracking-widest text-purple-400 hover:bg-white/10 transition-all"
            >
              <SourceLabel text={"Add First Playlink"} />
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {playlinks.map(link => (
              <div key={link.id} className="relative group">
                <div className="p-5 bg-white/5 border border-white/10 rounded-3xl flex items-center gap-4 overflow-hidden">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 border border-white/10">
                    <ResilientImage src={findCatalogGame(link.id)?.imageUrl ?? '/default-cover.svg'} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-bold text-sm truncate"><bdi>{link.gameName}</bdi></p>
                    <p className="truncate text-purple-400 font-bold text-xs"><bdi>{link.nickname}</bdi></p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onEdit(link.id)}
                      className="p-3 text-gray-600 hover:text-purple-400 hover:bg-purple-500/10 rounded-2xl transition-all active:scale-90"
                    >
                      <Edit2 aria-hidden="true" className="w-5 h-5" /><span className="sr-only"><SourceLabel text={"Edit Playlink"} /></span>
                    </button>
                    <button
                      onClick={() => onDelete(link.id)}
                      className="p-3 text-gray-600 hover:text-red-400 hover:bg-red-500/10 rounded-2xl transition-all active:scale-90"
                    >
                      <Trash2 aria-hidden="true" className="w-5 h-5" /><span className="sr-only"><SourceLabel text={"Delete Playlink"} /></span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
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
  onSave: (gameId: string, link: PlaylinkFields) => Promise<void>,
  onBack: () => void,
  initialData?: Playlink
}) => {
  const backLabel = useBackLabel();
  const { locale } = useI18n();
  const [game, setGame] = useState(() => games.find(row => row.id === initialData?.id));
  const existing = links.find(row => row.id === game?.id);
  const [form, setForm] = useState<PlaylinkFields>(() => ({
    nickname: initialData?.nickname ?? '', ...(game && initialData ? validOptions(game, initialData) : {}),
  }));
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
    <div className="flex min-h-screen flex-col bg-[#0a0514] pb-24">
      <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-white/5 bg-[#0a0514]/90 px-6 py-4 backdrop-blur-md">
        <button aria-label={backLabel} disabled={busy} onClick={game && !initialData ? () => setGame(undefined) : onBack}
          className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full p-2 hover:bg-white/5">
          <ArrowLeft className="size-6 text-white rtl:rotate-180" />
        </button>
        <h2 className="text-lg font-bold text-white"><SourceLabel text={game ? 'Playlink Details' : 'Select Game'} /></h2>
      </header>
      <div className="px-6">
        {!game ? <GameDirectoryGrid games={games} added={links.map(row => row.id)} onSelect={select} /> : <>
          <div className="flex items-center gap-4 py-6">
            <ResilientImage src={game.imageUrl} className="size-16 shrink-0 rounded-xl object-cover" />
            <bdi className="text-lg font-bold text-white">{game.name}</bdi>
          </div>
          {invalid && <p role="alert" className="pb-4 text-sm text-amber-300">{{
            en: 'Some old options are no longer available. Please select again.',
            ar: 'بعض الخيارات السابقة لم تعد متاحة. يرجى الاختيار مجددًا.',
            tr: 'Bazı eski seçenekler artık geçerli değil. Lütfen yeniden seçin.',
          }[locale]}</p>}
          <label className="block border-b border-white/10 text-sm text-gray-300">
            <SourceLabel text="Game Nickname/ID (Required)" />
            <input required disabled={busy} id="playlink-nickname" dir="auto" maxLength={playlinkNicknameLimit}
              value={form.nickname} onChange={e => setForm({ ...form, nickname: e.target.value })}
              className="block w-full bg-transparent py-4 font-semibold text-white" />
          </label>
          <GameFields game={game} values={form} disabled={busy} prefix="playlink" skip={['style']}
            onChange={(key, value) => setForm({ ...form, [key]: value })} />
          {/* Every game takes a typed play style, up to 20 characters counted the way the server counts them. */}
          <label className={`flex min-h-16 items-center gap-3 text-sm ${hasChoices ? 'border-t border-white/10' : ''}`}>
            <span className="shrink-0 text-gray-300">{gameLabel('style', locale)}</span>
            <input id="playlink-style" type="text" disabled={busy} placeholder={applyCopy(locale).stylePlaceholder}
              value={form.style ?? ''} onChange={event => setForm({ ...form, style: clampPlayStyle(event.target.value) })}
              className="min-h-11 min-w-0 flex-1 bg-transparent text-end font-semibold text-white outline-none placeholder:font-medium placeholder:text-gray-500" />
          </label>
          <div className="fixed inset-x-0 bottom-0 z-40 bg-[#0a0514] p-6">
            <button disabled={!form.nickname.trim() || busy}
              onClick={() => void onSave(game.id, { nickname: form.nickname.trim(), ...validOptions(game, form) })}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-purple-600 py-4 text-sm font-bold text-white disabled:opacity-40">
              <Send className="size-4" /><SourceLabel text={busy ? 'Saving…' : 'Save'} />
            </button>
          </div>
        </>}
      </div>
    </div>
  );
};

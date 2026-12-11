import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { intlLocale } from '../i18n/format';
import { ArrowLeft, Check, Globe, Search } from 'lucide-react';
import type { Game } from '@shared/types';
import { ResilientImage } from '../components/ResilientImage';
import { useCommunityCopy, type CommunityLanguage } from './communityCopy';

export function searchKey(text: string, locale = 'en') {
  return text.toLocaleLowerCase(intlLocale(locale)).normalize('NFKD').replace(/\p{M}/gu, '');
}

export function CommunityGamePicker({ games, selected, defaultLabel, language, onSelect, onClose }: {
  games: Game[];
  selected: Game | null;
  defaultLabel: string;
  language: CommunityLanguage;
  onSelect: (game: Game | null) => void;
  onClose: () => void;
}) {
  const copy = useCommunityCopy(language);
  const { locale } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const words = searchKey(query, locale).trim().split(/\s+/).filter(Boolean);
  const matches = (name: string) => words.every(word => searchKey(name, locale).includes(word));
  const options = [...games].sort((left, right) => left.name.localeCompare(right.name, intlLocale(locale))).filter(game => matches(game.name));
  const showDefault = matches(defaultLabel);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function close() {
    dialogRef.current?.close();
    onClose();
  }

  function select(game: Game | null) {
    onSelect(game);
    close();
  }

  const optionStyle = 'flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm font-semibold hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-purple-400';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="community-game-picker-title"
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-[#0f071a] text-white backdrop:bg-[#0f071a]"
    >
      <div className="sticky top-0 z-10 border-b border-white/10 bg-[#0f071a] pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-2xl px-4 pb-3">
          <div className="flex min-h-16 items-center gap-2">
            <button type="button" onClick={close} aria-label={copy.back} className="grid size-11 place-items-center rounded-xl hover:bg-white/5">
              <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
            </button>
            <h2 id="community-game-picker-title" className="text-xl font-bold">{copy.selectGame}</h2>
          </div>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
            <input type="search" aria-label={copy.searchGames} placeholder={copy.searchGames} value={query} onChange={event => setQuery(event.target.value)} className="min-h-11 w-full rounded-xl border border-white/10 bg-white/5 ps-9 pe-3 text-base placeholder:text-gray-400 focus-visible:outline-2 focus-visible:outline-purple-400" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {!options.length && !showDefault ? (
          <p role="status" className="py-8 text-center text-sm text-gray-300">{copy.noGames}</p>
        ) : (
          <ul className="divide-y divide-white/10">
            {showDefault && (
              <li>
                <button type="button" aria-pressed={!selected} onClick={() => select(null)} className={optionStyle}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-purple-500/15 text-purple-200"><Globe aria-hidden="true" className="size-4" /></span>
                  <span className="flex-1">{defaultLabel}</span>
                  {!selected && <Check aria-hidden="true" className="size-5 text-purple-300" />}
                </button>
              </li>
            )}
            {options.map(game => (
              <li key={game.id}>
                <button type="button" aria-pressed={selected?.id === game.id} onClick={() => select(game)} className={optionStyle}>
                  <ResilientImage src={game.imageUrl} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                  <bdi className="min-w-0 flex-1 break-words">{game.name}</bdi>
                  {selected?.id === game.id && <Check aria-hidden="true" className="size-5 shrink-0 text-purple-300" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}

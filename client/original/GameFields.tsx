import { gameFields, gameLabel, type GameField } from '@shared/gameOptions';
import type { Game } from '@shared/types';
import { useI18n } from '../i18n/I18nProvider';
import { ChevronDown } from 'lucide-react';

export function GameFields({ game, values, onChange, disabled, prefix, empty = '', skip }: {
  game?: Game | null;
  values: Partial<Record<GameField, string>>;
  onChange: (field: GameField, value: string) => void;
  disabled?: boolean;
  prefix: string;
  empty?: string;
  /** Fields the page lays out itself. */
  skip?: readonly GameField[];
}) {
  const { locale } = useI18n();
  return <div className="divide-y divide-white/10">
    {gameFields.map(field => {
      const options = game?.options?.[field];
      if (!options?.length || skip?.includes(field)) return null;
      return <label key={field} className="flex min-h-16 items-center gap-3 text-sm">
        <span className="shrink-0 text-gray-300">{gameLabel(field, locale)}</span>
        <select id={prefix + '-' + field} disabled={disabled} value={values[field] || empty}
          onChange={event => onChange(field, event.target.value)}
          className="min-w-0 flex-1 appearance-none bg-transparent py-4 text-end font-semibold text-white">
          <option value={empty}>{empty ? { en: 'All', ar: 'الكل', tr: 'Tümü' }[locale] : '—'}</option>
          {options.map(value => <option key={value} value={value}>{gameLabel(value, locale)}</option>)}
        </select>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-purple-300" />
      </label>;
    })}
  </div>;
}

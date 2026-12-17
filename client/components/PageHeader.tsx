import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useBackLabel } from '../original/backLabel';

/**
 * Standard page top: a back arrow at the start edge followed by the title.
 * No bordered "Back" button and no centered title (UI rule, 2026-12-12).
 * Geometry follows prototype v4 (.hd): 52px tall, the arrow centred 26px from the edge, an 18px bold
 * title 54px from the edge. The buttons stay 44px for touch, so the side padding is 4px, not 6px.
 */
export function PageHeader({ title, onBack, backDisabled, end, sticky = false }: {
  title: ReactNode;
  onBack: () => void;
  backDisabled?: boolean;
  end?: ReactNode;
  sticky?: boolean;
}) {
  const backLabel = useBackLabel();
  return (
    <div className={`flex h-[52px] items-center justify-between gap-2 px-1 ${sticky ? 'sticky top-0 z-[60] bg-canvas/90 backdrop-blur-md' : ''}`}>
      <div className="flex min-w-0 items-center gap-1.5">
        <button type="button" aria-label={backLabel} onClick={onBack} disabled={backDisabled}
          className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40">
          <ArrowLeft className="size-6 rtl:rotate-180" aria-hidden="true" />
        </button>
        <h1 className="truncate text-lg font-bold">{title}</h1>
      </div>
      {end && <div className="flex shrink-0 items-center">{end}</div>}
    </div>
  );
}

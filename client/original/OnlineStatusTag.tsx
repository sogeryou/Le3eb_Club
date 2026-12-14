import { Circle, CircleMinus, Gamepad2, Moon } from 'lucide-react';
import { useSourceCopy } from '../i18n/sourceCopy';

export type PresenceStatus = 'Online' | 'Busy' | 'Offline' | 'Playing' | 'Resting';

/** One icon per presence state, so the state is not told apart by colour alone. */
export function OnlineStatusTag({ status }: { status: PresenceStatus }) {
  const copy = useSourceCopy();
  const icon = {
    Online: <Circle className="size-2.5 fill-current text-emerald-400" aria-hidden="true" />,
    Busy: <CircleMinus className="size-3.5 text-red-400" aria-hidden="true" />,
    Offline: <Circle className="size-2.5 text-gray-500" strokeWidth={3} aria-hidden="true" />,
    Playing: <Gamepad2 className="size-3.5 text-sky-400" aria-hidden="true" />,
    Resting: <Moon className="size-3.5 text-amber-400" aria-hidden="true" />,
  }[status];
  const label = {
    Online: copy('Online', 'متصل'),
    Busy: copy('Busy', 'مشغول'),
    Offline: copy('Offline', 'غير متصل'),
    Playing: copy('Playing', 'يلعب الآن'),
    Resting: copy('Resting', 'في استراحة'),
  }[status];
  return <span data-presence={status} className="inline-flex items-center gap-1.5">{icon}<span>{label}</span></span>;
}

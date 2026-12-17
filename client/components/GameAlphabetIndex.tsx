import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

export function GameAlphabetIndex({ letters, label, onSelect }: {
  letters: string[];
  label: string;
  onSelect: (letter: string) => void;
}) {
  const pointer = useRef<number | null>(null);
  const last = useRef<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [showLetter, setShowLetter] = useState(false);
  const current = Math.min(selected, letters.length - 1);

  function choose(index: number) {
    const next = Math.max(0, Math.min(index, letters.length - 1));
    if (last.current === next) return;
    last.current = next;
    setSelected(next);
    onSelect(letters[next]);
  }

  function chooseFromPointer(event: PointerEvent<HTMLDivElement>) {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    choose(Math.floor((event.clientY - top) / height * letters.length));
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== null || event.button !== 0) return;
    pointer.current = event.pointerId;
    last.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
    setShowLetter(true);
    chooseFromPointer(event);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    setShowLetter(false);
  }

  function moveByKey(event: KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = {
      ArrowDown: current + 1, ArrowRight: current + 1,
      ArrowUp: current - 1, ArrowLeft: current - 1,
      Home: 0, End: letters.length - 1,
    };
    const next = steps[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    setShowLetter(true);
    choose(next);
  }

  if (!letters.length) return null;

  return (
    <div className="pointer-events-none fixed end-0 top-[calc(50%+3.5rem)] z-40 w-7 -translate-y-1/2">
      {showLetter && (
        <span
          aria-hidden="true"
          data-game-index-bubble
          className="absolute end-10 grid size-[52px] place-items-center rounded-full bg-purple-600 text-2xl font-extrabold text-white"
          style={{ top: `calc(${(current + 0.5) / letters.length * 100}% - 26px)` }}
        >
          {letters[current]}
        </span>
      )}
      {/* The touch strip is the whole reserved end gutter, so it never takes taps meant for a game tile. */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={letters.length - 1}
        aria-valuenow={current}
        aria-valuetext={letters[current]}
        onPointerDown={start}
        onPointerMove={event => {
          if (event.pointerId === pointer.current) chooseFromPointer(event);
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onKeyDown={moveByKey}
        onBlur={() => { if (pointer.current === null) setShowLetter(false); }}
        className="pointer-events-auto flex w-full touch-none select-none flex-col rounded-md text-center text-[10.5px] font-bold leading-none text-purple-300 outline-none focus-visible:outline-2 focus-visible:outline-purple-400"
        style={{ height: `min(60dvh, ${Math.max(48, letters.length * 17)}px)` }}
      >
        {letters.map(letter => (
          <span aria-hidden="true" key={letter} className="grid min-h-0 flex-1 place-items-center">
            {letter}
          </span>
        ))}
      </div>
    </div>
  );
}

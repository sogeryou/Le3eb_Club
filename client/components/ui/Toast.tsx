import { useEffect, useRef } from 'react';

/**
 * The v4 toast: a light pill with dark text, as wide as its message and centred.
 * Every toast in the user app and the admin console uses this look.
 */
export const toastSurface =
  'mx-auto w-fit max-w-[min(340px,calc(100vw-2rem))] rounded-[22px] border-0 bg-ink px-4 py-2.5 text-center text-sm font-semibold text-canvas';

/**
 * The app toast. It is a manual popover, so it joins the top layer and stays readable above an
 * open sheet or dialog instead of being dimmed behind its scrim.
 */
export function AppToast({ message, placement = 'bottom-24' }: { message: string; placement?: 'bottom-24' | 'bottom-6' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof node.showPopover !== 'function') return;
    node.showPopover();
    return () => { if (node.matches(':popover-open')) node.hidePopover(); };
  }, [message]);
  return <div ref={ref} popover="manual" role="status"
    className={`${toastSurface} fixed inset-x-0 ${placement} top-auto z-[300] my-0`}>{message}</div>;
}

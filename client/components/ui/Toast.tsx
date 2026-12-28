import { useEffect, useRef } from 'react';

/**
 * The v4 dark toast: raised surface, hairline border, primary text, one line centred.
 * Every toast in the user app and the admin console uses this look.
 */
export const toastSurface =
  'raised rounded-[22px] border border-line px-5 py-3 text-center text-sm font-semibold text-ink shadow-[0_8px_24px_rgb(0_0_0/0.45)]';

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
    className={`${toastSurface} fixed inset-x-4 ${placement} top-auto z-[300] m-0 w-auto`}>{message}</div>;
}

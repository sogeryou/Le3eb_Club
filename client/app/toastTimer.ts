/**
 * Returns a function that shows a toast and hides it after `duration`.
 * Raising another toast cancels the pending hide, so the newest toast always
 * stays up for its full duration instead of being cleared by an older timer.
 */
export function createToast(show: (message: string) => void, duration = 3500) {
  let hide: ReturnType<typeof setTimeout> | undefined;
  return (message: string) => {
    clearTimeout(hide);
    show(message);
    hide = setTimeout(() => show(''), duration);
  };
}

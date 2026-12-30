import { useEffect, useState } from 'react';
import { AlertCircle, LoaderCircle, Play } from 'lucide-react';
import { apiUrl } from '@shared/apiClient';
import { WaveAnimation } from '../components/ui/WaveAnimation';
import { formatNumber } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import type { Locale } from '../i18n/locale';
import { stopVoice, toggleVoice, useVoiceStatus, type VoiceStatus } from './voicePlayer';

/** `0:07`, in the locale's digits, kept left-to-right inside Arabic text. */
export function voiceClock(seconds: number, locale: Locale) {
  const whole = Math.max(0, Math.floor(seconds));
  return `\u2066${formatNumber(Math.floor(whole / 60), locale)}:${formatNumber(whole % 60, locale, { minimumIntegerDigits: 2 })}\u2069`;
}

function Glyph({ status, className }: { status: VoiceStatus; className: string }) {
  if (status === 'loading') return <LoaderCircle className={`${className} animate-spin`} aria-hidden="true" />;
  if (status === 'playing') return <WaveAnimation color="bg-white" />;
  if (status === 'error') return <AlertCircle className={className} aria-hidden="true" />;
  return <Play className={`${className} fill-current`} aria-hidden="true" />;
}

function useLabel() {
  const { t } = useI18n();
  return (status: VoiceStatus) => status === 'playing' ? t('voice.pause') : status === 'loading' ? t('voice.loading')
    : status === 'error' ? t('voice.failed') : t('voice.play');
}

/**
 * The play key of an approved greeting. Rendered only when there is a recording.
 * The 44px touch target swallows its own tap, so it never opens the row or card underneath.
 * `data-voice-state` is idle, loading, playing or error.
 */
export function VoiceKey({ url, className = '', dot = 'size-6', icon = 'size-3' }: { url?: string | null; className?: string; dot?: string; icon?: string }) {
  const status = useVoiceStatus(url);
  const label = useLabel();
  if (!url) return null;
  return (
    <button
      type="button"
      data-voice-key
      data-voice-state={status}
      aria-label={label(status)}
      aria-pressed={status === 'playing' || status === 'loading'}
      onClick={event => { event.stopPropagation(); event.preventDefault(); toggleVoice(url, url); }}
      onKeyDown={event => event.stopPropagation()}
      className={`grid size-11 place-items-center ${className}`}
    >
      <span className={`grid ${dot} place-items-center rounded-full text-white ring-2 ring-canvas ${status === 'error' ? 'bg-rose-500' : 'bg-brand'}`}>
        <Glyph status={status} className={icon} />
      </span>
      {status === 'error' && <span role="alert" className="sr-only">{label('error')}</span>}
    </button>
  );
}

/**
 * A recording only a signed-in viewer may hear (the applicant's own, or one under review). It is
 * read with the sign-in token when the row appears and kept in memory, so the tap that plays it
 * starts at once — iPhone Safari does not start audio after a wait. `previewUrl` skips the read for
 * a recording made on this page.
 */
export function VoiceClip({ src, token, previewUrl, durationSec, tone = 'app' }: {
  src?: string | null;
  token?: string | null;
  previewUrl?: string;
  durationSec: number;
  tone?: 'app' | 'admin';
}) {
  const { t, locale } = useI18n();
  const label = useLabel();
  const [loaded, setLoaded] = useState<{ src: string; url: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const readable = Boolean(!previewUrl && src && token && /^\/api\/(?![/\\])/.test(src));

  useEffect(() => {
    if (!readable || !src || !token) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetch(apiUrl(src), { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal }).then(async response => {
      if (!response.ok || !(response.headers.get('content-type') || '').startsWith('audio/')) throw new Error('unreadable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setLoaded({ src, url });
    }).catch(() => { if (!controller.signal.aborted) setFailed(src); });
    return () => {
      controller.abort();
      if (url) { stopVoice(); URL.revokeObjectURL(url); }
    };
  }, [src, token, readable]);

  const url = previewUrl ?? (loaded && loaded.src === src ? loaded.url : null);
  const playing = useVoiceStatus(url);
  const gone = !previewUrl && (!readable || failed === src);
  const status: VoiceStatus = url ? playing : gone ? 'error' : 'loading';
  const text = gone ? t('voice.unavailable') : status === 'error' ? t('voice.failed') : t('voice.ready', { time: voiceClock(durationSec, locale) });
  return (
    <div data-voice-clip data-voice-state={status} className="flex min-h-11 items-center gap-3">
      <button type="button" disabled={!url} aria-label={label(status)} onClick={() => { if (url) toggleVoice(url, url); }}
        className="grid size-11 shrink-0 place-items-center disabled:opacity-50">
        <span className={`grid size-9 place-items-center rounded-full text-white ${status === 'error' ? 'bg-rose-500' : tone === 'admin' ? 'bg-emerald-600' : 'bg-brand'}`}>
          <Glyph status={status} className="size-4" />
        </span>
      </button>
      <span role={status === 'error' ? 'alert' : undefined} className={`min-w-0 text-sm ${status === 'error' ? 'text-rose-300' : tone === 'admin' ? 'text-gray-200' : 'text-ink'}`}>{text}</span>
    </div>
  );
}

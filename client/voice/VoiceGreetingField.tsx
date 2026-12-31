import { useEffect, useRef, useState, type Ref } from 'react';
import { FileAudio, Mic, Square } from 'lucide-react';
import { VOICE_MAX_SECONDS, VOICE_MIN_SECONDS, ownVoicePath } from '@shared/voiceGreeting';
import { useI18n } from '../i18n/I18nProvider';
import type { MessageKey } from '../i18n/messages';
import { RowButton, agencyUi } from '../original/agency/AgencyParts';
import { playerApplicationApi } from '../services/playerApplicationApi';
import { VoiceClip, voiceClock } from './VoiceKey';
import { canRecord, micProblem, prepareVoice, startRecording, type MicProblem } from './voiceAudio';
import { stopVoice } from './voicePlayer';

export type VoiceValue = { audioKey: string; durationSec: number };

const problems: Record<string, MessageKey> = {
  tooShort: 'voice.error.tooShort', tooLong: 'voice.error.tooLong', unreadable: 'voice.error.unreadable',
  tooLarge: 'voice.error.tooLarge', upload: 'voice.error.upload',
};

/**
 * The optional voice greeting of a game form: record with the microphone or pick an audio file,
 * listen, record again, remove. Without microphone access the page says so and the file picker
 * still works. Whatever comes in is converted to the stored format in the browser and uploaded
 * right away, so the form only ever holds a storage key.
 */
export function VoiceGreetingField({ value, token, required, replacing, disabled, error, inputRef, onChange, onBusy }: {
  value: VoiceValue | null;
  token: string | null;
  required: boolean;
  /** An approved game already has a greeting: say that the old one keeps playing during review. */
  replacing: boolean;
  disabled: boolean;
  error: string | null;
  inputRef?: Ref<HTMLButtonElement>;
  onChange: (next: VoiceValue | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const [phase, setPhase] = useState<'idle' | 'recording' | 'preparing' | 'uploading'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [mic, setMic] = useState<MicProblem | null>(canRecord() ? null : 'unavailable');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [removed, setRemoved] = useState(false);
  const recording = useRef<Awaited<ReturnType<typeof startRecording>> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const previews = useRef(new Map<string, string>());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const urls = previews.current;
    return () => {
      alive.current = false;
      window.clearInterval(timer.current);
      recording.current?.cancel();
      stopVoice();
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, []);

  const settle = (next: typeof phase) => { if (alive.current) { setPhase(next); onBusy(next !== 'idle'); } };

  const accept = async (source: Blob, picked = false) => {
    if (!token) return;
    settle('preparing');
    const prepared = await prepareVoice(source, picked);
    if (!alive.current) return;
    if ('problem' in prepared) { setProblem(problems[prepared.problem]); settle('idle'); return; }
    settle('uploading');
    try {
      const { key } = await playerApplicationApi.uploadVoice(token, prepared.blob);
      if (!alive.current) return;
      previews.current.set(key, URL.createObjectURL(prepared.blob));
      setRemoved(false);
      onChange({ audioKey: key, durationSec: prepared.durationSec });
    } catch {
      if (alive.current) setProblem('voice.error.upload');
    }
    settle('idle');
  };

  const finish = async () => {
    window.clearInterval(timer.current);
    const current = recording.current;
    recording.current = null;
    if (!current) return;
    await accept(await current.stop());
  };

  const record = async () => {
    if (phase !== 'idle' || disabled) return;
    stopVoice();
    setProblem(null);
    try {
      const current = await startRecording();
      if (!alive.current) { current.cancel(); return; }
      recording.current = current;
      setMic(null);
      setElapsed(0);
      settle('recording');
      const startedAt = Date.now();
      timer.current = window.setInterval(() => {
        const seconds = (Date.now() - startedAt) / 1000;
        setElapsed(seconds);
        if (seconds >= VOICE_MAX_SECONDS) void finish();
      }, 200);
    } catch (failure) {
      if (alive.current) setMic(micProblem(failure));
    }
  };

  const pick = (file: File | undefined) => {
    if (!file || phase !== 'idle' || disabled) return;
    stopVoice();
    setProblem(null);
    void accept(file, true);
  };

  const limits = { min: VOICE_MIN_SECONDS, max: VOICE_MAX_SECONDS };
  const idle = phase === 'idle';
  const fileLabel = <label className={`group inline-flex min-h-11 shrink-0 cursor-pointer items-center outline-2 outline-offset-2 outline-transparent focus-within:outline-brand ${!idle || disabled ? 'pointer-events-none opacity-35' : ''}`}>
    <span className="inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-1 px-3.5 text-sm font-semibold text-ink">
      <FileAudio className="size-4" aria-hidden="true" />{t('voice.chooseFile')}
    </span>
    <input type="file" accept="audio/*" data-voice-file disabled={!idle || disabled} className="sr-only" aria-label={t('voice.chooseFile')}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; pick(file); }} />
  </label>;

  return <div data-voice-field data-voice-phase={phase} className="space-y-2">
    <span className={agencyUi.label}>{t('voice.title')}{required ? '' : ` · ${t('player.apply.optional')}`}</span>
    <p className="text-xs text-ink-3">{t('voice.hint', limits)}</p>

    {value && idle && <VoiceClip src={ownVoicePath(value.audioKey)} token={token} previewUrl={previews.current.get(value.audioKey)} durationSec={value.durationSec} />}
    {phase === 'recording' && <p role="status" data-voice-recording className="flex min-h-11 items-center gap-2 text-sm text-ink">
      <span aria-hidden="true" className="size-2.5 shrink-0 animate-pulse rounded-full bg-rose-500" />
      {t('voice.recording', { time: voiceClock(elapsed, locale), max: voiceClock(VOICE_MAX_SECONDS, locale) })}
    </p>}
    {(phase === 'preparing' || phase === 'uploading') && <p role="status" className="flex min-h-11 items-center text-sm text-ink-2">
      {t(phase === 'preparing' ? 'voice.preparing' : 'voice.uploading')}
    </p>}

    <div className="flex flex-wrap items-center gap-x-2">
      {phase === 'recording'
        ? <RowButton tone="primary" onClick={() => void finish()}><Square className="me-1.5 size-3.5 fill-current" aria-hidden="true" />{t('voice.stop')}</RowButton>
        : <RowButton ref={inputRef} tone={value ? 'plain' : 'primary'} disabled={!idle || disabled || mic === 'unavailable'} onClick={() => void record()}>
          <Mic className="me-1.5 size-4" aria-hidden="true" />{value ? t('voice.rerecord') : t('voice.record')}
        </RowButton>}
      {phase !== 'recording' && fileLabel}
      {value && idle && <RowButton disabled={disabled} onClick={() => { stopVoice(); setProblem(null); setRemoved(true); onChange(null); }}>{t('voice.remove')}</RowButton>}
    </div>

    {/* Once a greeting is in place (a picked file, or a later recording) the microphone note has done its job. */}
    {mic && !value && idle && <p role="alert" data-voice-mic={mic} className={`text-sm ${agencyUi.waiting}`}>{t(mic === 'denied' ? 'voice.micDenied' : 'voice.micUnavailable')}</p>}
    {problem && <p role="alert" className={agencyUi.error}>{t(problem, limits)}</p>}
    {error && !problem && <p role="alert" className={agencyUi.error}>{error}</p>}
    {removed && !value && idle && <p role="status" className={agencyUi.note}>{t('voice.removed')}</p>}
    {replacing && <p className={agencyUi.note}>{t('voice.replaceNote')}</p>}
  </div>;
}

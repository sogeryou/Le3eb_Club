import {
  VOICE_MAX_SECONDS, VOICE_MIME, VOICE_MIN_SECONDS, VOICE_SAMPLE_RATE, VOICE_SOURCE_MAX_BYTES,
  encodeVoiceWav, toVoiceSamples,
} from '@shared/voiceGreeting';

export type VoiceProblem = 'tooShort' | 'tooLong' | 'unreadable' | 'tooLarge';
export type PreparedVoice = { blob: Blob; durationSec: number };

type ContextClass = typeof AudioContext;
const audioContextClass = (): ContextClass | undefined =>
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: ContextClass }).webkitAudioContext;

/** Older Safari only has the callback form of decodeAudioData. */
function decode(context: AudioContext, data: ArrayBuffer) {
  return new Promise<AudioBuffer>((resolve, reject) => {
    const pending = context.decodeAudioData(data, resolve, reject);
    if (pending && typeof pending.then === 'function') pending.then(resolve, reject);
  });
}

/** The length the file's own header states, or 0 when the browser cannot tell quickly. */
function statedSeconds(source: Blob) {
  return new Promise<number>(resolve => {
    const url = URL.createObjectURL(source);
    const probe = new Audio();
    const done = (seconds: number) => { window.clearTimeout(timer); probe.removeAttribute('src'); URL.revokeObjectURL(url); resolve(Number.isFinite(seconds) ? seconds : 0); };
    const timer = window.setTimeout(() => done(0), 3000);
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata', () => done(probe.duration), { once: true });
    probe.addEventListener('error', () => done(0), { once: true });
    probe.src = url;
  });
}

/**
 * Turns a recording or a picked audio file into the one stored format (16 kHz mono 16-bit WAV).
 * The browser decodes whatever it can play itself; the result is checked for 5–30 seconds here and
 * again by the server from the stored bytes. A recording stopped by the 30-second limit may run a
 * few milliseconds over, so up to half a second extra is trimmed instead of refused.
 */
export async function prepareVoice(source: Blob, picked = false): Promise<PreparedVoice | { problem: VoiceProblem }> {
  if (!source.size) return { problem: 'unreadable' };
  if (source.size > VOICE_SOURCE_MAX_BYTES) return { problem: 'tooLarge' };
  // A picked file may be a whole song: ask the player for its length before decoding it into memory.
  if (picked && (await statedSeconds(source)) > VOICE_MAX_SECONDS + 0.5) return { problem: 'tooLong' };
  const Context = audioContextClass();
  if (!Context) return { problem: 'unreadable' };
  const context = new Context();
  try {
    const buffer = await decode(context, await source.arrayBuffer());
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
    let samples = toVoiceSamples(channels, buffer.sampleRate);
    const seconds = samples.length / VOICE_SAMPLE_RATE;
    if (seconds < VOICE_MIN_SECONDS) return { problem: 'tooShort' };
    if (seconds > VOICE_MAX_SECONDS + 0.5) return { problem: 'tooLong' };
    samples = samples.subarray(0, Math.min(samples.length, VOICE_MAX_SECONDS * VOICE_SAMPLE_RATE));
    return { blob: new Blob([encodeVoiceWav(samples)], { type: VOICE_MIME }), durationSec: Math.round(samples.length / VOICE_SAMPLE_RATE * 10) / 10 };
  } catch {
    return { problem: 'unreadable' };
  } finally {
    void context.close().catch(() => {});
  }
}

export type MicProblem = 'denied' | 'unavailable';

/** Why the microphone cannot be used, in the two ways the page explains it. */
export function micProblem(error: unknown): MicProblem {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable';
}

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** Opens the microphone and records until `stop()`; the caller owns the time limit. */
export async function startRecording(): Promise<{ stop: () => Promise<Blob>; cancel: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => { for (const track of stream.getTracks()) track.stop(); };
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream);
  } catch (error) {
    release();
    throw error;
  }
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
  recorder.start();
  return {
    stop: () => new Promise<Blob>(resolve => {
      recorder.addEventListener('stop', () => { release(); resolve(new Blob(chunks, { type: recorder.mimeType })); }, { once: true });
      if (recorder.state === 'inactive') { release(); resolve(new Blob(chunks, { type: recorder.mimeType })); } else recorder.stop();
    }),
    cancel: () => { if (recorder.state !== 'inactive') recorder.stop(); release(); },
  };
}

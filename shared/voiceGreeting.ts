/**
 * Companion voice greeting: one optional recording per game profile, 5–30 seconds.
 *
 * Format: WAV, uncompressed PCM, 16-bit, mono. Reasons:
 * - Every browser plays it, iPhone Safari included. MediaRecorder output does not travel: Chrome
 *   and Firefox record WebM/Opus, Safari records MP4/AAC, and iPhone Safari does not reliably play
 *   WebM. One stored format means no server transcoding and no per-browser source lists.
 * - The server can check it exactly from the bytes: the header states the encoding, and the
 *   duration follows from the data length. Nothing the client reports is trusted.
 * - 16 kHz mono is wideband speech; 30 seconds is under 1 MB.
 *
 * The web client decodes whatever was recorded or picked (decodeAudioData) and re-encodes it here.
 */
export const VOICE_UPLOAD_PURPOSE = 'player_voice' as const;
export const VOICE_MIME = 'audio/wav' as const;
export const VOICE_MIN_SECONDS = 5;
export const VOICE_MAX_SECONDS = 30;
/** The rate the web client encodes at. */
export const VOICE_SAMPLE_RATE = 16000;
export const VOICE_MIN_SAMPLE_RATE = 8000;
export const VOICE_MAX_SAMPLE_RATE = 48000;
/** 30 s of 48 kHz mono 16-bit PCM plus headers. The web client's own files stay under 1 MB. */
export const VOICE_MAX_BYTES = 3 * 1024 * 1024;
/** A picked source file is decoded in the browser; anything larger is refused before decoding. */
export const VOICE_SOURCE_MAX_BYTES = 20 * 1024 * 1024;

const KEY = /^uploads\/([a-zA-Z0-9_-]+)\/player_voice\/[a-f0-9]{32}\.wav$/;

/** `uploads/<userId>/player_voice/<32 hex>.wav` */
export function isVoiceKey(key: string, userId?: string): boolean {
  const match = KEY.exec(key);
  return !!match && (userId === undefined || match[1] === userId);
}

export const voiceKeyOwner = (key: string) => KEY.exec(key)?.[1] ?? null;

/** Public playback path of an approved greeting. The whole key is one path segment. */
export const publicVoicePath = (key: string) => '/api/player/voice/' + encodeURIComponent(key);
/** The applicant's own recording (draft, pending or approved), read with their sign-in. */
export const ownVoicePath = (key: string) => '/api/player/me/voice/' + encodeURIComponent(key);
/** The recording of one application, for the applicant and whoever may review it. */
export const applicationVoicePath = (applicationId: string) =>
  '/api/player/applications/' + encodeURIComponent(applicationId) + '/voice';

export type VoiceInspection =
  | { ok: true; durationSec: number; sampleRate: number; dataBytes: number }
  | { ok: false; reason: 'size' | 'format' | 'encoding' | 'duration' };

const ascii = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

/**
 * Reads the real content of an upload. Accepts only RIFF/WAVE with one `fmt ` chunk saying
 * PCM, 16-bit, mono, 8–48 kHz, followed by a `data` chunk that runs to the end of the file.
 * The duration is computed from the data length, never read from a field the uploader controls
 * independently of the audio.
 */
export function inspectVoice(bytes: Uint8Array): VoiceInspection {
  if (bytes.length < 44 || bytes.length > VOICE_MAX_BYTES) return { ok: false, reason: 'size' };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (ascii(bytes, 0) !== 'RIFF' || ascii(bytes, 8) !== 'WAVE') return { ok: false, reason: 'format' };
  let at = 12;
  let rate = 0;
  while (at + 8 <= bytes.length) {
    const id = ascii(bytes, at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (id === 'fmt ') {
      if (rate || size < 16 || body + size > bytes.length) return { ok: false, reason: 'format' };
      const format = view.getUint16(body, true);
      const channels = view.getUint16(body + 2, true);
      const sampleRate = view.getUint32(body + 4, true);
      const byteRate = view.getUint32(body + 8, true);
      const blockAlign = view.getUint16(body + 12, true);
      const bits = view.getUint16(body + 14, true);
      if (format !== 1 || channels !== 1 || bits !== 16 || blockAlign !== 2 || byteRate !== sampleRate * 2 ||
        sampleRate < VOICE_MIN_SAMPLE_RATE || sampleRate > VOICE_MAX_SAMPLE_RATE) return { ok: false, reason: 'encoding' };
      rate = sampleRate;
    } else if (id === 'data') {
      if (!rate) return { ok: false, reason: 'format' };
      // The audio must be everything that is left: no second payload hidden behind it.
      const rest = bytes.length - body;
      if (size !== rest && size + 1 !== rest) return { ok: false, reason: 'format' };
      if (size < 2 || size % 2) return { ok: false, reason: 'format' };
      const durationSec = size / (rate * 2);
      if (durationSec < VOICE_MIN_SECONDS || durationSec > VOICE_MAX_SECONDS + 0.01) return { ok: false, reason: 'duration' };
      return { ok: true, durationSec: Math.round(durationSec * 10) / 10, sampleRate: rate, dataBytes: size };
    }
    at = body + size + (size % 2);
  }
  return { ok: false, reason: 'format' };
}

/** Mono samples in [-1, 1] as a 16-bit PCM WAV file. */
export function encodeVoiceWav(samples: Float32Array, sampleRate = VOICE_SAMPLE_RATE): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(out.buffer);
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) out[at + i] = value.charCodeAt(i); };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(value < 0 ? value * 0x8000 : value * 0x7fff), true);
  }
  return out;
}

/**
 * Mixes decoded channels to mono and brings them to `targetRate`. Averaging over each output
 * step is a simple low-pass, enough for speech going down from 44.1/48 kHz.
 */
export function toVoiceSamples(channels: Float32Array[], sourceRate: number, targetRate = VOICE_SAMPLE_RATE): Float32Array {
  const length = channels[0]?.length ?? 0;
  const count = Math.floor(length * targetRate / sourceRate);
  const out = new Float32Array(count);
  const step = sourceRate / targetRate;
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.min(length, Math.floor((i + 1) * step)));
    let sum = 0;
    for (let s = from; s < to; s++) for (const channel of channels) sum += channel[s];
    out[i] = sum / ((to - from) * channels.length);
  }
  return out;
}

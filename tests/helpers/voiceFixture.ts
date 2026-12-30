import { encodeVoiceWav, VOICE_SAMPLE_RATE } from '../../shared/voiceGreeting.js';

/** A real greeting in the stored format: a quiet tone of the given length. */
export function sampleVoice(seconds: number, sampleRate = VOICE_SAMPLE_RATE, hertz = 440) {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(2 * Math.PI * hertz * i / sampleRate) * 0.2;
  return Buffer.from(encodeVoiceWav(samples, sampleRate));
}

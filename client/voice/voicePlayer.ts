import type { MouseEvent } from 'react';
import { create } from 'zustand';
import { apiUrl } from '@shared/apiClient';

/**
 * The one voice player of the page. A second clip always replaces the first, so two greetings
 * never sound together; leaving a page, hiding the tab or closing a sheet stops it.
 *
 * One <audio> element is reused for every clip. iPhone Safari only lets an element start from a
 * tap, and `play()` is called inside that tap with the address already set — the file is loaded by
 * the element itself, not fetched first.
 */
export type VoiceStatus = 'idle' | 'loading' | 'playing' | 'error';

type PlayerState = {
  /** The clip being loaded or played, or the one that last failed. */
  id: string | null;
  status: VoiceStatus;
};

export const useVoicePlayer = create<PlayerState>(() => ({ id: null, status: 'idle' }));

let audio: HTMLAudioElement | null = null;
let turn = 0;

function element() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'auto';
  const current = () => useVoicePlayer.getState();
  audio.addEventListener('playing', () => { if (current().id) useVoicePlayer.setState({ status: 'playing' }); });
  audio.addEventListener('waiting', () => { if (current().status === 'playing') useVoicePlayer.setState({ status: 'loading' }); });
  audio.addEventListener('ended', () => useVoicePlayer.setState({ id: null, status: 'idle' }));
  audio.addEventListener('error', () => { if (current().id && current().status !== 'idle') useVoicePlayer.setState({ status: 'error' }); });
  return audio;
}

export function stopVoice() {
  turn++;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  if (useVoicePlayer.getState().id) useVoicePlayer.setState({ id: null, status: 'idle' });
}

/** Starts `id`, or stops it when it is the clip already loading or playing. Call from a tap. */
export function toggleVoice(id: string, url: string) {
  const state = useVoicePlayer.getState();
  const active = state.id === id && (state.status === 'loading' || state.status === 'playing');
  stopVoice();
  if (active) return;
  const mine = ++turn;
  const player = element();
  useVoicePlayer.setState({ id, status: 'loading' });
  player.src = /^(blob:|https?:)/.test(url) ? url : apiUrl(url);
  player.play().catch(() => {
    // A newer tap already took over; only the clip still on screen may show the failure.
    if (mine === turn) useVoicePlayer.setState({ id, status: 'error' });
  });
}

/** What one play key shows. */
export function useVoiceStatus(id: string | null | undefined): VoiceStatus {
  return useVoicePlayer(state => (id && state.id === id ? state.status : 'idle'));
}

/**
 * For the play keys the screens already had before recordings existed. The key keeps its place and look;
 * with an approved recording the tap plays it, and without one the tap does what it did before.
 */
export function useVoiceKey(url: string | null | undefined, wasPlaying?: boolean, before?: (event: MouseEvent) => void) {
  const status = useVoiceStatus(url);
  return {
    playing: url ? status === 'loading' || status === 'playing' : Boolean(wasPlaying),
    marks: { 'data-voice-key': url ? 'ready' : 'none', 'data-voice-state': status },
    toggle: (event: MouseEvent) => { if (url) toggleVoice(url, url); else before?.(event); },
  };
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopVoice(); });
  window.addEventListener('pagehide', stopVoice);
}

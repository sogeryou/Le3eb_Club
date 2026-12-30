import { describe, expect, it } from 'vitest';
import { voiceIsPublic, voiceReferences } from '../../backend/domain/voiceGreeting.js';
import {
  encodeVoiceWav, inspectVoice, isVoiceKey, publicVoicePath, toVoiceSamples, voiceKeyOwner, VOICE_MAX_BYTES,
} from '../../shared/voiceGreeting.js';
import { PlayerPresentationInputSchema } from '../../shared/playerApplications.js';
import { sampleVoice } from '../helpers/voiceFixture.js';

const key = (user: string, n = 'a') => `uploads/${user}/player_voice/${n.repeat(32)}.wav`;

describe('voice greeting: what the bytes really are', () => {
  it('accepts 16-bit mono PCM between 5 and 30 seconds and reads the duration from the data', () => {
    expect(inspectVoice(sampleVoice(5))).toMatchObject({ ok: true, durationSec: 5, sampleRate: 16000 });
    expect(inspectVoice(sampleVoice(12.34))).toMatchObject({ ok: true, durationSec: 12.3 });
    expect(inspectVoice(sampleVoice(30))).toMatchObject({ ok: true, durationSec: 30 });
    expect(inspectVoice(sampleVoice(10, 44100))).toMatchObject({ ok: true, durationSec: 10, sampleRate: 44100 });
  });

  it('refuses recordings that are too short or too long', () => {
    expect(inspectVoice(sampleVoice(4.9))).toEqual({ ok: false, reason: 'duration' });
    expect(inspectVoice(sampleVoice(30.5))).toEqual({ ok: false, reason: 'duration' });
  });

  it('refuses other content whatever it is called', () => {
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]);
    const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)]);
    expect(inspectVoice(png)).toEqual({ ok: false, reason: 'format' });
    expect(inspectVoice(mp3)).toEqual({ ok: false, reason: 'format' });
    expect(inspectVoice(Buffer.alloc(10))).toEqual({ ok: false, reason: 'size' });
    expect(inspectVoice(Buffer.alloc(VOICE_MAX_BYTES + 1))).toEqual({ ok: false, reason: 'size' });
  });

  it('refuses a header that does not describe 16-bit mono PCM', () => {
    const edit = (change: (view: DataView) => void) => { const b = sampleVoice(6); change(new DataView(b.buffer, b.byteOffset, b.byteLength)); return b; };
    expect(inspectVoice(edit(v => v.setUint16(20, 3, true)))).toEqual({ ok: false, reason: 'encoding' }); // float
    expect(inspectVoice(edit(v => v.setUint16(22, 2, true)))).toEqual({ ok: false, reason: 'encoding' }); // stereo
    expect(inspectVoice(edit(v => v.setUint16(34, 8, true)))).toEqual({ ok: false, reason: 'encoding' }); // 8-bit
    expect(inspectVoice(edit(v => v.setUint32(24, 96000, true)))).toEqual({ ok: false, reason: 'encoding' });
    // A lower stated rate would stretch the same bytes into a longer clip: byteRate must agree.
    expect(inspectVoice(edit(v => v.setUint32(24, 8000, true)))).toEqual({ ok: false, reason: 'encoding' });
  });

  it('refuses a data length that does not match the file, and anything appended after the audio', () => {
    const short = sampleVoice(6);
    new DataView(short.buffer, short.byteOffset).setUint32(40, short.length, true);
    expect(inspectVoice(short)).toEqual({ ok: false, reason: 'format' });
    // 4 seconds of audio claiming to be 6: the claim is not what is counted.
    const lying = sampleVoice(4);
    new DataView(lying.buffer, lying.byteOffset).setUint32(40, 6 * 32000, true);
    expect(inspectVoice(lying)).toEqual({ ok: false, reason: 'format' });
    expect(inspectVoice(Buffer.concat([sampleVoice(6), Buffer.from('<script>alert(1)</script>')]))).toEqual({ ok: false, reason: 'format' });
  });

  it('encodes what it later accepts, and resamples to the stored rate', () => {
    const source = new Float32Array(48000 * 6).fill(0.25);
    const mono = toVoiceSamples([source, source], 48000);
    expect(mono.length).toBe(16000 * 6);
    expect(mono[100]).toBeCloseTo(0.25, 5);
    expect(inspectVoice(encodeVoiceWav(mono))).toMatchObject({ ok: true, durationSec: 6 });
  });

  it('only recognises keys in the owner folder', () => {
    expect(isVoiceKey(key('u1'), 'u1')).toBe(true);
    expect(isVoiceKey(key('u1'), 'u2')).toBe(false);
    expect(isVoiceKey('uploads/u1/player_voice/../../x.wav')).toBe(false);
    expect(isVoiceKey('uploads/u1/player_cover/' + 'a'.repeat(32) + '.wav')).toBe(false);
    expect(voiceKeyOwner(key('u_1-x'))).toBe('u_1-x');
    expect(publicVoicePath(key('u1'))).toBe('/api/player/voice/' + encodeURIComponent(key('u1')));
  });

  it('keeps the greeting optional in the form contract', () => {
    expect(PlayerPresentationInputSchema.safeParse({ coverIntro: 'x' }).success).toBe(true);
    expect(PlayerPresentationInputSchema.safeParse({ coverIntro: 'x', voiceGreeting: null }).success).toBe(true);
    expect(PlayerPresentationInputSchema.safeParse({ coverIntro: 'x', voiceGreeting: { durationSec: 12, audioKey: key('u1') } }).success).toBe(true);
    expect(PlayerPresentationInputSchema.safeParse({ coverIntro: 'x', voiceGreeting: { durationSec: 31, audioKey: key('u1') } }).success).toBe(false);
  });
});

describe('voice greeting: who may hear it, what keeps a file', () => {
  const world = (change: (w: ReturnType<typeof base>) => void = () => {}) => { const w = base(); change(w); return w; };
  const base = () => {
    const user: { id: string; deletion?: object; accountStatus?: string } = { id: 'u1' };
    return {
      user,
      getUserById: (id: string) => (id === 'u1' ? user : undefined) as never,
      companions: [{ id: 'c1', userId: 'u1', status: 'APPROVED', suspended: false }] as never[],
      companionGames: [{ id: 'g1', companionId: 'c1', userId: 'u1', status: 'APPROVED', voiceGreeting: { durationSec: 8, audioKey: key('u1') } }] as never[],
      playerDrafts: [] as never[],
      playerApplications: [] as never[],
    };
  };

  it('is public only on an approved game of an approved, unsuspended, live account', () => {
    expect(voiceIsPublic(world(), key('u1'), 'u1')).toBe(true);
    expect(voiceIsPublic(world(), key('u1', 'b'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(w => { (w.companionGames[0] as { status: string }).status = 'REMOVED'; }), key('u1'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(w => { (w.companions[0] as { suspended: boolean }).suspended = true; }), key('u1'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(w => { (w.companions[0] as { status: string }).status = 'REJECTED'; }), key('u1'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(w => { w.user.deletion = {}; }), key('u1'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(w => { w.user.accountStatus = 'FROZEN'; }), key('u1'), 'u1')).toBe(false);
    expect(voiceIsPublic(world(), key('u1'), 'u2')).toBe(false);
  });

  it('counts drafts, pending applications and approved games as holders; decided applications are not', () => {
    const w = world(v => {
      v.playerDrafts.push({ userId: 'u1', form: { presentation: { voiceGreeting: { durationSec: 6, audioKey: key('u1', 'b') } } } } as never);
      v.playerApplications.push(
        { userId: 'u1', status: 'PENDING_REVIEW', form: { presentation: { voiceGreeting: { durationSec: 6, audioKey: key('u1', 'c') } } } } as never,
        { userId: 'u1', status: 'REJECTED', form: { presentation: { voiceGreeting: { durationSec: 6, audioKey: key('u1', 'd') } } } } as never,
        { userId: 'u2', status: 'PENDING_REVIEW', form: { presentation: { voiceGreeting: { durationSec: 6, audioKey: key('u2', 'e') } } } } as never,
      );
    });
    expect([...voiceReferences(w, 'u1')].sort()).toEqual([key('u1'), key('u1', 'b'), key('u1', 'c')]);
  });
});

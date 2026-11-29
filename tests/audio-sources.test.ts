import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO } from '@/config';
import { loopWindow, mp3Tail, orderSources } from '@/logic/audio-sources';

const asset = (name: string) => new Uint8Array(readFileSync(new URL(`../src/assets/audio/${name}`, import.meta.url)));
const MP3 = asset('pixel-war-2.mp3');
const OGG = asset('pixel-war-2.ogg');
const LOOP_FRAMES = Math.round(AUDIO.music.loopSeconds * 44100);

// The Ogg's length: its last page's granule position, which for Vorbis is the
// count of frames decoded.
function oggFrames(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = bytes.length - 27; i >= 0; i--) {
    if (bytes[i] === 0x4f && bytes[i + 1] === 0x67 && bytes[i + 2] === 0x67 && bytes[i + 3] === 0x53) {
      return Number(view.getBigUint64(i + 6, true));
    }
  }
  return NaN;
}

// A plain decode of the MP3 (padding kept): its frame count from the Info
// header times 1152 frames each.
function mp3PlainFrames(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder('latin1').decode(bytes.subarray(0, 512));
  const tag = Math.max(text.indexOf('Info'), text.indexOf('Xing'));
  return view.getUint32(tag + 8) * 1152;
}

describe('the music files', () => {
  it('loop for loopSeconds, the Ogg exactly', () => {
    expect(oggFrames(OGG)).toBe(LOOP_FRAMES);
  });

  it("cut from a plain MP3 decode, land on the same loop", () => {
    const tail = mp3Tail(MP3);
    expect(tail).toEqual({ frames: 444, sampleRate: 44100 });
    const plain = mp3PlainFrames(MP3);
    const { start, frames } = loopWindow(plain, 44100, AUDIO.music.loopSeconds, tail);
    expect(frames).toBe(LOOP_FRAMES);
    // The encoder's delay plus the decoder's: 576 + 529.
    expect(start).toBe(1105);
    expect(start + frames + (tail?.frames ?? 0)).toBe(plain);
  });

  it('finds no MP3 padding in the Ogg or the Shift Wall WAV', () => {
    expect(mp3Tail(OGG)).toBeNull();
    expect(mp3Tail(asset('shift-wall.wav'))).toBeNull();
  });
});

describe('loopWindow', () => {
  const tail = { frames: 444, sampleRate: 44100 };

  it('keeps a gapless decode as it is', () => {
    expect(loopWindow(LOOP_FRAMES, 44100, AUDIO.music.loopSeconds, tail)).toEqual({ start: 0, frames: LOOP_FRAMES });
  });

  it('skips only what a decoder kept: none, the end, or both ends', () => {
    expect(loopWindow(LOOP_FRAMES + 444, 44100, AUDIO.music.loopSeconds, tail).start).toBe(0);
    expect(loopWindow(LOOP_FRAMES + 1105 + 444, 44100, AUDIO.music.loopSeconds, tail).start).toBe(1105);
  });

  it('scales the padding with a resampled decode (a 48 kHz context)', () => {
    const scale = 48000 / 44100;
    const length = Math.round((LOOP_FRAMES + 1105 + 444) * scale);
    const { start, frames } = loopWindow(length, 48000, AUDIO.music.loopSeconds, tail);
    expect(Math.abs(start - 1105 * scale)).toBeLessThanOrEqual(1);
    expect(frames).toBe(Math.round(AUDIO.music.loopSeconds * 48000));
  });

  it('starts an Ogg (no tail) at its start, whatever a resample rounds', () => {
    expect(loopWindow(LOOP_FRAMES + 1, 44100, AUDIO.music.loopSeconds, null)).toEqual({ start: 0, frames: LOOP_FRAMES });
  });
});

describe('orderSources', () => {
  const ogg = { url: 'a.ogg', type: 'audio/ogg' };
  const mp3 = { url: 'a.mp3', type: 'audio/mpeg' };

  it('tries what the browser can play first, and still keeps the rest', () => {
    expect(orderSources([ogg, mp3], (type) => type !== 'audio/ogg')).toEqual([mp3, ogg]);
    expect(orderSources([ogg, mp3], () => true)).toEqual([ogg, mp3]);
    expect(orderSources([ogg, mp3], () => false)).toEqual([ogg, mp3]);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO, SHIFT_WALL_PAUSE, SHIFT_WALL_TELEGRAPH } from '@/config';

// The Shift Wall's sound is a recording cut to the wall's timing, so these
// read the file itself: it plays from the warning, and its hit has to land
// as the hole slides and end before the wall moves on.
const FILE = new URL('../src/assets/audio/shift-wall.wav', import.meta.url);
const WINDOW_MS = 20;

// A 16-bit PCM WAV's sample rate and samples (first channel), scaled to +-1.
function readWav(bytes: Buffer): { rate: number; samples: Float64Array } {
  expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
  expect(bytes.toString('ascii', 8, 12)).toBe('WAVE');
  let rate = 0;
  let channels = 0;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      expect(bytes.readUInt16LE(body)).toBe(1); // PCM
      channels = bytes.readUInt16LE(body + 2);
      rate = bytes.readUInt32LE(body + 4);
      expect(bytes.readUInt16LE(body + 14)).toBe(16);
    }
    if (id === 'data') {
      const frames = Math.floor(size / (2 * channels));
      const samples = new Float64Array(frames);
      for (let i = 0; i < frames; i++) samples[i] = bytes.readInt16LE(body + i * 2 * channels) / 32768;
      return { rate, samples };
    }
    at = body + size + (size % 2);
  }
  throw new Error('no data chunk');
}

// The RMS of each WINDOW_MS window, by start time in ms.
function windowLevels(rate: number, samples: Float64Array): { ms: number; rms: number }[] {
  const size = Math.round((rate * WINDOW_MS) / 1000);
  const levels = [];
  for (let start = 0; start + size <= samples.length; start += Math.round(size / 4)) {
    let energy = 0;
    for (let i = start; i < start + size; i++) energy += samples[i]! ** 2;
    levels.push({ ms: (start / rate) * 1000, rms: Math.sqrt(energy / size) });
  }
  return levels;
}

describe('the Shift Wall sound', () => {
  const { rate, samples } = readWav(readFileSync(FILE));
  const levels = windowLevels(rate, samples);
  const loudest = levels.reduce((a, b) => (b.rms > a.rms ? b : a));

  it('is over before the wall moves on', () => {
    expect((samples.length / rate) * 1000).toBeLessThanOrEqual(SHIFT_WALL_PAUSE);
  });

  it('hits as the hole slides: its loudest moment comes just after, and nothing before comes close', () => {
    expect(loudest.ms).toBeGreaterThanOrEqual(SHIFT_WALL_TELEGRAPH);
    expect(loudest.ms).toBeLessThanOrEqual(SHIFT_WALL_TELEGRAPH + 100);
    const before = levels.filter((w) => w.ms + WINDOW_MS <= SHIFT_WALL_TELEGRAPH);
    // At least 6 dB under the hit, so the hit is what's heard as the slide.
    for (const w of before) expect(w.rms, `${w.ms.toFixed(0)} ms`).toBeLessThanOrEqual(loudest.rms / 2);
  });

  it('stays clear of full scale', () => {
    const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeLessThan(1);
  });

  it('dips the music by the time it hits, and brings it back as the wall moves on', () => {
    const { db, attackMs, holdMs, releaseMs } = AUDIO.shiftWall.duck;
    expect(db).toBeGreaterThan(0);
    expect(attackMs).toBeLessThanOrEqual(SHIFT_WALL_TELEGRAPH);
    expect(attackMs + holdMs + releaseMs).toBeLessThanOrEqual(SHIFT_WALL_PAUSE);
  });

  it('pans toward the side the hole moves to, without leaving the other ear silent', () => {
    expect(AUDIO.shiftWall.pan).toBeGreaterThan(0);
    expect(AUDIO.shiftWall.pan).toBeLessThan(1);
  });
});

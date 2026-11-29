import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO, SHIFT_WALL_PAUSE, SHIFT_WALL_TELEGRAPH } from '@/config';

// A Shift Wall's sounds run from its warning: alert beeps, then the voice
// saying "SHIFT WALL", whose "SHIFT" has to land as the hole slides, with
// the music turned down behind it. The recording is cut to that timing, so
// these read the file itself.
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

// The RMS of each WINDOW_MS window, by its start in ms from the warning.
function windowLevels(rate: number, samples: Float64Array, offsetMs: number): { ms: number; rms: number }[] {
  const size = Math.round((rate * WINDOW_MS) / 1000);
  const levels = [];
  for (let start = 0; start + size <= samples.length; start += Math.round(size / 4)) {
    let energy = 0;
    for (let i = start; i < start + size; i++) energy += samples[i]! ** 2;
    levels.push({ ms: offsetMs + (start / rate) * 1000, rms: Math.sqrt(energy / size) });
  }
  return levels;
}

describe('a Shift Wall, heard', () => {
  const { before, sound, music } = AUDIO.shiftWall;
  const { rate, samples } = readWav(readFileSync(FILE));
  const levels = windowLevels(rate, samples, sound.atMs);
  const loudest = Math.max(...levels.map((w) => w.rms));
  const beepsEnd = (before.beeps - 1) * before.gapMs + before.beepMs;
  const soundEnd = sound.atMs + (samples.length / rate) * 1000;

  it('beeps the alert before the voice starts', () => {
    expect(before.beeps).toBeGreaterThan(1);
    expect(before.beepMs).toBeLessThan(before.gapMs);
    expect(beepsEnd).toBeLessThanOrEqual(sound.atMs);
  });

  it('says "SHIFT" just after the hole slides: within 6 dB of its peak first then, never before', () => {
    const shift = levels.find((w) => w.rms >= loudest / 2);
    expect(shift?.ms).toBeGreaterThanOrEqual(SHIFT_WALL_TELEGRAPH);
    expect(shift?.ms).toBeLessThanOrEqual(SHIFT_WALL_TELEGRAPH + 60);
  });

  it('says both words, "SHIFT", a near-silent gap, then "WALL", starting while the wall holds', () => {
    const shift = levels.findIndex((w) => w.rms >= loudest / 2);
    const gap = levels.findIndex((w, i) => i > shift && w.rms <= loudest / 31.6); // 30 dB down
    const wall = levels.findIndex((w, i) => i > gap && w.rms >= loudest / 2);
    expect(gap).toBeGreaterThan(shift);
    expect(wall).toBeGreaterThan(gap);
    expect(levels[wall]!.ms).toBeLessThanOrEqual(SHIFT_WALL_PAUSE);
  });

  it('keeps the music playing behind the whole phrase, lower but never silent, then brings it back up', () => {
    expect(music.level).toBeGreaterThan(0);
    expect(music.level).toBeLessThan(1);
    expect(music.downMs).toBeLessThanOrEqual(sound.atMs);
    expect(music.downMs + music.holdMs).toBeGreaterThanOrEqual(soundEnd);
    expect(music.upMs).toBeGreaterThan(0);
  });

  it('stays clear of full scale', () => {
    const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeLessThan(1);
  });

  it('pans each part toward the side the hole moves to, without leaving the other ear silent', () => {
    for (const pan of [before.pan, sound.pan]) {
      expect(pan).toBeGreaterThan(0);
      expect(pan).toBeLessThan(1);
    }
  });
});

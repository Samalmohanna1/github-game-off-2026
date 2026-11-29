// PURE: choosing among a sound's files, and finding a loop in a decoded MP3.

// One file of a sound, with its MIME type for HTMLMediaElement.canPlayType().
export interface AudioSource {
  readonly url: string;
  readonly type: string;
}

// The files the browser says it can play first, in their given order, then
// the rest, so a browser that says no to Ogg (Safari) fetches the MP3 first
// but a wrong guess still falls through to every file.
export function orderSources(sources: readonly AudioSource[], canPlay: (type: string) => boolean): AudioSource[] {
  return [...sources.filter((s) => canPlay(s.type)), ...sources.filter((s) => !canPlay(s.type))];
}

// Silence an MP3 decode carries after the audio, as frames at the file's
// sample rate.
export interface Mp3Tail {
  readonly frames: number;
  readonly sampleRate: number;
}

// Every MP3 decoder outputs this many frames of its own delay before the
// audio (LAME's convention, which the encoder delay and padding in its tag
// assume).
const DECODER_DELAY = 529;
const MPEG1_RATES = [44100, 48000, 32000] as const;

// An MP3's encoder pads the audio at both ends. A gapless decoder (Chrome,
// Firefox) trims both, using the padding recorded in the file's LAME tag
// (which ffmpeg writes too); one that ignores the tag keeps them. Returns
// how much a plain decode leaves after the audio, read from that tag, or
// null when the bytes aren't an MP3 with one.
export function mp3Tail(bytes: Uint8Array): Mp3Tail | null {
  const ascii = (from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length));
  // Past an ID3v2 tag, whose size is in 7-bit bytes.
  let at = 0;
  if (ascii(0, 3) === 'ID3') at = 10 + ((bytes[6]! << 21) | (bytes[7]! << 14) | (bytes[8]! << 7) | bytes[9]!);
  // The first frame's header: 11 sync bits, then the MPEG version and the
  // sample rate's index.
  if (bytes[at] !== 0xff || ((bytes[at + 1] ?? 0) & 0xe0) !== 0xe0) return null;
  const version = ((bytes[at + 1] ?? 0) >> 3) & 3; // 3 MPEG-1, 2 MPEG-2, 0 MPEG-2.5
  const rateIndex = ((bytes[at + 2] ?? 0) >> 2) & 3;
  const rate = MPEG1_RATES[rateIndex as 0 | 1 | 2];
  if (version === 1 || rate === undefined) return null;
  const sampleRate = rate / (version === 3 ? 1 : version === 2 ? 2 : 4);
  // The Xing or Info header, inside the first frame after its side info,
  // then LAME's extension: the encoder's name, and 21 bytes in, the delay
  // and the padding in 12 bits each.
  let tag = -1;
  for (let i = at + 4; i < at + 64 && tag < 0; i++) if (['Xing', 'Info'].includes(ascii(i, 4))) tag = i;
  if (tag < 0) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = view.getUint32(tag + 4);
  let p = tag + 8;
  if (flags & 1) p += 4; // frame count
  if (flags & 2) p += 4; // byte count
  if (flags & 4) p += 100; // seek table
  if (flags & 8) p += 4; // quality
  if (p + 24 > bytes.length || !/^(LAME|Lavc|Lavf)/.test(ascii(p, 4))) return null;
  const padding = ((bytes[p + 22]! & 0x0f) << 8) | bytes[p + 23]!;
  return { frames: Math.max(0, padding - DECODER_DELAY), sampleRate };
}

// Where a loop loopSeconds long lies in a decoded buffer, `length` frames
// at `sampleRate`: a decode longer than the loop carries an MP3's padding,
// `tail` of it after the audio and the rest before. Without a tail (an Ogg,
// whose decode is exact to the rounding of a resample), from the start.
export function loopWindow(
  length: number,
  sampleRate: number,
  loopSeconds: number,
  tail: Mp3Tail | null,
): { readonly start: number; readonly frames: number } {
  const frames = Math.min(length, Math.round(loopSeconds * sampleRate));
  if (tail === null) return { start: 0, frames };
  const after = Math.round((tail.frames * sampleRate) / tail.sampleRate);
  return { start: Math.max(0, length - frames - after), frames };
}

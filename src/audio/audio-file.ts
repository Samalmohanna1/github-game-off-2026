import { loopWindow, mp3Tail, orderSources, type AudioSource } from '@/logic/audio-sources';

// A loader for one bundled sound: the first call fetches and decodes it in
// the background, and every call shares that buffer. A sound can come as
// several files (the music as Ogg Vorbis and MP3, since Safari may not
// decode Ogg): the ones the browser says it can play go first, and the
// first that fetches and decodes wins. With loopSeconds, the buffer is cut
// to exactly that loop, dropping any MP3 padding a decoder kept. Null when
// no file works, and the game then plays on without it.
export function audioFile(
  sources: readonly AudioSource[],
  options: { readonly loopSeconds?: number } = {},
): (ctx: BaseAudioContext) => Promise<AudioBuffer | null> {
  let buffer: Promise<AudioBuffer | null> | null = null;
  return (ctx) => (buffer ??= loadFirst(ctx, orderSources(sources, canPlay), options.loopSeconds));
}

function canPlay(type: string): boolean {
  return document.createElement('audio').canPlayType(type) !== '';
}

async function loadFirst(ctx: BaseAudioContext, sources: readonly AudioSource[], loopSeconds?: number): Promise<AudioBuffer | null> {
  for (const { url } of sources) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const data = await response.arrayBuffer();
      // Read before decoding, which takes the bytes over.
      const tail = mp3Tail(new Uint8Array(data));
      const decoded = await ctx.decodeAudioData(data);
      return loopSeconds === undefined ? decoded : cutToLoop(ctx, decoded, loopWindow(decoded.length, decoded.sampleRate, loopSeconds, tail));
    } catch {
      // Not playable here: try the next file.
    }
  }
  return null;
}

function cutToLoop(ctx: BaseAudioContext, decoded: AudioBuffer, { start, frames }: { start: number; frames: number }): AudioBuffer {
  if (start === 0 && frames === decoded.length) return decoded;
  const loop = ctx.createBuffer(decoded.numberOfChannels, frames, decoded.sampleRate);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    loop.copyToChannel(decoded.getChannelData(channel).subarray(start, start + frames), channel);
  }
  return loop;
}

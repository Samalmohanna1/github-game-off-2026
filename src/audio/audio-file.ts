// A loader for one bundled sound file: the first call fetches and decodes it
// in the background, and every call shares that buffer. Null when the
// browser can't fetch or decode it, and the game then plays on without it.
export function audioFile(url: string): (ctx: BaseAudioContext) => Promise<AudioBuffer | null> {
  let buffer: Promise<AudioBuffer | null> | null = null;
  return (ctx) =>
    (buffer ??= fetch(url)
      .then((response) => response.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => null));
}

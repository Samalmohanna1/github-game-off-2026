import mp3Url from '@/assets/audio/pixel-war-2.mp3';
import oggUrl from '@/assets/audio/pixel-war-2.ogg';
import { audioFile } from '@/audio/audio-file';
import { AUDIO } from '@/config';

// The track, "Pixel War 2" from Abstraction's Three Red Hearts, as Ogg
// Vorbis at about 112 kbps (q4; it came at 256 kbps, twice the size, which
// it doesn't need mixed under the effects), cut to loop, with a 128 kbps
// MP3 of the original for browsers that can't decode Ogg (Safari), cut to
// the same loop (AUDIO.music.loopSeconds) once decoded. Fetched and decoded
// once in the background: Boot starts it, and the count into a run waits for
// it. Without it the game plays on silently.
export const loadMusic = audioFile(
  [
    { url: oggUrl, type: 'audio/ogg; codecs="vorbis"' },
    { url: mp3Url, type: 'audio/mpeg' },
  ],
  { loopSeconds: AUDIO.music.loopSeconds },
);

// How the track is played: its gain under AUDIO.master, and optionally slower
// (a playback rate, which lowers it too), muffled (a lowpass), with an echo
// (a feedback delay), and fading in.
export interface MusicStyle {
  readonly gain: number;
  readonly rate?: number;
  readonly cutoffHz?: number;
  readonly echo?: { readonly ms: number; readonly feedback: number };
  readonly fadeInMs?: number;
}

// A buffer of music, loaded or made once and shared.
export type MusicLoader = (ctx: BaseAudioContext) => Promise<AudioBuffer | null>;

// A moment of quieter music, so a sound stands clear of it: down to `level`
// (of its usual gain; 0 would be silent) over downMs, held there for holdMs,
// then back up over upMs.
export interface Duck {
  readonly level: number;
  readonly downMs: number;
  readonly holdMs: number;
  readonly upMs: number;
}

// Music looping from the top, in one style: by default the track, as a run's
// music (AUDIO.music), stopped when the player loses, or as the game over's
// (AUDIO.gameOverMusic); or the menus' Standby (src/audio/standby.ts),
// through the same context and master node as the Synth, so it is silent
// while the window is blurred and follows Phaser's mute and volume. A buffer
// loop is gapless, and the track and Standby are both cut to loop.
export class Music {
  private readonly out: GainNode;
  private readonly ducker: GainNode; // before `out`, so a dip never fights its fades
  private source: AudioBufferSourceNode | null = null;
  private stopped = false;

  constructor(
    private readonly ctx: BaseAudioContext,
    destination: AudioNode,
    private readonly style: MusicStyle = AUDIO.music,
    private readonly load: MusicLoader = loadMusic,
  ) {
    this.out = ctx.createGain();
    this.out.connect(destination);
    this.ducker = ctx.createGain();
    this.ducker.connect(this.out);
  }

  // Plays as soon as the music is ready, unless stopped by then.
  start(): void {
    void this.load(this.ctx).then((buffer) => {
      if (buffer === null || this.stopped) return;
      const { gain, rate = 1, cutoffHz, echo, fadeInMs = 0 } = this.style;
      const at = this.ctx.currentTime;
      const level = AUDIO.master * gain;
      this.out.gain.setValueAtTime(fadeInMs > 0 ? 0 : level, at);
      if (fadeInMs > 0) this.out.gain.linearRampToValueAtTime(level, at + fadeInMs / 1000);

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = rate;
      let tail: AudioNode = source;
      if (cutoffHz !== undefined) {
        const lowpass = this.ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = cutoffHz;
        tail = tail.connect(lowpass);
      }
      if (echo !== undefined) tail = tail.connect(this.echo(echo.ms, echo.feedback));
      tail.connect(this.ducker);
      // The echo keeps its loop running, so let go of the whole graph once
      // the fade-out is over.
      source.onended = () => this.out.disconnect();
      source.start();
      this.source = source;
    });
  }

  // Turns the music down for a moment and back up (a Shift Wall's sounds,
  // AUDIO.shiftWall.music). It keeps playing throughout.
  duck({ level, downMs, holdMs, upMs }: Duck): void {
    const gain = this.ducker.gain;
    const at = this.ctx.currentTime;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(gain.value, at);
    gain.linearRampToValueAtTime(level, at + downMs / 1000);
    gain.setValueAtTime(level, at + (downMs + holdMs) / 1000);
    gain.linearRampToValueAtTime(1, at + (downMs + holdMs + upMs) / 1000);
  }

  // A quick fade rather than a cut, which would click.
  stop(): void {
    this.stopped = true;
    if (this.source === null) return;
    const at = this.ctx.currentTime;
    const end = at + AUDIO.music.stopMs / 1000;
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setValueAtTime(this.out.gain.value, at);
    this.out.gain.linearRampToValueAtTime(0, end);
    this.source.stop(end);
    this.source = null;
  }

  // Each repeat comes `ms` after the last at `feedback` of its level.
  private echo(ms: number, feedback: number): GainNode {
    const mix = this.ctx.createGain();
    const delay = this.ctx.createDelay(ms / 1000);
    delay.delayTime.value = ms / 1000;
    const repeat = this.ctx.createGain();
    repeat.gain.value = feedback;
    mix.connect(delay).connect(repeat).connect(mix);
    return mix;
  }
}

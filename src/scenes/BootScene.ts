import Phaser from 'phaser';
import { loadMusic } from '@/audio/Music';
import { loadStandby } from '@/audio/standby';
import { loadShiftWallSound } from '@/audio/Synth';
import { SPLASH } from '@/config';
import { loadFonts } from '@/scenes/fonts';
import { SceneKeys } from '@/scenes/scene-keys';
import { webAudio } from '@/scenes/ui';

// Starts loading the track and the Shift Wall's sound and rendering the
// menus' Standby in the background, so none of them holds the title up, and
// waits for the bundled fonts, then hands off to the splash (or straight to
// the title, when SPLASH.show is off).
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SceneKeys.Boot);
  }

  create(): void {
    const audio = webAudio(this);
    if (audio !== null) {
      void loadMusic(audio.ctx);
      void loadShiftWallSound(audio.ctx);
      void loadStandby(audio.ctx);
    }
    void loadFonts().then(() => this.scene.start(SPLASH.show ? SceneKeys.Splash : SceneKeys.Title));
  }
}

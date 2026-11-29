import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WALL_START_SCALE } from '@/config';
import { LANE_WIDTH } from '@/logic/lanes';

// The search and link-preview tags in index.html, and the page art in
// docs/promo/ (the itch.io page's cover, banners and background tile, and
// the link previews' image).
const ROOT = new URL('../', import.meta.url);
const RAW = 'https://raw.githubusercontent.com/Samalmohanna1/github-game-off-2026/main/';
const html = readFileSync(new URL('index.html', ROOT), 'utf8');

function meta(key: string): string | undefined {
  const tag = [...html.matchAll(/<meta\s[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`"${key}"`));
  return tag === undefined ? undefined : /content="([^"]*)"/.exec(tag)?.[1];
}

function pngSize(path: string): [number, number] {
  const bytes = readFileSync(new URL(path, ROOT));
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe('the page tags', () => {
  it('describe the game for search, in under 160 characters', () => {
    const description = meta('description') ?? '';
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toContain('Game Off 2026');
  });

  it('give link previews the same title, description and image', () => {
    expect(meta('og:title')).toBe(meta('twitter:title'));
    expect(meta('og:description')).toBe(meta('description'));
    expect(meta('twitter:description')).toBe(meta('description'));
    expect(meta('twitter:image')).toBe(meta('og:image'));
    expect(meta('twitter:image:alt')).toBe(meta('og:image:alt'));
    expect(meta('og:image:alt')?.length).toBeGreaterThan(20);
    expect(meta('twitter:card')).toBe('summary_large_image');
  });

  it("point at a preview image in this repo, at the size they state", () => {
    const image = meta('og:image') ?? '';
    expect(image.startsWith(RAW)).toBe(true);
    const path = image.slice(RAW.length);
    expect(existsSync(new URL(path, ROOT))).toBe(true);
    expect(pngSize(path)).toEqual([Number(meta('og:image:width')), Number(meta('og:image:height'))]);
  });
});

describe('the page art', () => {
  it('comes at the sizes itch.io and GitHub ask for', () => {
    expect(pngSize('docs/promo/cover.png')).toEqual([630, 500]);
    expect(pngSize('docs/promo/social-preview.png')).toEqual([1280, 640]);
    expect(pngSize('docs/promo/og-image.png')).toEqual([1200, 630]);
    expect(pngSize('docs/promo/banner.png')[0]).toBe(960);
    expect(pngSize('docs/promo/banner-stage.png')[0]).toBe(960);
  });

  // The itch.io description (HTML, since itch.io doesn't render Markdown)
  // shows the gameplay GIF from this repo and keeps the README's credits.
  it("keeps the itch.io description's GIF in the repo, and its credits", () => {
    const description = readFileSync(new URL('docs/promo/itch-description.html', ROOT), 'utf8');
    const gif = /<img src="([^"]+)"/.exec(description)?.[1] ?? '';
    expect(gif.startsWith(RAW)).toBe(true);
    expect(existsSync(new URL(gif.slice(RAW.length), ROOT))).toBe(true);
    expect(/<img [^>]*alt="[^"]{20,}"/.test(description)).toBe(true);
    const readme = readFileSync(new URL('README.md', ROOT), 'utf8');
    for (const credit of ['SleepySam', 'written with AI', 'Pixel War 2', 'https://abstractionmusic.com/', 'SIL Open Font License']) {
      expect(readme).toContain(credit);
      expect(description).toContain(credit);
    }
  });

  // One cell of the back wall's grid (GridVoid), to the nearest pixel.
  it("tiles the background in the back wall's grid cells", () => {
    const cell = Math.round(LANE_WIDTH * WALL_START_SCALE);
    expect(pngSize('docs/promo/grid-tile.png')).toEqual([cell, cell]);
    expect(pngSize('docs/promo/grid-tile-bright.png')).toEqual([cell, cell]);
  });
});

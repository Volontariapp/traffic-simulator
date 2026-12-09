import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURATED_THEMATIC_PHOTOS, type EventTheme } from '../src/media/photo-bank.js';
import { THEME_GALLERY } from '../src/media/photo-gallery.js';
import { PhotoRotation, themePhotos } from '../src/media/photo-rotation.js';

const themes = Object.keys(CURATED_THEMATIC_PHOTOS) as EventTheme[];

describe('PhotoRotation', () => {
  it('ne repete aucune photo tant que le theme en a d autres', () => {
    for (const theme of themes) {
      const rotation = new PhotoRotation(() => 0.5);
      const pool = themePhotos(theme, 'start');
      const seen = new Set<string>();
      for (let i = 0; i < pool.length; i++) seen.add(rotation.pickFor(theme, 'start').url);
      assert.equal(seen.size, pool.length, theme);
    }
  });

  it('deux posts d ouverture consecutifs du meme theme ont des photos differentes', () => {
    const rotation = new PhotoRotation();
    let previous = '';
    for (let i = 0; i < 50; i++) {
      const url = rotation.pickFor('solidarity_food', 'start').url;
      assert.notEqual(url, previous);
      previous = url;
    }
  });

  it('chaque theme a au moins 4 photos de galerie, sans doublon d URL dans toute la banque', () => {
    const all = themes.flatMap((theme) => [
      ...CURATED_THEMATIC_PHOTOS[theme].coverPhotos,
      ...CURATED_THEMATIC_PHOTOS[theme].startPostPhotos,
      ...CURATED_THEMATIC_PHOTOS[theme].finishPostPhotos,
      ...THEME_GALLERY[theme],
    ]);
    for (const theme of themes) assert.ok(THEME_GALLERY[theme].length >= 4, theme);
    assert.equal(new Set(all.map((p) => p.url)).size, all.length);
  });
});

describe('theme des photos', () => {
  it('chaque modele d event a un theme de la banque photo', async () => {
    const { generateEventBlueprint } = await import('../src/templates/event-blueprints.js');
    for (const theme of themes) assert.equal(generateEventBlueprint(theme).theme, theme);
  });
});

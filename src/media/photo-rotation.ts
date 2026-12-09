import { CURATED_THEMATIC_PHOTOS, type EventTheme, type PhotoCuratedEntry } from './photo-bank.js';
import { THEME_GALLERY } from './photo-gallery.js';

export type PhotoUse = 'cover' | 'start' | 'finish';

/** Photos possibles d'un theme pour un usage : celles de l'usage, plus la galerie du theme. */
export function themePhotos(theme: EventTheme, use: PhotoUse): PhotoCuratedEntry[] {
  const bank = CURATED_THEMATIC_PHOTOS[theme];
  const own = use === 'cover' ? bank.coverPhotos : use === 'start' ? bank.startPostPhotos : bank.finishPostPhotos;
  return [...own, ...THEME_GALLERY[theme]];
}

/**
 * Choisit la photo la moins recemment utilisee (a egalite, au hasard). Partagee par tout le
 * processus : deux posts ou deux events proches n'ont jamais la meme image tant que le theme
 * en a d'autres.
 */
export class PhotoRotation {
  private readonly lastUse = new Map<string, number>();
  private clock = 0;

  constructor(private readonly rng: () => number = Math.random) {}

  pick(pool: readonly PhotoCuratedEntry[]): PhotoCuratedEntry {
    if (pool.length === 0) throw new Error('Aucune photo disponible');
    const oldest = Math.min(...pool.map((photo) => this.lastUse.get(photo.url) ?? -1));
    const candidates = pool.filter((photo) => (this.lastUse.get(photo.url) ?? -1) === oldest);
    const chosen = candidates[Math.floor(this.rng() * candidates.length)];
    this.lastUse.set(chosen.url, this.clock++);
    return chosen;
  }

  pickFor(theme: EventTheme, use: PhotoUse): PhotoCuratedEntry {
    return this.pick(themePhotos(theme, use));
  }
}

/** Rotation commune a tous les moteurs du processus. */
export const photoRotation = new PhotoRotation();

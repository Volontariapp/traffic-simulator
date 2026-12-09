import { POST_TITLE_MAX, titleIssues } from './post-conformity.js';

/**
 * Titres de post rediges comme ceux d'un vrai benevole. La table `posts` impose un titre unique
 * (contrainte `UQ_posts_title` de ms-post) : l'unicite vient de la date et de l'heure, jamais
 * d'un code ajoute au titre.
 */

const START_LEADS = ['C’est parti', 'On démarre', 'Top départ', 'L’équipe est sur place', 'Ça commence'];
const FINISH_LEADS = ['Bilan', 'Mission accomplie', 'Merci à toutes et à tous', 'Retour sur', 'C’est terminé'];

export type LivePostKind = 'start' | 'finish';

export interface LivePostTitleInput {
  kind: LivePostKind;
  /** Titre du modele d'action (sans lieu). */
  subject: string;
  /** Nom du lieu (quartier, place, parc). */
  place: string;
  at: Date;
  timeZone?: string;
  rng?: () => number;
}

function dayPhrase(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(at);
}

function timePhrase(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).formatToParts(at);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour} h ${minute}`;
}

/** Coupe un texte trop long sur une fin de mot, avec des points de suspension. */
function shorten(text: string, max: number): string {
  if ([...text].length <= max) return text;
  const cut = [...text].slice(0, Math.max(0, max - 1)).join('');
  const lastSpace = cut.lastIndexOf(' ');
  const base = (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).replace(/[\s,:;’'-]+$/u, '');
  return `${base}…`;
}

/** Assemble `lead : subject[ à place], suffix` en tenant dans la borne, le lieu cede en premier. */
function compose(lead: string, subject: string, place: string | undefined, suffix: string): string {
  const tail = `, ${suffix}`;
  if (place) {
    const withPlace = `${lead} : ${subject} à ${place}${tail}`;
    if ([...withPlace].length <= POST_TITLE_MAX) return withPlace;
  }
  const room = POST_TITLE_MAX - [...`${lead} : ${tail}`].length;
  return `${lead} : ${shorten(subject, room)}${tail}`;
}

/**
 * Titres candidats d'un post d'ouverture ou de bilan. Le premier est precis a la minute : avec
 * plusieurs centaines d'events par jour, un titre au jour pres serait presque toujours deja pris.
 * Les candidats non conformes sont ecartes ; l'appelant essaie le suivant sur un 409 (titre pris).
 */
export function livePostTitles(input: LivePostTitleInput): string[] {
  const timeZone = input.timeZone ?? 'Europe/Paris';
  const rng = input.rng ?? Math.random;
  const leads = input.kind === 'start' ? START_LEADS : FINISH_LEADS;
  const first = Math.floor(rng() * leads.length);
  const lead = leads[first];
  const other = leads[(first + 1 + Math.floor(rng() * (leads.length - 1))) % leads.length];
  const day = dayPhrase(input.at, timeZone);
  const time = timePhrase(input.at, timeZone);
  const subject = input.subject.trim();
  const place = input.place.trim();

  const when = `${day} à ${time}`;
  const candidates = [
    compose(lead, subject, place, when),
    compose(other, subject, place, when),
    compose(lead, subject, undefined, when),
    compose(other, subject, undefined, when),
  ];
  return [...new Set(candidates)].filter((title) => titleIssues(title).length === 0);
}

const LOAD_LEADS = [
  'Petit retour',
  'Merci pour ce moment',
  'Belle matinée',
  'Super après-midi',
  'Encore une belle action',
  'Quelle énergie',
  'Retour en images',
  'Une journée utile',
  'Bravo à l’équipe',
  'Moment partagé',
  'Toujours partants',
  'On remet ça bientôt',
];
const LOAD_ACTIVITIES = [
  'collecte de vêtements',
  'ramassage au bord du canal',
  'distribution de repas',
  'atelier de jardinage',
  'tri à la recyclerie',
  'promenade des chiens du refuge',
  'aide aux devoirs',
  'visite aux personnes âgées',
  'repair café',
  'plantation d’arbres',
];
const LOAD_PLACES = [
  'Belleville',
  'Ménilmontant',
  'la Bastille',
  'Montmartre',
  'la Butte-aux-Cailles',
  'Batignolles',
  'la Villette',
  'Bercy',
  'Montparnasse',
  'le Marais',
  'Saint-Germain',
  'la Goutte d’Or',
  'Charonne',
  'Passy',
  'Denfert',
  'Jourdain',
  'Gambetta',
  'Nation',
  'Oberkampf',
  'Javel',
];

/** Nombre de titres distincts que la rampe peut attribuer. */
export const LOAD_POST_TITLE_CAPACITY = LOAD_LEADS.length * LOAD_ACTIVITIES.length * LOAD_PLACES.length;

/**
 * Titre du post `post-cycle` du compte load d'indice `index`. Un compte a au plus un post vivant
 * (supprime physiquement apres 60 s) : un titre propre a chaque compte suffit a rester unique.
 */
export function loadPostTitle(index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= LOAD_POST_TITLE_CAPACITY) {
    throw new Error(`Indice de compte load ${index} hors de 0 a ${LOAD_POST_TITLE_CAPACITY - 1}`);
  }
  const lead = LOAD_LEADS[index % LOAD_LEADS.length];
  const rest = Math.floor(index / LOAD_LEADS.length);
  const activity = LOAD_ACTIVITIES[rest % LOAD_ACTIVITIES.length];
  const place = LOAD_PLACES[Math.floor(rest / LOAD_ACTIVITIES.length)];
  return `${lead} : ${activity} à ${place}`;
}

export const LOAD_POST_CONTENT = 'Belle matinée avec l’équipe, merci à toutes et à tous.';

const FIXTURE_EVENT_TITLES = [
  'Réunion de préparation des bénévoles',
  'Atelier d’accueil des nouveaux bénévoles',
  'Point d’organisation de la collecte',
  'Préparation du stand associatif',
  'Formation aux premiers secours',
  'Réunion de coordination des maraudes',
  'Atelier de tri des dons',
  'Préparation du marché solidaire',
  'Point d’équipe du jardin partagé',
  'Réunion de bilan trimestriel',
];

/** Titre du brouillon de rampe d'indice `index` : distinct par indice, sans marqueur technique. */
export function fixtureEventTitle(index: number): string {
  const base = FIXTURE_EVENT_TITLES[index % FIXTURE_EVENT_TITLES.length];
  const round = Math.floor(index / FIXTURE_EVENT_TITLES.length);
  return round === 0 ? base : `${base}, groupe ${round + 1}`;
}

/** Vrai si le titre est celui d'un brouillon de rampe, quel que soit son indice. */
export function isFixtureEventTitle(title: string): boolean {
  const match = /^(.*?)(?:, groupe (\d+))?$/u.exec(title);
  if (!match) return false;
  const [, base, group] = match;
  return FIXTURE_EVENT_TITLES.includes(base) && (group === undefined || Number(group) >= 2);
}

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PARIS_DISTRICT_VENUES } from '../src/geo/paris-districts.js';
import { allBlueprintTitles } from '../src/templates/event-blueprints.js';
import { POST_TITLE_MAX, assertConformPost, postIssues, titleIssues } from '../src/templates/post-conformity.js';
import {
  LOAD_POST_CONTENT,
  LOAD_POST_TITLE_CAPACITY,
  fixtureEventTitle,
  isFixtureEventTitle,
  livePostTitles,
  loadPostTitle,
} from '../src/templates/post-titles.js';

const AT = new Date('2026-12-09T13:32:00Z');

describe('titleIssues', () => {
  it('refuse les anciens titres techniques', () => {
    for (const title of [
      'charge[1]',
      '[charge] fixture 1',
      'C’est parti : Maraude (Bastille) [AB12]',
      'Bilan : Maraude (Bastille) [Site 2] [X9Z3]',
      "Petit retour d'action 1a2b3c4d",
      'Post de test',
      '  Titre avec espaces',
      'ab',
      'x'.repeat(POST_TITLE_MAX + 1),
    ]) {
      assert.notDeepEqual(titleIssues(title), [], title);
    }
  });

  it('accepte un titre de benevole, heure et code postal compris', () => {
    for (const title of [
      'Mission Maraude Paris',
      'Bilan : maraude solidaire à Bastille, mardi 9 décembre à 14 h 32',
      'Collecte au 12 rue Oberkampf, 75011',
    ]) {
      assert.deepEqual(titleIssues(title), [], title);
    }
  });

  it('assertConformPost leve sur un texte trop court', () => {
    assert.throws(() => assertConformPost({ title: 'Belle journée', content: 'court' }));
    assert.deepEqual(postIssues({ title: 'Belle journée', content: 'Un texte assez long.' }), []);
  });
});

describe('livePostTitles', () => {
  it('donne au moins un titre conforme pour chaque modele et chaque lieu de Paris', () => {
    const venues = Object.values(PARIS_DISTRICT_VENUES).flat();
    for (const subject of allBlueprintTitles()) {
      for (const venue of venues) {
        for (const kind of ['start', 'finish'] as const) {
          const titles = livePostTitles({ kind, subject, place: venue.name, at: AT, rng: () => 0.5 });
          assert.ok(titles.length >= 2, `${kind} ${subject} ${venue.name}`);
          for (const title of titles) assert.deepEqual(titleIssues(title), [], title);
        }
      }
    }
  });

  it('tient dans la borne avec un lieu tres long, sans perdre la date', () => {
    const titles = livePostTitles({
      kind: 'finish',
      subject: 'Grande Cleanwalk citoyenne et dépollution des berges',
      place: 'Quartier des Grandes Carrières et de la Porte de Saint-Ouen en bordure du boulevard',
      at: AT,
      rng: () => 0,
    });
    assert.ok(titles.length > 0);
    for (const title of titles) {
      assert.ok([...title].length <= POST_TITLE_MAX, title);
      assert.match(title, /décembre/u);
    }
  });

  it('propose des candidats distincts, le premier precis a la minute', () => {
    const titles = livePostTitles({ kind: 'start', subject: 'Maraude solidaire', place: 'Bastille', at: AT, rng: () => 0 });
    assert.equal(new Set(titles).size, titles.length);
    assert.equal(titles[0], 'C’est parti : Maraude solidaire à Bastille, mercredi 9 décembre à 14 h 32');
    assert.equal(titles[1], 'On démarre : Maraude solidaire à Bastille, mercredi 9 décembre à 14 h 32');
  });
});

describe('loadPostTitle', () => {
  it('donne un titre conforme et distinct a chaque compte load', () => {
    const titles = new Set<string>();
    for (let index = 0; index < LOAD_POST_TITLE_CAPACITY; index++) {
      const title = loadPostTitle(index);
      assert.deepEqual(postIssues({ title, content: LOAD_POST_CONTENT }), [], title);
      titles.add(title);
    }
    assert.equal(titles.size, LOAD_POST_TITLE_CAPACITY);
  });

  it('refuse un indice hors capacite', () => {
    assert.throws(() => loadPostTitle(LOAD_POST_TITLE_CAPACITY));
  });
});

describe('fixtureEventTitle', () => {
  it('est conforme, distinct et reconnu, au-dela de la liste de base', () => {
    const titles = Array.from({ length: 25 }, (_, i) => fixtureEventTitle(i));
    assert.equal(new Set(titles).size, 25);
    for (const title of titles) {
      assert.deepEqual(titleIssues(title), [], title);
      assert.ok(isFixtureEventTitle(title), title);
    }
    assert.equal(isFixtureEventTitle('Maraude solidaire'), false);
    assert.equal(isFixtureEventTitle('Réunion de bilan trimestriel, groupe 1'), false);
  });
});

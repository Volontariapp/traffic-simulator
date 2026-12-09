import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadConfig } from '../src/config/simulator-config.js';

describe('loadConfig', () => {
  it('applique les valeurs par defaut', () => {
    const config = loadConfig({});
    assert.equal(config.reaction.likesMin, 12);
    assert.equal(config.reaction.likesMax, 25);
    assert.equal(config.reaction.commentsMin, 4);
    assert.equal(config.reaction.commentsMax, 8);
    assert.equal(config.reaction.scanIntervalMs, 4000);
    assert.equal(config.sleep.enabled, false);
    assert.equal(config.sleep.timeZone, 'Europe/Paris');
  });

  it('lit la fenetre de sommeil depuis l environnement', () => {
    const config = loadConfig({
      SLEEP_ENABLED: 'true',
      SLEEP_START_HOUR: '1',
      SLEEP_END_HOUR: '7',
      SLEEP_TIMEZONE: 'UTC',
      SLEEP_DRAIN_SEC: '60',
      TARGET_ACTORS: '300',
    });
    assert.deepEqual(config.sleep, { enabled: true, startHour: 1, endHour: 7, timeZone: 'UTC', drainSec: 60 });
    assert.equal(config.targetActors, 300);
  });

  it('normalise 24h en 0h', () => {
    assert.equal(loadConfig({ SLEEP_END_HOUR: '24' }).sleep.endHour, 0);
  });

  it('refuse une fourchette inversee', () => {
    assert.throws(() => loadConfig({ POST_LIKES_MIN: '30', POST_LIKES_MAX: '10' }), /POST_LIKES_MAX/);
  });

  it('refuse un fuseau inconnu', () => {
    assert.throws(() => loadConfig({ SLEEP_TIMEZONE: 'Mars/Olympus' }), /SLEEP_TIMEZONE/);
  });

  it('refuse un entier invalide', () => {
    assert.throws(() => loadConfig({ TARGET_ACTORS: 'abc' }), /TARGET_ACTORS/);
    assert.throws(() => loadConfig({ SLEEP_START_HOUR: '30' }), /SLEEP_START_HOUR/);
  });

  it('desactive les events locaux par defaut', () => {
    const { local } = loadConfig({});
    assert.deepEqual(local.centers, []);
    assert.equal(local.actors, 40);
    assert.equal(local.radiusMeters, 2000);
    assert.equal(local.intervalMs, 300_000);
    assert.equal(local.eventsMin, 1);
    assert.equal(local.eventsMax, 2);
  });

  it('lit les centres et reglages locaux depuis l environnement', () => {
    const { local } = loadConfig({
      LOCAL_CENTERS: '48.8566,2.3522;45.764,4.8357',
      LOCAL_ACTORS: '60',
      LOCAL_RADIUS_METERS: '1500',
      LOCAL_EVENTS_INTERVAL_SEC: '120',
      LOCAL_EVENTS_MIN: '2',
      LOCAL_EVENTS_MAX: '3',
    });
    assert.equal(local.centers.length, 2);
    assert.equal(local.actors, 60);
    assert.equal(local.radiusMeters, 1500);
    assert.equal(local.intervalMs, 120_000);
    assert.equal(local.eventsMin, 2);
    assert.equal(local.eventsMax, 3);
  });

  it('refuse des reglages locaux invalides', () => {
    assert.throws(() => loadConfig({ LOCAL_CENTERS: '48.8566' }), /LOCAL_CENTERS/);
    assert.throws(() => loadConfig({ LOCAL_EVENTS_MIN: '0' }), /LOCAL_EVENTS_MIN/);
    assert.throws(() => loadConfig({ LOCAL_EVENTS_MIN: '3', LOCAL_EVENTS_MAX: '1' }), /LOCAL_EVENTS_MAX/);
  });

  it('lit le compte admin et les reglages de decouverte', () => {
    const { local } = loadConfig({
      SIMULATOR_ADMIN_EMAIL: ' sim-admin@simulator.test ',
      SIMULATOR_ADMIN_PASSWORD: 'secret',
      LOCAL_MAX_CENTERS: '4',
      LOCAL_ACTIVE_MAX_AGE_MIN: '15',
    });
    assert.equal(local.adminEmail, 'sim-admin@simulator.test');
    assert.equal(local.adminPassword, 'secret');
    assert.equal(local.maxCenters, 4);
    assert.equal(local.activeMaxAgeMinutes, 15);
  });

  it('n active pas la decouverte sans compte admin complet', () => {
    const { local } = loadConfig({});
    assert.equal(local.adminEmail, undefined);
    assert.equal(local.adminPassword, undefined);
    assert.equal(local.maxCenters, 10);
    assert.equal(local.activeMaxAgeMinutes, 30);
  });

  it('applique les valeurs par defaut du graphe, de l activite de fond et des followers reels', () => {
    const config = loadConfig({});
    assert.deepEqual(config.social, {
      enabled: true,
      followsMin: 5,
      followsMax: 30,
      reciprocity: 0.3,
      concurrency: 10,
      pauseMs: 500,
      forceSync: false,
    });
    assert.equal(config.ambient.actionsPerSec, 8);
    assert.equal(config.ambient.commentRatio, 0.15);
    assert.equal(config.ambient.burstSize, 0);
    assert.equal(config.ambient.maxConcurrency, 250);
    assert.equal(config.realUsers.followersMin, 6);
    assert.equal(config.realUsers.followersMax, 15);
    assert.equal(config.realUsers.includeExisting, true);
  });

  it('lit une rafale de 1000 actions depuis l environnement', () => {
    const config = loadConfig({
      AMBIENT_BURST_SIZE: '1000',
      AMBIENT_BURST_INTERVAL_MIN: '45',
      AMBIENT_MAX_CONCURRENCY: '400',
      AMBIENT_COMMENT_PERCENT: '20',
      REAL_USERS_SCAN_INTERVAL_SEC: '60',
    });
    assert.equal(config.ambient.burstSize, 1000);
    assert.equal(config.ambient.burstIntervalMs, 45 * 60_000);
    assert.equal(config.ambient.maxConcurrency, 400);
    assert.equal(config.ambient.commentRatio, 0.2);
    assert.equal(config.realUsers.scanIntervalMs, 60_000);
  });

  it('refuse un pourcentage hors bornes et des fourchettes inversees', () => {
    assert.throws(() => loadConfig({ AMBIENT_COMMENT_PERCENT: '120' }), /AMBIENT_COMMENT_PERCENT/);
    assert.throws(() => loadConfig({ SOCIAL_FOLLOWS_MIN: '20', SOCIAL_FOLLOWS_MAX: '5' }), /SOCIAL_FOLLOWS_MAX/);
    assert.throws(() => loadConfig({ REAL_FOLLOWERS_MIN: '9', REAL_FOLLOWERS_MAX: '3' }), /REAL_FOLLOWERS_MAX/);
  });

  it('mode full par defaut, 40 comptes locaux', () => {
    const config = loadConfig({});
    assert.equal(config.mode, 'full');
    assert.equal(config.local.actors, 40);
  });

  it('mode nearby : 20 comptes locaux par defaut, surchargeables', () => {
    const config = loadConfig({ SIMULATOR_MODE: 'nearby', LOCAL_CENTERS: '48.85,2.35' });
    assert.equal(config.mode, 'nearby');
    assert.equal(config.local.actors, 20);
    assert.equal(loadConfig({ SIMULATOR_MODE: 'nearby', LOCAL_CENTERS: '48.85,2.35', LOCAL_ACTORS: '10' }).local.actors, 10);
  });

  it('mode nearby sans centre ni compte admin : refuse de demarrer', () => {
    assert.throws(() => loadConfig({ SIMULATOR_MODE: 'nearby' }), /LOCAL_CENTERS/);
    assert.doesNotThrow(() =>
      loadConfig({ SIMULATOR_MODE: 'nearby', SIMULATOR_ADMIN_EMAIL: 'a@b.c', SIMULATOR_ADMIN_PASSWORD: 'x' }),
    );
  });

  it('refuse un mode inconnu', () => {
    assert.throws(() => loadConfig({ SIMULATOR_MODE: 'light' }), /SIMULATOR_MODE/);
  });

  it('jeton Cloudflare Access du depot des photos : les deux valeurs ou aucune', () => {
    assert.deepEqual(loadConfig({}).storageUploadHeaders, {});
    assert.deepEqual(loadConfig({ CF_ACCESS_CLIENT_ID: 'id', CF_ACCESS_CLIENT_SECRET: 's' }).storageUploadHeaders, {
      'CF-Access-Client-Id': 'id',
      'CF-Access-Client-Secret': 's',
    });
    assert.throws(() => loadConfig({ CF_ACCESS_CLIENT_ID: 'id' }), /vont ensemble/);
  });
});

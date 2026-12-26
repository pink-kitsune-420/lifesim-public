import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  activeLivestreamOf,
  allWatchableMoviesOf,
  collectMediaRoyalties,
  endLivestream,
  externalMediaGenresOf,
  externalScreenChannelsOf,
  externalStreamSegmentsOf,
  filmProjectsOf,
  inferMediaEra,
  mediaProfileOf,
  registerEditionAddon,
  registerExternalMediaGenre,
  registerExternalMovieReel,
  registerExternalScreenChannel,
  registerExternalStreamSegment,
  releaseFilmProject,
  releasedMoviesOf,
  runStreamSegment,
  setEditionAddonEnabled,
  setMediaProfile,
  shootFilmScene,
  startFilmProject,
  startLivestream,
  unregisterEditionAddon,
  unregisterExternalMediaGenre,
  unregisterExternalMovieReel,
  unregisterExternalScreenChannel,
  unregisterExternalStreamSegment,
  upgradeMediaGear,
} from '@lifesim/bundled';

const ADDON_ID = 'test.media.addon';
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function boot() {
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Jordan', pronouns: 'they', age: 25 },
  });
}

afterEach(() => {
  unregisterExternalMediaGenre('test.ext-genre');
  unregisterExternalStreamSegment('test.ext-seg');
  unregisterExternalScreenChannel('test.ext-ch');
  unregisterExternalMovieReel('test.ext-reel');
  setEditionAddonEnabled(ADDON_ID, false);
  unregisterEditionAddon(ADDON_ID);
});

describe('Slice 1 — Base Creator Studio, livestreaming, MovieReels, and neutral media hooks', () => {
  it('runs a full deterministic livestream cycle with exact Game.replay parity and zero rng mutation', () => {
    const g = boot();
    const pid = g.player.id;
    expect(inferMediaEra(g)).toBe('modern');
    g.addStats(pid, { money: 400 });
    setMediaProfile(g, pid, { stageName: 'JayLive', discreetPersona: true });
    expect(upgradeMediaGear(g, pid, 'indie').ok).toBe(true);

    const rngBefore = structuredClone(g.rng.state);
    const st = startLivestream(g, pid, { title: 'Cozy Evening Stream', genreId: 'cooking' });
    expect(st.ok).toBe(true);
    expect(activeLivestreamOf(g, pid)?.viewers).toBeGreaterThan(0);

    const seg = runStreamSegment(g, pid, { kind: 'cook', label: 'Cook Along' });
    expect(seg.ok).toBe(true);
    expect(seg.tipsDelta).toBeGreaterThan(0);

    const end = endLivestream(g, pid);
    expect(end.ok).toBe(true);
    expect(end.summary!.payout).toBeGreaterThan(0);
    expect(mediaProfileOf(g, pid).subscribers).toBeGreaterThan(0);
    expect(g.rng.state).toEqual(rngBefore);

    const replayed = Game.replay(content, g.log);
    expect(replayed.world).toEqual(g.world);
  });

  it('produces and releases a playable MovieReel with ongoing royalties', () => {
    const g = boot();
    const pid = g.player.id;
    const proj = startFilmProject(g, pid, { title: 'Harbor Lights', genreId: 'cinema-talk', tier: 'amateur-indie' });
    expect(proj.ok).toBe(true);
    expect(filmProjectsOf(g, pid)).toHaveLength(1);

    const s1 = shootFilmScene(g, pid, proj.project!.id, { heading: 'Pier Arrival', caption: 'Fog clears across the docks.', cameraAngle: 'wide' });
    expect(s1.ok).toBe(true);

    const rel = releaseFilmProject(g, pid, proj.project!.id);
    expect(rel.ok).toBe(true);
    expect(rel.movie!.beats).toHaveLength(1);
    expect(releasedMoviesOf(g)).toHaveLength(1);

    g.advance(2 * 1440);
    const roy = collectMediaRoyalties(g, pid);
    expect(roy.ok).toBe(true);
    expect(roy.earned).toBeGreaterThan(0);
  });

  it('gates adultOnly external media hooks behind enabled 18+ addon and adult age', () => {
    const g = boot();
    registerExternalMediaGenre({
      id: 'test.ext-genre',
      label: 'After Hours',
      baseViewers: 40,
      baseTip: 20,
      moodHex: '#111',
      accentHex: '#f0f',
      adultOnly: true,
    });
    registerExternalStreamSegment({ id: 'test.ext-seg', label: 'VIP Request', kind: 'vip', adultOnly: true });
    registerExternalScreenChannel({
      id: 'test.ext-ch',
      label: 'Late Channel',
      category: '18+',
      accentHex: '#f0f',
      tagline: 'Adult only',
      adultOnly: true,
    });
    registerExternalMovieReel({
      id: 'test.ext-reel',
      title: 'Featured Adult Reel',
      genreId: 'test.ext-genre',
      era: 'modern',
      tier: 'studio-pro',
      creatorId: 'ext',
      creatorName: 'Studio',
      castIds: [],
      rating: 90,
      boxOffice: 1000,
      royaltiesPerDay: 0,
      releasedDay: 1,
      adultOnly: true,
      beats: [],
    });

    expect(externalMediaGenresOf(25).some((x) => x.id === 'test.ext-genre')).toBe(false);
    expect(externalStreamSegmentsOf(25)).toHaveLength(0);
    expect(externalScreenChannelsOf(25)).toHaveLength(0);
    expect(allWatchableMoviesOf(g, { includeAdult: true, actorAge: 25 })).toHaveLength(0);

    registerEditionAddon({ id: ADDON_ID, label: 'Test 18+', description: 'Test', ageGate: 18 });
    setEditionAddonEnabled(ADDON_ID, true);

    expect(externalMediaGenresOf(17).some((x) => x.id === 'test.ext-genre')).toBe(false);
    expect(externalMediaGenresOf(25).some((x) => x.id === 'test.ext-genre')).toBe(true);
    expect(externalStreamSegmentsOf(25)).toHaveLength(1);
    expect(externalScreenChannelsOf(25)).toHaveLength(1);
    expect(allWatchableMoviesOf(g, { includeAdult: true, actorAge: 25 })).toHaveLength(1);
    expect(startLivestream(g, g.player.id, { genreId: 'test.ext-genre', adultOnly: true }).ok).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { Game, loadMods, type LoreEntry } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  compileUniversePack,
  DEFAULT_MODS,
  discoveredLandmarksOf,
  districtKitOf,
  ensureLaunchSystem,
  generateStarSystem,
  groundsOf,
  modsForSetting,
  packToMod,
  settingsIn,
  sitesOf,
  surfaceLandmarksForGround,
  UNIVERSE_TEMPLATES,
  worldKitOf,
  worldMapChunkDb,
} from '../src';

const player = { name: 'Lyra Vance', pronouns: 'she' as const, age: 28 };

const makeGame = (setting: string, scenario: string, seed = 42) => {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const game = Game.create(content, scenario, { seed, player });
  return { content, game };
};

describe('per-ground planet & realm visual kits', () => {
  it('resolves distinct districtKitOf and worldKitOf across mixed-ground worlds', () => {
    const oak = makeGame('oakridge', 'oakridge.ranch').game;
    expect(ensureLaunchSystem(oak)).toBe(true);
    expect(districtKitOf(oak.world, 'maple')).toBeNull();
    expect(districtKitOf(oak.world, 'leo-dock')?.id).toBe('station');
    expect(districtKitOf(oak.world, 'luna-tranquility')?.id).toBe('lunar');
    expect(districtKitOf(oak.world, 'ares-jezero')?.id).toBe('martian');
    expect(worldKitOf(oak.world)).toBeNull();
    oak.emit('move', { who: oak.player.id, to: 'luna.landing' });
    expect(worldKitOf(oak.world)?.id).toBe('lunar');
    oak.emit('move', { who: oak.player.id, to: 'ares.landing' });
    expect(worldKitOf(oak.world)?.id).toBe('martian');

    const hs = makeGame('highspire', 'highspire.tower').game;
    expect(districtKitOf(hs.world, 'spireward')?.id).toBe('medieval');
    expect(districtKitOf(hs.world, 'aurelia-sanctum')?.id).toBe('lunar');
    expect(groundsOf(hs.world).aurelia?.land?.builds).toBe('spires');
    expect(groundsOf(hs.world).aurelia?.land?.grows).toBe('crystals');

    const gf = makeGame('glimmerfell', 'glimmerfell.cottage').game;
    expect(districtKitOf(gf.world, 'starhollow')?.id).toBe('medieval');
    expect(districtKitOf(gf.world, 'feyspire-glade')?.id).toBe('fey');
    expect(worldKitOf(gf.world)?.id).toBe('medieval');
    gf.emit('move', { who: gf.player.id, to: 'feyspire.landing' });
    expect(worldKitOf(gf.world)?.id).toBe('fey');
  });

  it('assigns matching kits & land traits inside generateStarSystem templates', () => {
    for (const id of ['earth-1969', 'aetherium', 'solaria-2140', 'starfarer-sector']) {
      const bp = UNIVERSE_TEMPLATES.find((t) => t.id === id)!;
      const sys = generateStarSystem(bp);
      for (const body of sys.bodies) {
        if (body.kind === 'station') expect(body.ground.kit).toBe('station');
        else if (body.kind === 'lunar') {
          expect(body.ground.kit).toBe('lunar');
          expect(body.ground.land?.craters).toBe(true);
          expect(body.ground.land?.grows).toBe('none');
        } else if (body.kind === 'arid') {
          expect(body.ground.kit).toBe('martian');
          expect(body.ground.land?.builds).toBe('domes');
        } else if (body.kind === 'arcane-sphere') {
          expect(body.ground.kit).toBe('fey');
          expect(body.ground.land?.builds).toBe('spires');
        }
      }
    }
  });

  it('keeps outer frontier chunks barren on lunar/martian grounds without Earth trees or signposts', () => {
    const oak = makeGame('oakridge', 'oakridge.ranch').game;
    ensureLaunchSystem(oak);
    const layout = worldMapChunkDb.layout(oak.world);
    const lunaTile = layout.cities.get('luna-tranquility')!;
    const aresTile = layout.cities.get('ares-jezero')!;

    for (const [label, tile] of [
      ['luna', lunaTile],
      ['ares', aresTile],
    ] as const) {
      const outer = worldMapChunkDb.getChunk(oak.world, tile.cx + 1, tile.cy);
      expect(outer.kit, label).toBe(label === 'luna' ? 'lunar' : 'martian');
      expect(
        outer.landmarks.some((l) => ['grove', 'forest', 'lake', 'field', 'signpost'].includes(l.kind)),
        label,
      ).toBe(false);
    }
  });
});

describe('explorable surface landmarks & projected history ruins', () => {
  it('places landmarks deterministically on Luna, discovers via event, awards lore & replays identically', () => {
    const { content, game } = makeGame('oakridge', 'oakridge.ranch', 99);
    ensureLaunchSystem(game);
    game.emit('move', { who: game.player.id, to: 'luna.landing' });

    const landmarks = surfaceLandmarksForGround(game.world, 'luna');
    expect(landmarks.length).toBeGreaterThanOrEqual(3);
    for (const lm of landmarks) {
      expect(Math.abs(lm.y - 256)).toBeGreaterThan(40);
    }

    const layout = worldMapChunkDb.layout(game.world);
    const lunaCoord = layout.cities.get('luna-tranquility')!;
    const lunaChunk = worldMapChunkDb.getChunk(game.world, lunaCoord.cx, lunaCoord.cy);
    expect(lunaChunk.landmarks.filter((l) => !!l.landmarkId).length).toBe(landmarks.length);

    // sitesOf ordering remains power -> water -> gas without built: entries.
    const sites = sitesOf(game.world);
    let phase = 0;
    for (const s of sites) {
      expect(s.id.startsWith('built:')).toBe(false);
      const p = s.station ? 0 : s.water ? 1 : s.gas ? 2 : 0;
      expect(p).toBeGreaterThanOrEqual(phase);
      phase = p;
    }

    const first = landmarks[0]!;
    const moneyBefore = game.stat(game.player.id, 'money');
    expect(game.perform(`core-life.explore-landmark||${first.id}`).ok).toBe(true);
    expect(discoveredLandmarksOf(game.world)[first.id]).toBeDefined();
    expect(game.player.inventory[first.sampleItem] ?? 0).toBe(1);
    expect(game.stat(game.player.id, 'money')).toBe(moneyBefore + first.reward);

    const lore = (game.world.flags.lore as unknown as LoreEntry[] | undefined) ?? [];
    expect(lore.some((l) => l.id === `landmark:${first.id}`)).toBe(true);

    // Duplicate exploration is cleanly blocked.
    expect(game.perform(`core-life.explore-landmark||${first.id}`).ok).toBe(false);

    const replayed = Game.replay(content, game.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world).toEqual(game.world);
  });

  it('projects History Simulator ruins onto matching ground tiles in compiled Universe Builder packs', () => {
    const bp = UNIVERSE_TEMPLATES.find((t) => t.id === 'aetherium')!;
    const compiled = compileUniversePack({ ...bp, dropInYear: bp.calendarStartYear + bp.historySpanYears });
    expect(compiled.snapshot.ruins.length).toBeGreaterThanOrEqual(1);

    const built = packToMod(
      compiled.packJson,
      settingsIn(BUNDLED_MODS).map((m) => m.id),
    );
    expect(built.ok, built.ok ? '' : built.errors.join(' | ')).toBe(true);
    if (!built.ok) return;

    const all = [...BUNDLED_MODS, built.mod];
    const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
    const scenario = content.scenarios.all().find((s) => s.id.startsWith(compiled.packId))!.id;
    const game = Game.create(content, scenario, { seed: bp.seed, player });

    const ruin = compiled.snapshot.ruins[0]!;
    const projected = surfaceLandmarksForGround(game.world, ruin.bodyId);
    expect(projected.some((lm) => lm.kind === 'history-ruin' && lm.name === ruin.name)).toBe(true);
  });
});

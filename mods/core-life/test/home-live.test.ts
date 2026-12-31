import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUILTIN_LIVING_ACTS } from '../src/living';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  HOME_LIVE_FLAG,
  LIVE_INTERACTIONS_FLAG,
  cancelHomeLive,
  closetGarmentsOf,
  homeEraLabelsOf,
  homeLiveOf,
  homeSpeciesFitOf,
  liveInteractionOf,
  roomClutterOf,
  setBedAlarm,
  setBedMode,
  setCouchProp,
  setGroomingActivity,
  setHomeRestPose,
  setLieStyle,
  setLiveInteractionPov,
  setSeatLegStyle,
  startBedLive,
  startCouchLive,
  startGroomingLive,
  startLaundryLive,
  startTidyLive,
  startWardrobeLive,
  stepBedLive,
  stepCouchLive,
  stepGroomingLive,
  stepLaundryLive,
  stepTidyLive,
  toggleWardrobeDoors,
  wearClosetItem,
} from '@lifesim/bundled';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function makeGame(seed = 404) {
  return Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Sam', pronouns: 'they', age: 26 },
  });
}

describe('Slice 10 — live home living, grooming, wardrobe, laundry & chores', () => {
  it('runs bed/alarm, grooming (mirror/shower/bath/toilet), wardrobe, laundry, tidy, and couch end-to-end with sparse pruning and zero RNG drift', () => {
    const g = makeGame();
    const playerId = g.player.id;

    // 1. Bed + mode + alarm
    g.addStats(playerId, { 'need.energy': -60 });
    const eBefore = g.stat(playerId, 'need.energy');
    const rngBedStart = [...g.rng.state];
    startBedLive(g, playerId, { mode: 'nap', alarmHour: 6 });
    setBedAlarm(g, playerId, 8);
    expect(homeLiveOf(g.world, playerId)?.alarmHour).toBe(8);
    setBedMode(g, playerId, 'sleep');
    expect(liveInteractionOf(g.world, playerId)?.steps.length).toBe(3);
    expect(stepBedLive(g, playerId).done).toBe(false);
    expect(stepBedLive(g, playerId).done).toBe(false);
    expect(g.rng.state).toEqual(rngBedStart);
    const wake = stepBedLive(g, playerId);
    expect(wake.done).toBe(true);
    expect(g.stat(playerId, 'need.energy')).toBeGreaterThan(eBefore);
    expect(g.world.flags[HOME_LIVE_FLAG]).toBeUndefined();
    expect(g.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();

    // 2. Grooming: mirror -> shower -> bath -> toilet, preserving FPV flag across activity switch
    g.addStats(playerId, { 'need.hygiene': -50 });
    const hBefore = g.stat(playerId, 'need.hygiene');
    const rngGroomStart = [...g.rng.state];
    startGroomingLive(g, playerId, { activity: 'mirror' });
    setLiveInteractionPov(g, true, playerId);
    setGroomingActivity(g, playerId, 'bath');
    expect(liveInteractionOf(g.world, playerId)?.firstPerson).toBe(true);
    expect(stepGroomingLive(g, playerId).done).toBe(false);
    expect(g.rng.state).toEqual(rngGroomStart);
    expect(stepGroomingLive(g, playerId).done).toBe(true);
    expect(g.stat(playerId, 'need.hygiene')).toBeGreaterThan(hBefore);
    expect(g.world.flags[HOME_LIVE_FLAG]).toBeUndefined();

    // 3. Wardrobe open/close doors & outfit/garment equipping
    const rngWardrobeStart = [...g.rng.state];
    startWardrobeLive(g, playerId);
    const closet = closetGarmentsOf(g, playerId);
    expect(closet.length).toBeGreaterThanOrEqual(1);
    expect(homeLiveOf(g.world, playerId)?.doorOpen).toBe(true);
    toggleWardrobeDoors(g, playerId);
    expect(homeLiveOf(g.world, playerId)?.doorOpen).toBe(false);
    const pick = closet[0]!;
    wearClosetItem(g, playerId, pick.id, pick.slot);
    expect(homeLiveOf(g.world, playerId)?.heldGarmentId).toBe(pick.id);
    expect(homeLiveOf(g.world, playerId)?.doorOpen).toBe(true);
    cancelHomeLive(g, playerId);
    expect(g.world.flags[HOME_LIVE_FLAG]).toBeUndefined();
    expect(g.rng.state).toEqual(rngWardrobeStart);

    // 4. Laundry hamper -> wash -> fold
    const rngLaundryStart = [...g.rng.state];
    startLaundryLive(g, playerId);
    expect(homeLiveOf(g.world, playerId)?.laundryStage).toBe('hamper');
    expect(stepLaundryLive(g, playerId).state?.laundryStage).toBe('wash');
    expect(stepLaundryLive(g, playerId).state?.laundryStage).toBe('fold');
    expect(g.rng.state).toEqual(rngLaundryStart);
    expect(stepLaundryLive(g, playerId).done).toBe(true);
    expect(g.world.flags[HOME_LIVE_FLAG]).toBeUndefined();

    // 5. Tidy room clutter 35 -> 15 -> 0
    const rngTidyStart = [...g.rng.state];
    const loc = g.player.location;
    expect(roomClutterOf(g.world, loc, 'living')).toBe(35);
    startTidyLive(g, playerId, { roomId: 'living' });
    expect(stepTidyLive(g, playerId).done).toBe(false);
    expect(roomClutterOf(g.world, loc, 'living')).toBe(15);
    expect(g.rng.state).toEqual(rngTidyStart);
    expect(stepTidyLive(g, playerId).done).toBe(true);
    expect(roomClutterOf(g.world, loc, 'living')).toBe(0);
    expect(g.world.flags[HOME_LIVE_FLAG]).toBeUndefined();

    // 6. Couch prop switching & companion social bonus
    const rngCouchStart = [...g.rng.state];
    const funBefore = g.stat(playerId, 'need.fun');
    startCouchLive(g, playerId, { prop: 'tv', companionIds: ['npc-guest'] });
    setLiveInteractionPov(g, true, playerId);
    setCouchProp(g, playerId, 'mug');
    expect(liveInteractionOf(g.world, playerId)?.firstPerson).toBe(true);
    expect(homeLiveOf(g.world, playerId)?.couchProp).toBe('mug');
    expect(g.rng.state).toEqual(rngCouchStart);
    expect(stepCouchLive(g, playerId).done).toBe(true);
    expect(g.stat(playerId, 'need.fun')).toBeGreaterThanOrEqual(funBefore);

    // 7. Seated-lean pose & sparse seat leg style (zero RNG mutation)
    const rngSeatStart = [...g.rng.state];
    startCouchLive(g, playerId, { seatKind: 'sofa' });
    expect(setHomeRestPose(g, playerId, 'seated-lean')?.restPose).toBe('seated-lean');
    expect(setSeatLegStyle(g, playerId, 'crossed')?.seatLegs).toBe('crossed');
    expect(homeLiveOf(g.world, playerId)?.seatLegs).toBe('crossed');
    expect(setSeatLegStyle(g, playerId, 'tucked')?.seatLegs).toBe('tucked');
    expect(setSeatLegStyle(g, playerId, 'relaxed')?.seatLegs).toBeUndefined();
    expect(setLieStyle(g, playerId, 'supine-sprawl')?.lieStyle).toBe('supine-sprawl');
    expect(homeLiveOf(g.world, playerId)?.lieStyle).toBe('supine-sprawl');
    expect(setLieStyle(g, playerId, 'curled-side')?.lieStyle).toBeUndefined();
    expect(setHomeRestPose(g, playerId, 'kneel-back')?.restPose).toBe('kneel-back');
    expect(setHomeRestPose(g, playerId, 'cross-legged')?.restPose).toBe('cross-legged');
    expect(g.rng.state).toEqual(rngSeatStart);
    expect(stepCouchLive(g, playerId).done).toBe(true);

    // Replay & compaction parity
    const replayed = Game.replay(content, g.log);
    expect(replayed.world).toEqual(g.world);
    g.compact();
    const compacted = Game.load(content, g.save()).game;
    expect(compacted.world).toEqual(g.world);
  });

  it('adapts home era labels across modern, medieval, industrial, and sci-fi packs', () => {
    const g = makeGame();
    expect(homeEraLabelsOf(g.world).wardrobe).toBe('Wardrobe & Closet');
    g.world.flags.worldKit = 'medieval';
    expect(homeEraLabelsOf(g.world).wardrobe).toBe('Clothes Chest & Press');
    g.world.flags.worldKit = 'steampunk';
    expect(homeEraLabelsOf(g.world).bath).toBe('Clawfoot Tub');
    g.world.flags.worldKit = 'station';
    expect(homeEraLabelsOf(g.world).shower).toBe('Sonic Shower');
  });

  it('resolves ergonomic species fit notes and exposes NPC home living acts', () => {
    const g = makeGame();
    const fit = homeSpeciesFitOf(g, g.player.id, 'bed');
    expect(fit.scaleFactor).toBeGreaterThan(0);
    expect(fit.note.length).toBeGreaterThan(4);

    g.world.characters[g.player.id]!.flags.visualLook = { speciesModel: 'centaur' };
    expect(homeSpeciesFitOf(g, g.player.id, 'bed').tradition).toBe('quadruped');

    const ids = new Set(BUILTIN_LIVING_ACTS.map((a) => a.id));
    for (const id of ['wardrobe', 'tidy', 'shower', 'laundry', 'groom', 'relax']) {
      expect(ids.has(id)).toBe(true);
    }
  });

  it('loads legacy saves lacking homeLive or roomClutter flags cleanly', () => {
    const g = makeGame();
    const save = g.save();
    const legacy = JSON.parse(JSON.stringify(save));
    delete legacy.world.flags[HOME_LIVE_FLAG];
    delete legacy.world.flags.roomClutter;
    const restored = Game.load(content, legacy).game;
    expect(homeLiveOf(restored.world, restored.player.id)).toBeNull();
    expect(roomClutterOf(restored.world, restored.player.location, 'living')).toBe(35);
  });
});

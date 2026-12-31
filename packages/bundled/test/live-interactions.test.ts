import { describe, expect, it } from 'vitest';
import { ADULT_AGE, Game, loadMods, type SaveFile } from '@lifesim/engine';
import {
  activeLiveInteractionsOf,
  adjustHomeRestPosition,
  advanceLiveInteraction,
  BED_REST_POSES,
  BUNDLED_MODS,
  cancelHomeLive,
  cancelLiveInteraction,
  clothingComfortOf,
  COUCH_REST_POSES,
  DEFAULT_MODS,
  homeLiveOf,
  interactionModeOf,
  LIVE_INTERACTIONS_FLAG,
  liveInteractionOf,
  modsForSetting,
  operateDeckMachine,
  passTimeResting,
  paveTerrainAt,
  registerUnderwearStyle,
  setBedAttire,
  setCouchProp,
  setHomeRestPose,
  setInteractionMode,
  settingScenarios,
  SHOWER_REST_POSES,
  startBedLive,
  startCouchLive,
  startGroomingLive,
  startLiveInteraction,
  terrainDeltaAt,
  tickPassiveHomeRest,
  toggleBedBlanket,
  underwearStylesFor,
  worldToTerrainCell,
} from '../src/index';

function bootSetting(settingId: string, seed = 42) {
  const mods = modsForSetting(BUNDLED_MODS, settingId, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = settingScenarios(content, settingId)[0]!;
  const game = Game.create(content, sc.id, {
    seed,
    player: { name: 'Wren', pronouns: 'she', age: ADULT_AGE },
  });
  return { content, game };
}

describe('Live interactions state machine & Phase 1 polish', () => {
  it('defaults to live mode and switches cleanly between live, classic, and quick', () => {
    const { game } = bootSetting('city');
    expect(interactionModeOf(game)).toBe('live');
    expect(setInteractionMode(game, 'classic')).toBeNull();
    expect(interactionModeOf(game)).toBe('classic');
    expect(setInteractionMode(game, 'quick')).toBeNull();
    expect(interactionModeOf(game)).toBe('quick');
    expect(setInteractionMode(game, 'live')).toBeNull();
    expect(interactionModeOf(game)).toBe('live');
  });

  it('starts, advances step-by-step, completes, and prunes live interaction flags with zero rng drift', () => {
    const { content, game } = bootSetting('city');
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
    const rngBefore = JSON.stringify(game.rng);

    const started = startLiveInteraction(game, {
      actorId: game.player.id,
      stationKind: 'kitchen-stove',
      stationId: 'stove:1',
      label: 'Stove',
      x: 3,
      y: 0,
      z: 2,
    });
    expect(started.focusCamera).toBe(true);
    expect(started.steps.length).toBeGreaterThanOrEqual(2);
    expect(liveInteractionOf(game.world, game.player.id)?.stepIndex).toBe(0);
    expect(activeLiveInteractionsOf(game.world).length).toBe(1);

    const mid = advanceLiveInteraction(game, game.player.id);
    expect(mid.done).toBe(false);
    expect(mid.session?.stepIndex).toBe(1);
    expect(JSON.stringify(game.rng)).toBe(rngBefore);

    // Replay & compaction parity mid-session
    expect(Game.replay(content, game.log).world.flags[LIVE_INTERACTIONS_FLAG]).toEqual(game.world.flags[LIVE_INTERACTIONS_FLAG]);
    game.compact({ keepMinutes: 0, minFold: 1 });
    const loaded = Game.load(content, game.save()).game;
    expect(liveInteractionOf(loaded.world, loaded.player.id)?.stepIndex).toBe(1);

    const done = advanceLiveInteraction(game, game.player.id, { finishAll: true });
    expect(done.done).toBe(true);
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
  });

  it('cancels active sessions cleanly and supports legacy saves without liveInteractions', () => {
    const { content, game } = bootSetting('aldermere');
    startLiveInteraction(game, {
      stationKind: 'kitchen-fridge',
      stationId: 'larder:1',
      label: 'Larder',
    });
    expect(liveInteractionOf(game.world, game.player.id)).toBeTruthy();
    cancelLiveInteraction(game, game.player.id);
    expect(game.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();

    const save: SaveFile = game.save();
    const restored = Game.load(content, save).game;
    expect(liveInteractionOf(restored.world, restored.player.id)).toBeNull();
  });

  it('supports distinct concrete slab paving via paveTerrainAt and Concrete Lorry', () => {
    const { game } = bootSetting('city');
    paveTerrainAt(game, 12, 14, { material: 'concrete' });
    const c1 = worldToTerrainCell(12, 14);
    expect(terrainDeltaAt(game.world, c1.cx, c1.cy, c1.gx, c1.gz, 0)?.material).toBe('concrete');

    const res = operateDeckMachine(game, { specId: 'deck.concrete-lorry', actorId: game.player.id, x: 18, z: 14 });
    expect(res.ok).toBe(true);
    const c2 = worldToTerrainCell(18, 14);
    expect(terrainDeltaAt(game.world, c2.cx, c2.cy, c2.gx, c2.gz, 0)?.material).toBe('concrete');
  });

  it('Slice 12e: normalizes sitting & resting with live RestPoseId switching, optional couch prop & zero RNG drift', () => {
    const { content, game } = bootSetting('city', 612);
    const pid = game.player.id;
    const rngBefore = JSON.stringify(game.rng);

    expect(BED_REST_POSES.length).toBeGreaterThanOrEqual(4);
    expect(COUCH_REST_POSES.length).toBeGreaterThanOrEqual(4);

    // Couch starts with calm upright sitting & NO forced prop
    const couch = startCouchLive(game, pid);
    expect(couch.restPose).toBe('seated');
    expect(couch.couchProp).toBe('none');
    expect(setHomeRestPose(game, pid, 'lounging')?.restPose).toBe('lounging');
    expect(setHomeRestPose(game, pid, 'lying-reclined')?.restPose).toBe('lying-reclined');
    expect(setHomeRestPose(game, pid, 'seated')?.restPose).toBe('seated');
    expect(setCouchProp(game, pid, 'book')?.couchProp).toBe('book');
    expect(passTimeResting(game, pid, 'unwind-15m').ok).toBe(true);
    // Actor stays comfortably seated after resting — never kicked out by a minigame!
    expect(homeLiveOf(game.world, pid)?.domain).toBe('couch');
    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);

    // Bed starts reclined/sleeping, switches pose live, and naps without ending rest
    const bed = startBedLive(game, pid, { mode: 'nap' });
    expect(bed.restPose).toBe('lying-reclined');
    expect(setHomeRestPose(game, pid, 'sleeping')?.restPose).toBe('sleeping');
    expect(passTimeResting(game, pid, 'nap-1h').ok).toBe(true);
    expect(homeLiveOf(game.world, pid)?.restPose).toBe('seated');

    // Zero RNG drift & exact replay parity
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    const replayed = Game.replay(content, game.log);
    expect(homeLiveOf(replayed.world, pid)?.restPose).toBe('seated');

    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12f: supports direct chair/sofa/bed/shower poses, slot/nudge/yaw adjust, passive regen & quick-wash', () => {
    const { content, game } = bootSetting('city', 712);
    const pid = game.player.id;
    const rngBefore = JSON.stringify(game.rng);

    expect(SHOWER_REST_POSES.length).toBeGreaterThanOrEqual(4);

    // Multi-seat sofa fine adjust & passive regen
    startCouchLive(game, pid, { x: 2.0, z: -1.5, seatKind: 'sofa' });
    const adj = adjustHomeRestPosition(game, pid, { seatSlot: 2, nudgeDx: 0.25, nudgeDz: -0.9, yawDeltaDeg: 405 });
    expect(adj?.seatSlot).toBe(2);
    expect(adj?.nudgeX).toBe(0.25);
    expect(adj?.nudgeZ).toBe(-0.45);
    expect(adj?.yawOffsetDeg).toBe(45);
    expect(tickPassiveHomeRest(game, pid, 2.5)).toBe(true);
    expect(adjustHomeRestPosition(game, pid, { reset: true })?.yawOffsetDeg).toBe(0);
    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);

    // Shower live poses, passive regen & quick wash (stays inside stall!)
    const shower = startGroomingLive(game, pid, { activity: 'shower', seatKind: 'shower', x: 1.0, z: -1.0 });
    expect(shower.restPose).toBe('idle');
    expect(setHomeRestPose(game, pid, 'stretching')?.restPose).toBe('stretching');
    expect(tickPassiveHomeRest(game, pid, 2.5)).toBe(true);
    expect(passTimeResting(game, pid, 'quick-wash').ok).toBe(true);
    expect(homeLiveOf(game.world, pid)?.groomingActivity).toBe('shower');

    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    const replayed = Game.replay(content, game.log);
    expect(homeLiveOf(replayed.world, pid)?.restPose).toBe('stretching');

    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('Slice 12g: defaults bed to recline, supports blanket toggle, pajamas/underwear comfort bonuses & extension underwear hook', () => {
    const { content, game } = bootSetting('city', 812);
    const pid = game.player.id;
    const rngBefore = JSON.stringify(game.rng);

    const bed = startBedLive(game, pid);
    expect(bed.restPose).toBe('lying-reclined');
    expect(bed.blanketOn).toBe(false);
    expect(bed.bedAttire).toBe('outfit');

    expect(toggleBedBlanket(game, pid)?.blanketOn).toBe(true);
    expect(setBedAttire(game, pid, 'pajamas')?.bedComfortMul).toBeCloseTo(1.18, 2);
    const pjNap = passTimeResting(game, pid, 'nap-1h');
    expect(pjNap.ok).toBe(true);
    expect(pjNap.message).toMatch(/pajamas/i);

    expect(setBedAttire(game, pid, 'underwear')?.bedComfortMul).toBeCloseTo(1.12, 2);
    expect(JSON.stringify(game.rng)).toBe(rngBefore);
    const replayed = Game.replay(content, game.log);
    expect(homeLiveOf(replayed.world, pid)?.blanketOn).toBe(true);
    expect(homeLiveOf(replayed.world, pid)?.bedAttire).toBe('underwear');

    // Comfort profiles & extension underwear registry hook
    expect(clothingComfortOf({ bedAttire: 'pajamas' }).bonusPct).toBe(18);
    expect(clothingComfortOf({ bedAttire: 'underwear' }).bonusPct).toBe(12);
    expect(clothingComfortOf({ topStyle: 'parka', bottomStyle: 'jeans', shoeLayer: 'worn' }).bonusPct).toBe(-8);

    const unreg = registerUnderwearStyle({
      id: 'ext-satin-set',
      slot: 'bottom',
      label: 'Satin Extension Bottom',
      fabric: 'silk',
      breathability01: 0.92,
      adultOnly: true,
    });
    expect(underwearStylesFor('bottom').some((s) => s.id === 'ext-satin-set')).toBe(false);
    expect(underwearStylesFor('bottom', { includeAdult: true }).some((s) => s.id === 'ext-satin-set')).toBe(true);
    unreg();
    expect(underwearStylesFor('bottom', { includeAdult: true }).some((s) => s.id === 'ext-satin-set')).toBe(false);

    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);
  });
});

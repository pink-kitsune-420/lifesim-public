import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  LIVE_INTERACTIONS_FLAG,
  WORK_LIVE_FLAG,
  cancelWorkLive,
  liveInteractionOf,
  selectWorkstationDef,
  setCafeMode,
  setDeskMode,
  setLiveInteractionPov,
  setWorkPlayMode,
  setWorkoutMode,
  stageWorkstationStock,
  startCafeBarLive,
  startDeskLive,
  startWorkstationLive,
  startWorkoutLive,
  stationProcessesFor,
  stepCafeBarLive,
  stepDeskLive,
  stepWorkstationLive,
  stepWorkoutLive,
  workEraLabelsOf,
  workLiveOf,
  workRoleForDomain,
  worldVerbsFor,
} from '@lifesim/bundled';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function makeGame(seed = 505) {
  return Game.create(content, 'city.new-in-town', {
    seed,
    player: { name: 'Taylor', pronouns: 'they', age: 27 },
  });
}

describe('Slice 11 — live workstations, cafe/shop counter, desk & gym stations', () => {
  it('runs workstation (hands-on/queued/managed), cafe-bar, desk, and workout end-to-end with sparse pruning & zero RNG drift', () => {
    const g = makeGame();
    const pid = g.player.id;

    // 1. Modular Workstation: hands-on
    const rngWs = [...g.rng.state];
    startWorkstationLive(g, pid, { workstationDefId: 'ws.smelter' });
    expect(stationProcessesFor(g, 'ws.smelter').length).toBeGreaterThan(0);
    selectWorkstationDef(g, pid, 'ws.anvil');
    setWorkPlayMode(g, pid, 'hands-on');
    expect(stageWorkstationStock(g, pid).state?.stockStaged).toBe(true);
    expect(workLiveOf(g.world, pid)?.step).toBe(1);
    expect(stepWorkstationLive(g, pid).done).toBe(false);
    expect(g.rng.state).toEqual(rngWs);
    expect(stepWorkstationLive(g, pid).done).toBe(true);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();
    expect(g.world.flags[LIVE_INTERACTIONS_FLAG]).toBeUndefined();

    // 1b. Queued mode through factory graph
    startWorkstationLive(g, pid, { workstationDefId: 'ws.kiln', playMode: 'queued' });
    const qRes = stepWorkstationLive(g, pid);
    expect(qRes.done).toBe(true);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // 1c. Managed mode through job-roles shift runner
    startWorkstationLive(g, pid, { workstationDefId: 'ws.assembly-bench', playMode: 'managed' });
    const mRes = stepWorkstationLive(g, pid);
    expect(mRes.done).toBe(true);
    expect(mRes.earned ?? 0).toBeGreaterThan(0);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // 2. Cafe / Barista & Shop Clerk counter
    const rngCafe = [...g.rng.state];
    startCafeBarLive(g, pid, { mode: 'barista' });
    setLiveInteractionPov(g, true, pid);
    setCafeMode(g, pid, 'shop-clerk');
    expect(liveInteractionOf(g.world, pid)?.firstPerson).toBe(true);
    expect(stepCafeBarLive(g, pid).done).toBe(false);
    expect(stepCafeBarLive(g, pid).done).toBe(false);
    expect(g.rng.state).toEqual(rngCafe);
    const cafeEnd = stepCafeBarLive(g, pid);
    expect(cafeEnd.done).toBe(true);
    expect(cafeEnd.earned).toBeGreaterThan(0);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // 3. Desk Computer / Study / Ledger
    const rngDesk = [...g.rng.state];
    startDeskLive(g, pid, { mode: 'computer' });
    setDeskMode(g, pid, 'study');
    expect(stepDeskLive(g, pid).done).toBe(false);
    expect(g.rng.state).toEqual(rngDesk);
    expect(stepDeskLive(g, pid).done).toBe(true);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // 4. Gym / Yoga / Sparring
    const rngGym = [...g.rng.state];
    startWorkoutLive(g, pid, { mode: 'weights' });
    setWorkoutMode(g, pid, 'yoga');
    expect(stepWorkoutLive(g, pid).state?.repsDone).toBe(5);
    expect(g.rng.state).toEqual(rngGym);
    expect(stepWorkoutLive(g, pid).done).toBe(true);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // Cancel check
    startWorkoutLive(g, pid, { mode: 'sparring' });
    cancelWorkLive(g, pid);
    expect(g.world.flags[WORK_LIVE_FLAG]).toBeUndefined();

    // Replay & compaction parity
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    g.compact();
    expect(Game.load(content, g.save()).game.world).toEqual(g.world);
  });

  it('registers WorldVerbs across hands-on/queued/managed and links job-roles cleanly', () => {
    const g = makeGame();
    const ids = new Set(worldVerbsFor(g, 'station', { mode: 'hands-on' }).map((v) => v.id));
    for (const id of ['station.craft-live', 'station.barista-serve', 'station.desk-work', 'station.train-live']) {
      expect(ids.has(id)).toBe(true);
    }
    const managedIds = new Set(worldVerbsFor(g, 'station', { mode: 'managed' }).map((v) => v.id));
    expect(managedIds.has('station.craft-live')).toBe(true);
    expect(workRoleForDomain(g, 'workstation')?.id).toBe('role.workshop-smith');
    expect(workRoleForDomain(g, 'cafe-bar')?.id).toBe('role.market-steward');
  });

  it('adapts era labels across modern, medieval, industrial, and sci-fi packs and loads legacy saves', () => {
    const g = makeGame();
    expect(workEraLabelsOf(g.world).workstation).toBe('Smelter & Workbench');
    g.world.flags.worldKit = 'medieval';
    expect(workEraLabelsOf(g.world).workstation).toBe('Forge & Anvil');
    g.world.flags.worldKit = 'steampunk';
    expect(workEraLabelsOf(g.world).cafe).toBe('Tea & Coffee Counter');
    g.world.flags.worldKit = 'station';
    expect(workEraLabelsOf(g.world).gym).toBe('Zero-G Conditioning Bay');

    const legacy = JSON.parse(JSON.stringify(g.save()));
    delete legacy.world.flags[WORK_LIVE_FLAG];
    const restored = Game.load(content, legacy).game;
    expect(workLiveOf(restored.world, restored.player.id)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  cancelWorkLive,
  passTimeResting,
  performSinkCare,
  selfCareOf,
  setSinkAttire,
  startBedLive,
  startCafeBarLive,
  startGroomingLive,
  stepCafeBarLive,
  storeCatalogForPlace,
  workLiveOf,
} from '@lifesim/bundled';
import { Game, dayOf, loadMods } from '@lifesim/engine';
import { WorldController, recordWorldPosition } from '../src/lib/world/world-controller';

function makeGame() {
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai'),
  );
  return Game.create(content, 'city.new-in-town', {
    seed: 101,
    player: { name: 'Riley', pronouns: 'they', age: 25 },
  });
}

describe('Slice 3 — outdoor nearby places & resident quick-talk loop', () => {
  it('discovers deduped outdoor district doors near Day-1 riverside.flat sorted by distance', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    const steppedOut = ctrl.stepOutside();
    expect(steppedOut).toBe(true);
    expect(ctrl.isOutside).toBe(true);

    const me = ctrl.getPlayer();
    const rawDoors = ctrl.getOpenWorld().doorsNear(me.x, me.z, 220);
    const seen = new Map<string, { placeId: string; label: string; distM: number }>();
    for (const d of rawDoors) {
      if (d.wild) continue;
      if (g.world.places[d.placeId]?.hidden) continue;
      const distM = Math.max(0, Math.round(Math.hypot(d.x - me.x, d.z - me.z)));
      const prev = seen.get(d.placeId);
      if (!prev || distM < prev.distM) {
        seen.set(d.placeId, { placeId: d.placeId, label: d.label, distM });
      }
    }
    const places = [...seen.values()].sort((a, b) => a.distM - b.distM);

    expect(places.length).toBeGreaterThanOrEqual(2);
    expect(places.every((p) => !p.placeId.includes('sewer'))).toBe(true);
    expect(places.some((p) => p.placeId === g.player.homeId)).toBe(true);
    expect(places.some((p) => p.placeId !== g.player.homeId)).toBe(true);
    for (let i = 1; i < places.length; i += 1) {
      expect(places[i]!.distM).toBeGreaterThanOrEqual(places[i - 1]!.distM);
    }
  });

  it('lists resident NPCs at oldtown.cafe and exposes an enabled talk.start option', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    expect(ctrl.stepOutside()).toBe(true);
    recordWorldPosition(g);
    const arrive = g.perform('core-life.arrive||oldtown.cafe');
    expect(arrive.ok).toBe(true);

    ctrl.syncFromGame(true, 1);

    const npcs = ctrl.getNpcsPresent().filter((n) => n.kind === 'npc' && !!g.world.characters[n.id]);
    expect(npcs.length).toBeGreaterThan(0);

    const options = g.options(g.player.id);
    const talkable = npcs.filter((n) => options.some((o) => o.enabled && o.actionId === 'talk.start' && o.target === n.id));
    expect(talkable.length).toBeGreaterThan(0);
  });

  it('places Mara and Jonas visibly behind Bean & Bloom counter and emits shop/order stations for venues', () => {
    const g = makeGame();
    const ctrl = new WorldController(g);
    expect(ctrl.stepOutside()).toBe(true);
    recordWorldPosition(g);
    expect(g.perform('core-life.arrive||oldtown.cafe').ok).toBe(true);
    ctrl.syncFromGame(true, 1);

    const open = ctrl.getOpenWorld();
    const cafeBldg = open.buildingOf('oldtown.cafe');
    const cafeInt = cafeBldg?.lod?.interiorBuilder?.();
    const counterProp = cafeInt?.workProps.find((p) => p.roomId === 'counter' && p.kind === 'cafe-counter');
    expect(counterProp).toBeDefined();

    const npcs = ctrl.getNpcsInRoom().filter((n) => n.id === 'mara' || n.id === 'jonas');
    expect(npcs.length).toBe(2);
    const [mara, jonas] = npcs;
    expect(Math.hypot(mara!.x - jonas!.x, mara!.z - jonas!.z)).toBeGreaterThanOrEqual(0.75);
    for (const npc of npcs) {
      expect(npc.y).toBeCloseTo(0.3, 1);
      expect(npc.z).toBeLessThan(counterProp!.z);
      expect(npc.doing).toMatch(/counter|books|working/i);
    }

    for (const placeId of ['oldtown.cafe', 'riverside.market', 'oldtown.pub']) {
      const bldg = open.buildingOf(placeId);
      const interior = bldg?.lod?.interiorBuilder?.();
      const shopStations = interior?.stations.filter((s) => s.kind === 'shop') ?? [];
      expect(shopStations.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('wakes cleanly on Day 2 07:00 after evening sleep-alarm and pays café shift wages to the ledger', () => {
    const g = makeGame();
    const pid = g.player.id;

    // 1. Live café barista shift -> ledger records +€18 and state clears
    const beforeBal = g.stat(pid, 'money');
    const started = startCafeBarLive(g, pid, { mode: 'barista' });
    expect(started.domain).toBe('cafe-bar');
    expect(workLiveOf(g.world, pid)).not.toBeNull();
    const res = stepCafeBarLive(g, pid, { finish: true });
    expect(res.done).toBe(true);
    expect(res.earned).toBe(18);
    expect(g.stat(pid, 'money')).toBeCloseTo(beforeBal + 18, 2);
    expect(workLiveOf(g.world, pid)).toBeNull();
    const ledger = g.world.flags.ledger as { lines?: { account: string; amount: number }[] } | undefined;
    expect((ledger?.lines ?? []).some((l) => l.account === 'money' && l.amount === 18)).toBe(true);

    // 2. cancelWorkLive exits cleanly mid-shift
    startCafeBarLive(g, pid, { mode: 'barista' });
    expect(workLiveOf(g.world, pid)).not.toBeNull();
    cancelWorkLive(g, pid);
    expect(workLiveOf(g.world, pid)).toBeNull();

    // 3. Evening sleep-alarm at 22:30 wakes on Day 2 07:00
    const curMod = g.world.time % 1440;
    const to2230 = (22 * 60 + 30 - curMod + 1440) % 1440;
    g.advance(to2230);
    expect(dayOf(g.world.time)).toBe(0);
    startBedLive(g, pid, { mode: 'sleep' });
    const slept = passTimeResting(g, pid, 'sleep-alarm');
    expect(slept.ok).toBe(true);
    expect(dayOf(g.world.time)).toBe(1);
    expect(g.world.time % 1440).toBe(7 * 60);
    expect(g.stat(pid, 'need.energy')).toBeGreaterThanOrEqual(70);
  });

  it('routes bathroom sink to grooming sink (never shower), supports oral/skincare/acne/rag-wash & stocks toiletries at Corner Market', () => {
    const g = makeGame();
    const pid = g.player.id;
    const ctrl = new WorldController(g);
    expect(ctrl.stepOutside()).toBe(true);
    recordWorldPosition(g);
    const open = ctrl.getOpenWorld();
    const homeBldg = open.buildingOf(g.player.homeId!);
    const homeInt = homeBldg?.lod?.interiorBuilder?.();
    const bathSinkStations = homeInt?.stations.filter((s) => /bathroom sink|vanity sink/i.test(s.label)) ?? [];
    expect(bathSinkStations.length).toBeGreaterThanOrEqual(1);
    expect(bathSinkStations[0]!.kind).toBe('grooming');

    // Start at sink coordinates: anchors targetX/targetZ and seeds starter soap + toothbrush
    const state = startGroomingLive(g, pid, { activity: 'sink', x: 3.5, z: -2.2 });
    expect(state.groomingActivity).toBe('sink');
    expect(state.targetX).toBeCloseTo(3.5, 2);
    expect(state.targetZ).toBeCloseTo(-2.2, 2);
    expect(g.has(pid, 'care.hand-soap')).toBeGreaterThanOrEqual(1);
    expect(g.has(pid, 'care.toothbrush')).toBeGreaterThanOrEqual(1);

    // Seed an acne skin mark (kind index 7 = acne) and verify spot care reduces/clears it
    g.setFlag(pid, 'visualLook', { skinMark1: '7.cc5566.1.0.0.0.0.1.5.0.0' });
    g.addStats(pid, { 'need.hygiene': -60 });
    expect(performSinkCare(g, pid, 'wash-hands').ok).toBe(true);
    expect(performSinkCare(g, pid, 'wash-face').ok).toBe(true);
    expect(performSinkCare(g, pid, 'full-oral').ok).toBe(true);
    expect(selfCareOf(g.world, pid).oralDone?.length).toBe(3);
    const acneRes = performSinkCare(g, pid, 'acne-spot');
    expect(acneRes.ok).toBe(true);
    expect(acneRes.acneCleared).toBeGreaterThanOrEqual(1);
    expect(performSinkCare(g, pid, 'cleanser').ok).toBe(true);
    expect(performSinkCare(g, pid, 'moisturizer').ok).toBe(true);
    expect(selfCareOf(g.world, pid).skinDone?.length).toBe(3);

    const hBeforeRag = g.stat(pid, 'need.hygiene');
    expect(performSinkCare(g, pid, 'rag-wash').ok).toBe(true);
    expect(g.stat(pid, 'need.hygiene')).toBeGreaterThan(hBeforeRag);

    // Minor age guard on sink uncensored attire
    g.world.characters[pid]!.age = 16;
    expect(setSinkAttire(g, pid, 'uncensored')?.sinkAttire).toBe('basewear');

    // Corner Market stocks upgrade toiletries
    const marketIds = new Set(storeCatalogForPlace(g, 'riverside.market').map((c) => c.item.id));
    for (const id of ['care.dental-floss', 'care.mouthwash', 'care.face-cleanser', 'care.acne-gel', 'care.moisturizer', 'care.washcloth']) {
      expect(marketIds.has(id)).toBe(true);
    }
  });
});

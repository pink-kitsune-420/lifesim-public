import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { Game, loadMods } from '@lifesim/engine';
import {
  rigPaletteFromVisualSpec,
  sampleJacketPath,
  DEFAULT_MODS,
  BUNDLED_MODS,
  applyStudioGarment,
  planStudioGarment,
  homeContainerId,
  containerItemCount,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';
const make = (removed = false) =>
  buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ topStyle: 'jacket', topLayer: removed ? 'removed' : 'worn', jacketOpenPct: '22', leftCuffPct: '63' }),
    render,
  );
function frames(rig: ReturnType<typeof make>, n: number) {
  for (let i = 0; i < n; i++) rig.update(0.1, i * 0.1);
}
describe('Reversible outerwear', () => {
  it('seeks the same pose in either direction and rejects bad clocks', () => {
    for (let n = 0; n < 151; n++) {
      const { phase, ...forward } = sampleJacketPath(n / 100);
      expect(phase).toBeTruthy();
      expect(sampleJacketPath(n / 100, true)).toMatchObject(forward);
    }
    expect(() => sampleJacketPath(NaN)).toThrow();
  });
  it('stops at every phase and restores the original fit, cuffs and closure', () => {
    const rig = make(),
      path = rig.dressing!,
      results: string[] = [];
    try {
      const shell = rig.root.getObjectByName('torso_clothing') as T.Mesh;
      const pos = shell.geometry.getAttribute('position').array;
      const before = pos.slice();
      for (const n of [1, 6, 12, 19, 27, 32]) {
        rig.beginDressing!(false, (r) => results.push(r));
        frames(rig, Math.min(n, 27));
        if (n > 27) {
          path.decide('place');
          frames(rig, n - 27);
        }
        path.cancel();
        path.cancel();
        expect(shell.visible).toBe(true);
        expect(pos).toEqual(before);
        expect(rig.adjustments?.current).toMatchObject({ jacketOpenPct: 22, leftCuffPct: 63 });
        expect(rig.root.getObjectByName('jacket_in_motion')?.visible).toBeFalsy();
      }
      expect(results).toEqual(Array(6).fill('cancel'));
    } finally {
      rig.dispose();
    }
  });
  it.each(['stow', 'place', 'return'] as const)('holds until a single %s decision', (choice) => {
    const rig = make(),
      path = rig.dressing!,
      results: string[] = [];
    let disposals = 0;
    try {
      rig.beginDressing!(false, (r) => results.push(r));
      frames(rig, 35);
      expect(results).toEqual([]);
      expect(path.held).toBe(true);
      const proxy = rig.root.getObjectByName('jacket_in_motion') as T.Mesh;
      expect(proxy.visible).toBe(true);
      expect(proxy.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      proxy.geometry.addEventListener('dispose', () => disposals++);
      path.decide(choice);
      path.decide('stow');
      frames(rig, 30);
      expect(results).toEqual([choice === 'return' ? 'cancel' : choice === 'place' ? 'placed' : 'stowed']);
      expect(proxy.visible).toBe(choice === 'place');
    } finally {
      rig.dispose();
    }
    expect(disposals).toBe(1);
  });
  it('reuses both fitted layers across repeated switches and excludes hidden surfaces from interaction', () => {
    const rig = make(),
      shell = rig.root.getObjectByName('torso_clothing')!;
    const top = 'lifesim.look.topLayer';
    try {
      for (let i = 0; i < 10; i++) {
        expect(rig.syncJacket!(true, {})).toBe(true);
        expect(rig.garments!.property(shell)).toBeUndefined();
        expect(rig.garments!.tug(top)).toBe(false);
        expect(rig.adjustments).toBeUndefined();
        rig.dressing!.setFloor(true);
        expect(rig.syncJacket!(false, { leftCuffPct: 33 })).toBe(true);
        expect(rig.root.getObjectByName('torso_clothing')).toBe(shell);
        expect(rig.root.getObjectByName('jacket_in_motion')?.visible).toBe(false);
        expect(rig.garments!.property(shell)).toBe(top);
        expect(rig.adjustments?.current.leftCuffPct).toBe(33);
      }
    } finally {
      rig.dispose();
    }
  });
  it('retrieves a placed jacket, preserves the lining, restores placement on interruption', () => {
    const rig = make(true),
      results: string[] = [];
    try {
      expect(rig.root.getObjectByName('jacket_lining')?.visible).toBe(true);
      expect(rig.root.getObjectByName('stowed_jacket')?.visible).toBe(false);
      rig.dressing!.setFloor(true);
      const proxy = rig.root.getObjectByName('jacket_in_motion') as T.Mesh;
      const pos = proxy.geometry.getAttribute('position').array;
      const floor = pos.slice();
      rig.beginDressing!(true, (r) => results.push(r));
      frames(rig, 20);
      expect(pos).not.toEqual(floor);
      rig.dressing!.cancel();
      expect(proxy.visible).toBe(true);
      expect(pos).toEqual(floor);
      rig.beginDressing!(true, (r) => results.push(r));
      frames(rig, 42);
      expect(results).toEqual(['cancel', 'worn']);
      expect(proxy.visible).toBe(false);
    } finally {
      rig.dispose();
    }
  });
  it('isolates actors, yields to hand targets and obstacles, and cancels on disposal', () => {
    const a = make(),
      b = make(),
      messages: string[] = [];
    const record = (_: string, m: string) => messages.push(m);
    try {
      a.beginDressing!(false, record);
      b.beginDressing!(false, record);
      a.setHandIkTarget!('left', new T.Vector3(0, 1, 0.2));
      frames(a, 1);
      expect(() => a.beginDressing!(false, record)).toThrow(/free/);
      expect(b.dressing?.active).toBe(true);
      b.dressing!.step(0.05, [], () => true);
      expect(messages[1]).toMatch(/blocked/);
      b.beginDressing!(false, record);
    } finally {
      a.dispose();
      b.dispose();
    }
    expect(messages).toHaveLength(3);
  });
});
const item = 'denim-jacket';
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
function create() {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', pronouns: 'they', age: 26 } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  return g;
}
describe('Owned jacket proposals', () => {
  it('does not create an item or mutate on preview and rejects missing providers', () => {
    const g = create(),
      n = g.log.length;
    expect(planStudioGarment(g, item, true)).toBeUndefined();
    expect(planStudioGarment(g, 'missing', true)).toBeUndefined();
    expect(g.log).toHaveLength(n);
  });
  it('changes only one owned piece, reloads, rejects stale decisions and replays', () => {
    const g = create(),
      id = g.player.id;
    g.give(id, item);
    const plan = planStudioGarment(g, item, true)!;
    expect(plan).toMatchObject({ minutes: 2, reason: undefined });
    expect(applyStudioGarment(g, plan)).toBeUndefined();
    expect(applyStudioGarment(g, plan)).toBeTruthy();
    expect(g.player.flags.worn).toMatchObject({ outerwear: item });
    const loaded = Game.load(content, g.save()).game;
    const release = planStudioGarment(loaded, item, false)!;
    expect(applyStudioGarment(g, release)).toBeTruthy();
    expect(applyStudioGarment(loaded, release)).toBeUndefined();
    const count = () => containerItemCount(loaded, homeContainerId(loaded.player.homeId!, 'closet'), item);
    expect(count()).toBe(1);
    expect(loaded.has(id, item)).toBe(0);
    expect(applyStudioGarment(loaded, planStudioGarment(loaded, item, true)!)).toBeUndefined();
    expect(count()).toBe(0);
    expect(loaded.has(id, item)).toBe(1);
    const replay = Game.replay(content, loaded.log);
    expect(replay.unknown).toEqual([]);
    expect(replay.world.characters[id]?.flags.worn).toEqual(loaded.player.flags.worn);
    expect(replay.world.characters[id]?.inventory).toEqual(loaded.player.inventory);
  });
  it('rejects multiple copies, movement, a conflicting coat and inaccessible locations', () => {
    const g = create(),
      who = g.player.id;
    g.give(who, item, 2);
    expect(planStudioGarment(g, item, true)?.reason).toBeTruthy();
    g.give(who, item, -1);
    g.emit('style.equip', { who, slot: 'outerwear', garment: 'wool-coat' });
    expect(planStudioGarment(g, item, true)?.reason).toMatch(/other/);
    g.emit('style.equip', { who, slot: 'outerwear', garment: null });
    const plan = planStudioGarment(g, item, true)!;
    g.emit('move', { who, to: Object.values(g.world.places).find((p) => !p.owner && !p.tags.includes('public-shower'))!.id });
    expect(applyStudioGarment(g, plan)).toBeTruthy();
    expect(planStudioGarment(g, item, true)?.reason).toBeTruthy();
    expect(g.has(who, item)).toBe(1);
  });
});

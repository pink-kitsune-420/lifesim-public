import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, DIVING_GEAR, diveOf, modsForSetting, searchedSunken, waterBreathOf } from '@lifesim/bundled';
import { AFLOAT } from '../src/lib/world/in-water';
import { interactablesNear } from '../src/lib/world/interactables';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS, DEFAULT_MODS)).content;
const medieval = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const inTown = () => Game.create(town, 'town.cottage', { seed: 3, player });
const DT = 1 / 30;
const WRECK = { x: 93.75, z: 236 };

type Input = Parameters<WorldController['step']>[1];
const run = (c: WorldController, seconds: number, input: Input, until: () => boolean = () => false) => {
  for (let i = 0; i < seconds * 30 && !until(); i++) c.step(DT, input);
};
/** In the sea at a spot, afloat, or `deep` metres under. */
function inSea(g: Game, x: number, z: number, deep = 0) {
  g.emit('world.position', { place: g.player.location, room: null, x, z, yaw: 0, ...(deep ? { deep } : {}) });
  const ctrl = new WorldController(g);
  run(ctrl, 0.2, {});
  return ctrl;
}
const merfolk = (g: Game) => g.setFlag(g.player.id, 'visualLook', { speciesModel: 'merfolk' } as never);
const reload = (g: Game) => Game.load(town, g.save()).game;

describe('diving', () => {
  it('goes down by holding the key, along the bottom, and up again', () => {
    const ctrl = inSea(inTown(), 110, 200);
    expect(ctrl.swimming).toBe(true);
    expect(ctrl.diving).toBe(false);
    run(ctrl, 1.5, { rise: -1 });
    expect(ctrl.diving).toBe(true);
    expect(ctrl.getPlayer().y).toBeLessThan(-AFLOAT - 0.5);
    run(ctrl, 1, { moveX: 1, moveZ: 0 });
    // Let go of the key: level, not on their head.
    expect(ctrl.getPlayer().motion).toBe('diving');
    expect(Math.abs(ctrl.getPlayer().pitchRad ?? 9)).toBeLessThan(0.25);
    const open = ctrl.getOpenWorld();
    run(ctrl, 8, { rise: -1, moveX: 1, moveZ: 0 }, () => {
      const p = ctrl.getPlayer();
      expect(p.y).toBeGreaterThan(-open.depthAt(p.x, p.z) - 0.4);
      return false;
    });
    run(ctrl, 1.5, {});
    expect(ctrl.getPlayer().motion).toBe('hovering');
    run(ctrl, 12, { rise: 1 }, () => !ctrl.diving);
    expect(ctrl.diving).toBe(false);
    expect(ctrl.swimming).toBe(true);
    expect(ctrl.getPlayer().y).toBeCloseTo(-AFLOAT, 1);
  });

  it('costs breath, warns, and washes whoever runs out ashore, however far out they were', () => {
    const g = inTown();
    const ctrl = inSea(g, 110, 330, 3);
    const { seconds } = diveOf(g, g.player.id);
    expect(seconds).toBeLessThan(80);
    let warned = false;
    run(ctrl, seconds + 5, {}, () => {
      warned ||= /air/.test(ctrl.takeNotice() ?? '');
      return ctrl.washedUp;
    });
    expect(warned).toBe(true);
    expect(ctrl.washedUp).toBe(true);
    const p = ctrl.getPlayer();
    expect(ctrl.getOpenWorld().overWater(p.x, p.z)).toBe(false);
    recordWorldPosition(g);
    expect(g.perform('core-life.washed-ashore||').ok).toBe(true);
    expect(g.hasCondition(g.player.id, 'half-drowned')).toBe(true);
  });

  it('gives breath back at the surface', () => {
    const ctrl = inSea(inTown(), 110, 200, 1.5);
    run(ctrl, 15, {});
    const low = ctrl.under!.breath!;
    expect(low).toBeLessThan(0.8);
    run(ctrl, 6, { rise: 1 }, () => !ctrl.diving);
    run(ctrl, 4, {});
    expect(ctrl.under).toBeNull();
  });

  it('lets merfolk, a spell and diving gear breathe water, and only those with lungs feel the depth', () => {
    const g = inTown();
    expect(waterBreathOf(g, g.player.id)).toBeNull();
    expect(diveOf(g, g.player.id).metres).toBeLessThan(10);
    g.give(g.player.id, DIVING_GEAR, 1);
    expect(diveOf(g, g.player.id)).toMatchObject({ seconds: Infinity, metres: 30 });
    g.addCondition(g.player.id, 'water-breathing', 2);
    expect(diveOf(g, g.player.id).metres).toBe(Infinity);
    g.advance(180);
    expect(waterBreathOf(g, g.player.id)?.id).toBe(DIVING_GEAR);

    const m = inTown();
    merfolk(m);
    expect(waterBreathOf(m, m.player.id)?.id).toBe('gills');
    const ctrl = inSea(m, 110, 330, 2);
    run(ctrl, 60, { rise: -1 });
    expect(ctrl.under).toEqual({ metres: expect.any(Number), breath: null });
    expect(ctrl.under!.metres).toBeGreaterThan(12);
    // Someone holding their breath stops well short of that.
    const held = inSea(inTown(), 110, 330, 2);
    run(held, 14, { rise: -1 });
    expect(held.under!.metres).toBeLessThan(8);
    expect(held.takeNotice()).toMatch(/deeper/);
  });

  it('saves where they are down there, and how much breath is left', () => {
    const g = inTown();
    const ctrl = inSea(g, 110, 215, 3);
    run(ctrl, 10, { moveX: 0.4, moveZ: 0 });
    recordWorldPosition(g);
    const [was, left] = [ctrl.getPlayer(), ctrl.under!.breath!];
    expect(Game.replay(town, g.log).world).toEqual(g.world);
    const back = new WorldController(reload(g));
    const now = back.getPlayer();
    expect(back.diving).toBe(true);
    expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeLessThan(0.1);
    run(back, 0.1, {});
    expect(back.under!.breath!).toBeCloseTo(left, 1);
  });

  it('has a wreck off the harbour that can be searched once', () => {
    const g = inTown();
    const ctrl = inSea(g, WRECK.x + 1, WRECK.z + 6.5, 5);
    const lies = interactablesNear(g, ctrl).find((i) => i.kind === 'sunken');
    expect(lies).toMatchObject({ label: 'A wreck', blocked: null });
    recordWorldPosition(g);
    expect(g.perform('core-life.search-sunken||').ok).toBe(true);
    expect(searchedSunken(g)).toHaveLength(1);
    expect(g.player.inventory['old-coin']).toBeGreaterThan(0);
    expect(g.perform('core-life.search-sunken||').ok).toBe(false);
    expect(interactablesNear(g, ctrl).find((i) => i.kind === 'sunken')!.blocked).toBeTruthy();
    expect(Game.replay(town, g.log).world).toEqual(g.world);
  });

  it('puts things on the bottom, below the surface, the same every time', () => {
    for (const game of [inTown(), Game.create(medieval, 'aldermere.cottage', { seed: 3, player })]) {
      const [a, b] = [new WorldController(game).getOpenWorld(), new WorldController(Game.load(game.content, game.save()).game).getOpenWorld()];
      let n = 0;
      for (const [cx, cy] of [[0, 0], [1, 0], [2, 0], [0, 1]] as const) {
        const [bed, again] = [a.under(a.chunk(cx, cy)), b.under(b.chunk(cx, cy))];
        expect(again.objects.length).toBe(bed.objects.length);
        n += bed.objects.length;
        for (const o of bed.objects) {
          expect(o.y).toBeLessThan(-0.5);
          if (o.kind === 'kelp' || o.kind === 'coral' || o.kind === 'sea-weed') expect(o.y + o.h).toBeLessThan(0.1);
        }
      }
      expect(n).toBeGreaterThan(60);
    }
  }); // prettier-ignore

  it('offers a way up where you choose instead of swimming', () => {
    const g = inTown();
    const ctrl = inSea(g, 110, 330, 3);
    const offered = interactablesNear(g, ctrl, true);
    expect(offered.some((i) => i.id === 'water:swim' || i.id === 'water:dive')).toBe(false);
    expect(offered.find((i) => i.id === 'water:up')).toMatchObject({ blocked: null });
    ctrl.comeAshore();
    expect(ctrl.diving).toBe(false);
    expect(ctrl.washedUp).toBe(false);
    const p = ctrl.getPlayer();
    expect(ctrl.getOpenWorld().overWater(p.x, p.z)).toBe(false);
  });

  it('is a choice in Visual Novel and Text', () => {
    const g = inTown();
    const quay = Object.values(g.world.places).find((p) => p.tags.includes('swimming'))!;
    g.emit('move', { who: g.player.id, to: quay.id });
    while (g.world.time % 1440 < 600) g.advance(15);
    expect(g.options().some((o) => o.actionId === 'core-life.dive' && o.enabled)).toBe(true);
    const was = g.stat(g.player.id, 'skill.diving');
    expect(g.perform('core-life.dive||').ok).toBe(true);
    expect(g.stat(g.player.id, 'skill.diving')).toBeGreaterThan(was);
  });
});

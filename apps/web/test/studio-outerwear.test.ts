import { describe, it, expect } from 'vitest';
import type { SkinnedMesh } from 'three';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  registerOuterwearPath,
  outerwearPath,
  outerwearPathsOf,
  onOuterwearChange,
  handleSupported,
  rigPaletteFromVisualSpec,
  planPieceLook,
  applyPieceLook,
  garmentPieces,
  garmentMoves,
  visualSpecFromCharacter,
  setPlayerVisualLook,
  homeContainerId,
  type OuterwearDefinition,
  type PieceLook,
} from '@lifesim/bundled';
import { characterRegistry } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';

const sample: OuterwearDefinition = {
  version: 1,
  style: 'test.denim:short',
  name: 'bolero',
  item: 'denim-jacket',
  closure: 'open',
  seconds: 1.9,
  reach: 0.36,
  fold: 0.76,
  cut: 'cropped',
};
const look: PieceLook = { topStyle: 'jacket', outfitColor: 'plum', leftCuffPct: 38, rightCuffPct: 89, jacketOpenPct: 32 };
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
function start() {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, sample.item, 2);
  return g;
}
function copies(g: Game) {
  return garmentPieces(g).filter((p) => p.item === sample.item);
}
function replay(g: Game) {
  const result = Game.replay(content, g.log);
  expect(result.unknown).toEqual([]);
  expect(result.world).toEqual(g.world);
}

describe('Outerwear profiles', () => {
  it('validates before registration, orders by ID and scopes disposal to the installation', () => {
    const initial = outerwearPathsOf();
    for (const bad of [
      { version: 2 },
      { name: '' },
      { item: 'bad item' },
      { style: 'jacket' },
      { style: 'lifesim:coat' },
      { fold: Infinity },
      { seconds: NaN },
      { reach: -1 },
      { cut: 'none' },
      { closure: 'ribbon' },
    ])
      expect(() => registerOuterwearPath({ ...sample, ...bad } as OuterwearDefinition)).toThrow();
    expect(outerwearPathsOf()).toEqual(initial);
    let count = 0;
    const off = onOuterwearChange(() => count++);
    const mutable = { ...sample };
    const remove = registerOuterwearPath(mutable);
    mutable.name = 'changed';
    const first = registerOuterwearPath({ ...sample, style: 'alpha:short' });
    try {
      expect(() => registerOuterwearPath(sample)).toThrow(/Duplicate/);
      expect(
        outerwearPathsOf()
          .slice(-2)
          .map((p) => p.style),
      ).toEqual(['alpha:short', sample.style]);
      expect(outerwearPath(sample.style)?.name).toBe('bolero');
      expect(Object.isFrozen(outerwearPath(sample.style))).toBe(true);
      expect(remove()).toBe(true);
      const second = registerOuterwearPath(sample);
      try {
        expect(remove()).toBe(false);
        expect(outerwearPath(sample.style)).toBeDefined();
      } finally {
        second();
      }
    } finally {
      first();
      remove();
      off();
    }
    expect(count).toBe(6);
    expect(outerwearPathsOf()).toEqual(initial);
  });
  it('admits a registered cut in Studio and preserves the unknown style in a saved character', () => {
    const g = start();
    const dispose = registerOuterwearPath(sample);
    try {
      const d = new StudioDocument(characterRegistry([]), {});
      d.setMany({ 'lifesim.look.topStyle': sample.style, 'lifesim.look.leftCuffPct': 44 });
      expect(d.current['lifesim.look.topStyle']).toEqual(sample.style);
      d.undo();
      expect(d.current['lifesim.look.topStyle']).toBeUndefined();
      d.redo();
      expect(d.current['lifesim.look.leftCuffPct']).toBe(44);
      d.dispose();
      setPlayerVisualLook(g, { ...visualSpecFromCharacter(g.player), topStyle: sample.style });
      expect(handleSupported('jacketOpenPct', sample.style)).toBe(false);
      expect(handleSupported('leftCuffPct', sample.style)).toBe(true);
    } finally {
      dispose();
    }
    expect(handleSupported('leftCuffPct', sample.style)).toBe(false);
    const loaded = Game.load(content, g.save()).game;
    expect(visualSpecFromCharacter(loaded.player).topStyle).toBe(sample.style);
    expect(
      characterRegistry([])
        .get('lifesim.look.topStyle')
        ?.options?.some((o) => o.id === sample.style),
    ).toBe(false);
    expect(rigPaletteFromVisualSpec({ topStyle: sample.style, topLayer: 'removed' }).stowedJacket).toBeUndefined();
  });
  it('deforms the actual fitted hem, supports reverse, and restores every vertex after cancellation', () => {
    const off = registerOuterwearPath(sample);
    function hem(topStyle: string) {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle }), render);
      try {
        const mesh = rig.root.getObjectByName('torso_clothing') as SkinnedMesh;
        const p = mesh.geometry.getAttribute('position');
        const front = mesh.geometry.userData.frontSeam as number[];
        const minimum = () => Math.min(...front.map((i) => p.getY(Math.abs(i) - 1)));
        const before = Array.from(p.array);
        expect(!!rig.root.getObjectByName('zipper_tab')).toBe(topStyle !== sample.style);
        const outcomes: string[] = [];
        rig.beginDressing!(false, (r) => outcomes.push(r));
        for (let i = 0; i < 32; i++) rig.update(0.1, i * 0.1);
        expect(rig.dressing?.held).toBe(true);
        rig.dressing!.decide('return');
        for (let i = 0; i < 33; i++) rig.update(0.1, 4 + i * 0.1);
        expect(outcomes).toEqual(['cancel']);
        expect(Array.from(p.array)).toEqual(before);
        return minimum();
      } finally {
        rig.dispose();
      }
    }
    try {
      const classic = hem('jacket');
      expect(hem('parka')).toBeLessThan(classic - 0.03);
      expect(hem(sample.style)).toBeGreaterThan(classic + 0.03);
    } finally {
      off();
    }
  });
});
describe('Individual garment looks', () => {
  it('changes only the chosen serial, rejects stale plans and clears with an event', () => {
    const g = start();
    const [a, b] = copies(g);
    const plan = planPieceLook(g, b!.serial, { ...look, privateNote: 'hidden' } as PieceLook)!;
    expect(copies(g)[1]?.look).toBeUndefined();
    expect(applyPieceLook(g, plan)).toBeUndefined();
    expect(JSON.stringify(g.save())).not.toContain('privateNote');
    expect(copies(g).find((p) => p.serial === a!.serial)?.look).toBeUndefined();
    expect(copies(g)[1]?.look).toEqual(look);
    expect(applyPieceLook(g, plan)).toMatch(/changed/);
    const other = Game.load(content, g.save()).game;
    expect(applyPieceLook(other, planPieceLook(g, b!.serial, null)!)).toMatch(/changed/);
    expect(applyPieceLook(g, planPieceLook(g, b!.serial, null)!)).toBeUndefined();
    expect(copies(g)[1]?.look).toBeUndefined();
    replay(g);
  });
  it('rejects mismatched items, missing profiles, unknown colors, unsafe numbers and unavailable copies', () => {
    const g = start();
    const n = copies(g)[0]!.serial;
    for (const bad of [
      { topStyle: 'parka' },
      { topStyle: sample.style },
      { outfitColor: '#ffffff' },
      { leftCuffPct: NaN },
      { rightCuffPct: 1000 },
      { jacketOpenPct: -1 },
    ])
      expect(planPieceLook(g, n, { ...look, ...bad })).toBeUndefined();
    const plan = planPieceLook(g, n, look)!;
    const place = garmentMoves(g).find((o) => o.move.serial === n && o.move.mode === 'place')!;
    expect(g.perform(place.key).ok).toBe(true);
    expect(planPieceLook(g, n, look)).toBeUndefined();
    expect(applyPieceLook(g, plan)).toMatch(/changed/);
    replay(g);
  });
  it('preserves a provider look through closet, floor and replay without executing a provider on load', () => {
    const g = start();
    const who = g.player.id;
    const n = copies(g)[1]!.serial;
    const off = registerOuterwearPath(sample);
    const custom = { ...look, topStyle: sample.style, jacketOpenPct: 0 };
    try {
      expect(planPieceLook(g, n, { ...custom, jacketOpenPct: 42 })).toBeUndefined();
      expect(applyPieceLook(g, planPieceLook(g, n, custom)!)).toBeUndefined();
    } finally {
      off();
    }
    const closet = homeContainerId(g.player.homeId!, 'closet');
    for (const [from, to] of [
      ['person', closet],
      [closet, 'person'],
    ] as const)
      g.emit('storage.transfer', { who, from, to, item: sample.item, qty: 1 });
    const place = garmentMoves(g).find((o) => o.move.serial === n && o.move.mode === 'place')!;
    expect(g.perform(place.key).ok).toBe(true);
    const loaded = Game.load(content, g.save()).game;
    expect(copies(loaded).find((p) => p.serial === n)).toMatchObject({ look: custom, kind: 'floor' });
    replay(loaded);
  });
  it('migrates 6F without renumbering or assigning default overrides', () => {
    const g = start();
    const old = g.save();
    old.mods.find((m) => m.id === 'style')!.version = '0.1.1';
    const { game, migrated } = Game.load(content, old);
    expect(migrated.some((s) => s.includes('individual looks'))).toBe(true);
    expect(copies(game)).toEqual(copies(g));
    expect(Game.load(content, game.save()).migrated).toEqual([]);
    replay(game);
  });
});

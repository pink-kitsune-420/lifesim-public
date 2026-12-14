import { createFrameMeter, advanceGarmentFrame } from '../src/lib/rig3d/garment-frame';
import { garmentPins, garmentTargets } from '../src/lib/garment-room';
import { floorplanOfPlace } from '@lifesim/bundled';
import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  garmentSurfaces,
  garmentPieces,
  garmentMoves,
  enterRoom,
  currentRoomOf,
  roomsOfPlace,
  samplePlacement,
  rigPaletteFromVisualSpec,
  planPieceLook,
  applyPieceLook,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { placementPalette, placementPath } from '../src/lib/rig3d/garment-placement';
import { render } from './port-test-utils';
import type { Mesh, BufferAttribute } from 'three';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
function create() {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', age: 26, pronouns: 'they' } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, 'wool-coat', 2);
  return g;
}
function move(g: Game, serial: number, mode: string, surface?: string) {
  return garmentMoves(g).find((o) => o.move.serial === serial && o.move.mode === mode && o.move.surface === surface)!;
}
function replay(g: Game) {
  const rebuilt = Game.replay(content, g.log);
  expect(rebuilt.unknown).toEqual([]);
  expect(rebuilt.world).toEqual(g.world);
}
describe('Named garment surfaces', () => {
  it('retains a distinct numbered coat and remembered appearance, with one copy per surface', () => {
    const g = create();
    const look = { topStyle: 'blazer', outfitColor: 'olive', leftCuffPct: 42, rightCuffPct: 7, jacketOpenPct: 0 };
    expect(applyPieceLook(g, planPieceLook(g, 2, look)!)).toBeUndefined();
    const before = move(g, 1, 'place', 'console');
    expect(g.perform(move(g, 2, 'place', 'console').key).ok).toBe(true);
    expect(g.perform(before.key).ok).toBe(false);
    expect(garmentSurfaces(g)[0]?.occupied).toBe(true);
    expect(move(g, 1, 'place', 'console').enabled).toBe(false);
    expect(g.perform(move(g, 1, 'place', 'console').key).ok).toBe(false);
    expect(g.perform(move(g, 1, 'place').key).ok).toBe(true);
    const loaded = Game.load(content, g.save()).game;
    expect(garmentPieces(loaded).find((p) => p.serial === 2)).toMatchObject({ look, support: { id: 'console' } });
    const here = currentRoomOf(loaded)!;
    const other = roomsOfPlace(loaded.place(loaded.player.location)).find((r) => r.tags?.includes('kitchen'))!;
    const old = move(loaded, 2, 'wear');
    enterRoom(loaded, loaded.player.location, other.id);
    expect(loaded.perform(old.key).ok).toBe(false);
    expect(move(loaded, 2, 'wear').enabled).toBe(false);
    enterRoom(loaded, loaded.player.location, here.id);
    expect(loaded.perform(move(loaded, 2, 'wear').key).ok).toBe(true);
    expect(garmentSurfaces(loaded)[0]?.occupied).toBe(false);
    const p = garmentPieces(loaded).find((p) => p.serial === 2)!;
    expect(p.equipped).toBe(true);
    expect(p).not.toHaveProperty('surface');
    expect(p.look).toEqual(look);
    expect(placementPalette(loaded, p).garmentAdjustments?.leftCuffPct).toBe(42);
    replay(loaded);
  });
  it('preserves floor copies through 0.1.2 migration and replay', () => {
    const g = create();
    g.perform(move(g, 1, 'place').key);
    const old = g.save();
    old.mods.find((m) => m.id === 'style')!.version = '0.1.2';
    const { game, migrated } = Game.load(content, old);
    expect(migrated.some((m) => m.includes('named surface'))).toBe(true);
    expect(garmentPieces(game)[0]!.support).toBeUndefined();
    expect(Game.load(content, game.save()).migrated).toEqual([]);
    replay(game);
  });
  it('reads marked room spots and recovers a placed garment if a provider is missing', () => {
    const g = create(),
      save = g.save();
    const place = save.world.places[g.player.location]!;
    const room = {
      ...currentRoomOf(g)!,
      spots: [{ id: 'demo.shelf', name: 'Pine shelf', posture: 'stand' as const, rx: 0.5, ry: 0.5, tags: ['garment-surface', 'high'] }],
    };
    place.rooms = [room];
    const custom = Game.load(content, save).game;
    expect(garmentSurfaces(custom)).toEqual([{ id: 'demo.shelf', label: 'Pine shelf', height: 0.94, occupied: false }]);
    expect(custom.perform(move(custom, 1, 'place', 'demo.shelf').key).ok).toBe(true);
    const retired = custom.save();
    delete retired.world.places[g.player.location]!.rooms;
    const restored = Game.load(content, retired).game;
    expect(garmentPieces(restored)[0]!.support).toBeUndefined();
    expect(restored.perform(move(restored, 1, 'collect').key).ok).toBe(true);
    expect(garmentPieces(restored)[0]).not.toHaveProperty('surface');
  });
  it('returns no preview for uninstalled cuts, and does not offer furniture outside home', () => {
    const g = create();
    const p = garmentPieces(g)[0]!;
    expect(
      placementPath({ ...p, look: { topStyle: 'missing:coat', outfitColor: 'olive', leftCuffPct: 0, rightCuffPct: 0, jacketOpenPct: 0 } }),
    ).toBeUndefined();
    g.emit('move', { who: g.player.id, to: Object.values(g.world.places).find((p) => p.public)!.id });
    expect(garmentSurfaces(g)).toEqual([]);
    expect(move(g, 1, 'place').enabled).toBe(false);
  });
});
describe('Fitted placement and retrieval', () => {
  it('releases only after contact and rejects invalid targets', () => {
    for (const h of [NaN, Infinity, -1, 0.55, 1.1]) expect(() => samplePlacement(0, h)).toThrow();
    expect(() => samplePlacement(NaN, 0)).toThrow();
    for (const h of [0, 0.8, 0.94]) {
      expect(samplePlacement(0.62, h)).toMatchObject({ fold: 1, reach: 1, release: 0 });
      expect(samplePlacement(1, h)).toMatchObject({ fold: 1, bend: 0, release: 1 });
    }
  });
  it.each([
    ['jacket', 0],
    ['blazer', 0.82],
    ['parka', 0.94],
  ] as const)('places and retrieves %s at %s m', (topStyle, height) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle, topLayer: 'removed', leftCuffPct: '44' }), render);
    try {
      const d = rig.dressing!;
      const outcomes: string[] = [];
      const step = (frames: number) => {
        for (let i = 0; i < frames; i++) rig.update(0.08, i * 0.08);
      };
      d.handle('carried', height, (r) => outcomes.push(r));
      step(3);
      expect(d.held).toBe(true);
      d.decide('place');
      step(14);
      const mesh = rig.root.getObjectByName('jacket_in_motion') as Mesh;
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox!;
      const hand = rig.getInteractionSockets!().rHandGrip.position;
      expect(bounds.distanceToPoint(hand)).toBeLessThan(0.09);
      expect(bounds.min.y).toBeGreaterThanOrEqual(height);
      expect(bounds.min.y - height).toBeLessThan(0.015);
      const attr = mesh.geometry.getAttribute('position') as BufferAttribute;
      const uploads = attr.version;
      step(10);
      expect(outcomes).toEqual(['placed']);
      expect(attr.version).toBe(uploads);
      d.handle('surface', height, (r) => outcomes.push(r));
      step(24);
      expect(d.held).toBe(true);
      expect(outcomes).toEqual(['placed']);
      d.decide('return');
      step(40);
      expect(outcomes).toEqual(['placed', 'worn']);
      expect(mesh.visible).toBe(false);
    } finally {
      rig.dispose();
    }
  });
  it('interrupts a moving garment without a second completion', () => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer' }), render);
    try {
      const d = rig.dressing!,
        outcomes: string[] = [];
      d.handle('worn', 0.82, (r) => outcomes.push(r));
      for (let i = 0; i < 32; i++) rig.update(0.08, i * 0.08);
      d.decide('place');
      rig.update(0.08, 3);
      d.cancel();
      d.cancel();
      rig.update(0.08, 4);
      expect(outcomes).toEqual(['cancel']);
      expect(d.bend).toBe(0);
      expect(rig.root.getObjectByName('torso_clothing')?.visible).toBe(true);
    } finally {
      rig.dispose();
    }
  });
});

describe('Room garment map', () => {
  it('keeps stable addresses independent of screen coordinates and collects piles', () => {
    const original = create(),
      save = original.save(),
      home = save.world.places[original.player.location]!;
    home.rooms = roomsOfPlace(home);
    const room = home.rooms.find((r) => r.id === currentRoomOf(original)!.id)!;
    room.spots = ['one', 'two'].map((id) => ({ id, name: id, rx: 0.35, ry: 0.6, posture: 'stand', tags: ['garment-surface'] }));
    const g = Game.load(content, save).game;
    const plan = floorplanOfPlace(g.place(g.player.location))!.rooms.find((r) => r.room.id === room.id)!;
    const targets = () => garmentTargets(garmentSurfaces(g), garmentPieces(g), room, plan);
    expect(targets().map((t) => t.id)).toEqual(['one', 'two', '']);
    expect(targets()[0]!.x).toBeCloseTo((plan.spots[0]!.x - plan.x) / plan.w);
    expect(garmentTargets(garmentSurfaces(g), [], room)[0]).toMatchObject({ x: 0.35, y: 0.6 });
    expect(g.perform(move(g, 1, 'place', 'two').key).ok).toBe(true);
    expect(g.perform(move(g, 2, 'place').key).ok).toBe(true);
    expect(targets().map((t) => t.copies.map((c) => c.serial))).toEqual([[], [1], [2]]);
    currentRoomOf(g)!.spots = room.spots.slice(0, 1);
    expect(targets().map((t) => t.copies.map((c) => c.serial))).toEqual([[], [1, 2]]);
  });
  it('separates crowded pins, retaining the text targets on tiny maps', () => {
    const rows = Array.from({ length: 12 }, () => ({ x: 0.35, y: 0.4 }));
    const pins = garmentPins(rows, 310, 220);
    expect(pins).toEqual(garmentPins(rows, 310, 220));
    for (const { pin } of pins) {
      expect(pin).toBeDefined();
      expect(pin!.x).toBeGreaterThanOrEqual(28);
      expect(pin!.x).toBeLessThanOrEqual(282);
      for (const other of pins) if (other.pin !== pin) expect(Math.hypot(pin!.x - other.pin!.x, pin!.y - other.pin!.y)).toBeGreaterThanOrEqual(56);
    }
    expect(garmentPins(rows, 60, 60).filter((t) => t.pin)).toHaveLength(1);
  });
});
describe('Garment frames', () => {
  it('simulates bounded substeps and paints once even during a long stall', () => {
    const steps: number[] = [];
    let paints = 0;
    const frame = {
      advance(dt: number) {
        steps.push(dt);
        return true;
      },
      redraw() {
        paints++;
      },
    };
    for (const dt of [0, 0.016, 0.14, 4]) expect(advanceGarmentFrame(frame, dt)).toBe(true);
    expect(steps).toEqual([0, 0.016, 0.07, 0.07, 0.08, 0.08, 0.08]);
    expect(paints).toBe(4);
  });
  it('never advances past a decision in the same frame', () => {
    const order: string[] = [];
    expect(
      advanceGarmentFrame(
        {
          advance() {
            order.push('hold');
            return false;
          },
          redraw() {
            order.push('paint');
          },
        },
        0.21,
      ),
    ).toBe(false);
    expect(order).toEqual(['hold', 'paint']);
  });
});

describe('Garment preview frame rate', () => {
  it('excludes setup and idle, counts a stall in full and reports on pause', () => {
    const meter = createFrameMeter();
    expect(meter.sample(0, false)).toBeUndefined();
    expect(meter.sample(850, false)).toBeUndefined();
    expect(meter.sample(950, false)).toBeUndefined();
    expect(meter.sample(1350, false)).toBe(4);
    expect(meter.sample(1450, true)).toBe(5);
    meter.reset();
    meter.sample(5000, false);
    meter.sample(5050, false);
    expect(meter.sample(5070, true)).toBe(50);
  });
  it('keeps simultaneous viewers independent and handles identical timestamps', () => {
    const a = createFrameMeter(),
      b = createFrameMeter();
    a.sample(0, false);
    a.sample(10, false);
    expect(a.sample(10, true)).toBeUndefined();
    expect(b.sample(50, true)).toBeUndefined();
  });
});

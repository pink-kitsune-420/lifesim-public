import * as T from 'three';
import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  garmentSurfaces,
  garmentPieces,
  garmentMoves,
  currentRoomOf,
  roomsOfPlace,
  enterRoom,
  rigPaletteFromVisualSpec,
  planPieceLook,
  applyPieceLook,
  placeFurnitureInRoom,
  moveFurnitureToRoom,
  packUpFurniture,
} from '@lifesim/bundled';
import { garmentSpace } from '../src/lib/garment-space';
import { garmentTargets } from '../src/lib/garment-room';
import { carryRoute } from '../src/lib/garment-route';
import { interiorTransform } from '../src/lib/rig3d/garment-interior';
import { placementMotion, roomMotion } from '../src/lib/rig3d/garment-placement';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';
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

function furnish(g: Game, item = 'study-desk') {
  g.give(g.player.id, item, 1);
  expect(placeFurnitureInRoom(g, g.player.id, g.player.homeId!, item, currentRoomOf(g)!.id).ok).toBe(true);
}
const desk = 'home:study-desk';
describe('Direct garment moves', () => {
  it('moves the original copy and saved look in one action, checks stale and occupied destinations and replays', () => {
    const g = create();
    furnish(g);
    const look = { topStyle: 'blazer', outfitColor: 'olive', leftCuffPct: 27, rightCuffPct: 8, jacketOpenPct: 0 };
    expect(applyPieceLook(g, planPieceLook(g, 2, look)!)).toBeUndefined();
    expect(g.perform(move(g, 2, 'place', 'console').key).ok).toBe(true);
    const inventory = { ...g.player.inventory },
      n = g.log.length;
    const key = move(g, 2, 'relocate', desk).key;
    expect(g.perform(key).ok).toBe(true);
    expect(g.log.slice(n).filter((e) => e.type === 'style.move-piece')).toHaveLength(1);
    expect(g.player.inventory).toEqual(inventory);
    expect(g.perform(key).ok).toBe(false);
    expect(g.perform(move(g, 1, 'place', 'console').key).ok).toBe(true);
    expect(move(g, 1, 'relocate', desk).enabled).toBe(false);
    expect(garmentPieces(Game.load(content, g.save()).game).find((p) => p.serial === 2)).toMatchObject({ look, support: { id: desk, height: 0.78 } });
    expect(g.perform(move(g, 2, 'relocate').key).ok).toBe(true);
    expect(g.perform(move(g, 1, 'relocate', desk).key).ok).toBe(true);
    replay(g);
  });
  it.each(['move', 'pack', 'replace'])('releases garments in the source room on furniture %s', (kind) => {
    const g = create(),
      home = g.player.homeId!,
      here = currentRoomOf(g)!.id;
    furnish(g);
    const other = roomsOfPlace(g.place(home)).find((r) => r.id !== here)!.id;
    expect(g.perform(move(g, 1, 'place', desk).key).ok).toBe(true);
    const old = move(g, 1, 'relocate', 'console').key;
    if (kind === 'move') expect(moveFurnitureToRoom(g, home, 'study-desk', other).ok).toBe(true);
    if (kind === 'pack') expect(packUpFurniture(g, home, 'study-desk').ok).toBe(true);
    if (kind === 'replace') furnish(g, 'standing-desk');
    expect(g.perform(old).ok).toBe(false);
    expect(garmentSurfaces(g).some((s) => s.id === desk)).toBe(false);
    if (kind === 'move') moveFurnitureToRoom(g, home, 'study-desk', here);
    const coat = garmentPieces(g).find((p) => p.serial === 1)!;
    expect(coat.surface).toBeUndefined();
    expect(coat.interior).toBe(here);
    enterRoom(g, home, other);
    expect(move(g, 1, 'relocate', 'console')).toBeUndefined();
    replay(g);
  });
});
function hall() {
  const space = garmentSpace('Hall', 'hallway', 1, garmentTargets([{ id: 'a', label: 'Desk', height: 0.78, occupied: true }], []))!;
  Object.assign(space.anchors[0]!, { x: -2, z: 0, yaw: -Math.PI / 2 });
  Object.assign(space.anchors[1]!, { x: 1.5, z: 0.55, yaw: 0 });
  space.furniture = [{ type: 'plant', x: 0, z: 0, w: 0.6, d: 0.6 }];
  return space;
}
it('routes clear of a planter, rejects blocked aisles and occupied supports', () => {
  const space = hall();
  const path = carryRoute(space, 'a', '')!;
  expect(path.points.length).toBeGreaterThan(2);
  expect(path.points).toEqual(carryRoute(space, 'a', '')!.points);
  for (let t = 0; t < path.duration; t += 0.02) {
    const { x, z } = path.sample(t);
    expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThanOrEqual(0.70999);
  }
  space.anchors[0]!.copies.push({ serial: 1, color: 'red' });
  expect(carryRoute(space, '', 'a')).toBeUndefined();
  space.furniture[0]!.d = 6;
  expect(carryRoute(space, 'a', '')).toBeUndefined();
});
it.each([true, false])('keeps the held mesh on one rig and settles in the new frame, skip walk %s', (skipWalk) => {
  const space = hall(),
    at = space.anchors[0]!,
    to = space.anchors[1]!;
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer', topLayer: 'removed' }), render);
  try {
    const motion = roomMotion(rig, { space, id: 'a', serial: 1, skipWalk }, placementMotion(rig, 'surface', at.height, 0));
    expect(motion.travel('')).toBe(false);
    for (let i = 0; i < 22; i++) motion.step(0.1);
    const cloth = rig.root.getObjectByName('jacket_in_motion') as T.Mesh;
    expect(motion.travel('')).toBe(true);
    let state = motion.step(0);
    expect(state.held).toBe(skipWalk);
    for (let i = 0; i < 260 && !state.held; i++) {
      state = motion.step(0.05);
      expect(cloth.visible).toBe(true);
      const shoes = rig.root.getObjectByName('shoes')!;
      expect(Math.abs(new T.Box3().setFromObject(shoes, true).min.y)).toBeLessThan(0.002);
    }
    expect(state.held).toBe(true);
    expect(rig.root.getObjectByName('jacket_in_motion')).toBe(cloth);
    motion.decide('place');
    for (let i = 0; i < 22; i++) state = motion.step(0.1);
    expect(state.result).toBe('placed');
    const box = new T.Box3().setFromObject(cloth, true);
    const center = box.getCenter(new T.Vector3()).applyMatrix4(interiorTransform(at).invert());
    expect(Math.abs(box.min.y - to.height)).toBeLessThan(0.04);
    expect(Math.hypot(center.x - to.x, center.z - to.z)).toBeLessThan(0.08);
  } finally {
    rig.dispose();
  }
});

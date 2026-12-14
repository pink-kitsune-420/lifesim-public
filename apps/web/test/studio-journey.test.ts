import * as T from 'three';
import { it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  garmentRooms,
  garmentDoorRoutes,
  garmentSurfaces,
  garmentPieces,
  garmentMoves,
  currentRoomOf,
  currentSpotOf,
  defaultSpotOfRoom,
  roomsOfPlace,
  enterRoom,
  rigPaletteFromVisualSpec,
  planPieceLook,
  applyPieceLook,
  placeFurnitureInRoom,
  packUpFurniture,
  floorplanOfPlace,
} from '@lifesim/bundled';
import { garmentSpace } from '../src/lib/garment-space';
import { garmentTargets } from '../src/lib/garment-room';
import { projectHome, journeyRoute } from '../src/lib/garment-journey';
import { interiorTransform, buildJourneyInterior, buildGarmentInterior } from '../src/lib/rig3d/garment-interior';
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

function deliver(g: Game, id: string, surface?: string, serial = 1) {
  return garmentMoves(g).find(
    (o) => o.move.mode === 'deliver' && o.move.serial === serial && o.move.destination === id && o.move.surface === surface,
  );
}
function ready() {
  const g = create();
  expect(g.perform(move(g, 1, 'place', 'console').key).ok).toBe(true);
  return g;
}
it('changes both rooms atomically, retaining copy, look and inventory through reload and replay', () => {
  const g = create();
  const look = { topStyle: 'blazer', outfitColor: 'olive', leftCuffPct: 27, rightCuffPct: 8, jacketOpenPct: 0 };
  expect(applyPieceLook(g, planPieceLook(g, 1, look)!)).toBeUndefined();
  expect(g.perform(move(g, 1, 'place', 'console').key).ok).toBe(true);
  const inv = { ...g.player.inventory },
    n = g.log.length;
  const key = deliver(g, 'bedroom', 'dresser')!.key;
  expect(g.perform(key).ok).toBe(true);
  expect(g.perform(key).ok).toBe(false);
  expect(g.log.slice(n).filter((e) => e.type === 'style.move-piece' || e.type === 'room.enter')).toHaveLength(1);
  for (const game of [g, Game.load(content, g.save()).game]) {
    expect(currentRoomOf(game)?.id).toBe('bedroom');
    expect(currentSpotOf(game)?.id).toBe(defaultSpotOfRoom(currentRoomOf(game))?.id);
    expect(game.player.inventory).toEqual(inv);
    expect(garmentPieces(game).find((p) => p.serial === 1)).toMatchObject({
      here: true,
      look,
      interior: 'bedroom',
      surface: 'dresser',
      owner: g.player.id,
    });
  }
  enterRoom(g, g.player.location, 'living');
  expect(g.perform(move(g, 2, 'place').key).ok).toBe(true);
  expect(deliver(g, 'bedroom', 'dresser', 2)?.enabled).toBe(false);
  expect(deliver(g, 'living', undefined, 2)).toBeUndefined();
  expect(g.perform(deliver(g, 'bathroom', undefined, 2)!.key).ok).toBe(true);
  expect(garmentPieces(g).find((p) => p.serial === 2)).toMatchObject({ here: true, interior: 'bathroom' });
  replay(g);
});
it('invalidates a remote furniture choice when it is packed', () => {
  const g = ready();
  g.give(g.player.id, 'study-desk', 1);
  expect(placeFurnitureInRoom(g, g.player.id, g.player.location, 'study-desk', 'bedroom').ok).toBe(true);
  const option = deliver(g, 'bedroom', 'home:study-desk')!;
  expect(option.enabled).toBe(true);
  expect(packUpFurniture(g, g.player.location, 'study-desk').ok).toBe(true);
  expect(g.perform(option.key).ok).toBe(false);
  expect(currentRoomOf(g)?.id).toBe('living');
  expect(garmentPieces(g).find((p) => p.serial === 1)?.surface).toBe('console');
  replay(g);
});
it('keeps pickup available if the source room pack disappears', () => {
  const g = ready(),
    place = g.place(g.player.location);
  const old = deliver(g, 'bedroom', 'dresser')!.key;
  place.rooms = roomsOfPlace(place).filter((r) => r.id !== 'living');
  expect(g.perform(old).ok).toBe(false);
  expect(g.perform(move(g, 1, 'collect').key).ok).toBe(true);
  expect(garmentPieces(g).find((p) => p.serial === 1)).toMatchObject({ kind: 'person', at: g.player.id });
});
it('keeps identically named room spots separate and rejects ambiguous room ids', () => {
  const g = ready(),
    place = g.place(g.player.location);
  const rooms = roomsOfPlace(place);
  place.rooms = rooms.map((r) => (r.id === 'bedroom' ? { ...r, tags: ['relax'] } : r));
  const key = deliver(g, 'bedroom', 'console')!.key;
  expect(g.perform(key).ok).toBe(true);
  expect(garmentSurfaces(g, 'living').find((s) => s.id === 'console')?.occupied).toBe(false);
  expect(garmentSurfaces(g, 'bedroom').find((s) => s.id === 'console')?.occupied).toBe(true);
  place.rooms = [...rooms, rooms[0]!];
  expect(garmentRooms(g)).toEqual([]);
});
it.each(['living', 'bedroom'])('respects one-sided passage restrictions in %s', (id) => {
  const g = ready(),
    place = g.place(g.player.location),
    key = deliver(g, 'bathroom')!.key;
  place.rooms = roomsOfPlace(place).map((r) =>
    r.id === id ? { ...r, tags: [...(r.tags ?? []), 'garment-door-closed:' + (id === 'living' ? 'bedroom' : 'living')] } : r,
  );
  expect(deliver(g, 'bedroom', 'dresser')?.enabled).toBe(false);
  expect(garmentRooms(g).find((d) => d.id === 'bathroom')?.doors).toBeUndefined();
  expect(g.perform(key).ok).toBe(false);
  expect(deliver(g, 'kitchen')?.enabled).toBe(true);
});
it('fits every directed pair in the four-room flat, including both directions through three doors', () => {
  const g = create(),
    place = g.place(g.player.location);
  const plan = floorplanOfPlace(place)!;
  let paths = 0;
  for (const r of plan.rooms) {
    expect(enterRoom(g, place.id, r.room.id) || currentRoomOf(g)?.id === r.room.id).toBe(true);
    const space = garmentSpace(r.room.name, r.room.kind, r.w / r.h, garmentTargets(garmentSurfaces(g), [], r.room, r))!;
    const project = projectHome(g, space);
    for (const from of space.anchors)
      for (const dest of garmentRooms(g))
        for (const to of [...dest.targets, { id: '' }]) {
          const path = project(from.id, dest.id, to.id)!;
          expect(path.rooms.length).toBe(dest.doors!.length + 1);
          for (let i = 1; i < path.rooms.length; i++) {
            const a = path.rooms[i - 1]!,
              b = path.rooms[i]!,
              exit = a.openings.at(-1)!,
              entry = b.openings[0]!;
            expect(a.x + exit.x).toBeCloseTo(b.x + entry.x);
            expect(a.z + exit.z).toBeCloseTo(b.z + entry.z);
          }
          paths++;
        }
  }
  expect(paths).toBe(36);
});
it.each([
  ['bedroom', 'dresser', false],
  ['bathroom', '', false],
  ['kitchen', '', true],
] as const)(
  'takes one held mesh through to %s',
  (target, surface, skipWalk) => {
    const g = ready(),
      room = currentRoomOf(g)!;
    const plan = floorplanOfPlace(g.place(g.player.location))!.rooms.find((p) => p.room.id === room.id)!;
    const space = garmentSpace(room.name, room.kind, plan.w / plan.h, garmentTargets(garmentSurfaces(g), garmentPieces(g), room, plan))!;
    const at = space.anchors.find((a) => a.id === 'console')!;
    const project = projectHome(g, space);
    const j = project('console', target, surface)!;
    expect(j.rooms.length).toBe(target === 'bathroom' ? 3 : 2);
    expect(project('console', target, surface)).toEqual(j);
    const route = journeyRoute(j);
    const last = j.rooms.at(-1)!;
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer', topLayer: 'removed' }), render);
    try {
      const motion = roomMotion(rig, { space, id: at.id, serial: 1, skipWalk }, placementMotion(rig, 'surface', at.height, 0));
      for (let i = 0; i < 22; i++) motion.step(0.1);
      const cloth = rig.root.getObjectByName('jacket_in_motion') as T.Mesh;
      expect(motion.travel(surface, j)).toBe(true);
      let state = motion.step(0);
      expect(state.held).toBe(skipWalk);
      for (let t = 0; t < route.duration * 2 && !state.held; t += 0.06) {
        state = motion.step(0.06);
        expect(motion.blocked, JSON.stringify(motion.position)).toBe(false);
        expect(cloth.visible).toBe(true);
      }
      expect(state.held).toBe(true);
      expect(rig.root.getObjectByName('jacket_in_motion')).toBe(cloth);
      motion.decide('place');
      for (let i = 0; i < 22; i++) state = motion.step(0.1);
      expect(state.result).toBe('placed');
      const box = new T.Box3().setFromObject(cloth, true);
      const center = box.getCenter(new T.Vector3()).applyMatrix4(interiorTransform(at).invert());
      expect(Math.abs(box.min.y - j.dest.height)).toBeLessThan(0.04);
      expect(Math.hypot(center.x - j.dest.x - last.x, center.z - j.dest.z - last.z)).toBeLessThan(0.08);
      expect(currentRoomOf(g)?.id).toBe('living');
    } finally {
      rig.dispose();
    }
  },
  20000,
);
function extended(n: number, from: number) {
  const g = create(),
    place = g.place(g.player.location),
    base = roomsOfPlace(place);
  place.rooms = Array.from({ length: n }, (_, i) => ({ ...base[i % base.length]!, id: 'room-' + i }));
  const room = place.rooms[from]!;
  enterRoom(g, place.id, room.id);
  const plan = floorplanOfPlace(place)!.rooms[from]!;
  const space = garmentSpace(room.name, room.kind, plan.w / plan.h, garmentTargets(garmentSurfaces(g), [], room, plan))!;
  return { g, space, place };
}
it('tries loop-free routes in door count order, including longer routes, respecting both sides of a closure', () => {
  const { g, place } = extended(6, 1);
  const routes = () => Array.from(garmentDoorRoutes(g, 'room-5'));
  const paths = routes();
  expect(paths[0]).toEqual(garmentRooms(g).find((r) => r.id === 'room-5')!.doors);
  expect(paths.map((p) => p.length)).toEqual([2, 2, 4]);
  expect(routes()).toEqual(paths);
  for (const path of paths) {
    let id = 'room-1';
    const visited = new Set([id]);
    for (const d of path) {
      expect([d.a, d.b]).toContain(id);
      id = d.a === id ? d.b : d.a;
      expect(visited.has(id)).toBe(false);
      visited.add(id);
    }
    expect(id).toBe('room-5');
  }
  place.rooms![4]!.tags = ['garment-door-closed:room-1'];
  expect(routes().map((r) => r.length)).toEqual([2, 4]);
  place.rooms![5]!.tags = ['garment-door-closed'];
  expect(routes()).toEqual([]);
});
it('takes a longer open route if both shorter chains have impassable intermediate rooms', () => {
  const { g, space, place } = extended(6, 1);
  place.rooms![4]!.tags = ['garment-door-closed:room-1'];
  const room = place.rooms![2]!;
  room.spots = Array.from({ length: 21 }, (_, i) => ({
    id: 'table-' + i,
    name: 'Table ' + i,
    tags: ['garment-surface'],
    rx: 0.5,
    ry: 0.5,
    posture: 'stand' as const,
    capacity: 1,
  }));
  const plan = projectHome(g, space);
  expect(plan('counter', 'room-5', 'counter')?.roomIds).toEqual(['room-1', 'room-0', 'room-3', 'room-4', 'room-5']);
  expect(plan.inspect('counter', 'room-2', '').reason).toContain('3D layout');
  place.rooms![5]!.tags = ['garment-door-closed'];
  expect(projectHome(g, space).inspect('counter', 'room-5', '').reason).toContain('No open doorway');
});
it.each([
  [6, 1, 5, true],
  [7, 3, 6, false],
  [7, 6, 3, false],
  [8, 6, 1, true],
  [9, 3, 7, true],
] as const)('fits former blocked projection in a %i room home from %i to %i', (n, from, to, alternative) => {
  const { g, space } = extended(n, from);
  const project = projectHome(g, space);
  const target = garmentRooms(g).find((r) => r.id === 'room-' + to)!;
  const world = JSON.stringify(g.world);
  for (const a of space.anchors)
    for (const t of [...target.targets, { id: '' }]) {
      const j = project(a.id, target.id, t.id)!;
      expect(j.alternative).toBe(alternative);
      expect(project(a.id, target.id, t.id)).toEqual(j);
      expect(j.roomIds.at(-1)).toBe(target.id);
      for (const [index, r] of j.rooms.entries())
        for (const other of j.rooms.slice(index + 1)) {
          expect(
            Math.abs(r.x - other.x) >= (r.space.width + other.space.width) / 2 - 1e-6 ||
              Math.abs(r.z - other.z) >= (r.space.depth + other.space.depth) / 2 - 1e-6,
          ).toBe(true);
        }
    }
  expect(JSON.stringify(g.world)).toBe(world);
});
it('batches only visible parts, retains exact transforms and colors after resizing, and shares stage resources', () => {
  const { g, space } = extended(6, 1);
  const journey = projectHome(g, space)('counter', 'room-5', 'counter')!;
  const at = space.anchors.find((a) => a.id === 'counter')!;
  const eye = new T.Vector3(3.6, 2.03, 1.74);
  const resources: { dispose(): void }[] = [];
  const stage = {
    scene: new T.Scene(),
    own: <U extends { dispose(): void }>(r: U) => {
      resources.push(r);
      return r;
    },
  };
  const original = buildGarmentInterior(stage, space, eye, { at, serial: 1 }).group;
  const { group, prepare } = buildJourneyInterior(stage, journey.rooms, eye, at, 1, original);
  expect(resources).toHaveLength(4);
  expect(original.visible).toBe(false);
  expect(group.geometry).toBe(original.geometry);
  expect(group.material).toBe(original.material);
  const reference = journey.rooms.map((section) => buildGarmentInterior(stage, section.space, eye, { section, at, serial: 1 }).group);
  for (const mesh of reference) mesh.geometry.computeBoundingBox();
  const total = reference.reduce((sum, r) => sum + r.count, 0);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  const frame = interiorTransform(at);
  let max = 0,
    min = total;
  for (const p of [...journey.points, ...journey.points.slice().reverse()]) {
    const point = new T.Vector3(p.x, 0.88, p.z).applyMatrix4(frame);
    cam.position.copy(point).add(eye);
    cam.lookAt(point);
    for (const aspect of [0.5, 1.8, 12]) {
      cam.left = -aspect;
      cam.right = aspect;
      cam.updateProjectionMatrix();
      prepare(cam);
      const version = group.instanceMatrix.version;
      prepare(cam);
      expect(group.instanceMatrix.version).toBe(version);
      const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      let count = 0;
      for (const mesh of reference)
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          if (!frustum.intersectsBox(mesh.geometry.boundingBox!.clone().applyMatrix4(matrix).expandByScalar(0.001))) continue;
          mesh.getColorAt(i, color);
          expect(group.instanceMatrix.array.slice(count * 16, (count + 1) * 16)).toEqual(new Float32Array(matrix.elements));
          expect(group.instanceColor!.array.slice(count * 3, (count + 1) * 3)).toEqual(new Float32Array(color.toArray()));
          count++;
        }
      expect(group.count).toBe(count);
      max = Math.max(count, max);
      min = Math.min(min, count);
    }
  }
  expect(min).toBeLessThan(max);
  expect(max).toBeLessThanOrEqual(total);
  for (const r of resources) r.dispose();
});

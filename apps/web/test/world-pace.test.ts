import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { asWorn, BUNDLED_MODS, DEFAULT_MODS, Traffic, worldMapChunkDb, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import { resolveActorPaletteForWorld, WorldPalettes } from '../src/components/world/world-stage-state';
import { ANATOMY_DETAIL_PRESETS } from '../src/lib/rig3d/anatomy-detail';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { drawingNow } from '../src/lib/world/actor-billboard-2d';
import { buildEyewear, joinEyewear } from '../src/lib/rig3d/eyewear';
import type { AnimalShape } from '../src/lib/world/animal-body';
import { AnimalMesh } from '../src/lib/world/animal-mesh';
import { animalPace, Animals3D } from '../src/lib/world/animals-3d';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { nightOver } from '../src/components/world/prop-paint-2d';
import { finishNeedsPicture } from '../src/components/world/world-backdrop-2d';
import { NightWash } from '../src/lib/world/night-wash';
import { Forerunners } from '../src/lib/world/shaders-ready';
import { shadowMarks } from '../src/lib/world/illustrated-2d-renderer';
import { FarMountains } from '../src/lib/world/skyline';
import { LooseThings3D } from '../src/lib/world/loose-things-3d';
import { StreetMovers3D, throwsShadow, withLand } from '../src/lib/world/street-movers-3d';
import { box, type PropPart } from '../src/lib/world/prop-parts';
import type { StreetMover } from '../src/lib/world/street-traffic';
import { strungObject } from '../src/lib/world/power-scene';
import { canHidePeople, overOpenHouse, wireCrossesHouse } from '../src/lib/world/street-scene';

function createLindenGame(seed = 42) {
  const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
  const scenario = content.scenarios.all()[0]!.id;
  return {
    content,
    game: Game.create(content, scenario, {
      player: { name: 'Robin', age: 24, pronouns: 'they', visualLook: { speciesModel: 'anthro-canine' } },
      seed,
    }),
  };
}

const shape = {
  tubes: [
    {
      c: '#805030',
      pts: [
        [0, 0.5, -0.4, 0.2],
        [0, 0.6, 0.4, 0.2],
      ],
    },
  ],
  marks: [],
} as unknown as AnimalShape;
const beast = (id: string, x: number, z = 0) => ({ id, x, y: 0, z, yawRad: 0, shape });

describe('animals cost only what is seen of them', () => {
  it('leaves those out of the picture alone, and shows them the moment they come into it', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const animals = new Animals3D();
    const shaped = vi.spyOn(AnimalMesh.prototype, 'set');
    const list = [beast('near', 3), beast('ahead', 20), beast('behind', -20)];
    const view = { x: 0, z: 0, sees: (x: number) => x > 0 };
    expect(animals.update(list, mats, view)).toBe(true);
    expect(animals.group.children).toHaveLength(2);
    shaped.mockClear();
    for (let i = 0; i < 8; i++) animals.update(list, mats, view);
    // Every picture for the near one, every other for the one farther off.
    expect(shaped).toHaveBeenCalledTimes(12);
    shaped.mockClear();
    animals.update([beast('behind', -20)], mats, { ...view, sees: () => true });
    expect(shaped).toHaveBeenCalledTimes(1);
    expect(animals.group.children).toHaveLength(1);
    // Nobody in the picture: nothing to draw anew.
    animals.update([beast('behind', -20)], mats, { ...view, sees: () => false });
    expect(animals.update([beast('behind', -20)], mats, { ...view, sees: () => false })).toBe(false);
    shaped.mockRestore();
    animals.clear();
    mats.dispose();
  });

  it('moves the near ones smoothest', () => {
    expect([5, 20, 40, 90].map(animalPace)).toEqual([1, 2, 4, 8]);
  });
});

describe('things along the street', () => {
  it('come off a house that is cut open, a meter only from its own wall', () => {
    const house = [{ x: 0, z: 0, w: 10, d: 8 }];
    expect(overOpenHouse({ kind: 'street-lamp', x: 2, z: 12 }, house)).toBe(true);
    expect(overOpenHouse({ kind: 'street-lamp', x: 20, z: 12 }, house)).toBe(false);
    expect(overOpenHouse({ kind: 'gas-meter', x: 2, z: 4.5 }, house)).toBe(true);
    expect(overOpenHouse({ kind: 'gas-meter', x: 2, z: 12 }, house)).toBe(false);
    // A wire that crosses the house, hung between poles far to either side.
    const pole = (x: number) => ({ x, z: 6, y: 0, alongX: true, kind: 'pole' as const });
    const wire = (from: number) => strungObject('w', { line: 'l', from: 0, to: 1, a: pole(from), b: pole(from + 50) });
    expect(overOpenHouse(wire(-1), house)).toBe(true);
    expect(overOpenHouse(wire(19), house)).toBe(false);
  });
});

describe('what makes way for somebody behind it', () => {
  it('is a house or a town wall, and not a milestone', () => {
    expect(canHidePeople({ kind: 'building', w: 8, d: 6, h: 5 })).toBe(true);
    expect(canHidePeople({ kind: 'old-stone', w: 90, d: 1.5, h: 4.4 })).toBe(true);
    expect(canHidePeople({ kind: 'old-stone', w: 0.2, d: 0.2, h: 0.75 })).toBe(false);
    expect(canHidePeople({ kind: 'tree', w: 3, d: 3, h: 6 })).toBe(false);
  });
});

describe('wires in front of an opened house', () => {
  const pole = (x: number, z: number) => ({ x, z, y: 0, alongX: true, kind: 'pole' as const });
  const house = { x: 0, y: 0, z: 0, w: 30, d: 20 };
  const cam = { x: 0, y: 0.4, z: 0.92 };
  const wireAt = (z: number) => strungObject('w', { line: 'l', from: 0, to: 1, a: pole(-20, z), b: pole(20, z) });
  it('come off it where the eye passes them on its way in, however far off they hang', () => {
    // Seen from low down, a wire 7 m up and 20 m in front is drawn across the floor.
    expect(wireCrossesHouse(wireAt(20), house, cam)).toBe(true);
    expect(wireCrossesHouse(wireAt(45), house, cam)).toBe(false);
    // From straight above it hangs beside the house.
    expect(wireCrossesHouse(wireAt(20), house, { x: 0, y: 1, z: 0 })).toBe(false);
    // Behind the house nothing is in the way.
    expect(wireCrossesHouse(wireAt(-30), house, cam)).toBe(false);
  });
});

describe('glasses in the street', () => {
  it('are two pieces, with every wire still in them', () => {
    const v = (x: number) => new THREE.Vector3(x, 0, 0.08);
    const glasses = buildEyewear(
      'round',
      v(-0.03),
      v(0.03),
      0.08,
      undefined,
      (g) => g,
      (m) => m,
    );
    const count = () => glasses.children.reduce((n, m) => n + (m as THREE.Mesh).geometry.getAttribute('position').count, 0);
    const before = count();
    expect(glasses.children.length).toBeGreaterThan(5);
    joinEyewear(glasses, (g) => g);
    expect(glasses.children.map((c) => c.name).sort()).toEqual(['glasses_frame', 'glasses_lenses']);
    expect(count()).toBe(before);
  });
});

describe('somebody in the street', () => {
  const look = (extra = {}): RigPalette =>
    rigPaletteFromVisualSpec(
      { topStyle: 'tee', bottomStyle: 'jeans', hairBangs: 'curtain', hairBack: 'mid-back', ...extra },
      { actorId: 'p', age: 27, dressState: 'clothed' },
    );
  const figure = (worldClothed: boolean) => buildProceduralAnimeRig(look(), undefined, { detailPreset: ANATOMY_DETAIL_PRESETS.low, worldClothed });
  const hairOf = (rig: ReturnType<typeof figure>) => {
    const parts: THREE.Mesh[] = [];
    rig.root.getObjectByName('hair_group')!.traverse((o) => o instanceof THREE.Mesh && parts.push(o));
    const locks = parts.filter((m) => !m.userData.isOutline && m.name !== 'hair_cap');
    const lines = parts.filter((m) => m.userData.isOutline);
    const inked: string[] = [];
    let points = 0;
    for (const m of locks) {
      const ink = m.geometry.getAttribute('aInk') as THREE.BufferAttribute;
      points += m.geometry.getAttribute('position').count;
      for (let i = 0; ink && i < ink.count; i++) inked.push(`${ink.getX(i).toFixed(3)}/${ink.getY(i)}`);
    }
    return { locks, lines, points, inked: inked.sort() };
  };

  it('has hair in a few pieces instead of one for every lock, with every line as it was', () => {
    const [studio, street] = [figure(false), figure(true)];
    const [a, b] = [hairOf(studio), hairOf(street)];
    expect(a.locks.length).toBeGreaterThan(5);
    expect(b.locks.length).toBeLessThan(4);
    expect(b.points).toBe(a.points);
    expect(b.inked).toEqual(a.inked);
    expect(b.lines.length).toBe(b.locks.length + 1);
    for (const l of b.lines) expect(l.userData.sourceMesh).toBeInstanceOf(THREE.Mesh);
    for (let i = 0; i < 70; i++) street.update?.(0.016, i * 0.016);
    expect(hairOf(street).inked).toEqual(a.inked);
    const gone = vi.fn();
    for (const m of b.locks) m.geometry.addEventListener('dispose', gone);
    studio.dispose();
    street.dispose();
    expect(gone).toHaveBeenCalledTimes(b.locks.length);
  });

  it('holds the hair where it was', () => {
    const [studio, street] = [figure(false), figure(true)];
    const box = (rig: ReturnType<typeof figure>) => {
      rig.root.updateMatrixWorld(true);
      const [all, v] = [new THREE.Box3(), new THREE.Vector3()];
      for (const m of hairOf(rig).locks)
        for (let i = 0; i < m.geometry.getAttribute('position').count; i++) all.expandByPoint(m.localToWorld(m.getVertexPosition(i, v)));
      return all;
    };
    const [a, b] = [box(studio), box(street)];
    expect(b.min.distanceTo(a.min)).toBeLessThan(1e-4);
    expect(b.max.distanceTo(a.max)).toBeLessThan(1e-4);
    studio.dispose();
    street.dispose();
  });

  it('keeps moving from afar, and bends the elbows again up close', () => {
    const rig = figure(true);
    rig.setFar!(true);
    for (let i = 0; i < 5; i++) rig.update?.(0.03, i * 0.03);
    rig.setFar!(false);
    expect(() => rig.update?.(0.03, 0.2)).not.toThrow();
    rig.dispose();
  });
});

describe('what people wear', () => {
  it('is worked out once, until the game changes or they do', () => {
    const { game } = createLindenGame(5);
    const kept = new WorldPalettes(asWorn);
    const me = { id: game.player.id, name: game.player.name, kind: 'player' as const, wearMode: 'clothed' as const };
    const first = kept.of(game, 1, me, undefined, false);
    expect(first).toEqual(asWorn(resolveActorPaletteForWorld(game, me, undefined, false)));
    expect(kept.of(game, 1, me, undefined, false)).toBe(first);
    expect(kept.of(game, 2, me, undefined, false)).not.toBe(first);
    expect(kept.of(game, 2, { ...me, motion: 'swimming' as never }, undefined, false)).not.toBe(first);
    expect(kept.of(createLindenGame(6).game, 2, me, undefined, false)).not.toBe(first);
  });

  it('never keeps adult clothes past the switch or for anyone too young', () => {
    const { game } = createLindenGame(5);
    const kept = new WorldPalettes();
    const me = { id: game.player.id, name: game.player.name, kind: 'player' as const, wearMode: 'clothed' as const };
    game.player.age = ADULT_AGE;
    expect(kept.of(game, 1, me, 'uncensored', true).dressState).toBe('uncensored');
    expect(kept.of(game, 1, me, 'uncensored', false).dressState).toBe('clothed');
    game.player.age = ADULT_AGE - 1;
    expect(kept.of(game, 2, me, 'uncensored', true).dressState).toBe('clothed');
  });
});

describe('drawn people', () => {
  it('take turns being drawn again, as often as before unless they are small', () => {
    const times = (id: string, h: number) => {
      const seen = new Set<number>();
      for (let f = 0; f < 240; f++) seen.add(drawingNow(id, f / 240, h));
      return seen.size;
    };
    expect(times('a', 200)).toBeGreaterThanOrEqual(24);
    expect(times('a', 200)).toBeLessThanOrEqual(25);
    expect(times('a', 40)).toBeLessThanOrEqual(13);
    const change = (id: string) => {
      let f = 1;
      while (drawingNow(id, f / 2400, 200) === drawingNow(id, 0, 200)) f++;
      return f;
    };
    expect(new Set(['anna', 'bo', 'cleo', 'dimitri'].map(change)).size).toBeGreaterThan(2);
  });
});

describe('what moves along the street', () => {
  const ball: PropPart = { s: 'ball', x: 0, y: -0.5, z: 0, w: 1, h: 1, d: 1, c: '#cfd4d8' };
  const at = (id: string, x: number, extra: Partial<StreetMover>): StreetMover => ({
    ...{ id, model: 'puff', x, y: 5, z: 2, yawRad: 0, w: 1, d: 1, h: 1, parts: [ball] },
    ...extra,
  });
  const puff = (id: string, x: number, size = 1) => at(id, x, { roll: { turn: 0, up: 0, still: [ball], size } });
  const car = (id: string, x: number) => at(id, x, { model: 'car', parts: [box(0, 0, 0, 1.8, 1.4, 4, '#c65f5f')] });
  const swarmsIn = (m: StreetMovers3D) => {
    const out: THREE.InstancedMesh[] = [];
    m.group.traverseVisible((o) => o instanceof THREE.InstancedMesh && out.push(o));
    return out;
  };

  it('lets smoke thin out as it gets older, soft discs that need no shape of their own', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const movers = new StreetMovers3D();
    const soft: PropPart = { ...ball, smoke: true };
    movers.update(
      Array.from({ length: 20 }, (_, i) => at(`s${i}`, i, { roll: { turn: 0, up: 0, still: [soft, soft], size: 1, fade: 1 - i / 20 } })),
      mats,
    );
    const [smoke, ...others] = swarmsIn(movers);
    expect(others).toHaveLength(0);
    expect(smoke!.material).toBe(mats.smoke);
    expect(mats.smoke.transparent && !mats.smoke.depthWrite).toBe(true);
    expect(smoke!.geometry.getAttribute('position').count).toBe(12);
    const c = new THREE.Color();
    for (const i of [0, 9, 19]) {
      smoke!.getColorAt(i, c);
      expect(c.r).toBeCloseTo(1 - i / 20, 5);
    }
    // At night it doesn't shine.
    mats.setLight(0, false);
    expect(mats.smoke.color.r).toBeLessThan(0.4);
  });

  it('draws all the smoke in one go, each puff where it was and as big as it was', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const movers = new StreetMovers3D();
    const puffs = Array.from({ length: 40 }, (_, i) => puff(`p${i}`, i, 0.5 + i / 40));
    expect(movers.update([car('c', 0), ...puffs], mats)).toBe(true);
    const [smoke, ...others] = swarmsIn(movers);
    expect(others).toHaveLength(0);
    expect(smoke!.count).toBe(40);
    expect(smoke!.castShadow).toBe(false);
    const [m, p, q, size] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    for (const i of [0, 15, 16, 39]) {
      smoke!.getMatrixAt(i, m);
      m.decompose(p, q, size);
      expect(p.x).toBeCloseTo(i, 5);
      expect(p.y).toBeCloseTo(5, 5);
      expect(size.x).toBeCloseTo(0.5 + i / 40, 5);
    }
    movers.update([car('c', 0), ...puffs.slice(0, 3)], mats);
    expect(swarmsIn(movers)[0]!.count).toBe(3);
    // The fire goes out: gone at once, and nothing left to draw anew after that.
    expect(movers.update([car('c', 0)], mats)).toBe(true);
    expect(swarmsIn(movers)).toHaveLength(0);
    expect(movers.update([car('c', 0)], mats)).toBe(false);
    movers.clear();
    expect(movers.group.children).toHaveLength(0);
    mats.dispose();
  });

  it('gives a plume over a power station its shade, but not the smoke of a stove', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const movers = new StreetMovers3D();
    movers.update([puff('a', 0, 9), puff('b', 3, 1)], mats);
    expect(swarmsIn(movers)[0]!.castShadow).toBe(true);
    movers.clear();
    mats.dispose();
    expect([puff('a', 0, 1), puff('a', 0, 9), car('c', 0)].map(throwsShadow)).toEqual([false, true, true]);
    const marks = (x: number) => shadowMarks('noon', { x: 0, y: 0, z: 0 }, 20, [car('c', 1), puff('p', x)].filter(throwsShadow));
    expect(marks(2)).toBe(marks(3));
  });

  it('waits with new smoke until the graphics card is ready for it, but not for good', async () => {
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    for (const settle of ['resolve', 'reject'] as const) {
      const movers = new StreetMovers3D();
      let done = () => {};
      movers.prepare = () => new Promise((yes, no) => (done = () => (settle === 'resolve' ? yes(null) : no(new Error('lost')))));
      expect(movers.update([puff('a', 0)], mats)).toBe(false);
      expect(swarmsIn(movers)).toHaveLength(0);
      done();
      await new Promise((go) => setTimeout(go));
      expect(movers.update([puff('a', 0)], mats)).toBe(true);
      expect(swarmsIn(movers)[0]!.count).toBe(1);
      movers.clear();
    }
    mats.dispose();
  });

  it('leaves out what stands where no ground is drawn, but not what flies there', () => {
    const near = (x: number) => x < 100;
    const list = [
      car('car:1', 5),
      car('car:2', 150),
      puff('chsmoke:1', 150),
      puff('puff:1', 150, 9),
      { ...car('ride:x', 150), spin: 1 },
      car('drone:x', 150),
    ];
    expect(withLand(list, near).map((m) => m.id)).toEqual(['car:1', 'puff:1', 'ride:x', 'drone:x']);

    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    const things = new LooseThings3D();
    const boat = (key: string, x: number) =>
      ({
        key,
        kind: 'vehicle',
        id: key,
        label: 'Boat',
        x,
        y: 0,
        z: 0,
        yawRad: 0,
        w: 1,
        d: 3,
        h: 1,
        parts: [box(0, 0, 0, 1, 1, 3, '#6f4b30')],
      }) as const;
    const boats = [boat('here', 5), boat('far', 150)].map((b) => ({ ...b, parts: [...b.parts] }));
    let land = 100;
    const has = (x: number) => x < land;
    expect(things.update(boats, mats, has)).toBe(true);
    expect(things.group.children).toHaveLength(1);
    expect(things.update(boats, mats, has)).toBe(false);
    land = 200;
    expect(things.update(boats, mats, has)).toBe(true);
    expect(things.group.children).toHaveLength(2);
    things.clear();
    mats.dispose();
  });

  it('looks each tile up once a step, however many cars there are', () => {
    const { game } = createLindenGame(5);
    const traffic = new Traffic(game.world, 3);
    const me = { x: 256, z: 60 };
    traffic.step(0.05, me, [], 8);
    expect(traffic.cars.length).toBeGreaterThan(10);
    const asked = vi.spyOn(worldMapChunkDb, 'getChunk');
    traffic.step(0.05, me, [], 8);
    const tiles = asked.mock.calls.map(([, x, z]) => `${x}:${z}`);
    expect(tiles.length).toBe(new Set(tiles).size);
    asked.mockRestore();
  });
});

describe('the town on the map', () => {
  it('is laid out again when anything it is made from changes, and only then', () => {
    const { world } = createLindenGame(5).game;
    const laid = () => worldMapChunkDb.layout(world);
    let last = laid();
    const same = () => laid() === last;
    const changed = (what: () => void) => {
      what();
      const now = laid();
      const is = now !== last;
      last = now;
      return is && same();
    };
    expect(same()).toBe(true);
    const shop = Object.values(world.places).find((p) => last.places.has(p.id) && p.id !== world.characters[world.playerId]!.homeId)!;
    expect(changed(() => (shop.name = 'The Other Shop'))).toBe(true);
    expect(changed(() => (shop.hidden = true))).toBe(true);
    expect(last.places.has(shop.id)).toBe(false);
    expect(changed(() => (shop.hidden = false))).toBe(true);
    expect(changed(() => (world.characters[world.playerId]!.homeId = shop.id))).toBe(true);
    const district = Object.values(world.districts)[0]!;
    expect(changed(() => (district.ground = 'elsewhere'))).toBe(true);
    expect(changed(() => (district.ground = undefined))).toBe(true);
    world.time += 600;
    expect(same()).toBe(true);
  });
});

it('puts the mountains of a flat view behind all the land, in the same place in the picture', () => {
  const { world } = createLindenGame(5).game;
  const cam = new THREE.OrthographicCamera(-60, 60, 30, -30, 1, 900);
  cam.position.set(0, 75, 249);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const far = new FarMountains();
  const sky = new THREE.Color('#7ca8d4');
  const seen = (behind?: THREE.Vector3) => {
    far.update(world, 0, 0, 0, sky, behind);
    return far.group.position.clone().project(cam);
  };
  const [was, now] = [seen(), seen(cam.getWorldDirection(new THREE.Vector3()))];
  expect(now.x).toBeCloseTo(was.x, 5);
  expect(now.y).toBeCloseTo(was.y, 5);
  // The nearest of the ring is still past the furthest land, and the furthest still in sight.
  expect(far.group.position.distanceTo(cam.position) - 136).toBeGreaterThan(260 + 220);
  expect(far.group.position.distanceTo(cam.position) + 136).toBeLessThan(900);
  far.dispose();
});

describe('the picture in 2D', () => {
  it('has its night put over it on the graphics card, where the canvas would have painted it', () => {
    const wash = new NightWash();
    expect(wash.place(800, 400, nightOver(1, 0.14), [])).toBe(false);
    const dark = nightOver(0.1, 0.14);
    expect(dark).toBeGreaterThan(0.03);
    const lamps = [
      { x: 200, y: 100, r: 40, lies: 0.5 },
      { x: 600, y: 300, r: 80, c: '255, 0, 0' },
    ];
    expect(wash.place(800, 400, dark, lamps)).toBe(true);
    const seen: { left: number; right: number; top: number; low: number; alpha: number; red: number }[] = [];
    const look = {
      autoClear: true,
      render(scene: THREE.Scene, cam: THREE.Camera) {
        expect(this.autoClear).toBe(false);
        scene.updateMatrixWorld();
        for (const m of scene.children as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[]) {
          if (!m.visible) continue;
          const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(m.matrixWorld).project(cam);
          const [a, b] = [at(-1, -1), at(1, 1)];
          const u = m.material.uniforms;
          const px = (v: number) => Math.round((v + 1) * 400);
          const py = (v: number) => Math.round((1 - v) * 200);
          seen.push({ left: px(a.x), right: px(b.x), top: py(a.y), low: py(b.y), alpha: u.uAlpha!.value, red: u.uColour!.value.x });
        }
      },
    };
    wash.render(look as unknown as THREE.WebGLRenderer);
    expect(look.autoClear).toBe(true);
    expect(seen).toEqual([
      { left: 0, right: 800, top: 0, low: 400, alpha: dark, red: 22 / 255 },
      { left: 160, right: 240, top: 80, low: 120, alpha: dark * 0.55, red: 1 },
      { left: 520, right: 680, top: 220, low: 380, alpha: dark * 0.55, red: 1 },
    ]);
    // One lamp fewer: it goes out.
    seen.length = 0;
    wash.place(800, 400, dark, lamps.slice(0, 1));
    wash.render(look as unknown as THREE.WebGLRenderer);
    expect(seen).toHaveLength(2);
    wash.dispose();
  });

  it('is only fetched back for a finish that mixes into it', () => {
    expect((['none', 'comic-frame', 'watercolor-paper', 'pixel-retro', 'pixel-modern'] as const).map(finishNeedsPicture)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
  });
});

it('has the shaders for later made at the start, by things nobody can see', () => {
  const first = new Forerunners();
  const meshes = first.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
  expect(meshes).toHaveLength(4);
  expect(meshes.filter((m) => m instanceof THREE.SkinnedMesh)).toHaveLength(2);
  for (const m of meshes) {
    expect([m.castShadow, m.frustumCulled, (m.material as THREE.Material).shadowSide]).toEqual([true, false, THREE.DoubleSide]);
    m.geometry.computeBoundingBox();
    expect(m.geometry.boundingBox!.getSize(new THREE.Vector3()).length()).toBe(0);
  }
  const scene = new THREE.Scene();
  scene.add(first.group);
  first.dispose();
  expect(scene.children).toHaveLength(0);
});

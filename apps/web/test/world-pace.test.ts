import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ADULT_AGE, Game, loadMods } from '@lifesim/engine';
import { asWorn, BUNDLED_MODS, DEFAULT_MODS, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import { resolveActorPaletteForWorld, WorldPalettes } from '../src/components/world/world-stage-state';
import { ANATOMY_DETAIL_PRESETS } from '../src/lib/rig3d/anatomy-detail';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { drawingNow } from '../src/lib/world/actor-billboard-2d';
import { buildEyewear, joinEyewear } from '../src/lib/rig3d/eyewear';
import type { AnimalShape } from '../src/lib/world/animal-body';
import { AnimalMesh } from '../src/lib/world/animal-mesh';
import { animalPace, Animals3D } from '../src/lib/world/animals-3d';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { overOpenHouse } from '../src/lib/world/street-scene';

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

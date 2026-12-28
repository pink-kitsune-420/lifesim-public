import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildEyewear, joinEyewear } from '../src/lib/rig3d/eyewear';
import type { AnimalShape } from '../src/lib/world/animal-body';
import { AnimalMesh } from '../src/lib/world/animal-mesh';
import { animalPace, Animals3D } from '../src/lib/world/animals-3d';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { overOpenHouse } from '../src/lib/world/street-scene';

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

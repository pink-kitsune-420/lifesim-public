import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

const render = resolveArtStyle('soft-anime-cel').render;
const claws = (spec: Parameters<typeof rigPaletteFromVisualSpec>[0]) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec(spec, { age: 24, dressState: 'clothed' }), render);
  const found: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    if (o.name === 'species_hand_claw') found.push(o as THREE.Mesh);
  });
  return { rig, found };
};

describe('clawed hands', () => {
  it('a furred anthro grows one claw per fingernail, on that finger, and keeps it through motion', () => {
    const { rig, found } = claws({ speciesModel: 'anthro-canine' });
    try {
      expect(found).toHaveLength(10);
      for (const claw of found) expect(claw.parent?.name).toMatch(/^[lr](Thumb|Index|Middle|Ring|Pinky)2$/);
      // Each claw sits at its fingertip: closer to that finger bone than to the hand.
      rig.root.updateMatrixWorld(true);
      for (const claw of found) {
        const tip = claw.getWorldPosition(new THREE.Vector3());
        const finger = claw.parent!.getWorldPosition(new THREE.Vector3());
        const hand = rig.root.getObjectByName(claw.parent!.name[0] + 'Hand')!.getWorldPosition(new THREE.Vector3());
        expect(tip.distanceTo(finger)).toBeLessThan(tip.distanceTo(hand));
        expect(tip.distanceTo(finger)).toBeLessThan(0.07);
      }
      for (let i = 0; i < 10; i++) rig.update(1 / 30, i / 30);
      rig.root.updateMatrixWorld(true);
      for (const claw of found) {
        const box = new THREE.Box3().setFromObject(claw);
        expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.y)).toBe(true);
      }
    } finally {
      rig.dispose();
    }
  });

  it('skin keeps nails: a human, or the same species with a skin surface, has no claws', () => {
    for (const spec of [
      { speciesModel: 'human' },
      { speciesModel: 'anthro-canine', surfaceMedium: 'skin' },
      { speciesModel: 'anthro-equine' },
    ] as const) {
      const { rig, found } = claws(spec);
      try {
        expect(found, spec.speciesModel).toHaveLength(0);
      } finally {
        rig.dispose();
      }
    }
  });

  it('claws leave with the rig', () => {
    const { rig, found } = claws({ speciesModel: 'werewolf' });
    expect(found.length).toBe(10);
    rig.dispose();
    for (const claw of found) expect(claw.parent).toBeNull();
  });
});

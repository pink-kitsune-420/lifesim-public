import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAnimationHook, unregisterRig3DAnimationHook } from '../src/lib/rig3d';

it.each(['merfolk', 'lamia-naga', 'cecaelia', 'arachne-insectoid'] as const)(
  'brings %s smoothly from sleep back to a grounded stance',
  (speciesModel) => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 30, dressState: 'clothed' }));
    try {
      const head = rig.root.getObjectByName('head')!;
      const position = () => head.getWorldPosition(new Vector3());
      rig.setAnimationState!({ bodyLoop: 'sleeping' });
      rig.update(0, 1);
      const rest = position();
      let previous = rest,
        peak = 0;
      rig.setAnimationState!({ bodyLoop: 'idle' });
      for (let i = 1; i <= 45; i++) {
        rig.update(1 / 30, 1 + i / 30);
        const current = position();
        peak = Math.max(peak, previous.distanceTo(current));
        previous = current;
      }
      expect(peak).toBeLessThan(0.16);
      expect(previous.y - rest.y).toBeGreaterThan(0.45);
      expect(Math.abs(Math.min(...rig.getStageContacts!().map((p) => p.y)))).toBeLessThan(0.001);
    } finally {
      rig.dispose();
    }
  },
);

it.each([30, 60])('blends a scoped arm gesture into and out of idle at %i Hz', (fps) => {
  const id = 'test-arm-gesture';
  registerRig3DAnimationHook({
    id,
    label: 'Reach',
    frameScopedTargets: true,
    apply(frame) {
      frame.bonesByName.rUpperArm!.rotation.x -= 1.2;
      frame.bonesByName.rForearm!.rotation.x -= 0.5;
    },
  });
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 30, dressState: 'clothed' }));
  try {
    const hand = rig.root.getObjectByName('rHand')!;
    const position = () => hand.getWorldPosition(new Vector3());
    rig.setAnimationState!({ bodyLoop: 'idle' });
    rig.update(0, 1);
    const rest = position();
    let t = 1,
      previous = rest;
    for (const activeModAnimationId of [id, null]) {
      rig.setAnimationState!({ activeModAnimationId });
      let speed = 0;
      for (let i = 0; i < fps; i++) {
        rig.update(1 / fps, (t += 1 / fps));
        const current = position();
        speed = Math.max(speed, previous.distanceTo(current) * fps);
        previous = current;
      }
      expect(speed).toBeLessThan(5);
      if (activeModAnimationId) expect(previous.distanceTo(rest)).toBeGreaterThan(0.3);
      else expect(previous.distanceTo(rest)).toBeLessThan(0.06);
    }
  } finally {
    rig.dispose();
    unregisterRig3DAnimationHook(id);
  }
});

it('applies spine and tail offsets once per frame and returns to the native rig', () => {
  const id = 'test-centaur-wave';
  registerRig3DAnimationHook({
    id,
    label: 'Wave',
    frameScopedTargets: true,
    apply(frame) {
      frame.bonesByName.taurSpine0!.rotation.x += 0.12;
      frame.bonesByName.taurSpine1!.rotation.x += 0.18;
      frame.bonesByName.tail0!.rotation.x -= 0.38;
    },
  });
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: 'centaur' }, { age: 30, dressState: 'clothed' }));
  try {
    const spine = rig.root.getObjectByName('taurSpine1')!;
    const tail = rig.root.getObjectByName('tail3')!;
    let t = 0;
    rig.setAnimationState!({ bodyLoop: 'idle' });
    rig.update(0, 0);
    const rest = spine.rotation.x;
    let previous = tail.getWorldPosition(new Vector3());
    let peak = 0;
    for (const activeModAnimationId of [id, null]) {
      rig.setAnimationState!({ activeModAnimationId });
      for (let i = 0; i < 60; i++) {
        rig.update(1 / 30, (t += 1 / 30));
        const p = tail.getWorldPosition(new Vector3());
        peak = Math.max(peak, p.distanceTo(previous));
        previous = p;
      }
      expect(spine.rotation.x - rest).toBeCloseTo(activeModAnimationId ? 0.18 : 0, 5);
    }
    expect(peak).toBeLessThan(0.1);
  } finally {
    rig.dispose();
    unregisterRig3DAnimationHook(id);
  }
});

it.each([
  ['harpy-avian', 'avian-wing-flap', 'wingR_3'],
  ['human', 'grimoire', 'rHand'],
  ['human', 'mimic-surprise', 'lHand'],
  ['centaur', 'lounging', 'tail0'],
  ['slime-gelatinous', 'sleeping', 'head'],
] as const)('includes the first and final frame when switching %s to %s', (speciesModel, action, name) => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 30, dressState: 'clothed' }));
  try {
    const bone = rig.root.getObjectByName(name)!;
    let t = 0;
    for (let i = 0; i < 3; i++) rig.update(1 / 30, (t += 1 / 30));
    let previous = bone.getWorldPosition(new Vector3()),
      peak = 0;
    const start = previous;
    let travel = 0;
    for (const bodyLoop of [action, 'idle'] as const) {
      rig.setAnimationState!({ bodyLoop });
      for (let i = 0; i < 50; i++) {
        rig.update(1 / 30, (t += 1 / 30));
        const here = bone.getWorldPosition(new Vector3());
        peak = Math.max(peak, here.distanceTo(previous));
        travel = Math.max(travel, here.distanceTo(start));
        previous = here;
      }
    }
    expect(peak).toBeLessThan(0.2);
    expect(travel).toBeGreaterThan(0.2);
  } finally {
    rig.dispose();
  }
});

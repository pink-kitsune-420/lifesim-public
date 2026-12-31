import { describe, expect, it } from 'vitest';
import { Bone, Mesh, SkinnedMesh, type BufferGeometry } from 'three';
import { resolveArtStyle, type RigPalette } from '@lifesim/bundled';
import { buildChibiHead } from '../src/lib/world/chibi-head';
import { buildChibiRig, CHIBI_SCALE, needsSeatLift, seatLift } from '../src/lib/world/chibi-figure';
import { evaluateUniversalHuman, evaluateUniversalHumanSkeleton } from '../src/lib/rig3d/universal-human-data';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';

const pal: RigPalette = {
  skin: '#e8b596',
  skinShade: '#c48a6c',
  hair: '#3a2418',
  top: '#a63a22',
  topAccent: '#e0a040',
  bottom: '#1c2740',
  shoes: '#e8e8ee',
  aura: '#88aaff',
  outfitKind: 'casual',
  age: 26,
  actorId: 'a',
};
const sound = (g: BufferGeometry) => {
  for (const name of ['position', 'normal', 'color']) expect([...g.attributes[name]!.array].every(Number.isFinite)).toBe(true);
  g.computeBoundingBox();
  return g.boundingBox!;
};
const rigOf = (over: Partial<RigPalette> = {}) =>
  buildChibiRig({ ...pal, ...over }, resolveArtStyle('soft-anime-cel').render, { cel: true, ink: '#2c1b2e', lift: (m) => m });

describe('anime chibi figures', () => {
  it('have a sound head for every hairstyle, kind of head and accessory', () => {
    const heads: Partial<RigPalette>[] = [
      ...(['short', 'side-part', 'bob', 'wavy', 'long', 'curly', 'bun', 'braids', 'buzz'] as const).map((hairStyle) => ({ hairStyle })),
      ...['muzzle-canine', 'muzzle-feline', 'muzzle-lagomorph', 'muzzle-equine', 'snout-draconic', 'kemonomimi'].map((headMorph) => ({ headMorph })),
      ...['round', 'square', 'cat-eye', 'sunglasses'].map((glassesStyle) => ({ glassesStyle })),
      { headphones: true, earrings: 'hoops' },
    ];
    for (const h of heads) {
      const box = sound(buildChibiHead({ ...pal, ...h }));
      expect(box.max.x - box.min.x).toBeGreaterThan(0.4);
      expect(box.max.y).toBeLessThan(0.7);
    }
  });

  it('dress the body in what they wear, every point held by its bones', () => {
    for (const over of [
      {},
      { topStyle: 'dress' },
      { topStyle: 'hoodie', bottomStyle: 'skirt' },
      { bottomStyle: 'shorts', tailStyle: 'fox-brush' },
      { dressState: 'basewear' },
    ]) {
      const rig = rigOf(over);
      const g = (rig.root.getObjectByName('chibi_body') as SkinnedMesh).geometry;
      expect(sound(g).min.y).toBeGreaterThan(-0.02);
      const w = g.attributes.skinWeight!.array;
      for (let i = 0; i < w.length; i += 4) expect(w[i]! + w[i + 1]! + w[i + 2]! + w[i + 3]!).toBeCloseTo(1, 3);
      rig.dispose();
    }
  });

  it('show only themselves, not the rig inside, and stand tall enough for a counter', () => {
    const rig = rigOf();
    rig.root.traverse((o) => {
      if (o instanceof Mesh && !(o instanceof Bone)) expect(o.layers.mask !== 0, o.name).toBe(o.name.startsWith('chibi_'));
    });
    expect(rig.getJointWorldPositions().head!.y).toBeGreaterThan(0.8);
    expect(rig.root.scale.y).toBe(CHIBI_SCALE);
    rig.setHeadVisible?.(false);
    expect(rig.root.getObjectByName('chibi_head')!.visible).toBe(false);
    rig.dispose();
  });

  it('have wings that open in the air, for those who have them', () => {
    expect(rigOf().root.getObjectByName('chibi_wings')).toBeUndefined();
    for (const speciesModel of ['angel', 'dragonkin', 'pixie']) {
      const rig = rigOf({ speciesModel, wingPairs: '1' } as Partial<RigPalette>);
      const wings = rig.root.getObjectByName('chibi_wings')!;
      expect(wings.children.length).toBe(2);
      sound((wings.children[0]!.children[0]!.children[0] as Mesh).geometry);
      const folded = () => Math.abs(wings.children[0]!.rotation.y);
      for (let t = 0; t < 1; t += 0.1) rig.update?.(0.1, t);
      const rest = folded();
      rig.setAnimationState?.({ bodyLoop: 'avian-wing-flap' });
      for (let t = 1; t < 3; t += 0.1) rig.update?.(0.1, t);
      expect(folded()).toBeLessThan(rest - 0.4);
      rig.dispose();
    }
  });

  it('blink', () => {
    const rig = rigOf();
    const face = rig.root.getObjectByName('chibi_face') as Mesh;
    const seen = new Set<unknown>();
    for (let t = 0; t < 5; t += 0.05) {
      rig.update?.(0.05, t);
      seen.add(face.material);
    }
    expect(seen.size).toBe(2);
    rig.dispose();
  });

  it('sit on a seat rather than in it, and stay on the floor otherwise', () => {
    for (const loop of [
      'seated',
      'seated-lean',
      'cross-legged',
      'lounging',
      'lying',
      'lying-reclined',
      'couch-side',
      'couch-sprawl',
      'kneeling',
      'kneel-back',
    ])
      expect(needsSeatLift(loop)).toBe(true);
    for (const loop of ['walk', 'run', 'idle']) expect(needsSeatLift(loop)).toBe(false);
    expect(seatLift('seated', 0.3)).toBeCloseTo(0.24);
    expect(seatLift('seated-lean', 0.3)).toBeCloseTo(0.23);
    expect(seatLift('seated', 0.7)).toBe(0);
    expect(seatLift('walk', 0.3)).toBe(0);
  });

  it('keeps the hidden inner rig light and unexposed across dress states', () => {
    for (const dressState of ['basewear', 'uncensored'] as const) {
      const rig = rigOf({ dressState });
      rig.root.traverse((o) => {
        if (o instanceof Mesh && !(o instanceof Bone)) expect(o.layers.mask !== 0, o.name).toBe(o.name.startsWith('chibi_'));
      });
      rig.setFar?.(false);
      rig.setWet?.(1);
      rig.update?.(0.016, 0.5);
      rig.dispose();
    }
  });

  it('matches full evaluation joint positions with the skeleton-only evaluator and builds no hidden base meshes', () => {
    const render = resolveArtStyle('soft-anime-cel').render;
    const profile = resolveStyleProfile(render);
    const full = evaluateUniversalHuman(pal, render, profile);
    const skel = evaluateUniversalHumanSkeleton(pal, render, profile);
    for (const name of ['hips', 'head', 'lFoot', 'rFoot']) {
      const i = full.asset.meta.boneNames.indexOf(name) * 3;
      expect(Math.abs(skel.joints[i]! - full.joints[i]!)).toBeLessThan(0.01);
      expect(Math.abs(skel.joints[i + 1]! - full.joints[i + 1]!)).toBeLessThan(0.01);
      expect(Math.abs(skel.joints[i + 2]! - full.joints[i + 2]!)).toBeLessThan(0.01);
    }
    const rig = rigOf();
    const meshes: Mesh[] = [];
    rig.root.traverse((o) => {
      if (o instanceof Mesh && !(o instanceof Bone)) meshes.push(o);
    });
    expect(meshes.length).toBeGreaterThan(0);
    expect(meshes.every((m) => m.name.startsWith('chibi_'))).toBe(true);
    rig.dispose();
  });
});

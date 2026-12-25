import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import type { HeadMorphId } from './body-plan';
import type { EvaluatedUniversalHuman } from './universal-human-data';

// Dimensions are metres in the neutral head. The actual tip position is
// evaluated after head proportions, shape controls and facial morphs.
type Muzzle = {
  reach: number;
  width: number;
  height: number;
  depth: number;
  shape: 'canine' | 'feline' | 'equine' | 'bovine' | 'bat' | 'rodent' | 'wolf' | 'mask' | 'reptile' | 'beak';
};

export type HeadMouthTreatment = 'human' | 'snout' | 'beak' | 'creature';

export const muzzleByHead: Partial<Record<HeadMorphId, Muzzle>> = {
  'muzzle-canine': { reach: 0.06, width: 0.017, height: 0.011, depth: 0.01, shape: 'canine' },
  'muzzle-feline': { reach: 0.032, width: 0.013, height: 0.008, depth: 0.008, shape: 'feline' },
  'muzzle-equine': { reach: 0.085, width: 0.0105, height: 0.014, depth: 0.0095, shape: 'equine' },
  bovine: { reach: 0.044, width: 0.022, height: 0.013, depth: 0.01, shape: 'bovine' },
  kobold: { reach: 0.044, width: 0.011, height: 0.0065, depth: 0.0065, shape: 'reptile' },
  'muzzle-lagomorph': { reach: 0.022, width: 0.011, height: 0.008, depth: 0.0085, shape: 'rodent' },
  bat: { reach: 0.012, width: 0.017, height: 0.012, depth: 0.009, shape: 'bat' },
  werewolf: { reach: 0.07, width: 0.019, height: 0.012, depth: 0.012, shape: 'wolf' },
  raccoon: { reach: 0.018, width: 0.014, height: 0.009, depth: 0.009, shape: 'mask' },
  mouse: { reach: 0.012, width: 0.01, height: 0.007, depth: 0.008, shape: 'rodent' },
  rat: { reach: 0.021, width: 0.01, height: 0.007, depth: 0.008, shape: 'rodent' },
  // Long scaled snouts with small nostrils near the tip.
  'snout-draconic': { reach: 0.066, width: 0.011, height: 0.006, depth: 0.006, shape: 'reptile' },
  'snout-reptilian': { reach: 0.056, width: 0.01, height: 0.0055, depth: 0.0055, shape: 'reptile' },
  // A short forward face under a separate beak (no nose pad).
  'beak-avian': { reach: 0.02, width: 0.012, height: 0.008, depth: 0.008, shape: 'beak' },
};

/** Classify whether a head morph renders human lips, a projected snout, a beak, or creature lips. */
export function mouthTreatmentForHead(headMorph: HeadMorphId): HeadMouthTreatment {
  if (headMorph === 'beak-avian') return 'beak';
  if (headMorph in muzzleByHead) return 'snout';
  if (headMorph === 'frog' || headMorph === 'shark' || headMorph === 'insectoid-mandible') return 'creature';
  return 'human';
}

/** Below this much snout an animal head has a human nose and mouth. */
export const HUMAN_MOUTH_BELOW = 0.25;

/** How much of its snout a character shows: 0 for a human face, 1 for the whole of it. */
export function snoutAmount(pal: Pick<RigPalette, 'snoutScale'>, headMorph: HeadMorphId): number {
  if (mouthTreatmentForHead(headMorph) !== 'snout') return 0;
  const amount = Math.max(0, Math.min(1.2, pal.snoutScale ?? 1));
  return amount < HUMAN_MOUTH_BELOW ? 0 : amount;
}

/** The mouth this character has, with their own choice of how much snout to show. */
export function mouthTreatmentOf(pal: Pick<RigPalette, 'snoutScale'>, headMorph: HeadMorphId): HeadMouthTreatment {
  const kind = mouthTreatmentForHead(headMorph);
  return kind === 'snout' && !snoutAmount(pal, headMorph) ? 'human' : kind;
}

export function nasalTip(ev: EvaluatedUniversalHuman) {
  const drop = ev.eyeCenterL.y - ev.bodyPos[ev.asset.lipRings[0]![0]! * 3 + 1]!;
  const tip = new THREE.Vector3(0, ev.eyeCenterL.y - drop * 0.6, -Infinity);
  for (const source of ev.asset.headSrc) {
    const i = source * 3;
    const depth = ev.bodyPos[i + 2]!;
    const level = (ev.eyeCenterL.y - ev.bodyPos[i + 1]!) / drop;
    if (Math.abs(ev.bodyPos[i]!) > ev.headSize * 0.008 || level < 0.38 || level > 0.78 || depth <= tip.z) continue;
    tip.set(0, ev.bodyPos[i + 1]!, depth);
  }
  if (!Number.isFinite(tip.z)) tip.z = ev.bodyPos[ev.asset.lipRings[0]![0]! * 3 + 2]!;
  return tip;
}

// Map the two nostrils in the forward hemisphere. The same contour drives
// the rolled edge, recessed surface and shadow on the inner wall.
export function nasalSurface(profile: Muzzle, color: THREE.Color) {
  const cat = profile.shape === 'feline';
  const bat = profile.shape === 'bat';
  const bovine = profile.shape === 'bovine';
  const rodent = profile.shape === 'rodent';
  const { smoothstep } = THREE.MathUtils;
  const deep = color.clone().multiplyScalar(0.035);
  const rim = color.clone().lerp(new THREE.Color('#f4c8ae'), 0.1);
  const sample = (t: number, u: number) => {
    const a = u * Math.PI * 2;
    const r = Math.sin(t * Math.PI);
    const x = r * Math.cos(a);
    const h = r * Math.sin(a);
    const front = -Math.cos(t * Math.PI);
    const dx = (Math.abs(x) - (bovine ? 0.64 : bat ? 0.47 : 0.54) + (bovine ? 0.16 : 0.08) * h) / (bovine ? 0.2 : 0.215);
    const dy = (h - (bovine ? -0.02 : bat ? -0.19 : 0.07)) / (bovine ? 0.26 : cat ? 0.23 : 0.32);
    const distance = Math.hypot(dx, dy);
    const facing = smoothstep(front, 0.12, 0.44);
    const hollow = (1 - smoothstep(distance, 0.38, 1.08)) * facing;
    const roll = Math.exp(-(((distance - 1.13) / 0.34) ** 2)) * facing;
    const groove = bovine ? Math.exp(-((x / 0.12) ** 2)) * smoothstep(-h, -0.05, 0.55) * facing : 0;
    return { x, h, front, hollow, roll, groove };
  };
  return {
    point(t: number, u: number): [number, number, number] {
      const { x, h, front, hollow, roll, groove } = sample(t, u);
      const flare = bovine ? 1.04 + 0.08 * Math.cos(h * 1.4) : bat ? 1 - h * 0.42 : 1 + h * (cat ? 0.51 : rodent ? 0.14 : 0.29);
      const peak = bat ? 0.72 * Math.max(0, h) ** 2 * Math.exp(-18 * x * x) : 0;
      return [
        profile.width * x * flare,
        profile.height * (h + peak + (bat ? 0 : bovine ? 0.08 * x * x : 0.24 * x * x)),
        profile.depth * (front + 0.115 * roll - 0.36 * hollow - 0.12 * groove),
      ];
    },
    pigment(t: number, u: number, out: THREE.Color) {
      const { h, hollow, roll, groove } = sample(t, u);
      return out
        .copy(color)
        .multiplyScalar(0.94 + h * 0.16 - groove * 0.22)
        .lerp(rim, roll * 0.55)
        .lerp(deep, hollow);
    },
  };
}

// Fit a lateral nostril to the evaluated bridge. Sample the outermost
// triangle along the head's forward axis, including asymmetrical faces.
export function equineWing(profile: Muzzle, ev: EvaluatedUniversalHuman, side: number, origin: THREE.Vector3, skin: THREE.Color) {
  const { headTris, headSrc, lipRings } = ev.asset;
  // Wide-set on the sides of the muzzle tip, as on a horse, not a forward disc.
  const x = side * 0.021 * ev.headSize;
  const drop = ev.eyeCenterL.y - ev.bodyPos[lipRings[0]![0]! * 3 + 1]!;
  const y = ev.eyeCenterL.y - 0.65 * drop;
  const ray = new THREE.Ray(new THREE.Vector3(x, y, ev.eyeCenterL.z + 0.3), new THREE.Vector3(0, 0, -1));
  const hit = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  const vertex = (i: number, v: THREE.Vector3) => v.fromArray(ev.bodyPos, headSrc[headTris[i]!]! * 3);
  let depth = -Infinity;
  for (let i = 0; i < headTris.length; i += 3) {
    vertex(i, a);
    vertex(i + 1, b);
    vertex(i + 2, c);
    if (Math.max(a.y, b.y, c.y) < y || Math.min(a.y, b.y, c.y) > y) continue;
    if (ray.intersectTriangle(a, b, c, false, hit)) depth = Math.max(hit.z, depth);
  }
  const anchor = new THREE.Vector3(x, y, Number.isFinite(depth) ? depth : origin.z).sub(origin);
  const { smoothstep } = THREE.MathUtils;
  const inside = skin.clone().lerp(new THREE.Color('#211317'), 0.99);
  const lip = skin.clone().multiplyScalar(0.47);
  function contour(t: number, u: number) {
    const angle = u * Math.PI * 2;
    const r = Math.sin(t * Math.PI);
    const lateral = r * Math.cos(angle);
    const vertical = r * Math.sin(angle);
    const front = -Math.cos(t * Math.PI);
    const across = (lateral - 0.18 * vertical + 0.21 * vertical * vertical) / (0.51 - vertical * 0.22);
    const along = (vertical - 0.07) / 0.63;
    const distance = Math.hypot(across, along);
    const facing = smoothstep(front, 0.12, 0.58);
    const hollow = (1 - smoothstep(distance, 0.65, 1.04)) * facing;
    const rim = Math.exp(-(((distance - 1.15) / 0.22) ** 2)) * facing;
    return { lateral, vertical, front, hollow, rim };
  }
  return {
    point(t: number, u: number): [number, number, number] {
      const { lateral, vertical, front, hollow, rim } = contour(t, u);
      const dx = profile.width * lateral * (1 - vertical * 0.22);
      const dz = profile.depth * front - 0.006 * hollow + 0.0015 * rim;
      return [
        anchor.x + side * (0.64 * dx + 0.77 * dz) * ev.headSize,
        anchor.y + profile.height * vertical * ev.headSize * ev.scaleY,
        anchor.z + (0.64 * dz - 0.77 * dx - 0.005 * vertical) * ev.headSize,
      ];
    },
    pigment(t: number, u: number, out: THREE.Color) {
      const { front, hollow, rim } = contour(t, u);
      return out
        .copy(skin)
        .lerp(lip, 0.9 * smoothstep(front, 0, 0.9) - 0.23 * rim)
        .lerp(inside, hollow);
    },
  };
}

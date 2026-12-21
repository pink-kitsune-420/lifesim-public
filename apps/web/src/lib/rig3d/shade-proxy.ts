import * as THREE from 'three';
import type { RigStyleProfile, StyleThemeId } from './style-profile';
import { animeProportionAmount } from './anime-body-shape';
import { coveredSkinFaces } from './universal-human-data';

/**
 * Designed shading (Phase 2): anime cel shadows drawn from simple volumes instead of from every polygon.
 *
 * Every rig surface carries `aShadeProxy` (vec4):
 * - xyz: the shading normal of a simple volume at this vertex, in the mesh's bind space, scaled by how strongly the
 *   volume replaces the mesh normal (0..1). The shaders skin it like a normal, so it follows the pose.
 * - w: 1 + shadow bias. Bias +1 keeps a spot in shadow (under the jaw, under the chest, inner thighs, under a hem),
 *   −1 keeps it lit (the face front). The +1 offset makes a missing attribute (WebGL's default 0,0,0,1) neutral.
 *
 * Volumes are fitted to the rig's current rest body on every build and whenever a surface's vertex buffer is replaced
 * (body sliders, the anime body shape, species heads and muzzles, refinement, garments), so they follow the morphs
 * instead of a fixed rest shape. Head: an ellipsoid; trunk: an egg-shaped ellipsoid with a measured cross-section per
 * height; neck and limbs: capsules along their bones; chest and seat: ellipsoids where the body has them. A vertex
 * blends the volumes of its bones by its skin weights, so the joints blend exactly as the skin does.
 */
export const SHADE_PROXY_ATTR = 'aShadeProxy';

/** Painter for the shadow-bias channel: rest position in the rig's bind space → bias to add (−1..1). */
export type ShadowBiasPainter = (x: number, y: number, z: number, mesh: THREE.Mesh) => number;

/** How strongly a style draws designed shading: full for the anime styles, scaled by stylization otherwise. */
export function designedShadingAmount(profile: Pick<RigStyleProfile, 'theme' | 'stylization'>): number {
  if (profile.theme === 'soft-anime-cel' || profile.theme === 'semi-realistic-anime') return 1;
  if (profile.theme === 'editorial-realism') return 0;
  return animeProportionAmount(profile);
}

export interface DesignedShadingStyle {
  /** 0..1, see designedShadingAmount. */
  amount: number;
  /** Where the shadow edge sits on N·L (camera-locked key). */
  threshold: number;
  /** Third tone: a deep core shadow below `threshold - coreGap`, 0 = strict 2-tone. */
  core: number;
  coreGap: number;
  /** Shadow colour as a multiplier on the lit colour (picked per style). */
  shadow: string;
  /** Core shadow multiplier on the shadow colour. */
  coreShadow: string;
}

const STYLE: Record<StyleThemeId, Omit<DesignedShadingStyle, 'amount'>> = {
  'soft-anime-cel': { threshold: 0.1, core: 0, coreGap: 0.55, shadow: '#cdb0d2', coreShadow: '#c8b4cf' },
  'semi-realistic-anime': { threshold: 0.08, core: 1, coreGap: 0.55, shadow: '#d0aab6', coreShadow: '#cbb2c2' },
  'semi-realistic-illustrated': { threshold: 0.02, core: 1, coreGap: 0.5, shadow: '#b4b4d2', coreShadow: '#c0c0d8' },
  'painterly-cozy': { threshold: 0.0, core: 0, coreGap: 0.5, shadow: '#d0ac9e', coreShadow: '#ccb4aa' },
  'editorial-realism': { threshold: 0.0, core: 0, coreGap: 0.5, shadow: '#b4b4c0', coreShadow: '#c0c0c8' },
};

export function designedShadingStyle(profile: Pick<RigStyleProfile, 'theme' | 'stylization'>): DesignedShadingStyle {
  return { amount: designedShadingAmount(profile), ...(STYLE[profile.theme] ?? STYLE['semi-realistic-anime']) };
}

/**
 * The key light, locked to the camera's turn: x toward the camera's right, y world up, z toward the camera
 * (horizontally). From the upper left, in front. It turns with the camera, so the shadow design holds while the
 * character or the camera turns, and stays above in the world, so a low or high shot is still lit from above.
 * Shared by every designed-shading surface so skin and clothes cast one shadow design.
 */
export const DESIGNED_KEY = new THREE.Vector3(-0.56, 0.6, 0.57).normalize();

/**
 * GLSL for the designed tone step. `s` is N·key minus the bias; the edge is about one pixel wide at any resolution
 * (fwidth), so there is no soft gradient band. Returns (lit, aboveCore): 1 lit / 0 shadow, 1 above / 0 in the core.
 */
export const DESIGNED_SHADE_GLSL = /* glsl */ `
// The key in view space: the camera's horizontal right, world up, and the horizontal direction toward the camera.
vec3 designedKeyView(vec3 k) {
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  r = vec3(r.x, 0.0, r.z);
  r = dot(r, r) > 1e-8 ? normalize(r) : vec3(1.0, 0.0, 0.0);
  vec3 b = cross(r, vec3(0.0, 1.0, 0.0));
  return normalize((viewMatrix * vec4(k.x * r + vec3(0.0, k.y, 0.0) + k.z * b, 0.0)).xyz);
}
vec2 designedTone(vec3 n, float bias, vec3 keyView, float threshold, float coreGap, float edge) {
  float s = dot(n, keyView) - bias * 0.55;
  float w = max(fwidth(s) * 0.7, 1e-4);
  w = mix(w, max(w, edge), step(1e-4, edge));
  float lit = smoothstep(threshold - w, threshold + w, s);
  float aboveCore = smoothstep(threshold - coreGap - w, threshold - coreGap + w, s);
  return vec2(lit, aboveCore);
}
`;

/** Vertex code: skin the proxy and pass it on in view space. Needs `attribute vec4 aShadeProxy; varying vec4 vShadeProxy;`. */
export const SHADE_PROXY_VERTEX_GLSL = /* glsl */ `
{
  vec3 spN = aShadeProxy.xyz;
  float spW = length(spN);
  #ifdef USE_SKINNING
  spN = (skinMatrix * vec4(spN, 0.0)).xyz;
  #endif
  vShadeProxy = vec4(spW > 1e-4 ? normalize(normalMatrix * spN) * min(spW, 1.0) : vec3(0.0), aShadeProxy.w - 1.0);
}
`;

// ---------------------------------------------------------------------------------------------------------------
// Volumes

interface Ellipsoid {
  c: THREE.Vector3;
  /** Gradient scale per axis (1/r² up to a common factor). */
  s: THREE.Vector3;
}

interface TrunkFit {
  ax: number;
  yBot: number;
  yTop: number;
  yc: number;
  invRy2: number;
  bins: number;
  rx: Float32Array;
  cz: Float32Array;
  rz: Float32Array;
}

interface BoneVolume {
  kind: 'trunk' | 'head' | 'capsule' | 'mesh';
  weight: number;
  a?: THREE.Vector3;
  b?: THREE.Vector3;
  /** An end bone (toe, fingertip): its capsule is guessed from the parent until fitted to the mesh. */
  terminal?: boolean;
}

export interface ShadeVolumes {
  trunk: TrunkFit | null;
  head: Ellipsoid | null;
  chest: Array<Ellipsoid & { r: number; prot: number }>;
  seat: Array<Ellipsoid & { r: number; prot: number }>;
  /** Chin point and neck axis for the under-jaw bias. */
  chin: THREE.Vector3 | null;
  thighs: Array<{ hip: THREE.Vector3; knee: THREE.Vector3; side: number }>;
  /** End-bone capsules fitted to the skin they carry, by bone name. */
  tips: Map<string, { a: THREE.Vector3; b: THREE.Vector3 }>;
}

const TRUNK_BONES = new Set(['hips', 'spine', 'chest', 'lShoulder', 'rShoulder', 'lumbarFlex', 'ribCageL', 'ribCageR']);
const LIMB_CHILD: Record<string, string> = {
  neck: 'head',
  lUpperArm: 'lForearm',
  rUpperArm: 'rForearm',
  lForearm: 'lHand',
  rForearm: 'rHand',
  lHand: 'lMiddle1',
  rHand: 'rMiddle1',
  lThigh: 'lShin',
  rThigh: 'rShin',
  lShin: 'lFoot',
  rShin: 'rFoot',
  lFoot: 'lToe',
  rFoot: 'rToe',
};
const FINGER = /^[lr](Thumb|Index|Middle|Ring|Pinky)\d$/;

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function restBonePositions(skeleton: THREE.Skeleton): THREE.Vector3[] {
  const m = new THREE.Matrix4();
  return skeleton.boneInverses.map((inv) => new THREE.Vector3().setFromMatrixPosition(m.copy(inv).invert()));
}

function boneWeightOf(name: string): number {
  if (FINGER.test(name)) return 0.5;
  if (/^[lr]Hand$/.test(name)) return 0.7;
  if (/^[lr](Foot|Toe)$/.test(name)) return 0.6;
  if (/wing/i.test(name)) return 0.15;
  return 1;
}

/** One volume per bone of a skeleton (soft-tissue slots take their parent's). */
function boneVolumes(skeleton: THREE.Skeleton, rest: THREE.Vector3[]): BoneVolume[] {
  const index = new Map(skeleton.bones.map((b, i) => [b, i]));
  const byName = new Map<string, number>();
  skeleton.bones.forEach((b, i) => {
    if (!byName.has(b.name)) byName.set(b.name, i);
  });
  const vols: BoneVolume[] = [];
  const resolve = (i: number, depth = 0): BoneVolume => {
    const bone = skeleton.bones[i]!;
    const name = bone.name;
    if ((name.startsWith('soft_') || name === 'soft_slot') && depth < 4) {
      const p = bone.parent ? index.get(bone.parent as THREE.Bone) : undefined;
      if (p !== undefined) return resolve(p, depth + 1);
    }
    if (TRUNK_BONES.has(name)) return { kind: 'trunk', weight: 1 };
    if (name === 'head') return { kind: 'head', weight: 1 };
    const a = rest[i]!;
    let b: THREE.Vector3 | undefined;
    const named = LIMB_CHILD[name];
    if (named && byName.has(named)) b = rest[byName.get(named)!];
    if (!b) {
      // The farthest child bone, else continue the parent's direction.
      let best = -1;
      for (const ch of bone.children) {
        const ci = index.get(ch as THREE.Bone);
        if (ci === undefined) continue;
        const d = rest[ci]!.distanceTo(a);
        if (d > best && d > 1e-4) {
          best = d;
          b = rest[ci];
        }
      }
    }
    let terminal = false;
    if (!b) {
      const pi = bone.parent ? index.get(bone.parent as THREE.Bone) : undefined;
      if (pi !== undefined) {
        const pa = rest[pi]!;
        const dir = a.clone().sub(pa);
        const len = Math.max(dir.length(), 0.02);
        b = a.clone().add(dir.normalize().multiplyScalar(len * 0.8));
        terminal = true;
      }
    }
    if (!b || b.distanceTo(a) < 1e-4) return { kind: 'mesh', weight: 0 };
    return { kind: 'capsule', weight: boneWeightOf(name), a, b, terminal };
  };
  for (let i = 0; i < skeleton.bones.length; i++) vols.push(resolve(i));
  return vols;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/**
 * Fits each end bone's capsule (toes, fingertips) to the skin it carries: the axis runs from the joint toward the
 * middle of that skin and stops one radius short of its far end, so the tip rounds off like the mesh does.
 */
function fitTipCapsules(torso: THREE.SkinnedMesh, vb: BoneVolume[], out: ShadeVolumes['tips']) {
  const geo = torso.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sW = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  const pts = new Map<number, number[]>();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    for (let k = 0; k < 4; k++) {
      const bi = sIdx.getComponent(i, k);
      if (sW.getComponent(i, k) < 0.6 || !vb[bi]?.terminal) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(torso.bindMatrix);
      let list = pts.get(bi);
      if (!list) pts.set(bi, (list = []));
      list.push(p.x, p.y, p.z);
    }
  }
  const bones = torso.skeleton.bones;
  for (const [bi, list] of pts) {
    const n = list.length / 3;
    const v = vb[bi]!;
    if (n < 8) continue;
    const a = v.a!;
    const c = new THREE.Vector3();
    for (let i = 0; i < list.length; i += 3) ((c.x += list[i]!), (c.y += list[i + 1]!), (c.z += list[i + 2]!));
    c.multiplyScalar(1 / n);
    const dir = c.clone().sub(a);
    if (dir.lengthSq() < 1e-10) continue;
    dir.normalize();
    let tMax = 0;
    const radii: number[] = [];
    for (let i = 0; i < list.length; i += 3) {
      p.set(list[i]!, list[i + 1]!, list[i + 2]!).sub(a);
      const t = p.dot(dir);
      tMax = Math.max(tMax, t);
      radii.push(p.addScaledVector(dir, -t).length());
    }
    radii.sort((x, y) => x - y);
    const r = radii[Math.floor(radii.length / 2)]!;
    out.set(bones[bi]!.name, { a: a.clone(), b: a.clone().addScaledVector(dir, Math.max(1e-3, tMax - r)) });
  }
}

function capsuleNormal(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3) {
  _v.subVectors(b, a);
  const t = Math.min(1, Math.max(0, _w.subVectors(p, a).dot(_v) / Math.max(_v.lengthSq(), 1e-9)));
  return out.copy(a).addScaledVector(_v, t).sub(p).negate();
}

function ellipsoidNormal(p: THREE.Vector3, e: Ellipsoid, out: THREE.Vector3) {
  return out.set((p.x - e.c.x) * e.s.x, (p.y - e.c.y) * e.s.y, (p.z - e.c.z) * e.s.z);
}

function trunkNormal(p: THREE.Vector3, t: TrunkFit, out: THREE.Vector3) {
  const f = Math.min(t.bins - 1, Math.max(0, ((p.y - t.yBot) / (t.yTop - t.yBot)) * (t.bins - 1)));
  const i0 = Math.floor(f);
  const i1 = Math.min(t.bins - 1, i0 + 1);
  const k = f - i0;
  const rx = t.rx[i0]! * (1 - k) + t.rx[i1]! * k;
  const rz = t.rz[i0]! * (1 - k) + t.rz[i1]! * k;
  const cz = t.cz[i0]! * (1 - k) + t.cz[i1]! * k;
  return out.set((p.x - t.ax) / (rx * rx), (p.y - t.yc) * t.invRy2, (p.z - cz) / (rz * rz));
}

/**
 * Fits the trunk, head, chest and seat volumes to a rig's body. `torso` is torso_skin (bind space = its positions under
 * its bind matrix); `head` carries the head ellipsoid in `userData.shadeHead` (see buildHeadGeometry).
 */
export function fitShadeVolumes(torso: THREE.SkinnedMesh, head: THREE.SkinnedMesh | null): ShadeVolumes {
  const skeleton = torso.skeleton;
  const rest = restBonePositions(skeleton);
  const at = (name: string) => {
    const i = skeleton.bones.findIndex((b) => b.name === name);
    return i >= 0 ? rest[i]! : null;
  };
  const hips = at('hips');
  const neck = at('neck');
  const chestJ = at('chest');
  const vols: ShadeVolumes = { trunk: null, head: null, chest: [], seat: [], chin: null, thighs: [], tips: new Map() };
  const geo = torso.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sW = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  const isTrunk = new Uint8Array(skeleton.bones.length);
  const vb = boneVolumes(skeleton, rest);
  vb.forEach((v, i) => (isTrunk[i] = v.kind === 'trunk' ? 1 : 0));
  const p = new THREE.Vector3();
  const trunkPts: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    let tw = 0;
    for (let k = 0; k < 4; k++) if (isTrunk[sIdx.getComponent(i, k)]) tw += sW.getComponent(i, k);
    if (tw < 0.6) continue;
    p.fromBufferAttribute(pos, i).applyMatrix4(torso.bindMatrix);
    trunkPts.push(p.x, p.y, p.z);
  }
  if (hips && neck && trunkPts.length > 60) {
    const yBot = hips.y - (0.16 * Math.max(0.6, neck.y - hips.y)) / 0.54;
    const yTop = neck.y;
    const bins = 16;
    const ax = (hips.x + neck.x) / 2;
    const rx = new Float32Array(bins);
    const cz = new Float32Array(bins);
    const rz = new Float32Array(bins);
    const lists: Array<{ x: number[]; z: number[] }> = Array.from({ length: bins }, () => ({ x: [], z: [] }));
    for (let i = 0; i < trunkPts.length; i += 3) {
      const f = ((trunkPts[i + 1]! - yBot) / (yTop - yBot)) * (bins - 1);
      const b = Math.round(f);
      if (b < 0 || b >= bins) continue;
      lists[b]!.x.push(Math.abs(trunkPts[i]! - ax));
      lists[b]!.z.push(trunkPts[i + 2]!);
    }
    const q = (arr: number[], t: number) => {
      const s = [...arr].sort((a, b) => a - b);
      return s[Math.min(s.length - 1, Math.max(0, Math.round(t * (s.length - 1))))]!;
    };
    let last = { rx: 0.14, cz: hips.z, rz: 0.1 };
    for (let b = 0; b < bins; b++) {
      const L = lists[b]!;
      if (L.x.length >= 6) {
        const zf = q(L.z, 0.97);
        const zb = q(L.z, 0.03);
        last = { rx: Math.max(0.05, q(L.x, 0.95)), cz: (zf + zb) / 2, rz: Math.max(0.04, (zf - zb) / 2) };
      }
      rx[b] = last.rx;
      cz[b] = last.cz;
      rz[b] = last.rz;
    }
    // Back-fill bins below the first measured one, then smooth so the egg has no ridges.
    for (let b = bins - 2; b >= 0; b--)
      if (lists[b]!.x.length < 6) {
        rx[b] = rx[b + 1]!;
        cz[b] = cz[b + 1]!;
        rz[b] = rz[b + 1]!;
      }
    for (let pass = 0; pass < 2; pass++)
      for (const arr of [rx, cz, rz]) {
        const c = Float32Array.from(arr);
        for (let b = 1; b < bins - 1; b++) arr[b] = (c[b - 1]! + 2 * c[b]! + c[b + 1]!) / 4;
      }
    const ry = 0.5 * (yTop - yBot) * 1.25;
    vols.trunk = { ax, yBot, yTop, yc: (yBot + yTop) / 2, invRy2: 1 / (ry * ry), bins, rx, cz, rz };

    // Chest and seat: the most protruding point per side against the trunk's midline front/back.
    const chestY = chestJ ? chestJ.y : hips.y + (neck.y - hips.y) * 0.62;
    const scale = (neck.y - hips.y) / 0.54;
    const side = (sign: number, front: boolean) => {
      const y0 = front ? chestY - 0.13 * scale : hips.y - 0.17 * scale;
      const y1 = front ? chestY + 0.05 * scale : hips.y + 0.04 * scale;
      let best: THREE.Vector3 | null = null;
      let mid = front ? -Infinity : Infinity;
      for (let i = 0; i < trunkPts.length; i += 3) {
        const x = trunkPts[i]! - ax;
        const y = trunkPts[i + 1]!;
        const z = trunkPts[i + 2]!;
        if (y < y0 || y > y1) continue;
        if (Math.abs(x) < 0.02 * scale) mid = front ? Math.max(mid, z) : Math.min(mid, z);
        if (x * sign < 0.025 * scale || x * sign > 0.17 * scale) continue;
        if (!best || (front ? z > best.z : z < best.z)) best = new THREE.Vector3(trunkPts[i], y, z);
      }
      if (!best || !Number.isFinite(mid)) return null;
      // The chest/seat apex against the midline at the same height.
      const prot = front ? best.z - mid : mid - best.z;
      const r = Math.min(0.13, Math.max(0.055, 0.06 + prot * 1.4)) * Math.min(1.3, Math.max(0.75, scale));
      const c = best.clone();
      c.z += front ? -r * 0.95 : r * 0.95;
      return { c, s: new THREE.Vector3(1, 1.12, 1), r, prot };
    };
    for (const sign of [1, -1]) {
      const ch = side(sign, true);
      if (ch && ch.prot > 0.008 * scale) vols.chest.push(ch);
      const se = side(sign, false);
      if (se && se.prot > 0.008 * scale) vols.seat.push(se);
    }
  }
  for (const s of ['l', 'r'] as const) {
    const hip = at(`${s}Thigh`);
    const knee = at(`${s}Shin`);
    if (hip && knee) vols.thighs.push({ hip, knee, side: hip.x >= 0 ? 1 : -1 });
  }
  const hd = head?.geometry.userData.shadeHead as { cy: number; cz: number; sy: number; sz: number; chin?: [number, number, number] } | undefined;
  if (hd) {
    vols.head = { c: new THREE.Vector3(0, hd.cy, hd.cz), s: new THREE.Vector3(1, hd.sy, hd.sz) };
    if (hd.chin) vols.chin = new THREE.Vector3(...hd.chin);
  }
  fitTipCapsules(torso, vb, vols.tips);
  return vols;
}

// ---------------------------------------------------------------------------------------------------------------
// Bias painters built into Base (anatomy-neutral body landmarks).

function baseBias(p: THREE.Vector3, vols: ShadeVolumes, isHead: boolean, neckA: THREE.Vector3 | null): number {
  let bias = 0;
  // Under the jaw: the jaw's shadow on the throat, and the jaw's underside.
  if (vols.chin && neckA) {
    const c = vols.chin;
    // The reference chin sits about 55 mm above the neck joint. Apply the minimum scale after converting metres to a ratio.
    const scale = Math.max(0.6, (c.y - neckA.y) / 0.055);
    const lateral = Math.abs(p.x - c.x);
    const below = c.y - p.y;
    const front = p.z - (neckA.z - 0.02 * scale);
    if (below > -0.012 * scale && below < 0.07 * scale && front > 0 && lateral < 0.075 * scale) {
      const band = smooth(-0.012 * scale, 0.004 * scale, below) * (1 - smooth(0.035 * scale, 0.07 * scale, below));
      // Behind the chin only: the jaw line, not the chin's front.
      const behind = 1 - smooth(c.z - 0.03 * scale, c.z + 0.002 * scale, p.z);
      const side = 1 - smooth(0.045 * scale, 0.075 * scale, lateral);
      bias += 0.95 * band * behind * side * smooth(0, 0.02 * scale, front) * (isHead ? 0.8 : 1);
    }
  }
  // Under the chest: the fold below each chest volume.
  for (const e of vols.chest) {
    const dx = (p.x - e.c.x) / e.r;
    const dy = (e.c.y - p.y) / e.r;
    if (dy < 0.35 || dy > 1.45 || Math.abs(dx) > 1.05 || p.z < e.c.z - e.r * 0.2) continue;
    const strength = smooth(0.008, 0.04, e.prot);
    bias += 0.9 * strength * smooth(0.35, 0.7, dy) * (1 - smooth(1.05, 1.45, dy)) * (1 - smooth(0.7, 1.05, Math.abs(dx)));
  }
  // Inner thighs: the medial half of the upper thigh.
  for (const t of vols.thighs) {
    const len = t.hip.distanceTo(t.knee);
    const along = (t.hip.y - p.y) / Math.max(len, 1e-3);
    if (along < 0.05 || along > 0.75) continue;
    const ax = t.hip.x + (t.knee.x - t.hip.x) * along;
    const medial = (ax - p.x) * t.side; // > 0 toward the midline
    if (medial <= 0 || Math.abs(p.x) > Math.abs(ax) + 0.02) continue;
    bias += 0.55 * smooth(0.005, 0.04, medial) * smooth(0.05, 0.2, along) * (1 - smooth(0.5, 0.75, along));
  }
  return bias;
}

// ---------------------------------------------------------------------------------------------------------------
// Per-mesh computation

export interface ShadeProxyContext {
  volumes: ShadeVolumes;
  painters: Iterable<ShadowBiasPainter>;
  /** The style's amount (the shaders scale by it; computed volumes do not depend on it). */
  amount: number;
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _acc = new THREE.Vector3();
const _bindInv = new THREE.Matrix3();

/** Under-the-hem bias for torso_skin: skin just below a covering garment's edge (hidden triangles above it). */
function hemBias(geo: THREE.BufferGeometry, hidden: Uint16Array | Uint32Array | undefined, bind: THREE.Matrix4): Float32Array | null {
  if (!hidden?.length) return null;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const covered = new Uint8Array(pos.count);
  for (let i = 0; i < hidden.length; i++) covered[hidden[i]!] = 1;
  const index = geo.index;
  if (!index) return null;
  const shown = new Uint8Array(pos.count);
  for (let i = 0; i < index.count; i++) shown[index.getX(i)] = 1;
  const cell = 0.03;
  const grid = new Map<number, number[]>();
  // Numeric cell keys (string keys cost ~10 ms per refit on the torso). Cells span ±15 m.
  const cellKey = (cx: number, cy: number, cz: number) => ((cx + 512) * 1024 + (cy + 512)) * 1024 + (cz + 512);
  const key = (x: number, y: number, z: number) => cellKey(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
  const P = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(bind);
    P[i * 3] = _p.x;
    P[i * 3 + 1] = _p.y;
    P[i * 3 + 2] = _p.z;
    if (covered[i] && !shown[i]) {
      const k = key(_p.x, _p.y, _p.z);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(i);
    }
  }
  if (!grid.size) return null;
  const out = new Float32Array(pos.count);
  const reach = 0.03;
  for (let i = 0; i < pos.count; i++) {
    if (!shown[i]) continue;
    const x = P[i * 3]!,
      y = P[i * 3 + 1]!,
      z = P[i * 3 + 2]!;
    let best = Infinity;
    let bestDy = 0;
    const cx = Math.floor(x / cell),
      cy = Math.floor(y / cell),
      cz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
          if (!list) continue;
          for (const j of list) {
            const ex = P[j * 3]! - x,
              ey = P[j * 3 + 1]! - y,
              ez = P[j * 3 + 2]! - z;
            const d = Math.hypot(ex, ey, ez);
            if (d < best) {
              best = d;
              bestDy = ey;
            }
          }
        }
    // Only where the covered skin is above: the garment's edge shades the skin below it.
    if (best < reach && bestDy > best * 0.35) out[i] = 0.75 * (1 - smooth(0.004, reach, best));
  }
  return out;
}

/**
 * Computes `aShadeProxy` for one mesh. Skinned meshes blend their bones' volumes by skin weight; rigid species parts
 * use a capsule along their own long axis; anything else gets a neutral attribute so a skin shader never reads a
 * stale default.
 */
export function computeShadeProxy(mesh: THREE.Mesh, ctx: ShadeProxyContext, kind: 'skinned' | 'rigid' | 'neutral'): THREE.BufferAttribute {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) out[i * 4 + 3] = 1;
  const attr = new THREE.BufferAttribute(out, 4);
  if (kind === 'neutral') return attr;
  const faceMask = geo.getAttribute('aFaceFlatMask') as THREE.BufferAttribute | undefined;
  const painters = [...ctx.painters];
  const isHead = mesh.name === 'head_skin';
  if (kind === 'rigid') {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const size = bb.getSize(new THREE.Vector3());
    const c = bb.getCenter(new THREE.Vector3());
    const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    const half = Math.max(0, size[axis] / 2 - Math.min(size.x, size.y, size.z) / 2);
    const a = c.clone();
    const b = c.clone();
    a[axis] -= half;
    b[axis] += half;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i);
      capsuleNormal(_p, a, b, _n);
      const l = _n.length();
      if (l > 1e-6) _n.multiplyScalar(1 / l);
      out.set([_n.x, _n.y, _n.z], i * 4);
      if (painters.length) {
        _p.applyMatrix4(mesh.matrixWorld);
        let bias = 0;
        for (const f of painters) bias += f(_p.x, _p.y, _p.z, mesh);
        out[i * 4 + 3] = 1 + Math.max(-1, Math.min(1, bias));
      }
    }
    return attr;
  }
  const sm = mesh as THREE.SkinnedMesh;
  const skeleton = sm.skeleton;
  const rest = restBonePositions(skeleton);
  const vols = boneVolumes(skeleton, rest);
  const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sW = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  _bindInv.setFromMatrix4(sm.bindMatrixInverse);
  const neckI = skeleton.bones.findIndex((b) => b.name === 'neck');
  const neckA = neckI >= 0 ? rest[neckI]! : null;
  const hem = mesh.name === 'torso_skin' ? hemBias(geo, coveredSkinFaces(geo), sm.bindMatrix) : null;
  const V = ctx.volumes;
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i).applyMatrix4(sm.bindMatrix);
    _acc.set(0, 0, 0);
    let strength = 0;
    let trunkW = 0;
    for (let k = 0; k < 4; k++) {
      const w = sW.getComponent(i, k);
      if (w <= 0) continue;
      const v = vols[sIdx.getComponent(i, k)];
      if (!v || v.weight <= 0) continue;
      if (v.kind === 'trunk' && V.trunk) {
        trunkNormal(_p, V.trunk, _n);
        trunkW += w;
      } else if (v.kind === 'head' && V.head) ellipsoidNormal(_p, V.head, _n);
      else if (v.kind === 'capsule') {
        const tip = v.terminal ? V.tips.get(skeleton.bones[sIdx.getComponent(i, k)]!.name) : undefined;
        capsuleNormal(_p, tip?.a ?? v.a!, tip?.b ?? v.b!, _n);
      } else continue;
      const l = _n.length();
      if (l < 1e-6) continue;
      _acc.addScaledVector(_n, w / l);
      strength += w * v.weight;
    }
    // The face is all head volume (the flat look's face flattening reads the same normal).
    const fm = isHead && faceMask ? faceMask.getX(i) : 0;
    if (fm > 0 && V.head) {
      ellipsoidNormal(_p, V.head, _acc);
      strength = 1;
    }
    // Chest and seat volumes take over near their centres on trunk-weighted skin.
    else if (trunkW > 0.05) {
      for (const e of [...V.chest, ...V.seat]) {
        const d = _p.distanceTo(e.c);
        const bw = trunkW * (1 - smooth(e.r * 0.9, e.r * 1.4, d));
        if (bw <= 0) continue;
        const l = _acc.length();
        if (l > 1e-6) _acc.multiplyScalar(1 / l);
        ellipsoidNormal(_p, e, _n).normalize();
        _acc.lerp(_n, bw);
      }
    }
    const l = _acc.length();
    if (l > 1e-6) {
      // Back to the mesh's own space (bind matrices are rigid).
      _acc.multiplyScalar(Math.min(1, strength) / l).applyMatrix3(_bindInv);
      out[i * 4] = _acc.x;
      out[i * 4 + 1] = _acc.y;
      out[i * 4 + 2] = _acc.z;
    }
    let bias = baseBias(_p, V, isHead, neckA);
    if (hem) bias += hem[i]!;
    for (const f of painters) bias += f(_p.x, _p.y, _p.z, mesh);
    // The face front stays lit whatever else is painted near it (the jaw line, a mark).
    bias = bias * (1 - fm) - fm;
    out[i * 4 + 3] = 1 + Math.max(-1, Math.min(1, bias));
  }
  return attr;
}

/**
 * Keeps `aShadeProxy` current on every surface of a rig. `refresh()` is cheap when nothing changed: it recomputes a
 * mesh only when its vertex buffer was replaced, its vertex count changed, or a bias painter was added or removed.
 */
export function createShadeProxyManager(root: THREE.Object3D, profile: Pick<RigStyleProfile, 'theme' | 'stylization'>) {
  const painters = new Map<string, ShadowBiasPainter>();
  let version = 0;
  const seen = new WeakMap<THREE.BufferGeometry, { pos: THREE.BufferAttribute; count: number; version: number; volumes: number }>();
  let volumes: ShadeVolumes | null = null;
  let volumeKey: THREE.BufferAttribute | null = null;
  let volumeVersion = 0;
  const amount = designedShadingAmount(profile);
  let settleAt = 0;
  const usesProxy = (m: THREE.Material | THREE.Material[]) => (Array.isArray(m) ? m : [m]).some((x) => x?.userData?.shadeProxy);

  function refresh(): boolean {
    // Editorial realism shades the mesh as before; its surfaces keep what their builders gave them.
    if (amount <= 0) return false;
    if (settleAt && performance.now() >= settleAt) {
      settleAt = 0;
      volumes = null;
      version++;
    }
    let torso: THREE.SkinnedMesh | null = null;
    let head: THREE.SkinnedMesh | null = null;
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || o.userData.isOutline || o.userData.isStageHelper) return;
      if (o.name === 'torso_skin' && (m as THREE.SkinnedMesh).isSkinnedMesh) torso = m as THREE.SkinnedMesh;
      if (o.name === 'head_skin' && (m as THREE.SkinnedMesh).isSkinnedMesh) head = m as THREE.SkinnedMesh;
      meshes.push(m);
    });
    if (!torso) return false;
    const tPos = (torso as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    if (!volumes || volumeKey !== tPos) {
      volumes = fitShadeVolumes(torso, head);
      volumeKey = tPos;
      volumeVersion++;
    }
    let changed = false;
    for (const m of meshes) {
      const geo = m.geometry;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      const skinned = (m as THREE.SkinnedMesh).isSkinnedMesh && !!geo.getAttribute('skinIndex');
      const rigid = !skinned && m.name.startsWith('species_');
      if (!skinned && !rigid && !usesProxy(m.material)) continue;
      const s = seen.get(geo);
      const existing = geo.getAttribute(SHADE_PROXY_ATTR);
      if (s && s.pos === pos && s.count === pos.count && s.version === version && s.volumes === volumeVersion && existing?.count === pos.count)
        continue;
      geo.setAttribute(
        SHADE_PROXY_ATTR,
        computeShadeProxy(m, { volumes, painters: painters.values(), amount }, skinned ? 'skinned' : rigid ? 'rigid' : 'neutral'),
      );
      seen.set(geo, { pos, count: pos.count, version, volumes: volumeVersion });
      changed = true;
    }
    return changed;
  }

  // Readable by tests and probes; non-enumerable so clones and exports leave it out.
  Object.defineProperty(root.userData, 'shadeVolumes', { get: () => volumes, configurable: true, enumerable: false });
  return {
    refresh,
    /**
     * Refits every volume and proxy on the next refresh. For edits that reshape geometry in place (live slider
     * previews, garment refits); per-frame motion (cloth swing, expressions) is too small to change a volume.
     */
    invalidate() {
      settleAt = 0;
      volumes = null;
      version++;
    },
    /** Like invalidate, once edits have paused for `ms` (live slider drags: one refit when the drag settles). */
    invalidateWhenSettled(ms = 150) {
      settleAt = performance.now() + ms;
    },
    get volumes() {
      return volumes;
    },
    /** Registers a bias painter (generic hook; the 18+ add-on paints its own regions with it). */
    registerShadowBias(id: string, painter: ShadowBiasPainter) {
      painters.set(id, painter);
      version++;
      return () => {
        if (painters.get(id) === painter) {
          painters.delete(id);
          version++;
        }
      };
    },
  };
}

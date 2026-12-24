import * as THREE from 'three';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
import { INK_UNIFORMS } from './ink-lines';
import { DQS_SKINNING_UNIFORMS, attachDqsToMaterial, injectDqsSkinningGlsl } from './dqs-skinning';

/**
 * Drawn-in line marks (Phase 3): a few short strokes an artist adds inside the body (collarbones, under the chest,
 * knees, navel). Each mark is a ribbon on the skin, skinned with the torso, drawn at a constant width in screen pixels
 * with tapered ends. It fades by the angle between its skin normal and the view, so it shows only from the views
 * where an artist would draw it (a navel from the front, not from the side).
 *
 * Base registers anatomy-neutral marks; mods add their own through the rig hook `registerInkMark`.
 */
export interface InkMarkSpec {
  /** Points along the stroke in the rig's bind space (metres); each snaps to the nearest skin. Two or more. */
  points: THREE.Vector3[];
  /** Width in CSS pixels at the middle of the stroke (default 1.1). */
  widthPx?: number;
  /** View facing (normal · view) where the mark starts to show and where it is full. Default [0.4, 0.75]. */
  fade?: [number, number];
  /** 0..1 opacity at full facing (default 0.85). */
  strength?: number;
  /** Refused on a character under 18 (mods mark their own adult regions with this). */
  adultOnly?: boolean;
  /** Bone names the snapped skin must be weighted to (a knee mark needs a thigh or shin); otherwise the mark is skipped. */
  bones?: string[];
}

const SAMPLES = 9;
const LIFT = 0.0012;

const VERTEX = injectDqsSkinningGlsl(/* glsl */ `
attribute vec3 aMarkTangent;
attribute float aMarkSide;
attribute float aMarkT;
attribute vec4 aMarkStyle;
uniform vec2 uInkViewport;
uniform float uInkPixelRatio;
varying float vFacing;
varying vec4 vStyle;
#include <common>
#include <skinning_pars_vertex>
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec3 tangent = aMarkTangent;
  #ifdef USE_SKINNING
  if (dqsEffW > 0.0001) {
    vec3 dqsTan = mat3(bindMatrixInverse) * dqsTransformNormal(dqsQr, dqsScale, mat3(bindMatrix) * tangent);
    tangent = mix((skinMatrix * vec4(tangent, 0.0)).xyz, dqsTan, dqsEffW);
  } else {
    tangent = (skinMatrix * vec4(tangent, 0.0)).xyz;
  }
  #endif
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  bool isOrtho = projectionMatrix[3][3] > 0.5;
  vec3 nView = normalize(normalMatrix * objectNormal);
  vec3 toEye = isOrtho ? vec3(0.0, 0.0, 1.0) : normalize(-mv.xyz);
  vFacing = dot(nView, toEye);
  vStyle = aMarkStyle;
  vec4 clip = projectionMatrix * mv;
  vec4 clip2 = projectionMatrix * (mv + vec4(normalize(normalMatrix * tangent) * 0.01, 0.0));
  vec2 dir = (clip2.xy / clip2.w - clip.xy / clip.w) * uInkViewport;
  dir = length(dir) > 1e-6 ? normalize(dir) : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);
  float halfPx = 0.5 * aMarkStyle.x * uInkPixelRatio * pow(max(0.0, sin(3.14159265 * aMarkT)), 0.6);
  clip.xy += perp * aMarkSide * halfPx * 2.0 / max(uInkViewport, vec2(1.0)) * clip.w;
  gl_Position = clip;
}
`);

const FRAGMENT = /* glsl */ `
uniform vec3 uMarkColor;
uniform vec3 uFlatInkColor;
uniform float uFlat2D;
uniform float uMarkAmount;
varying float vFacing;
varying vec4 vStyle;
void main() {
  float a = smoothstep(vStyle.y, vStyle.z, vFacing) * vStyle.w * uMarkAmount;
  if (a < 0.02) discard;
  gl_FragColor = vec4(mix(uMarkColor, uFlatInkColor, uFlat2D), a);
  #include <colorspace_fragment>
}
`;

const _p = new THREE.Vector3();
const _vp = new THREE.Vector4();

/** Catmull-Rom through the points, `n` samples. */
function resample(points: THREE.Vector3[], n: number): THREE.Vector3[] {
  if (points.length === 2) return Array.from({ length: n }, (_, i) => points[0]!.clone().lerp(points[1]!, i / (n - 1)));
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return curve.getSpacedPoints(n - 1);
}

export interface InkMarksContext {
  torso: THREE.SkinnedMesh;
  /** Ink colour in 3D (the flat pass uses its own). */
  color: string;
  /** The style's line-art amount (0..1). */
  amount: number;
  /** Adult content allowed on this rig (ADULT_AGE gate). */
  allowAdult: boolean;
}

/** The rig's drawn-in marks: one skinned ribbon mesh under the torso, rebuilt when marks change or the torso reshapes. */
export function createInkMarks(ctx: InkMarksContext) {
  const marks = new Map<string, InkMarkSpec>();
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: {
      uMarkColor: { value: new THREE.Color(ctx.color) },
      uFlatInkColor: FLAT_ANIME_UNIFORMS.uFlatInkColor,
      uFlat2D: FLAT_ANIME_UNIFORMS.uFlat2D,
      uMarkAmount: { value: ctx.amount },
      uInkViewport: INK_UNIFORMS.uInkViewport,
      uInkPixelRatio: INK_UNIFORMS.uInkPixelRatio,
      uDqsWeight: DQS_SKINNING_UNIFORMS.uDqsWeight,
      uDqsLegOnly: DQS_SKINNING_UNIFORMS.uDqsLegOnly,
    },
  });
  attachDqsToMaterial(material);
  material.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(_vp);
    INK_UNIFORMS.uInkViewport.value.set(_vp.z, _vp.w);
    INK_UNIFORMS.uInkPixelRatio.value = renderer.getPixelRatio();
  };
  let mesh: THREE.SkinnedMesh | null = null;
  let builtFor: THREE.BufferAttribute | null = null;
  let dirty = true;

  function build() {
    const torso = ctx.torso;
    const geo = torso.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sW = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
    builtFor = pos;
    dirty = false;
    if (mesh) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh = null;
    }
    if (!marks.size || !pos || !nrm || !sIdx || !sW) return;
    // Bind-space positions and normals of the torso once per build.
    const P = new Float32Array(pos.count * 3);
    const NZ = new Float32Array(pos.count);
    const _n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i).applyMatrix4(torso.bindMatrix);
      P[i * 3] = _p.x;
      P[i * 3 + 1] = _p.y;
      P[i * 3 + 2] = _p.z;
      NZ[i] = _n.fromBufferAttribute(nrm, i).transformDirection(torso.bindMatrix).z;
    }
    // Marks sit on the front of the body: snap by x/y onto front-facing skin, preferring the frontmost.
    const nearest = (q: THREE.Vector3) => {
      let best = -1,
        bs = Infinity,
        bd = Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (NZ[i]! < 0.25) continue;
        const dx = P[i * 3]! - q.x,
          dy = P[i * 3 + 1]! - q.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0009) continue;
        const sc = d2 - P[i * 3 + 2]! * 0.01;
        if (sc < bs) {
          bs = sc;
          best = i;
          bd = Math.sqrt(d2);
        }
      }
      return { i: best, d: bd };
    };
    const boneIndex = new Map(torso.skeleton.bones.map((b, i) => [b.name, i]));
    const toLocal = torso.bindMatrixInverse;
    const positions: number[] = [],
      normals: number[] = [],
      tangents: number[] = [],
      sides: number[] = [],
      ts: number[] = [],
      styles: number[] = [],
      skinI: number[] = [],
      skinW: number[] = [],
      index: number[] = [];
    for (const spec of marks.values()) {
      if (spec.points.length < 2) continue;
      const samples = resample(spec.points, SAMPLES);
      const snapped = samples.map((q) => nearest(q));
      // Skip a mark with no front skin within 3 cm, or whose skin is weighted to the wrong bones (a taur has no human knees).
      if (snapped.some((s) => s.i < 0)) continue;
      if (spec.bones?.length) {
        const want = new Set(spec.bones.map((b) => boneIndex.get(b)).filter((x): x is number => x !== undefined));
        const ok = snapped.every((s) => {
          for (let k = 0; k < 4; k++) if (sW.getComponent(s.i, k) > 0.25 && want.has(sIdx.getComponent(s.i, k))) return true;
          return false;
        });
        if (!ok) continue;
      }
      const pts = snapped.map((s) => new THREE.Vector3(P[s.i * 3]!, P[s.i * 3 + 1]!, P[s.i * 3 + 2]!));
      const base = positions.length / 3;
      const style = [spec.widthPx ?? 1.1, spec.fade?.[0] ?? 0.4, spec.fade?.[1] ?? 0.75, spec.strength ?? 0.85];
      for (let k = 0; k < SAMPLES; k++) {
        const s = snapped[k]!;
        const n = new THREE.Vector3().fromBufferAttribute(nrm, s.i).normalize();
        // Lift off the skin along the normal (mesh space; bind matrices are rigid).
        const p = new THREE.Vector3().fromBufferAttribute(pos, s.i).addScaledVector(n, LIFT);
        const tan = pts[Math.min(SAMPLES - 1, k + 1)]!.clone()
          .sub(pts[Math.max(0, k - 1)]!)
          .transformDirection(toLocal);
        for (const side of [-1, 1]) {
          positions.push(p.x, p.y, p.z);
          normals.push(n.x, n.y, n.z);
          tangents.push(tan.x, tan.y, tan.z);
          sides.push(side);
          ts.push(k / (SAMPLES - 1));
          styles.push(...style);
          for (let c = 0; c < 4; c++) {
            skinI.push(sIdx.getComponent(s.i, c));
            skinW.push(sW.getComponent(s.i, c));
          }
        }
        if (k < SAMPLES - 1) {
          const a = base + k * 2;
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    if (!positions.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('aMarkTangent', new THREE.Float32BufferAttribute(tangents, 3));
    g.setAttribute('aMarkSide', new THREE.Float32BufferAttribute(sides, 1));
    g.setAttribute('aMarkT', new THREE.Float32BufferAttribute(ts, 1));
    g.setAttribute('aMarkStyle', new THREE.Float32BufferAttribute(styles, 4));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    g.setIndex(index);
    mesh = new THREE.SkinnedMesh(g, material);
    mesh.name = 'ink_marks';
    mesh.frustumCulled = false;
    mesh.userData.isInkMark = true;
    mesh.userData.ink = 'none';
    // Nothing to export or pick: a drawing aid.
    mesh.raycast = () => {};
    torso.add(mesh);
    mesh.bindMode = torso.bindMode;
    mesh.bind(torso.skeleton, torso.bindMatrix.clone());
  }

  return {
    get mesh() {
      return mesh;
    },
    /** Adds or replaces a mark; returns a function that removes it. */
    add(id: string, spec: InkMarkSpec): () => void {
      if (ctx.amount <= 0 || (spec.adultOnly && !ctx.allowAdult)) return () => {};
      marks.set(id, spec);
      dirty = true;
      return () => {
        if (marks.get(id) === spec) {
          marks.delete(id);
          dirty = true;
        }
      };
    },
    /** Rebuilds when marks changed or the torso's vertex buffer was replaced. */
    refresh() {
      if (ctx.amount <= 0) return;
      const pos = ctx.torso.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (dirty || pos !== builtFor) build();
    },
    invalidate() {
      dirty = true;
    },
    dispose() {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      mesh = null;
      material.dispose();
    },
  };
}

/** Bind-space rest position of a bone of a skinned mesh. */
function restOf(mesh: THREE.SkinnedMesh, name: string): THREE.Vector3 | null {
  const i = mesh.skeleton.bones.findIndex((b) => b.name === name);
  return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i]!.clone().invert());
}

/**
 * Base's anatomy-neutral marks, from the torso's rest bones (and its chest volumes when the body has them): the
 * collarbones, a short fold under each side of the chest, a cup under each kneecap and the navel.
 */
export function baseInkMarks(
  torso: THREE.SkinnedMesh,
  chest: Array<{ c: THREE.Vector3; r: number; prot: number }> = [],
): Array<[string, InkMarkSpec]> {
  const out: Array<[string, InkMarkSpec]> = [];
  const neck = restOf(torso, 'neck');
  const hips = restOf(torso, 'hips');
  const chestBone = restOf(torso, 'chest');
  // A front point at (x, y): z is filled in by snapping, so start well in front of the body.
  const front = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const [s, sgn] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const arm = restOf(torso, `${s.toLowerCase()}UpperArm`);
    if (neck && arm) {
      // Collarbone: from beside the notch out toward the shoulder, rising a little, on the front of the chest.
      const z = Math.max(neck.z, arm.z) + 0.04;
      const x0 = sgn * 0.034,
        x1 = arm.x * 0.8;
      const y0 = neck.y - 0.022,
        y1 = arm.y + 0.02;
      out.push([
        `base.collarbone${s}`,
        {
          points: [front(x0, y0, z), front((x0 + x1) / 2, (y0 + y1) / 2 - 0.006, z), front(x1, y1, z)],
          widthPx: 1.0,
          fade: [0.45, 0.78],
          strength: 0.8,
          bones: ['chest', 'neck', `${s.toLowerCase()}Shoulder`],
        },
      ]);
    }
    const knee = restOf(torso, `${s.toLowerCase()}Shin`);
    if (knee) {
      // Under the kneecap: a shallow cup on the front of the knee.
      const z = knee.z + 0.045;
      out.push([
        `base.knee${s}`,
        {
          points: [front(knee.x - 0.02, knee.y - 0.016, z), front(knee.x, knee.y - 0.027, z), front(knee.x + 0.02, knee.y - 0.016, z)],
          widthPx: 0.95,
          fade: [0.5, 0.82],
          strength: 0.7,
          bones: [`${s.toLowerCase()}Thigh`, `${s.toLowerCase()}Shin`],
        },
      ]);
    }
  }
  // Under the chest: the lower curve of each chest volume that stands out from the trunk.
  for (const [k, e] of chest.entries()) {
    if (e.prot < 0.012) continue;
    const pts: THREE.Vector3[] = [];
    for (const a of [-0.75, -0.25, 0.25, 0.75])
      pts.push(new THREE.Vector3(e.c.x + Math.sin(a) * e.r * 0.85, e.c.y - Math.cos(a) * e.r * 0.92, e.c.z + e.r));
    out.push([
      `base.underChest${k}`,
      { points: pts, widthPx: 1.05, fade: [0.35, 0.65], strength: 0.75, bones: ['chest', 'spine', 'soft_chestL', 'soft_chestR'] },
    ]);
  }
  if (hips && chestBone) {
    // Navel: a short vertical tick on the belly's midline.
    const y = hips.y + (chestBone.y - hips.y) * 0.23;
    const z = Math.max(hips.z, chestBone.z) + 0.12;
    out.push([
      `base.navel`,
      {
        points: [front(0, y + 0.007, z), front(0, y - 0.008, z)],
        widthPx: 1.1,
        fade: [0.62, 0.88],
        strength: 0.75,
        bones: ['hips', 'spine', 'soft_belly', 'lumbarFlex'],
      },
    ]);
  }
  return out;
}

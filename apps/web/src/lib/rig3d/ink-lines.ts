import * as THREE from 'three';
import type { RigStyleProfile } from './style-profile';
import { designedShadingAmount } from './shade-proxy';
import { DQS_SKINNING_UNIFORMS, attachDqsToMaterial, injectDqsSkinningGlsl } from './dqs-skinning';

/**
 * Line art (Phase 3): anime ink on the 3D rig.
 *
 * - **Outer outline:** the inverted hull (back faces pushed out along the normal) gets a width in screen pixels, so it
 *   stays the same on screen at any zoom and in any 2.5D frame. The width is set per vertex: it tapers toward
 *   fingertips, toes, tail tips and hair tips, and thins on parts behind the character's centre.
 * - **Inner lines:** every rig surface carries a part ID (dominant bone, plus a class for garments, hair and other
 *   separate meshes). The line pass (flat-anime-lineart.ts) renders the IDs and inks one line where a nearer part
 *   covers another, so a thigh crossing the belly gets exactly one line.
 *
 * Per-vertex data lives in one attribute, `aInk` (vec2), read only by the hull and ID programs (the skin program
 * keeps its 16 attributes):
 * - x: taper, 0 = full width … 1 = none. A missing attribute reads 0, so an untouched mesh keeps a full-width hull.
 * - y: part ID = class × 64 + part (exact in a half-float target). 0 = unknown.
 *
 * Editorial Realism has no line art: its rig never gets `aInk`, its hull materials never get `INK_LINES`, and the
 * line pass runs its old program.
 */
export const INK_ATTR = 'aInk';

/** How strongly a style draws the Phase 3 line set (reads RenderStyle.lineArt.lineArtAmount first). */
export function lineArtAmount(profile: Pick<RigStyleProfile, 'theme' | 'stylization' | 'renderStyleId' | 'lineArtAmount'>): number {
  if (typeof profile.lineArtAmount === 'number') return Math.max(0, Math.min(1, profile.lineArtAmount));
  return designedShadingAmount(profile);
}

/** Hull width in CSS pixels for a style (the inner lines are a little thinner). */
export function inkHullPx(profile: Pick<RigStyleProfile, 'outlineWeight' | 'hullPx'>): number {
  if (typeof profile.hullPx === 'number' && Number.isFinite(profile.hullPx)) return profile.hullPx;
  return 1.1 + Math.max(0, Math.min(1, profile.outlineWeight)) * 0.75;
}

/** Inner (part-ID) line width relative to the outer hull: the silhouette reads heavier than inner lines. */
export const INNER_LINE_RATIO = 0.72;

/** Upper limit for a hull's width in metres, so a tiny far-away figure isn't drowned in ink. */
export const INK_MAX_WORLD_WIDTH = 0.012;

// ---------------------------------------------------------------------------------------------------------------
// Parts and classes

/** Class slots in a part ID (id = class × 64 + part). Half-float targets hold integers exactly up to 2048. */
export const INK_CLASS = { body: 0, hair: 1, firstSeparate: 2, lastSeparate: 23, firstFallback: 24, lastFallback: 31 } as const;

/**
 * A reserved part where the line pass draws only the outer silhouette. A painted face (painted-face.ts) marks its eye
 * windows with it, because the eyes there are painted lines, not contours of the lids under them.
 */
export const INK_PART_QUIET = 63;
/**
 * A painted face's mouth window: quiet like `INK_PART_QUIET`, but where it meets the mouth interior (the cavity part)
 * the line pass draws the lip line of an open anime mouth: full along the upper lip, light along the lower one.
 */
export const INK_PART_QUIET_MOUTH = 62;
/** The mouth interior behind a painted face (teeth, tongue, cavity): it draws no lines of its own. */
export const INK_PART_CAVITY = 61;
/**
 * The outer ear (the head's own ear and a species pinna). Its outline is inked like any part, but inside it the line
 * pass draws no creases and only folds deeper than `earFoldGap` (flat-anime-lineart.ts), so an anime ear reads as a
 * flat shape with one or two drawn inner lines instead of every crease of the 3D ear.
 */
export const INK_PART_EAR = 60;
export const INK_PART_HEAD = 3;

/**
 * Feature windows a mesh keeps quiet in the line pass (a painted face): bind position → canvas UV, eye centres
 * (lx, ly, rx, ry) and radii, the mouth (u, v, rx, ry) and the nose (u, v, rx, ry; a zero radius turns it off).
 */
export interface InkFaceWindows {
  frame: THREE.Matrix4;
  eyes: THREE.Vector4;
  radii: THREE.Vector2;
  mouth: THREE.Vector4;
  nose: THREE.Vector4;
  /** Depth behind the eye plane (m) covered by the painted cheek. Zero outside the constructed face. */
  cheekDepth?: number;
}

const side = (n: string): 'L' | 'R' | null => (/^l[A-Z0-9_]|L$|_l\b|Left/.test(n) ? 'L' : /^r[A-Z0-9_]|R$|_r\b|Right/.test(n) ? 'R' : null);

/** Body part (1..63) of a bone, by name. Unknown bones belong to the trunk. */
export function inkPartOfBone(name: string): number {
  const s = side(name);
  const lr = (l: number) => (s === 'R' ? l + 1 : l);
  if (name === 'neck') return 2;
  if (/^head$|jaw|eye|ear|brow|^face/i.test(name)) return INK_PART_HEAD;
  if (/^tail/i.test(name)) return 16;
  const taur = /^taur(FL|FR|BL|BR)_(upper|lower|fetlock|hoof)/.exec(name);
  if (taur) return (taur[2] === 'upper' ? 17 : 21) + ['FL', 'FR', 'BL', 'BR'].indexOf(taur[1]!);
  if (/wing/i.test(name)) return s === 'R' ? 26 : 25;
  if (/UpperArm/.test(name)) return lr(4);
  if (/Forearm/.test(name)) return lr(6);
  if (/Hand$|Thumb|Index|Middle|Ring|Pinky/.test(name)) return lr(8);
  if (/Thigh|innerThigh/.test(name)) return lr(10);
  if (/Shin/.test(name)) return lr(12);
  if (/Foot|Toe/.test(name)) return lr(14);
  return 1;
}

/** Taper (0..1) of a bone's skin, and how far it grows toward the bone's tip when the bone ends a chain. */
function boneTaper(name: string, tailIndex: number, tailCount: number): { base: number; tip: number } {
  if (/(Thumb|Index|Middle|Ring|Pinky)1$/.test(name)) return { base: 0.22, tip: 0.36 };
  if (/(Thumb|Index|Middle|Ring|Pinky)2$/.test(name)) return { base: 0.36, tip: 0.72 };
  if (/Hand$/.test(name)) return { base: 0.08, tip: 0.18 };
  if (/Toe$/.test(name)) return { base: 0.3, tip: 0.66 };
  if (/Foot$/.test(name)) return { base: 0.06, tip: 0.22 };
  if (/^tail/.test(name) && tailCount > 0) {
    const f = tailIndex / Math.max(1, tailCount - 1);
    return { base: 0.05 + f * 0.4, tip: tailIndex === tailCount - 1 ? 0.78 : 0.05 + ((tailIndex + 1) / Math.max(1, tailCount - 1)) * 0.4 };
  }
  if (/_hoof$/.test(name)) return { base: 0.08, tip: 0.12 };
  return { base: 0, tip: 0 };
}

export type InkClass = 'body' | 'hair' | 'separate' | 'detail' | 'none';

const NONE_FLAGS = [
  'isOutline',
  'isInkMark',
  'isStageHelper',
  'isInspectionHelper',
  'isNonStructural',
  'isDebugOverlay',
  'isOrificeProp',
  'isExaminerHand',
];

function chainOf(o: THREE.Object3D, stop?: THREE.Object3D): string {
  let s = '';
  for (let p: THREE.Object3D | null = o; p && p !== stop; p = p.parent) s += '/' + (p.name || '');
  return s;
}

/**
 * A see-through surface whose texture cuts out its shape (hair cards and shells, decals, lashes): transparent,
 * alpha-tested and not writing depth. Its geometry's edge is not the shape it draws, so it never gets an outline of
 * its own: it draws with the part it lies on, like body hair.
 */
export function isTextureCutOverlay(mesh: THREE.Mesh): boolean {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.length > 0 && mats.every((m) => !!m && m.transparent && m.depthWrite === false && (m.alphaTest ?? 0) > 0);
}

/**
 * How a mesh takes part in the line art. A builder can set `mesh.userData.ink` to one of the classes to override.
 * - body: skin and species parts; lines where one part covers another (not along joints).
 * - hair, separate (garments, accessories, the add-on's own meshes): always a line where they meet another class.
 * - detail (eyes, mouth, lashes, body hair): drawn with the head or trunk, no hull of their own.
 * - none: helpers, organs, effects; no ink.
 */
export function inkClassOf(mesh: THREE.Mesh, root?: THREE.Object3D): InkClass {
  const own = mesh.userData.ink as InkClass | undefined;
  if (own) return own;
  for (const f of NONE_FLAGS) if (mesh.userData[f]) return 'none';
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (mats.some((m) => m?.userData?.isFluidMaterial)) return 'none';
  const chain = chainOf(mesh, root);
  if (/organ_|_overlay|fluid|saliva|straw|popsicle|parametric_prop|inspection|ghost/i.test(chain)) return 'none';
  if (/\/(head_skin|torso_skin)$|^\/(head_skin|torso_skin)\//.test(chain) || /species_/.test(chain) || mats.some((m) => m?.userData?.inkSkin)) {
    return /claw|nail/i.test(chain) ? 'separate' : 'body';
  }
  if (/EyeBall|eye|lash|brow|teeth|gums|tongue|palate|uvula|pharynx|buccal|mouth|oral|body_hair|chest_hair|eyelid|lip_/i.test(chain)) return 'detail';
  if (isTextureCutOverlay(mesh)) return 'detail';
  if (/hair/i.test(chain)) return 'hair';
  return 'separate';
}

function boneAncestor(o: THREE.Object3D | null): THREE.Bone | null {
  for (let p = o; p; p = p.parent) if ((p as THREE.Bone).isBone) return p as THREE.Bone;
  return null;
}

const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _d = new THREE.Vector3();

/**
 * A builder can thin a mesh's hull in places with a per-vertex `inkTaper` attribute (0..1, same meaning as aInk.x):
 * the taper becomes the larger of the two. A braid uses it where its cords cross the middle, so its lobes don't all
 * get a full outline.
 */
export const INK_TAPER_ATTR = 'inkTaper';
function withTaperFloor(geo: THREE.BufferGeometry, attr: THREE.BufferAttribute): THREE.BufferAttribute {
  const floor = geo.getAttribute(INK_TAPER_ATTR) as THREE.BufferAttribute | undefined;
  if (!floor || floor.count !== attr.count) return attr;
  const out = attr.array as Float32Array;
  for (let i = 0; i < attr.count; i++) out[i * 2] = Math.min(0.95, Math.max(out[i * 2]!, floor.getX(i)));
  return attr;
}

/**
 * Computes `aInk` for one mesh. Skinned meshes blend their bones' taper by skin weight and take the part of their
 * dominant bone. Rigid meshes take their parent bone's part; hair locks and pointed parts (ears, claws, horns) taper
 * toward the end farthest from where they attach.
 */
export function computeInkAttribute(
  mesh: THREE.Mesh,
  cls: Exclude<InkClass, 'none'>,
  classSlot: number,
  headCenter: THREE.Vector3 | null,
): THREE.BufferAttribute {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const out = new Float32Array(pos.count * 2);
  const attr = new THREE.BufferAttribute(out, 2);
  const slot = cls === 'body' || cls === 'detail' ? INK_CLASS.body : cls === 'hair' ? INK_CLASS.hair : classSlot;
  const sm = mesh as THREE.SkinnedMesh;
  const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const sW = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (sm.isSkinnedMesh && sm.skeleton && sIdx && sW) {
    const bones = sm.skeleton.bones;
    // Rest positions from the inverse bind matrices (bind space).
    const rest = sm.skeleton.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().invert()));
    const tails = bones.map((b, i) => (/^tail\d+$/.test(b.name) ? i : -1)).filter((i) => i >= 0);
    const parts = bones.map((b) => inkPartOfBone(b.name));
    const tapers = bones.map((b) => boneTaper(b.name, tails.indexOf(bones.indexOf(b)), tails.length));
    // A tapering bone's axis: from its parent joint through its own joint; its length is the farthest skin along it.
    const axis = bones.map((b, i) => {
      const t = tapers[i]!;
      if (t.tip === t.base) return null;
      const pi = b.parent ? bones.indexOf(b.parent as THREE.Bone) : -1;
      const child = bones.findIndex((c) => c.parent === b);
      const from = pi >= 0 ? rest[pi]! : rest[i]!;
      const dir = (child >= 0 ? rest[child]!.clone().sub(rest[i]!) : rest[i]!.clone().sub(from)).normalize();
      return { origin: rest[i]!, dir, len: child >= 0 ? rest[child]!.distanceTo(rest[i]!) : 0 };
    });
    const bind = sm.bindMatrix;
    // Terminal bones: measure their length from the skin they carry.
    for (let i = 0; i < pos.count; i++) {
      for (let k = 0; k < 4; k++) {
        const bi = sIdx.getComponent(i, k);
        const ax = axis[bi];
        if (!ax || sW.getComponent(i, k) < 0.3) continue;
        _p.fromBufferAttribute(pos, i).applyMatrix4(bind);
        ax.len = Math.max(ax.len, _d.copy(_p).sub(ax.origin).dot(ax.dir));
      }
    }
    for (let i = 0; i < pos.count; i++) {
      let best = 0,
        bw = -1,
        taper = 0;
      _p.fromBufferAttribute(pos, i).applyMatrix4(bind);
      for (let k = 0; k < 4; k++) {
        const w = sW.getComponent(i, k);
        if (w <= 0) continue;
        const bi = sIdx.getComponent(i, k);
        if (w > bw) {
          bw = w;
          best = bi;
        }
        const t = tapers[bi];
        if (!t) continue;
        const ax = axis[bi];
        let f = 0;
        if (ax && ax.len > 1e-4) f = THREE.MathUtils.smoothstep(_d.copy(_p).sub(ax.origin).dot(ax.dir) / ax.len, 0.15, 1);
        taper += w * (t.base + (t.tip - t.base) * f);
      }
      out[i * 2] = Math.min(0.85, taper);
      out[i * 2 + 1] = slot * 64 + (cls === 'hair' ? 1 : (parts[best] ?? 1));
    }
    if (cls === 'body') markEar(mesh, out);
    return attr;
  }
  // Rigid mesh: one part; pointed parts and hair locks taper toward their far end.
  const bone = boneAncestor(mesh);
  const part = cls === 'hair' ? 1 : bone ? inkPartOfBone(bone.name) : cls === 'separate' ? 1 : 3;
  const chain = chainOf(mesh);
  const pointed = cls === 'hair' || /ear|claw|horn|digit|spike|fin|antler|tail/i.test(chain);
  if (pointed) {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const size = bb.getSize(new THREE.Vector3());
    const ax: 'x' | 'y' | 'z' = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    // The root is the end nearer the head centre (hair, ears) or the mesh's own origin (claws, digits).
    mesh.updateWorldMatrix(true, false);
    const lo = bb.min.clone(),
      hi = bb.max.clone();
    const c = bb.getCenter(new THREE.Vector3());
    lo.set(c.x, c.y, c.z)[ax] = bb.min[ax];
    hi.set(c.x, c.y, c.z)[ax] = bb.max[ax];
    const anchor = headCenter && (cls === 'hair' || /ear/i.test(chain)) ? headCenter : _a.setFromMatrixPosition(mesh.matrixWorld);
    const loW = lo.clone().applyMatrix4(mesh.matrixWorld),
      hiW = hi.clone().applyMatrix4(mesh.matrixWorld);
    const rootLow = loW.distanceTo(anchor) <= hiW.distanceTo(anchor);
    const span = Math.max(1e-5, size[ax]);
    const strength = cls === 'hair' ? 0.8 : /claw|horn|spike/i.test(chain) ? 0.7 : 0.6;
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getComponent(i, ax === 'x' ? 0 : ax === 'y' ? 1 : 2);
      const t = rootLow ? (v - bb.min[ax]) / span : (bb.max[ax] - v) / span;
      out[i * 2] = strength * THREE.MathUtils.smoothstep(t, 0.4, 1);
      out[i * 2 + 1] = slot * 64 + part;
    }
    return attr;
  }
  for (let i = 0; i < pos.count; i++) out[i * 2 + 1] = slot * 64 + part;
  if (cls === 'body') markEar(mesh, out);
  return attr;
}

/**
 * The outer ear's vertices take `INK_PART_EAR`: all of a mesh with `userData.inkEar` (a species pinna), or the ones a
 * geometry lists in `userData.inkEarVerts` (the head's own ears). They get no hull: the hull would trace every curl
 * of the 3D ear, so the line pass draws the ear's outline itself.
 */
function markEar(mesh: THREE.Mesh, out: Float32Array) {
  const n = out.length / 2;
  const set = (i: number) => {
    out[i * 2] = EAR_HULL_TAPER;
    out[i * 2 + 1] = INK_CLASS.body * 64 + INK_PART_EAR;
  };
  if (mesh.userData.inkEar) {
    for (let i = 0; i < n; i++) set(i);
    return;
  }
  // A human ear folded away under an animal's: its curls are still in the skin, so nothing draws them.
  for (const i of (mesh.geometry.userData.inkTuckedVerts as number[] | undefined) ?? []) {
    if (i >= n) continue;
    out[i * 2] = EAR_HULL_TAPER;
    out[i * 2 + 1] = INK_CLASS.body * 64 + INK_PART_QUIET;
  }
  const ears = mesh.geometry.userData.inkEarVerts as ArrayLike<number> | undefined;
  if (!ears) return;
  for (let k = 0; k < ears.length; k++) if (ears[k]! < n) set(ears[k]!);
}
/** Hull taper on the outer ear (0.95 = the narrowest the hull goes). */
const EAR_HULL_TAPER = 0.95;

// ---------------------------------------------------------------------------------------------------------------
// Hull shader

/** Shared per-render values for every ink hull (written just before each hull draws). */
export const INK_UNIFORMS = {
  /** The current render target's viewport in device pixels (z, w = width, height). */
  uInkViewport: { value: new THREE.Vector2(1024, 1024) },
  /** Device pixels per CSS pixel. */
  uInkPixelRatio: { value: 1 },
};

/** GLSL declarations for a hull vertex shader (inside `#ifdef INK_LINES`). */
export const INK_HULL_PARS_GLSL = /* glsl */ `
attribute vec2 aInk;
uniform float uInkAmount;
uniform float uInkPx;
uniform vec2 uInkViewport;
uniform float uInkPixelRatio;
uniform float uInkDepthRef;
`;

/**
 * GLSL: the hull offset in view units for a width of `uInkPx` CSS pixels, given the frustum height at this depth.
 * Thins on parts behind the character's centre (uInkDepthRef) and thickens a touch on parts in front, tapers by
 * aInk.x, and is capped in metres for tiny far figures. Blends with the old width by the style's amount.
 */
export const INK_HULL_WIDTH_GLSL = /* glsl */ `
float inkHullWidth(float oldWidth, float frustumHeight, float viewDepth, float flatGain) {
  float px = uInkPx * uInkPixelRatio * flatGain;
  float recede = viewDepth - uInkDepthRef;
  float depthW = 1.0 - 0.32 * smoothstep(0.02, 0.45, recede) + 0.12 * smoothstep(0.02, 0.3, -recede);
  px *= depthW * (1.0 - clamp(aInk.x, 0.0, 0.95));
  float worldPerPx = frustumHeight / max(1.0, uInkViewport.y);
  float w = min(px * worldPerPx, ${INK_MAX_WORLD_WIDTH.toFixed(4)});
  return mix(oldWidth, w, uInkAmount);
}
`;

const _vp = new THREE.Vector4();
const _ref = new THREE.Vector3();

/**
 * Turns a hull material (createOutlineMesh, createSkinnedOutlineMaterial) into the Phase 3 hull: width in screen
 * pixels, per-vertex taper. `depthRef` is the object whose depth counts as the character's centre (thinner lines
 * behind it). Idempotent per material.
 */
export function enableInkHull(mat: THREE.ShaderMaterial, opts: { amount: number; px: number; depthRef?: THREE.Object3D | null }): void {
  if (opts.amount <= 0) return;
  mat.defines = { ...(mat.defines ?? {}), INK_LINES: 1 };
  mat.uniforms.uInkAmount = { value: opts.amount };
  mat.uniforms.uInkPx = { value: opts.px };
  mat.uniforms.uInkViewport = INK_UNIFORMS.uInkViewport;
  mat.uniforms.uInkPixelRatio = INK_UNIFORMS.uInkPixelRatio;
  mat.uniforms.uInkDepthRef = mat.uniforms.uInkDepthRef ?? { value: 0 };
  const ref = opts.depthRef ?? null;
  mat.userData.inkDepthRef = ref;
  mat.onBeforeRender = (renderer, _scene, camera, _geo, object) => {
    renderer.getCurrentViewport(_vp);
    INK_UNIFORMS.uInkViewport.value.set(_vp.z, _vp.w);
    INK_UNIFORMS.uInkPixelRatio.value = renderer.getPixelRatio();
    const r = (mat.userData.inkDepthRef as THREE.Object3D | null) ?? object;
    _ref.setFromMatrixPosition(r.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    mat.uniforms.uInkDepthRef!.value = -_ref.z;
  };
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------------------------
// ID pass material

/**
 * The line pass's ID target: (view normal x, view normal y, part ID, view depth − uInkDepthRef). Skinned and morphed
 * like the meshes; meshes without `aInk` get a per-object fallback ID in a "separate" class.
 */
export function createInkIdMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uInkDepthRef: { value: 0 },
      uInkObject: { value: 0 },
      uInkCavity: { value: 0 },
      uInkFaceOn: { value: 0 },
      uInkCheekDepth: { value: 0 },
      uInkFace: { value: new THREE.Matrix4() },
      uInkFaceEyes: { value: new THREE.Vector4() },
      uInkFaceRadii: { value: new THREE.Vector2(1, 1) },
      uInkFaceMouth: { value: new THREE.Vector4(0, 0, 1, 1) },
      uInkFaceNose: { value: new THREE.Vector4(0, 0, 1, 1) },
      uDqsWeight: DQS_SKINNING_UNIFORMS.uDqsWeight,
      uDqsLegOnly: DQS_SKINNING_UNIFORMS.uDqsLegOnly,
    },
    vertexShader: injectDqsSkinningGlsl(/* glsl */ `
      attribute vec2 aInk;
      uniform float uInkObject;
      uniform float uInkCavity;
      uniform mat4 uInkFace;
      varying vec3 vInkFace;
      flat varying float vInkId;
      varying vec3 vInkN;
      varying float vInkDepth;
      #include <common>
      #include <morphtarget_pars_vertex>
      #include <skinning_pars_vertex>
      void main() {
        #include <morphinstance_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vInkId = uInkCavity > 0.5 ? ${INK_PART_CAVITY}.0 : aInk.y > 0.5 ? aInk.y : uInkObject;
        vInkFace = (uInkFace * vec4(position, 1.0)).xyz;
        vInkN = transformedNormal;
        vInkDepth = -mvPosition.z;
      }`),
    fragmentShader: /* glsl */ `
      uniform float uInkDepthRef;
      uniform float uInkFaceOn;
      uniform float uInkCheekDepth;
      uniform vec4 uInkFaceEyes;
      uniform vec2 uInkFaceRadii;
      uniform vec4 uInkFaceMouth;
      uniform vec4 uInkFaceNose;
      varying vec3 vInkFace;
      flat varying float vInkId;
      varying vec3 vInkN;
      varying float vInkDepth;
      void main() {
        vec3 n = normalize(vInkN);
        if (!gl_FrontFacing) n = -n;
        float id = vInkId;
        if (uInkFaceOn > 0.5 && vInkFace.z > -0.05) {
          vec2 a = (vInkFace.xy - uInkFaceEyes.xy) / uInkFaceRadii;
          vec2 b = (vInkFace.xy - uInkFaceEyes.zw) / uInkFaceRadii;
          vec2 m = (vInkFace.xy - uInkFaceMouth.xy) / uInkFaceMouth.zw;
          vec2 o = (vInkFace.xy - uInkFaceNose.xy) / max(uInkFaceNose.zw, vec2(1e-5));
          float nose = uInkFaceNose.z > 1e-4 ? dot(o, o) : 2.0;
          if (min(min(dot(a, a), dot(b, b)), nose) < 1.0) id = floor(id / 64.0) * 64.0 + ${INK_PART_QUIET}.0;
          else if (dot(m, m) < 1.0) id = floor(id / 64.0) * 64.0 + ${INK_PART_QUIET_MOUTH}.0;
        }
        // The tapered cheek can fold over itself in projection. Keep one silhouette and let the
        // more distant surface under the jaw take the occlusion line. Preserve the mouth and ear IDs.
        if (uInkFaceOn > 0.5 && uInkCheekDepth > 0.0 && id == ${INK_PART_HEAD}.0 &&
            vInkFace.z > -uInkCheekDepth && vInkFace.y > uInkFaceMouth.y - 0.025 && vInkFace.y < uInkFaceEyes.y) {
          id = ${INK_PART_QUIET}.0;
        }
        gl_FragColor = vec4(n.xy, id, vInkDepth - uInkDepthRef);
      }`,
  });
  mat.onBeforeRender = (_r, _s, camera, _g, object) => {
    const slots = INK_CLASS.lastFallback - INK_CLASS.firstFallback + 1;
    const id = (INK_CLASS.firstFallback + (object.id % slots)) * 64 + 1;
    if (mat.uniforms.uInkObject!.value !== id) {
      mat.uniforms.uInkObject!.value = id;
      mat.uniformsNeedUpdate = true;
    }
    object.userData.inkMouthShift?.(camera, object);
    const cavity = object.userData.inkCavity ? 1 : 0;
    if (mat.uniforms.uInkCavity!.value !== cavity) {
      mat.uniforms.uInkCavity!.value = cavity;
      mat.uniformsNeedUpdate = true;
    }
    const face = object.userData.inkFaceWindows as InkFaceWindows | undefined;
    const u = mat.uniforms;
    if (face) {
      u.uInkFaceOn!.value = 1;
      u.uInkCheekDepth!.value = face.cheekDepth ?? 0;
      (u.uInkFace!.value as THREE.Matrix4).copy(face.frame);
      (u.uInkFaceEyes!.value as THREE.Vector4).copy(face.eyes);
      (u.uInkFaceRadii!.value as THREE.Vector2).copy(face.radii);
      (u.uInkFaceMouth!.value as THREE.Vector4).copy(face.mouth);
      (u.uInkFaceNose!.value as THREE.Vector4).copy(face.nose);
      mat.uniformsNeedUpdate = true;
    } else if (u.uInkFaceOn!.value !== 0) {
      u.uInkFaceOn!.value = 0;
      mat.uniformsNeedUpdate = true;
    }
  };
  attachDqsToMaterial(mat);
  return mat;
}

// ---------------------------------------------------------------------------------------------------------------
// Manager

export interface InkLineManagerOptions {
  /** Gives a mesh without a hull the rig's hull (skinned or rigid). Returns the hull or null. */
  attachHull?: (mesh: THREE.Mesh) => THREE.Object3D | null;
  /** The head's centre in world space at build time (hair and ears taper away from it). */
  headCenter?: () => THREE.Vector3 | null;
}

/**
 * Keeps `aInk` current on every surface of a rig and gives every inked mesh a hull. `refresh()` is cheap when nothing
 * changed: a mesh is recomputed only when its vertex buffer was replaced or its vertex count changed.
 */
export function createInkLineManager(
  root: THREE.Object3D,
  profile: Pick<RigStyleProfile, 'theme' | 'stylization'>,
  opts: InkLineManagerOptions = {},
) {
  const amount = lineArtAmount(profile);
  const seen = new WeakMap<THREE.BufferGeometry, { pos: THREE.BufferAttribute; count: number; version: number; slot: number }>();
  const slots = new Map<string, number>();
  let nextSlot: number = INK_CLASS.firstSeparate;
  let version = 0;
  let dirty = true;
  let lastRootChildCount = -1;
  let skipCount = 0;
  const slotFor = (key: string) => {
    let s = slots.get(key);
    if (s === undefined) {
      s = nextSlot;
      nextSlot = nextSlot >= INK_CLASS.lastSeparate ? INK_CLASS.firstSeparate : nextSlot + 1;
      slots.set(key, s);
    }
    return s;
  };

  function refresh(): boolean {
    if (amount <= 0) return false;
    if (!dirty && root.children.length === lastRootChildCount && ++skipCount < 60) {
      return false;
    }
    skipCount = 0;
    lastRootChildCount = root.children.length;
    const meshes: Array<[THREE.Mesh, Exclude<InkClass, 'none'>]> = [];
    const hulled = new Set<THREE.Object3D>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (o.userData.isOutline) {
        const src = o.userData.sourceMesh as THREE.Object3D | undefined;
        if (src) hulled.add(src);
        if (o.parent) hulled.add(o.parent);
        return;
      }
      const cls = inkClassOf(m, root);
      if (cls !== 'none') meshes.push([m, cls]);
    });
    let changed = false;
    let head: THREE.Vector3 | null | undefined;
    for (const [m, cls] of meshes) {
      const geo = m.geometry;
      const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!pos) continue;
      // Panels of one garment share a stable class across refits. Bone IDs still distinguish overlapping parts.
      const slot = cls === 'separate' ? slotFor(m.userData.inkGroup || m.name || `#${m.id}`) : 0;
      // Several locks drawn as one: each keeps the line it had by itself.
      if (geo.userData.inkFixed) continue;
      const s = seen.get(geo);
      const existing = geo.getAttribute(INK_ATTR);
      if (!(s && s.pos === pos && s.count === pos.count && s.version === version && s.slot === slot && existing?.count === pos.count)) {
        head ??= opts.headCenter?.() ?? null;
        geo.setAttribute(INK_ATTR, withTaperFloor(geo, computeInkAttribute(m, cls, slot, head)));
        seen.set(geo, { pos, count: pos.count, version, slot });
        changed = true;
      }
      if (cls !== 'detail' && !hulled.has(m) && !m.userData.siblingOutline && opts.attachHull) {
        const hull = opts.attachHull(m);
        if (hull) {
          hulled.add(m);
          changed = true;
        }
      }
    }
    if (!changed) dirty = false;
    return changed;
  }

  return {
    amount,
    refresh,
    /** Recomputes every mesh on the next refresh (in-place geometry edits: garment refits, settled slider drags). */
    invalidate() {
      version++;
      dirty = true;
    },
  };
}

import * as THREE from 'three';
import type { ArtStylePreset, ArtStyleRender, RigPalette } from '@lifesim/bundled';
import { resolveArtStyle } from '@lifesim/bundled';
import {
  drawAnimeBlush,
  drawAnimeBrows,
  drawAnimeEye,
  masculineOf,
  drawAnimeMouth,
  drawAnimeNose,
  type AnimeFaceInk,
  type AnimeFaceLayout,
  type FaceFeatureFrame,
} from '../rig2d/anime-face-painters';
import { animeOutlineWidth, clamp, deriveShadowColor, deriveSkinInk, rgbaOf } from '../rig2d/anime-style-helpers';
import { resolveRig2DVitals, type Rig2DFaceState, type Rig2DVitalsState } from '../rig2d/rig2d-skeleton';
import type { UniversalSkinLandmarks } from './face-texture-painter';
import type { InkFaceWindows } from './ink-lines';
import { resolveBodyPlanDescriptor } from './body-plan';
import { resolveSpeciesCapabilities } from './species-registry';
import { resolveEyeSocketSpec } from './face-landmarks';
import { mouthTreatmentOf } from './muzzle-fit';
import { designedShadingAmount, designedShadingStyle } from './shade-proxy';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import { animeFaceSurface } from './anime-face-surface';
import type { RigStyleProfile } from './style-profile';

// Phase 4: the anime face painted onto the 3D head.
//
// The puppet's own feature painters (anime-face-painters.ts) draw eyes, brows, nose tick, mouth and blush into a
// canvas laid out in a frontal "face space" (bind space, origin between the eyes, x to the character's left, y up,
// z forward). The skin shader projects that canvas onto the head from its rest positions, so the features sit on the
// surface and wrap with it at every yaw and pitch. The canvas is repainted only when the expression changes.
//
// Perspective anime portraits use one fitted surface and the solver's lip seal (anime-face-surface.ts).
// Orthographic views retain the original angle-dependent morphs:
// - eye fill: the eye sockets are filled up to the eyeball's front, so the painted eye lies on one smooth surface;
// - nose flat: from the front the nose flattens into the face and the painted tick carries it;
// - chin sharp: toward profile the chin comes forward and the jaw narrows;
// - lips flat and lower face: simplify the lip roll and shorten the lower face, with no change on turns;
// - profile nose: take over from nose flat with a small point in silhouette.
// The shader also widens the far eye at 3/4 and biases the eye area toward the camera so a cheek never clips it.

/** Canvas size and the head radius (px) the puppet's layout is drawn at. */
const SIZE = 512;
const R_PX = 150;
/** The puppet's line widths are set for a head of about this radius (px). */
const PUPPET_HEAD_PX = 55;
/** Width factor of the lip line on the seam (see `paint`). */
const SEAM_LINE_WIDEN = 1.8;
/** Canvas row of the eyes. */
const EYE_ROW = SIZE * 0.4;

/** Amount of painted face for a style: the anime styles' designed look; others when strong enough to swap the eyes. */
export function paintedFaceAmount(profile: Pick<RigStyleProfile, 'theme' | 'stylization'>): number {
  return designedShadingAmount(profile);
}
/** The eyeball meshes give way to painted eyes at or above this amount. */
export const PAINTED_FACE_MIN = 0.5;

export interface PaintedFaceViewWeights {
  yaw: number;
  pitch: number;
  noseFlat: number;
  /** How much of the drawn three-quarter nose shows (0 from the front and in profile). */
  noseMark: number;
  chinSharp: number;
  lowerFace: number;
  profileNose: number;
  widenL: number;
  widenR: number;
  /** View-ray bias (m) of each eye's area toward the camera. */
  biasL: number;
  biasR: number;
}

/**
 * How the anime styles draw the nose away from the front. The 3D nose stays anatomical; only its drawing changes.
 * - `shadow`: the nose stays flat into 3/4 and a small flat shadow shape on its far side carries it; toward profile
 *   the real nose comes out for the silhouette.
 * - `tick`: the same, with a short drawn tick down the far side and under the tip instead of the shadow.
 * - `nose3d`: the 3D nose comes back from just off the front (the look before), with no drawn mark.
 */
export type DrawnNose = 'shadow' | 'tick' | 'nose3d';
export const DRAWN_NOSE_DEFAULT: DrawnNose = 'shadow';
function drawnNose(): DrawnNose {
  return DRAWN_NOSE_DEFAULT;
}
/** Yaw (rad) where the drawn nose's 3D shape starts to come out, and where it is fully out (the profile silhouette). */
export const NOSE_OUT: [number, number] = [0.5, 1.25];

/** Corrective weights for a head turned `yaw` (rad, + = camera toward the character's left) and `pitch` from the camera. */
export function paintedFaceViewWeights(yaw: number, pitch: number, amount = 1, nose3d = drawnNose() === 'nose3d'): PaintedFaceViewWeights {
  const ay = Math.abs(yaw);
  const nose = nose3d ? 1 - THREE.MathUtils.smoothstep(ay, 0.12, 1.1) : 1 - THREE.MathUtils.smoothstep(ay, NOSE_OUT[0], NOSE_OUT[1]);
  const mark = nose3d ? 0 : THREE.MathUtils.smoothstep(ay, 0.05, 0.5) * (1 - THREE.MathUtils.smoothstep(ay, 0.9, 1.35));
  const chin = THREE.MathUtils.smoothstep(ay, 0.45, 1.45);
  // The far eye widens and wins over the nose bridge through 3/4, then gives way as the head nears profile, where it
  // is behind the face.
  const toProfile = 1 - THREE.MathUtils.smoothstep(ay, 0.75, 1.1);
  const far = 1 + amount * 0.5 * THREE.MathUtils.smoothstep(ay, 0.05, 0.8) * toProfile;
  const farBias = amount * 0.0025 * THREE.MathUtils.smoothstep(ay, 0.1, 0.6) * toProfile;
  const nearBias = amount * 0.001;
  return {
    yaw,
    pitch,
    noseFlat: amount * nose,
    noseMark: amount * mark,
    chinSharp: amount * chin,
    lowerFace: amount,
    profileNose: amount * (1 - nose),
    // The far eye is the one on the side turning away: camera toward the left (+yaw) makes the right eye far.
    widenL: yaw < 0 ? far : 1,
    widenR: yaw > 0 ? far : 1,
    // Both eyes get the small bias; the far one adds its own on top (zero at the front, so no pop as it switches).
    biasL: nearBias + (yaw < 0 ? farBias : 0),
    biasR: nearBias + (yaw > 0 ? farBias : 0),
  };
}

/** Cumulative drawing treatments for the painted human face. */
export type DrawnFace = 'lips' | 'construction' | 'flat-light';
export const DRAWN_FACE_DEFAULT: DrawnFace = 'flat-light';

export interface PaintedFaceInput {
  treatment?: DrawnFace;
  pal: RigPalette;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  headGeo: THREE.BufferGeometry;
  /** Eye centres and eyeball radius, bind space. */
  eyeL: THREE.Vector3;
  eyeR: THREE.Vector3;
  eyeRadius: number;
  landmarks: UniversalSkinLandmarks;
  /**
   * The lips' contact edge at rest (bind space), ordered from the upper centre past the right corner (12), the lower
   * centre (19) and the left corner (26). The lip line is drawn on it.
   */
  lipRim?: THREE.Vector3[];
  human?: EvaluatedUniversalHuman;
}

/** Face state for one paint (what the puppet frame's face and vitals carry). */
export type PaintedFaceState = Rig2DFaceState & {
  pupilDilation?: number;
  convergence?: number;
};

export const NEUTRAL_FACE: PaintedFaceState = {
  blinkL: 0,
  blinkR: 0,
  gazeX: 0,
  gazeY: 0,
  smile: 0,
  frown: 0,
  pout: 0,
  browsUp: 0,
  browsFurrow: 0,
  jawOpen: 0,
  lipPart: 0,
  tongueOut: 0,
  tongueLift: 0,
  flush: 0,
  blush: 0,
  wideEyes: 0,
  eyeSquint: 0,
};

/** Debug switches for probes: drop the eyes or all features, or override the eye bias. */
export interface PaintedFaceDebug {
  eyes?: boolean;
  features?: boolean;
  eyeBias?: number;
}

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _o = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Nearest head vertex (by UV) to a landmark: its bind-space position. */
function landmarkPoint(geo: THREE.BufferGeometry, uv: [number, number], out: THREE.Vector3) {
  const uvs = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  let best = -1,
    bd = Infinity;
  for (let i = 0; i < uvs.count; i++) {
    const d = (uvs.getX(i) - uv[0]) ** 2 + (uvs.getY(i) - uv[1]) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return out.fromBufferAttribute(pos, Math.max(0, best));
}

export function createPaintedFace(input: PaintedFaceInput) {
  const { pal, render, profile, headGeo, landmarks } = input;
  const amount = paintedFaceAmount(profile);
  const style: ArtStylePreset = { ...resolveArtStyle(profile.theme), render };
  // An animal muzzle, beak, or creature face: painted eyes, brows and blush only; no human nose flattening or chin.
  const { headMorph } = resolveBodyPlanDescriptor(pal);
  const muzzle = mouthTreatmentOf(pal, headMorph) !== 'human';

  let inspecting = false;
  const treatment = input.treatment ?? DRAWN_FACE_DEFAULT;
  const constructed = !muzzle && treatment !== 'lips';
  const speciesCaps = resolveSpeciesCapabilities(pal);
  const sculpt =
    !!input.human &&
    constructed &&
    speciesCaps.allowPaintedAnimeSculpt &&
    headMorph === 'human' &&
    (profile.theme === 'soft-anime-cel' || profile.theme === 'semi-realistic-anime');
  let perspective = false;

  // Face space (bind): origin between the eyes, X to the character's left, Y up, Z forward.
  const origin = input.eyeL.clone().lerp(input.eyeR, 0.5);
  const X = input.eyeL.clone().sub(input.eyeR);
  const eyeDist = Math.max(0.02, X.length());
  X.normalize();
  const Y = new THREE.Vector3(0, 1, 0).addScaledVector(X, -X.y).normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
  /** Bind → face space. */
  const toFace = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(origin).invert();
  const faceOf = (p: THREE.Vector3, out = new THREE.Vector3()) => out.copy(p).applyMatrix4(toFace);

  // Canvas: the puppet's front layout at head radius R_PX, its eyes on the 3D eyes.
  const eyeScale = clamp(render.eyeScale * (((pal.eyeSizePct ?? 50) / 50) * 0.24 + 0.88), 0.78, 1.55);
  const { apertureScale, cornerTilt } = resolveEyeSocketSpec(pal, profile);
  const r = R_PX;
  const layout: AnimeFaceLayout = {
    r,
    isProfile: false,
    dir: 1,
    eyeY: r * 0.08,
    eyeSpan: r * 0.41,
    eyeW: r * 0.175 * eyeScale * (1 - 0.08 * masculineOf(pal)),
    eyeH: r * (sculpt ? 0.172 : 0.145) * (1 - 0.24 * masculineOf(pal)) * eyeScale * apertureScale,
    faceShiftX: 0,
    under: 0,
    over: 0,
  };
  /** Pixels per metre in face space: the 3D eyes land on the puppet's eye spacing. */
  const k = (2 * layout.eyeSpan) / eyeDist;
  /** Canvas position of the head centre the puppet draws around. */
  const head2D = { x: SIZE / 2, y: EYE_ROW - layout.eyeY };
  const canvasOf = (pFace: THREE.Vector3) => ({ x: SIZE / 2 + pFace.x * k, y: EYE_ROW - pFace.y * k });
  const mouth = canvasOf(faceOf(landmarkPoint(headGeo, landmarks.mouthCenter, _v)));
  // The atlas centre sits on the upper lip. Place the line at the slit underneath it.
  const lipTop = canvasOf(faceOf(landmarkPoint(headGeo, landmarks.upperLipTop, _v)));
  mouth.y += Math.abs(mouth.y - lipTop.y) * 0.35;
  const nose = canvasOf(faceOf(landmarkPoint(headGeo, landmarks.noseTip, _v)));
  // The lip line lies on the real seam between the lips: the midline of the rim's upper and lower edges at rest. The
  // mouth area is mapped from the head's expression-free positions (aFaceFlatMask.yzw), so the line is glued to
  // the lip skin. It moves with the 3D lips as they smile or purse, and when they part each half rides its own lip's
  // edge instead of hanging over the opening.
  const seam = lipSeam(input.lipRim?.map((p) => canvasOf(faceOf(p, _o))));

  // Bind → canvas UV (x, y), and face-space depth (z, metres). The canvas texture is flipped (canvas top = v 1).
  const toUv = new THREE.Matrix4().set(k / SIZE, 0, 0, 0.5, 0, k / SIZE, 0, 1 - EYE_ROW / SIZE, 0, 0, 1, 0, 0, 0, 0, 1).multiply(toFace);
  const eyeUv = (p: THREE.Vector3) => {
    const c = canvasOf(faceOf(p, _o));
    return [c.x / SIZE, 1 - c.y / SIZE] as const;
  };
  const [lx, ly] = eyeUv(input.eyeL);
  const [rx, ry] = eyeUv(input.eyeR);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  let detail: THREE.CanvasTexture | undefined;
  const uniforms = {
    uFacePaintMap: { value: texture as THREE.Texture },
    uFacePaintFrame: { value: toUv },
    uFacePaintOn: { value: 1 },
    uFaceLight: { value: 0 },
    /** Eye centres in canvas UV: (lx, ly, rx, ry). */
    uFaceEyes: { value: new THREE.Vector4(lx, ly, rx, ry) },
    /** Eye window half-size in canvas UV (x, y) for widening and the depth bias. */
    uFaceEyeWin: { value: new THREE.Vector2((layout.eyeW * 1.9) / SIZE, (layout.eyeH * 2.6) / SIZE) },
    uFaceEyeWiden: { value: new THREE.Vector2(1, 1) },
    uFaceEyeBias: { value: new THREE.Vector2(0, 0) },
    /** Mouth window in canvas UV (cx, cy, rx, ry), mapped from the rest positions; zero radii when there is none. */
    uFaceMouthWin: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** Drawn three-quarter nose: (shadow amount, tick amount, far side in canvas x (±1), 0). */
    uFaceNoseMark: { value: new THREE.Vector4(0, 0, 1, 0) },
    /** The nose tip in canvas UV and the head radius in UV (the marks' unit). */
    uFaceNoseGeo: { value: new THREE.Vector4(nose.x / SIZE, 1 - nose.y / SIZE, r / SIZE, 0) },
    /** The shadow shape multiplies the skin by the style's designed shadow; the tick takes the face's ink. */
    uFaceNoseShade: { value: new THREE.Color(designedShadingStyle(profile).shadow) },
    uFaceNoseInk: { value: new THREE.Color(deriveSkinInk(pal.skinShade, style)) },
  };
  // The mouth window covers the lips and the corners' travel, and stays clear of the nose tick and the blush.
  if (seam && !muzzle) {
    const rx = Math.max(seam.halfW * 1.45, r * 0.3);
    const ry = clamp((seam.yAt(seam.cx) - nose.y) * 0.62, r * 0.08, r * 0.2);
    uniforms.uFaceMouthWin.value.set(seam.cx / SIZE, 1 - seam.yAt(seam.cx) / SIZE, rx / SIZE, ry / SIZE);
  }

  // Ink and line widths: the puppet's, scaled from its usual head size to the canvas head.
  const sizeMul = R_PX / PUPPET_HEAD_PX;
  const line = render.line > 0.04 ? render.line * 0.72 : 0;
  const ink: AnimeFaceInk = {
    skinInk: deriveSkinInk(pal.skinShade, style),
    skinShade: deriveShadowColor(pal.skin, style, 0.28),
    outlineW: (line ? Math.max(line, animeOutlineWidth(style, 250)) : 0) * sizeMul * 1.65,
    zScale: sizeMul,
  };
  let vitals: Rig2DVitalsState = resolveRig2DVitals(pal);
  let palette = pal;
  // Eye colours are independent in the Studio. Keep the 2D painter agnostic to the 3D palette overrides.
  const tinted = (color?: string) => (color && /^#[a-f0-9]{6}$/i.test(color) ? { ...palette, eyeColor: color } : palette);
  let left = tinted(pal.leftIrisTint);
  let right = tinted(pal.rightIrisTint);
  let lastFace: PaintedFaceState = NEUTRAL_FACE;
  let lastSig = '';
  let debug: PaintedFaceDebug = {};
  const stats = { paints: 0, ms: 0, lastMs: 0 };

  function signature(f: PaintedFaceState) {
    const q = (n: number, s = 50) => Math.round(n * s);
    return [
      f.blinkL,
      f.blinkR,
      q(f.pupilDilation ?? vitals.pupilDilation, 20),
      q(f.convergence ?? 0, 20),
      q(f.gazeX, 20),
      q(f.gazeY, 20),
      q(f.smile),
      q(f.frown),
      q(f.pout),
      q(f.browsUp),
      q(f.browsFurrow),
      q(f.jawOpen),
      q(f.lipPart),
      q(f.blush),
      q(f.wideEyes),
      q(f.eyeSquint),
      debug.eyes === false ? 'ne' : '',
      debug.features === false ? 'nf' : '',
    ].join(',');
  }

  /** Repaints the feature canvas when the face changed. Returns the paint time in ms (0 when skipped). */
  function paint(face: PaintedFaceState, force = false): number {
    lastFace = face;
    const sig = signature(face);
    if (!force && sig === lastSig) return 0;
    lastSig = sig;
    const t0 = performance.now();
    const scale = perspective ? 2 : 1;
    if (perspective && !detail) {
      const hi = document.createElement('canvas');
      hi.width = hi.height = SIZE * scale;
      detail = new THREE.CanvasTexture(hi);
      detail.colorSpace = texture.colorSpace;
      detail.anisotropy = texture.anisotropy;
    }
    const active = perspective ? detail! : texture;
    uniforms.uFacePaintMap.value = active;
    const ctx = (active.image as HTMLCanvasElement).getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    if (debug.features !== false) {
      const frame: FaceFeatureFrame = {
        face,
        vitals: { ...vitals, pupilDilation: face.pupilDilation ?? vitals.pupilDilation },
        facingSign: 1,
      };
      ctx.save();
      ctx.translate(head2D.x, head2D.y);
      // Lower on the face than real eyes, which leaves less empty cheek above the mouth.
      const drop = perspective ? r * 0.05 : 0;
      ctx.translate(0, drop);
      drawAnimeBlush(ctx, frame, palette, style, layout, ink);
      if (debug.eyes !== false) {
        const { eyeSpan, eyeY, eyeW, eyeH } = layout;
        for (const side of [-1, 1] as const) {
          const gazeX = clamp(face.gazeX - side * (face.convergence ?? 0) * 0.14, -1, 1);
          const eyeFrame = { ...frame, face: { ...face, gazeX } };
          ctx.save();
          ctx.translate(side * eyeSpan * (perspective ? 0.94 : 1), eyeY);
          ctx.rotate(-side * (cornerTilt - 0.04));
          drawAnimeEye(
            ctx,
            0,
            0,
            // Up close a lens makes them look bigger than the flat views do.
            eyeW * (perspective ? 1.06 : 1),
            eyeH * (perspective ? 0.9 : 1),
            side,
            side === 1 ? face.blinkL : face.blinkR,
            eyeFrame,
            side === 1 ? left : right,
            style,
            ink.skinInk,
            ink.outlineW,
            false,
            ink.zScale,
            // Animals have hardly any white showing round the iris.
            perspective || muzzle,
          );
          ctx.restore();
        }
      }
      // Faint on fur: enough to show a mood, without a person's drawn-on eyebrows.
      ctx.globalAlpha = muzzle ? 0.45 : 1;
      drawAnimeBrows(ctx, frame, palette, style, layout, ink, perspective);
      ctx.globalAlpha = 1;
      ctx.translate(0, -drop);
      // The puppet places the nose tick and mouth by head proportions; on the 3D head they go on its nose and lips.
      // A muzzle keeps its own sculpted nose and mouth.
      if (!muzzle) {
        ctx.save();
        ctx.translate(0, nose.y - head2D.y - (layout.eyeY + r * 0.31));
        if (perspective) {
          ctx.translate(0, layout.eyeY + r * 0.31);
          ctx.scale(r, r);
          ctx.fillStyle = ink.skinInk;
          // Just the shadow under the tip, in the middle: from the front an anime nose is hardly drawn.
          ctx.globalAlpha = 0.62;
          ctx.beginPath();
          ctx.moveTo(-0.044, 0.01);
          ctx.quadraticCurveTo(0, 0.034, 0.044, 0.01);
          ctx.quadraticCurveTo(0, 0.074, -0.044, 0.01);
          ctx.fill();
        } else if (!constructed || inspecting) drawAnimeNose(ctx, frame, palette, style, layout, ink);
        else {
          // A short tapered dash at the tip, instead of a dot layered over the three-quarter shadow.
          const y = layout.eyeY + r * 0.31;
          ctx.fillStyle = ink.skinInk;
          ctx.globalAlpha = 0.76;
          ctx.beginPath();
          ctx.moveTo(-r * 0.034, y + r * 0.016);
          ctx.lineTo(r * 0.026, y - r * 0.022);
          ctx.lineTo(r * 0.012, y + r * 0.014);
          ctx.fill();
        }
        ctx.restore();
        // The rig already opens real lips and animates the tongue. Fade the drawn lip line as they part
        // so the puppet's second set of teeth and tongue cannot land above the moving mouth.
        // Only the ink line is drawn: the lip colour is painted on the 3D lips (face-texture-painter),
        // so it stays on them as they move and open.
        if (perspective && seam) {
          // A hint of the lower lip, just under the line. Any wider and it reads as a smudge.
          // Leave deliberate lipstick to the skin atlas.
          ctx.save();
          ctx.translate(seam.cx - head2D.x, seam.yAt(seam.cx) - head2D.y + r * 0.045);
          ctx.scale(seam.halfW * 0.5, r * 0.04);
          const tint = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
          const lip = palette.makeupConfig?.lipColor ?? '#ad515c';
          tint.addColorStop(0, lip);
          tint.addColorStop(1, rgbaOf(lip, 0));
          ctx.globalAlpha = 0.16 * (1 - (palette.makeupConfig?.lipIntensity ?? 0));
          ctx.fillStyle = tint;
          ctx.fillRect(-1, -1, 2, 2);
          ctx.restore();
        }
        const opening = perspective && face.lipPart >= 0 ? face.lipPart : Math.max(face.jawOpen, face.lipPart);
        ctx.globalAlpha = 1 - THREE.MathUtils.smoothstep(opening, 0.04, 0.24);
        if (ctx.globalAlpha > 0) {
          if (perspective && seam) {
            // The aperture itself becomes the line as the lips part. Taper
            // the corners and round the centre over the moving contact edge.
            ctx.translate(seam.cx - head2D.x, seam.yAt(seam.cx) - head2D.y);
            const smile = clamp(face.smile - face.frown, -1, 1);
            const half = Math.min(r * (0.175 + 0.07 * Math.abs(smile)), seam.halfW * 0.95);
            const thick = Math.max(ink.outlineW, ink.zScale) * 1.3;
            // The lips lift from the corners in two straight halves. Hang the line between them, or a smile is a "v".
            // At rest it turns up the least bit: dead straight looks blank.
            const sag = r * (0.115 * smile + 0.03 * (1 - Math.abs(smile)));
            const at = (x: number) => (Math.abs(x) - x * x) * sag;
            ctx.fillStyle = '#6d2f3c';
            ctx.beginPath();
            // Corners a little up, and enough of it above the fold between the lips to be seen all the way along.
            for (let i = -8; i <= 8; i++) ctx.lineTo((i / 8) * half, at(i / 8) - thick * (0.75 + 0.25 * (i / 8) ** 2));
            for (let i = 8; i >= -8; i--) ctx.lineTo((i / 8) * half, at(i / 8) + thick * (0.32 - 1.32 * (i / 8) ** 2));
            ctx.fill();
          } else if (seam) {
            // On the rest seam the 3D lips carry the smile, frown and pout. The line takes the seam's own curve: the
            // puppet's quadratic through the seam at the line's ends, with its middle on the seam's centre.
            const radius = inspecting ? r : r * 0.84;
            const weight = inspecting ? SEAM_LINE_WIDEN : SEAM_LINE_WIDEN * 0.95;
            const halfW = radius * 0.19;
            const endY = (seam.yAt(seam.cx - halfW) + seam.yAt(seam.cx + halfW)) / 2;
            const bend = (2 * (seam.yAt(seam.cx) - endY)) / (radius * 0.11);
            const lips = { ...frame, face: { ...face, jawOpen: 0, lipPart: 0, pout: 0, smile: Math.max(0, bend), frown: Math.max(0, -bend) } };
            // Half the line falls on the lips' rolled-in contact edge, which faces away from the camera: draw it wider
            // so the part that shows keeps the puppet's weight.
            drawAnimeMouth(
              ctx,
              seam.cx - head2D.x,
              endY - head2D.y,
              radius,
              lips,
              palette,
              style,
              ink.skinInk,
              ink.outlineW * weight,
              false,
              ink.zScale * weight,
              true,
            );
          } else {
            const lips = { ...frame, face: { ...face, jawOpen: 0, lipPart: 0 } };
            drawAnimeMouth(ctx, mouth.x - head2D.x, mouth.y - head2D.y, r, lips, palette, style, ink.skinInk, ink.outlineW, false, ink.zScale, true);
          }
        }
      }
      ctx.restore();
    }
    active.needsUpdate = true;
    const ms = performance.now() - t0;
    stats.paints++;
    stats.ms += ms;
    stats.lastMs = ms;
    return ms;
  }

  // ------------------------------------------------------------------------------------------------------------
  // Corrective morph targets (relative, bind space). Computed once from the neutral head.
  const pos = headGeo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = headGeo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const n = pos.count;
  const fill = new Float32Array(n * 3),
    fillN = new Float32Array(n * 3);
  const flat = new Float32Array(n * 3),
    flatN = new Float32Array(n * 3);
  const chin = new Float32Array(n * 3);
  const lips = new Float32Array(n * 3);
  const jaw = new Float32Array(n * 3);
  const point = new Float32Array(n * 3);
  // Scale the drawing with the character. Translate both edges of the slit together, including the lining
  // and the drawn interior. Leave the expression offsets and the UVs of the contact edge alone.
  const seamY = seam ? (EYE_ROW - seam.yAt(seam.cx)) / k : (EYE_ROW - mouth.y) / k;
  const lift = eyeDist * 0.17;
  const mouthOffset = new THREE.Vector3(0, constructed ? lift : 0, -eyeDist * 0.105).multiplyScalar(amount);
  const R = input.eyeRadius;
  const eyesF = [faceOf(input.eyeL), faceOf(input.eyeR)];
  const mouthF = faceOf(landmarkPoint(headGeo, landmarks.mouthCenter, _v));
  const noseF = faceOf(landmarkPoint(headGeo, landmarks.noseTip, _v));
  const chinF = faceOf(landmarkPoint(headGeo, landmarks.chinTip, _v));
  // The face plane the nose flattens into: the brow between the eyes at the top, the upper lip at the bottom.
  const bridgeZ = (eyesF[0]!.z + eyesF[1]!.z) / 2 + R * 0.95;
  const lipZ = mouthF.z;
  // Distances below the eye line in units of interocular separation.
  const atLip = -seamY / eyeDist;
  // Feather the hull into the unlined cheek. Inspection uses the original outline.
  const outline = constructed ? (headGeo.getAttribute('aOutlineMask') as THREE.BufferAttribute | undefined) : undefined;
  const originalMask = outline?.array.slice();
  const tip = -noseF.y / eyeDist;
  const p = new THREE.Vector3(),
    q = new THREE.Vector3(),
    nn = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);
  const rot = new THREE.Matrix3().setFromMatrix4(toFace);
  const rotInv = rot.clone().invert();
  const smooth = THREE.MathUtils.smoothstep;
  /** Face-space box (m) of the nose: what stands out of the face plane between the eyes and the upper lip. */
  const noseBox = new THREE.Box2(new THREE.Vector2(noseF.x, noseF.y), new THREE.Vector2(noseF.x, noseF.y));
  for (let i = 0; i < n; i++) {
    faceOf(p.fromBufferAttribute(pos, i), q);
    // Feather the jaw into the cheek and through the join with the neck. The chin rises a
    // little further than the mouth. A relative taper preserves individual jaw shapes.
    const side = Math.abs(q.x) / eyeDist;
    const depth = q.z / eyeDist;
    const down = -q.y / eyeDist;
    if (outline) {
      const cheek = smooth(depth, -0.84, -0.35) * smooth(down, 0, 0.25) * (1 - smooth(down, atLip - 0.08, atLip + 0.2));
      outline.setX(i, outline.getX(i) * (1 - cheek));
    }
    const front = smooth(depth, -1.36, -0.54) * (1 - smooth(down, 1.98, 2.35));
    if (front > 0 && down > 0.3) {
      const raise = smooth(down, 0.65, atLip - 0.07);
      const taper = smooth(down, 0.3, atLip + 0.12);
      const under = smooth(down, atLip + 0.15, atLip + 0.65);
      const y = lift * (raise + 0.32 * under) * (1 - 0.72 * smooth(side, 0.43, 1.1));
      _o.set(-q.x * 0.17 * taper * smooth(side, 0.24, 0.69), y, 0)
        .multiplyScalar(front)
        .applyMatrix3(rotInv)
        .toArray(jaw, i * 3);
    }
    if (q.z < -0.05) continue;
    // Recess the edges and lining together, then ease just the high points toward a shared plane.
    // Moving the outside alone can expose a strip of dark lining above a smile.
    const lipMask = (1 - smooth(side, 0.21, 0.59)) * (1 - smooth(Math.abs(down - atLip), 0.18, 0.37));
    if (lipMask > 0) {
      const plane = eyeDist * (0.43 - side * side * 0.48);
      const recess = eyeDist * 0.068;
      const dz = -(recess + Math.max(0, q.z - plane - recess) * 0.76) * lipMask * smooth(depth, -0.55, 0.08);
      _o.set(0, 0, dz)
        .applyMatrix3(rotInv)
        .toArray(lips, i * 3);
    }
    // In profile, trim the round tip and bridge to two sloping planes. Cross-fade with the existing
    // frontal flattening rather than adding both displacements at the same time.
    const noseMask = (1 - smooth(side, 0.12, 0.36)) * smooth(down, 0.03, 0.3) * (1 - smooth(down, tip + 0.14, tip + 0.31));
    if (noseMask > 0) {
      const slope = down < tip ? 0.31 : 0.82;
      const limit = eyeDist * (0.61 - Math.abs(down - tip) * slope - side * 0.31);
      const dz = -Math.max(0, q.z - limit) * 0.92 * noseMask;
      _o.set(0, 0, dz)
        .applyMatrix3(rotInv)
        .toArray(point, i * 3);
    }
    // Eye fill: lift the socket to the eyeball's front sphere, feathered at the rim. The lids stay; the line pass
    // keeps the eye windows quiet (INK_PART_QUIET), so their margins draw no contour over the painted eye.
    for (const e of eyesF) {
      const dx = q.x - e.x,
        dy = q.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d > R * 1.3) continue;
      const dd = Math.min(d, R * 0.999);
      const front = e.z + Math.sqrt(R * R - dd * dd);
      const w = 1 - smooth(d, R * 0.95, R * 1.3);
      const lift = Math.max(0, front - q.z) * w;
      if (lift <= 0) continue;
      _o.set(0, 0, lift).applyMatrix3(rotInv);
      fill[i * 3] = _o.x;
      fill[i * 3 + 1] = _o.y;
      fill[i * 3 + 2] = _o.z;
      if (nrm) {
        nn.set(dx, dy, Math.sqrt(Math.max(0, R * R - dd * dd)))
          .normalize()
          .applyMatrix3(rotInv);
        _o.fromBufferAttribute(nrm, i);
        fillN[i * 3] = (nn.x - _o.x) * w;
        fillN[i * 3 + 1] = (nn.y - _o.y) * w;
        fillN[i * 3 + 2] = (nn.z - _o.z) * w;
      }
    }
    // Nose flat: between the eyes' inner corners, from the bridge down to the upper lip, push the nose back.
    const nx = 1 - smooth(Math.abs(q.x), eyeDist * 0.2, eyeDist * 0.42);
    const ny = smooth(q.y, mouthF.y + 0.004, noseF.y - 0.002) * (1 - smooth(q.y, -R * 0.2, R * 0.6));
    const wn = nx * ny;
    if (wn > 0) {
      const t = THREE.MathUtils.clamp((q.y - mouthF.y) / Math.max(1e-4, -mouthF.y), 0, 1);
      const plane = THREE.MathUtils.lerp(lipZ, bridgeZ, t);
      if (wn > 0.3 && q.z - plane > 0.002) noseBox.expandByPoint(new THREE.Vector2(q.x, q.y));
      const back = Math.max(0, q.z - plane) * wn * 0.85;
      if (back > 0) {
        _o.set(0, 0, -back).applyMatrix3(rotInv);
        flat[i * 3] = _o.x;
        flat[i * 3 + 1] = _o.y;
        flat[i * 3 + 2] = _o.z;
        if (nrm) {
          _o.fromBufferAttribute(nrm, i);
          nn.copy(_o)
            .applyMatrix3(rot)
            .lerp(forward, wn * 0.8)
            .normalize()
            .applyMatrix3(rotInv);
          flatN[i * 3] = nn.x - _o.x;
          flatN[i * 3 + 1] = nn.y - _o.y;
          flatN[i * 3 + 2] = nn.z - _o.z;
        }
      }
    }
    // Chin sharp: below the mouth, bring the chin forward and down and narrow the jaw toward it.
    const below = smooth(mouthF.y - q.y, 0.004, Math.max(0.01, mouthF.y - chinF.y));
    if (below > 0 && q.z > chinF.z - 0.07) {
      const mid = 1 - smooth(Math.abs(q.x), 0.004, 0.05);
      _o.set(-q.x * 0.16 * below, -0.004 * below * mid, 0.007 * below * mid).applyMatrix3(rotInv);
      chin[i * 3] = _o.x;
      chin[i * 3 + 1] = _o.y;
      chin[i * 3 + 2] = _o.z;
    }
  }
  const morphPos = [new THREE.BufferAttribute(fill, 3), new THREE.BufferAttribute(flat, 3), new THREE.BufferAttribute(chin, 3)];
  morphPos[0]!.name = 'paint_eye_fill';
  morphPos[1]!.name = 'paint_nose_flat';
  morphPos[2]!.name = 'paint_chin_sharp';
  const morphNrm = [new THREE.BufferAttribute(fillN, 3), new THREE.BufferAttribute(flatN, 3), new THREE.BufferAttribute(new Float32Array(n * 3), 3)];

  if (!muzzle) {
    for (const [name, delta] of [
      ['paint_lips_flat', lips],
      ['paint_lower_face', jaw],
      ['paint_profile_nose', point],
    ] as const) {
      const attr = new THREE.BufferAttribute(delta, 3);
      attr.name = name;
      morphPos.push(attr);
      morphNrm.push(new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    }
  }

  if (sculpt && input.human) {
    const surface = animeFaceSurface(headGeo, toFace, eyeDist, tip, atLip, input.human, jaw);
    morphPos.push(surface.position, surface.seal);
    morphNrm.push(surface.normals, new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  }

  const flatPos = morphPos.slice(0, 6);
  const flatNrm = morphNrm.slice(0, 6);
  // Keep the original shaders for inspection and orthographic views. A different
  // morph layout can change the rendered eye and nose even with zero weights on the extra channels.
  let faceMeshes: THREE.Mesh[] = [];
  const paintedMask = outline?.array.slice();
  function selectTargets(on: boolean) {
    if (outline && originalMask && paintedMask) {
      outline.array.set(on ? originalMask : paintedMask);
      outline.needsUpdate = true;
    }
    headGeo.morphAttributes.position = on ? morphPos.slice(0, 3) : perspective ? morphPos : flatPos;
    if (nrm) headGeo.morphAttributes.normal = on ? morphNrm.slice(0, 3) : perspective ? morphNrm : flatNrm;
    for (const mesh of faceMeshes) {
      const previous = mesh.morphTargetInfluences;
      mesh.updateMorphTargets();
      if (previous && mesh.morphTargetInfluences) {
        for (let i = 0; i < 3; i++) mesh.morphTargetInfluences[i] = previous[i]!;
      }
    }
  }

  /** Adds the corrective targets to the head geometry (once) and creates the meshes' influence arrays. */
  function attachMorphs(meshes: THREE.Mesh[]) {
    faceMeshes = meshes;
    if (!headGeo.morphAttributes.position?.length) {
      headGeo.morphAttributes.position = flatPos;
      if (nrm) headGeo.morphAttributes.normal = flatNrm;
      headGeo.morphTargetsRelative = true;
    }
    for (const m of meshes) {
      m.updateMorphTargets();
      if (m.morphTargetInfluences) m.morphTargetInfluences[0] = 1;
    }
  }

  // ------------------------------------------------------------------------------------------------------------
  // Perspective uses one surface through the turn. Orthographic uses the angle corrections.
  let last: PaintedFaceViewWeights = paintedFaceViewWeights(0, 0, amount);
  // A muzzle really is in front of the far eye, so the far eye only gets the near eye's small bias there.
  const setBias = () => {
    const near = Math.min(last.biasL, last.biasR);
    uniforms.uFaceEyeBias.value.set(debug.eyeBias ?? (muzzle ? near : last.biasL), debug.eyeBias ?? (muzzle ? near : last.biasR));
  };
  const _w = new THREE.Matrix4();
  const _cam = new THREE.Vector3();
  /**
   * `bindToWorld` takes bind-space points to the head's current world position (head bone world × its inverse bind ×
   * the mesh's bind matrix). Sets the morph weights on `meshes` and the shader uniforms.
   */
  function view(camera: THREE.Camera, bindToWorld: THREE.Matrix4, meshes: THREE.Mesh[]) {
    _w.multiplyMatrices(bindToWorld, _m.copy(toFace).invert());
    _o.setFromMatrixPosition(_w);
    _w.decompose(_v, _q, _cam);
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    if (ortho) camera.getWorldDirection(_cam).negate();
    else _cam.setFromMatrixPosition(camera.matrixWorld).sub(_o);
    _cam.applyQuaternion(_q.invert());
    const yaw = Math.atan2(_cam.x, _cam.z);
    const pitch = Math.atan2(_cam.y, Math.hypot(_cam.x, _cam.z));
    last = paintedFaceViewWeights(yaw, pitch, amount);
    const shape = constructed && !inspecting;
    const useSurface = sculpt && !inspecting && !!(camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    if (useSurface !== perspective) {
      perspective = useSurface;
      selectTargets(inspecting);
      paint(lastFace, true);
    }
    if (perspective) {
      // The cheek and bridge now occlude the far corner. Let it recede with
      // perspective, without pushing fragments through the silhouette.
      last.widenL = last.widenR = 1;
      last.biasL = last.biasR = 0;
      last.noseFlat = last.profileNose = 0;
    }
    if (sculpt) {
      // The lining stretches below the rest window on wide vowels. Keep its
      // internal folds out of the ink pass while preserving the outer contour.
      const aperture = lastFace.lipPart < 0 ? lastFace.jawOpen : lastFace.lipPart;
      const extent = perspective ? 1 + smooth(aperture, 0.3, 0.85) : 1;
      inkWindows.mouth.z = (mouthRx / SIZE) * extent;
      inkWindows.mouth.w = (mouthRy / SIZE) * extent;
    }
    uniforms.uFaceLight.value = shape && treatment === 'flat-light' ? amount : 0;
    for (const m of meshes) {
      const inf = m.morphTargetInfluences;
      if (!inf || inf.length < 3) continue;
      inf[0] = perspective ? 0 : 1;
      if (inf.length >= 8) {
        inf[6] = perspective ? 1 : 0;
        inf[7] = perspective && lastFace.lipPart < 0 ? 1 - smooth(lastFace.jawOpen, 0, 0.17) : 0;
      }
      inf[1] = muzzle ? 0 : last.noseFlat;
      inf[2] = muzzle || perspective ? 0 : last.chinSharp * (shape ? 0.17 : 1);
      if (inf.length >= 6) {
        inf[3] = perspective || muzzle || inspecting ? 0 : amount;
        inf[4] = shape ? last.lowerFace : 0;
        inf[5] = shape ? last.profileNose : 0;
      }
    }
    uniforms.uFaceEyeWiden.value.set(last.widenL, last.widenR);
    // The drawn nose's mark sits on the side turning away: camera toward the left (+yaw) puts it on the right (−x).
    const nose = muzzle ? 0 : last.noseMark;
    const kind = drawnNose();
    uniforms.uFaceNoseMark.value.set(kind === 'shadow' ? nose : 0, kind === 'tick' ? nose : 0, yaw > 0 ? -1 : 1, 0);
    setBias();
    return last;
  }

  /** Adds FACE_PAINT to a skin material (chained after its own shader patch). */
  function patchMaterial(mat: THREE.Material) {
    if (mat.userData.facePaint) return;
    mat.userData.facePaint = true;
    const prev = mat.onBeforeCompile.bind(mat);
    const prevKey = mat.customProgramCacheKey.bind(mat);
    mat.defines = { ...(mat.defines ?? {}), FACE_PAINT: 1 };
    mat.onBeforeCompile = (shader, renderer) => {
      prev(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${FACE_PAINT_VERTEX_PARS}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${FACE_PAINT_VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FACE_PAINT_FRAGMENT_PARS}`)
        .replace('#include <emissivemap_fragment>', `${FACE_PAINT_FRAGMENT}\n#include <emissivemap_fragment>`);
    };
    mat.customProgramCacheKey = () => `${prevKey()}-facepaint4`;
    mat.needsUpdate = true;
  }

  // Suppress internal lid, nostril and lip contours. The ID pass still draws the silhouette in profile.
  const cornerL = canvasOf(faceOf(landmarkPoint(headGeo, landmarks.mouthLeft, _v)));
  const cornerR = canvasOf(faceOf(landmarkPoint(headGeo, landmarks.mouthRight, _v)));
  const mouthRx = Math.max(Math.abs(cornerL.x - cornerR.x) * 0.5 * 1.3, layout.r * 0.2);
  const mouthRy = Math.max(Math.abs(mouth.y - lipTop.y) * 2.2, layout.r * 0.29);
  // The quiet nose window covers the whole nose, however big the head's nose is (a goblin's, a dwarf's).
  const noseR = new THREE.Vector2(
    Math.max(layout.r * 0.34, Math.max(noseF.x - noseBox.min.x, noseBox.max.x - noseF.x) * k * 1.3),
    Math.max(layout.r * 0.38, Math.max(noseF.y - noseBox.min.y, noseBox.max.y - noseF.y) * k * 1.3),
  );
  const inkWindows: InkFaceWindows = {
    frame: toUv,
    get cheekDepth() {
      return constructed && !inspecting ? eyeDist * 0.86 : 0;
    },
    eyes: uniforms.uFaceEyes.value,
    radii: new THREE.Vector2((layout.eyeW * 1.4) / SIZE, (layout.eyeH * 1.75) / SIZE),
    // A muzzle's nose and mouth keep their contours: no window (a zero radius never matches).
    mouth: new THREE.Vector4(mouth.x / SIZE, 1 - mouth.y / SIZE, muzzle ? 1e-6 : mouthRx / SIZE, muzzle ? 1e-6 : mouthRy / SIZE),
    nose: new THREE.Vector4(nose.x / SIZE, 1 - (nose.y - layout.r * 0.04) / SIZE, muzzle ? 0 : noseR.x / SIZE, muzzle ? 0 : noseR.y / SIZE),
  };
  return {
    amount,
    texture,
    uniforms,
    inkWindows,
    stats,
    /** Face-space data for tests and probes. */
    frame: { origin, X, Y, Z, k, eyeUv: { l: [lx, ly], r: [rx, ry] }, mouth, nose },
    paint,
    attachMorphs,
    view,
    patchMaterial,
    lastView: () => last,
    mouthOffset: muzzle ? null : mouthOffset,
    sculpt,
    setInspection(on: boolean) {
      if (inspecting === on || muzzle) return;
      inspecting = on;
      if (on) perspective = false;
      selectTargets(on);
      paint(lastFace, true);
    },
    setPalette(next: RigPalette) {
      palette = next;
      vitals = resolveRig2DVitals(next);
      left = tinted(next.leftIrisTint);
      right = tinted(next.rightIrisTint);
      // Makeup can change while the animation clock is paused.
      paint(lastFace, true);
    },
    setDebug(next: PaintedFaceDebug) {
      debug = { ...next };
      lastSig = '';
      setBias();
    },
    dispose() {
      texture.dispose();
      detail?.dispose();
    },
  };
}

export type PaintedFace = ReturnType<typeof createPaintedFace>;

/**
 * The seam between the lips in canvas pixels, from the rim's canvas points (see `PaintedFaceInput.lipRim`): the
 * midline of its upper edge (from the left corner over the top to the right corner) and its lower edge.
 */
export function lipSeam(rim: { x: number; y: number }[] | undefined) {
  if (!rim || rim.length < 30) return null;
  const right = 12,
    left = 26;
  const upper = [...rim.slice(left), ...rim.slice(0, right + 1)];
  const lower = rim.slice(right, left + 1);
  const yOn = (edge: { x: number; y: number }[], x: number) => {
    const pts = [...edge].sort((a, b) => a.x - b.x);
    if (x <= pts[0]!.x) return pts[0]!.y;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!,
        b = pts[i]!;
      if (x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / Math.max(1e-6, b.x - a.x);
    }
    return pts[pts.length - 1]!.y;
  };
  const cl = rim[left]!,
    cr = rim[right]!;
  const cx = (cl.x + cr.x) / 2;
  if (!Number.isFinite(cx) || Math.abs(cr.x - cl.x) < 4) return null;
  return {
    cx,
    halfW: Math.abs(cr.x - cl.x) / 2,
    yAt: (x: number) => (yOn(upper, x) + yOn(lower, x)) / 2,
  };
}

const FACE_PAINT_VERTEX_PARS = /* glsl */ `
uniform float uFaceLight;
uniform vec4 uFaceMouthWin;
uniform mat4 uFacePaintFrame;
uniform vec4 uFaceEyes;
uniform vec2 uFaceEyeWin;
uniform vec2 uFaceEyeBias;
varying vec3 vFacePaint;`;

// Rest position → canvas UV and face depth. The eye area moves toward the camera along the view ray (screen position
// unchanged) so the nose or a cheek never clips the painted eye.
const FACE_PAINT_VERTEX = /* glsl */ `
vFacePaint = (uFacePaintFrame * vec4(position, 1.0)).xyz;
// Carry the lit plane around the cheek in both passes. The mask stops above the underside of the jaw.
if (uFaceLight > 0.0 && uFaceMouthWin.z > 0.0) {
  vec2 face = (vFacePaint.xy - vec2(0.5, 0.6)) / 0.24;
  float cheek = 1.0 - smoothstep(0.84, 1.32, length(vec2(face.x, (face.y + 0.7) * 0.59)));
  cheek *= smoothstep(-0.08, -0.016, vFacePaint.z);
  cheek *= smoothstep(-2.02, -1.55, face.y) * (1.0 - smoothstep(0.32, 0.66, face.y));
  vShadeProxy.w = mix(vShadeProxy.w, -2.1, cheek * uFaceLight);
}
// bindFaceMarks stores the head's rest position alongside the lighting mask. Only the head has negative nailBed.w.
// A separate attribute would exceed the 16-slot budget on Firefox/Mesa for this shared head and torso shader.
if (uFaceMouthWin.z > 0.0 && nailBed.w < 0.0) {
  vec3 fpRest = (uFacePaintFrame * vec4(aFaceFlatMask.yzw, 1.0)).xyz;
  float wm = 1.0 - smoothstep(0.7, 1.0, length((fpRest.xy - uFaceMouthWin.xy) / uFaceMouthWin.zw));
  vFacePaint = mix(vFacePaint, fpRest, wm);
}
if (max(uFaceEyeBias.x, uFaceEyeBias.y) > 0.0 && vFacePaint.z > -0.04) {
  vec2 el = (vFacePaint.xy - uFaceEyes.xy) / uFaceEyeWin;
  vec2 er = (vFacePaint.xy - uFaceEyes.zw) / uFaceEyeWin;
  float bias = max(uFaceEyeBias.x * (1.0 - smoothstep(0.75, 1.0, length(el))), uFaceEyeBias.y * (1.0 - smoothstep(0.75, 1.0, length(er))));
  if (bias > 0.0) {
    if (projectionMatrix[2][3] == 0.0) mvPosition.z += bias;
    else mvPosition.xyz += normalize(-mvPosition.xyz) * bias;
    gl_Position = projectionMatrix * mvPosition;
  }
}`;

const FACE_PAINT_FRAGMENT_PARS = /* glsl */ `
uniform vec4 uFaceNoseMark;
uniform vec4 uFaceNoseGeo;
uniform vec3 uFaceNoseShade;
uniform vec3 uFaceNoseInk;
float faceNoseTri(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 e0 = b - a, e1 = c - b, e2 = a - c;
  vec2 v0 = p - a, v1 = p - b, v2 = p - c;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)), vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
    vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
float faceNoseSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
uniform sampler2D uFacePaintMap;
uniform float uFacePaintOn;
uniform vec4 uFaceEyes;
uniform vec2 uFaceEyeWin;
uniform vec2 uFaceEyeWiden;
varying vec3 vFacePaint;
vec2 facePaintWiden(vec2 uv, vec2 c, float widen) {
  vec2 d = uv - c;
  float wy = 1.0 - smoothstep(0.7, 1.0, abs(d.y) / uFaceEyeWin.y);
  float g = mix(1.0 / widen, 1.0, smoothstep(0.55, 1.0, abs(d.x) / uFaceEyeWin.x));
  return vec2(c.x + d.x * mix(1.0, g, wy), uv.y);
}`;

// Features go into the surface colour, so they take the face's own light (the face front stays lit): no halo.
// The drawn three-quarter nose is a shape in canvas space (units of the head radius, y up, +x = the far side): a flat
// shadow down the far side of the nose and under its tip, or a short tick there. Its derivatives are taken before
// any branch on the surface.
const FACE_PAINT_FRAGMENT = /* glsl */ `
#ifdef FACE_PAINT
vec2 fnq = (vFacePaint.xy - uFaceNoseGeo.xy) / uFaceNoseGeo.z;
fnq.x *= uFaceNoseMark.z;
float fnShadow = faceNoseTri(fnq, vec2(0.012, 0.15), vec2(0.052, -0.005), vec2(-0.02, -0.032));
float fnTick = min(faceNoseSeg(fnq, vec2(0.03, 0.115), vec2(0.05, 0.0)), faceNoseSeg(fnq, vec2(0.05, 0.0), vec2(0.012, -0.022))) - 0.011;
float fnAaS = max(fwidth(fnShadow), 1e-5) * 0.75;
float fnAaT = max(fwidth(fnTick), 1e-5) * 0.75;
if (uFaceNoseMark.x + uFaceNoseMark.y > 0.001 && vFacePaint.z > -0.07) {
  float fnOn = uFacePaintOn * smoothstep(-0.07, -0.05, vFacePaint.z);
  float fnS = (1.0 - smoothstep(-fnAaS, fnAaS, fnShadow)) * uFaceNoseMark.x * fnOn;
  float fnT = (1.0 - smoothstep(-fnAaT, fnAaT, fnTick)) * uFaceNoseMark.y * fnOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uFaceNoseShade, fnS * 0.7);
  diffuseColor.rgb = mix(diffuseColor.rgb, uFaceNoseInk, fnT * 0.85);
}
if (uFacePaintOn > 0.0 && vFacePaint.z > -0.07) {
  vec2 fuv = vFacePaint.xy;
  if (uFaceEyeWiden.x > 1.0) fuv = facePaintWiden(fuv, uFaceEyes.xy, uFaceEyeWiden.x);
  if (uFaceEyeWiden.y > 1.0) fuv = facePaintWiden(fuv, uFaceEyes.zw, uFaceEyeWiden.y);
  if (all(greaterThan(fuv, vec2(0.0))) && all(lessThan(fuv, vec2(1.0)))) {
    vec4 fp = texture2D(uFacePaintMap, fuv);
    float m = fp.a * uFacePaintOn * smoothstep(-0.07, -0.05, vFacePaint.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, fp.rgb, m);
  }
}
#endif`;

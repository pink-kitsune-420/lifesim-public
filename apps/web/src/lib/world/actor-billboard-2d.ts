import type { HandsAt } from './hand-body';
import * as THREE from 'three';
import type { ArtStylePreset, RigPalette, SkeletonPose } from '@lifesim/bundled';
import { fightGear2D, paintRods } from '../../components/world/paint-fight-2d';
import { lostLimbs2D } from '../../components/world/lost-limbs-2d';
import type { WorldStageActor } from '../../components/world/world-stage-state';
import { hasTool, toolRods } from './hand-tools';
import type { BodyAnimationId } from '../rig3d/rig3d-types';
import type { Illustration } from '../rig2d/illustration';
import { paintRigActor } from '../rig2d/rig2d-puppet';
import type { Rig2DActorFrame } from '../rig2d/rig2d-skeleton';

export interface BillboardTransformInput {
  x: number;
  y: number;
  z: number;
  headingRad: number;
  bwPx: number;
  bhPx: number;
  oxPx: number;
  oyPx: number;
  s: number;
  ky: number;
}

export interface BillboardTransform {
  x: number;
  y: number;
  z: number;
  widthM: number;
  heightM: number;
  rotX: 0;
  rotY: number;
  rotZ: 0;
}

/**
 * Compute an upright vertical Y-billboard transform for a native 2D drawn actor card anchored at `(x, y, z)` feet.
 * Keeping `rotX = 0` prevents tilted top-down cameras from pitching heads into north walls while preserving
 * exact 1:1 pixel dimensions (`bwPx × bhPx`) under `computeOrthoFrustum` + `orthoCameraPose`.
 */
export function actorBillboardTransform(opts: BillboardTransformInput): BillboardTransform {
  const safeS = Math.max(1e-3, opts.s);
  const safeKy = Math.max(0.25, opts.ky);
  const widthM = opts.bwPx / safeS;
  const heightM = opts.bhPx / (safeS * safeKy);
  const rightOffsetM = (opts.bwPx * 0.5 - opts.oxPx) / safeS;
  const upOffsetM = (opts.oyPx - opts.bhPx * 0.5) / (safeS * safeKy);
  return {
    x: opts.x + Math.cos(opts.headingRad) * rightOffsetM,
    y: opts.y + upOffsetM,
    z: opts.z + Math.sin(opts.headingRad) * rightOffsetM,
    widthM,
    heightM,
    rotX: 0,
    rotY: -opts.headingRad,
    rotZ: 0,
  };
}

export interface ActorBillboardEntry {
  actor: WorldStageActor;
  frame: Rig2DActorFrame;
  /** Screen-space origin where `frame` was evaluated (`ax`, `feet`). */
  ax: number;
  feet: number;
  /** World-space feet position in unturned world coordinates. */
  x: number;
  y: number;
  z: number;
  /** Ground elevation under actor for subtle shadow disc placement. */
  floorY: number;
  yawDeg: number;
  figureH: number;
  tall: number;
  chibi: number;
  bodyLoop: BodyAnimationId;
  seatLegs?: 'relaxed' | 'crossed' | 'tucked';
  pitchDeg?: number;
  couchLying?: boolean;
  restSeatFacingRad?: number;
  mosaic?: boolean;
  illustration: Illustration;
  style: ArtStylePreset;
  styleId: string;
  kz: number;
  animElapsed: number;
  projected: boolean;
  isMoving: boolean;
  selected: boolean;
}

interface PooledBillboard {
  group: THREE.Group;
  card: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** The same figure turned to the sun: not seen, but it throws the shadow. */
  caster: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  tex: THREE.CanvasTexture;
  cacheKey: string;
  bwPx: number;
  bhPx: number;
  oxPx: number;
  oyPx: number;
}

/** How the figures stand in the light. */
export interface BillboardLight {
  /** Which way the light comes from, or null without shadows. */
  sunWay: number | null;
  tint: (x: number, z: number, into: THREE.Color) => void;
}

/** Drawn this many times a second while they move. Somebody small gets by with fewer. */
export const drawnPerSecond = (figureH: number): number => (figureH < 70 ? 12 : 24);
/** Everybody's next drawing falls at a moment of their own, or a whole street would be drawn anew in the same frame. */
export function drawingNow(id: string, elapsed: number, figureH: number): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return Math.floor(elapsed * drawnPerSecond(figureH) + (h % 97) / 97);
}

/** Somebody who stands still is seldom drawn anew, unless their hands are doing something. To two centimetres. */
export const handsKey = (hands: HandsAt | undefined): string =>
  hands ? [hands.left, hands.right].map((p) => (p ? `${Math.round(p.x * 50)},${Math.round(p.y * 50)},${Math.round(p.z * 50)}` : '')).join('/') : '';

/** Somebody who falls or sways is drawn again with every step of it. */
const limbsKey = ({ limp, sway }: Pick<WorldStageActor, 'limp' | 'sway'>): string => {
  if (limp) return ['neck', 'lWrist', 'rWrist', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle'].map((k) => { const p = limp[k as 'neck']; return p ? `${Math.round(p.x * 50)},${Math.round(p.y * 50)},${Math.round(p.z * 50)}` : ''; }).join('/'); // prettier-ignore
  return sway ? `${Math.round(sway.ahead * 60)},${Math.round(sway.aside * 60)}` : '';
};

function buildCacheKey(e: ActorBillboardEntry, dpr: number): string {
  const pal: RigPalette = e.actor.palette;
  const pose: SkeletonPose = e.actor.pose;
  const isIdle = !e.isMoving && e.actor.locomotion === 'idle' && !e.projected && !e.actor.fight && !hasTool(e.actor.motion);
  const yawBucket = e.couchLying ? Math.round(e.yawDeg / 3) * 3 : isIdle ? Math.round(e.yawDeg / 5) * 5 : Math.round(e.yawDeg);
  const pitchBucket = e.pitchDeg !== undefined ? Math.round(e.pitchDeg / 3) * 3 : 0;
  const hBucket = Math.round(e.figureH / 4) * 4;
  const animKey = isIdle ? Math.floor(e.animElapsed * 0.5) : drawingNow(e.actor.id, e.animElapsed, e.figureH);
  const poseKey = `${e.actor.posture}:${Math.round((pose.rWrist?.x ?? 0) * 50)},${Math.round((pose.rWrist?.y ?? 0) * 50)},${Math.round((pose.lAnkle?.x ?? 0) * 50)}`;
  return [
    e.actor.id,
    poseKey,
    e.styleId,
    e.frame.chibiRig?.key ?? '',
    pal.dressState ?? 'clothed',
    Math.round(e.chibi * 10),
    e.actor.ducking ? 'd' : '',
    e.bodyLoop,
    e.seatLegs ?? 'relaxed',
    yawBucket,
    pitchBucket,
    hBucket,
    dpr.toFixed(1),
    pal.skin ?? '',
    pal.hair ?? '',
    pal.top ?? '',
    pal.bottom ?? '',
    e.actor.age ?? 0,
    e.actor.motion ?? '',
    e.actor.fight ? `${e.actor.fight.stance}:${Math.round(e.animElapsed * 15)}` : '',
    e.projected ? Math.round(e.animElapsed * 30) : '',
    e.couchLying ? 'hl' : '',
    e.mosaic ? 'mz' : '',
    handsKey(e.actor.hands),
    limbsKey(e.actor),
    animKey,
  ].join('|');
}

/**
 * Composites authentic native 2D drawn actors (`paintRigActor`) onto depth-tested upright
 * camera-facing WebGL billboards anchored at exact 3D feet coordinates.
 */
export class ActorBillboards2D {
  readonly group = new THREE.Group();
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
  private readonly shadowGeo = new THREE.CircleGeometry(0.32, 16);
  private readonly ringGeo = new THREE.RingGeometry(0.34, 0.42, 24);
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    color: '#140e12',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private readonly playerRingMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly selectedRingMat = new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private readonly entries = new Map<string, PooledBillboard>();

  constructor() {
    this.group.name = 'actor_billboards_2d';
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);
  }

  private getOrCreate(id: string): PooledBillboard {
    let slot = this.entries.get(id);
    if (slot) return slot;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.08,
      depthTest: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    const card = new THREE.Mesh(this.planeGeo, mat);
    card.renderOrder = 2;
    const caster = new THREE.Mesh(
      this.planeGeo,
      new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    caster.castShadow = true;
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    const ring = new THREE.Mesh(this.ringGeo, this.playerRingMat);
    const group = new THREE.Group();
    group.add(shadow, ring, card, caster);
    this.group.add(group);
    slot = { group, card, caster, shadow, ring, canvas, ctx, tex, cacheKey: '', bwPx: 64, bhPx: 96, oxPx: 32, oyPx: 84 };
    this.entries.set(id, slot);
    return slot;
  }

  sync(list: readonly ActorBillboardEntry[], headingRad: number, s: number, ky: number, dpr: number, tilted: number, light?: BillboardLight): void {
    const active = new Set<string>();
    const safeDpr = Math.max(1, Math.min(2, dpr));
    for (const e of list) {
      const id = e.actor.id;
      active.add(id);
      const slot = this.getOrCreate(id);
      slot.group.visible = true;

      const key = buildCacheKey(e, safeDpr);
      if (key !== slot.cacheKey) {
        slot.cacheKey = key;
        const wideLie = Boolean(e.couchLying || e.actor.fallen);
        const bwPx = Math.max(56, Math.ceil(e.figureH * (wideLie ? 2.0 : 1.65)));
        const bhPx = Math.max(72, Math.ceil(e.figureH * (wideLie ? 1.75 : 1.55)));
        const oxPx = bwPx * 0.5;
        const oyPx = bhPx * (wideLie ? 0.56 : 0.88);
        const targetW = Math.ceil(bwPx * safeDpr);
        const targetH = Math.ceil(bhPx * safeDpr);
        if (slot.canvas.width !== targetW || slot.canvas.height !== targetH) {
          slot.canvas.width = targetW;
          slot.canvas.height = targetH;
          slot.tex.dispose();
          const nextTex = new THREE.CanvasTexture(slot.canvas);
          nextTex.colorSpace = THREE.SRGBColorSpace;
          nextTex.minFilter = THREE.LinearFilter;
          nextTex.magFilter = THREE.LinearFilter;
          nextTex.generateMipmaps = false;
          slot.tex = nextTex;
          for (const { material } of [slot.card, slot.caster]) {
            material.map = nextTex;
            material.needsUpdate = true;
          }
        }
        slot.bwPx = bwPx;
        slot.bhPx = bhPx;
        slot.oxPx = oxPx;
        slot.oyPx = oyPx;
        const ctx = slot.ctx;
        if (ctx) {
          ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
          ctx.clearRect(0, 0, bwPx, bhPx);
          ctx.save();
          ctx.translate(oxPx - e.ax, oyPx - e.feet);
          const { rWrist, lWrist } = e.frame.joints;
          const gear =
            e.actor.fight && rWrist && lWrist
              ? fightGear2D(
                  ctx,
                  e.actor.fight.body,
                  e.actor.fight.stance,
                  { grip: rWrist, strap: lWrist },
                  { yawDeg: e.yawDeg, ppm: (e.figureH * (1 - 0.3 * e.chibi)) / 1.68, above: Math.min(1, e.kz) },
                )
              : null;
          const lost = lostLimbs2D(e.frame, e.actor.palette, e.tall);
          const tool = hasTool(e.actor.motion) && rWrist ? e.actor.motion : null;
          const ppm = (e.figureH * (1 - 0.3 * e.chibi)) / 1.68;
          const yawed = (e.yawDeg * Math.PI) / 180;
          const swingTool = () =>
            tool &&
            paintRods(
              ctx,
              toolRods(tool, e.animElapsed, { x: rWrist!.x / ppm, y: -rWrist!.y / ppm, z: 0 }, yawed),
              (p) => ({ x: p.x * ppm, y: -p.y * ppm }),
              ppm,
              Math.max(0.8, s * 0.007),
            );
          lost?.behind(ctx);
          gear?.behind();
          if (Math.cos(yawed) < -0.3) swingTool();
          paintRigActor(
            ctx,
            e.frame,
            {
              actorId: e.actor.id,
              label: e.actor.shortName,
              pose: e.actor.pose,
              palette: e.actor.palette,
              actorAge: e.actor.age,
              yawDeg: e.yawDeg,
              illustration: e.illustration,
              animationState: { bodyLoop: e.bodyLoop },
              hideShadow: true,
            },
            e.style,
            1,
          );
          lost?.front(ctx);
          gear?.front();
          if (Math.cos(yawed) >= -0.3) swingTool();
          if (e.mosaic) {
            const jH = e.frame.joints.hips;
            const jC = e.frame.joints.chest ?? e.frame.joints.neck;
            if (jH && jC) {
              const mW = Math.max(20, e.frame.hipWidthPx * 1.12);
              const mH = Math.max(44, Math.abs(jH.y - jC.y) * 1.55 + e.frame.hipWidthPx * 0.78);
              const mX = (jH.x + jC.x) / 2 - mW / 2;
              const mY = Math.min(jH.y, jC.y) + Math.abs(jH.y - jC.y) * 0.04;
              const cols = 6;
              const rows = 8;
              const cwCell = mW / cols;
              const chCell = mH / rows;
              const mTick = Math.floor(e.animElapsed * 4);
              const mCols = ['#d8b4a0', '#c99f89', '#e2c5b3', '#9aa9bf', '#7f8fa6', '#b89482'];
              ctx.save();
              ctx.globalAlpha = 0.94;
              for (let my = 0; my < rows; my++) {
                for (let mx = 0; mx < cols; mx++) {
                  if ((mx === 0 || mx === cols - 1) && (my === 0 || my === rows - 1)) continue;
                  const h = Math.abs(Math.imul((mx * 73856093) ^ (my * 19349663) ^ (mTick * 83492791), 2654435761)) >>> 0;
                  ctx.fillStyle = mCols[h % mCols.length]!;
                  ctx.fillRect(mX + mx * cwCell, mY + my * chCell, cwCell + 0.5, chCell + 0.5);
                }
              }
              ctx.restore();
            }
          }
          ctx.restore();
          slot.tex.needsUpdate = true;
        }
      }

      const tf = actorBillboardTransform({
        x: e.x,
        y: e.y,
        z: e.z,
        headingRad,
        bwPx: slot.bwPx,
        bhPx: slot.bhPx,
        oxPx: slot.oxPx,
        oyPx: slot.oyPx,
        s,
        ky,
      });
      slot.card.rotation.order = 'YXZ';
      slot.card.rotation.set(0, tf.rotY, 0);
      slot.card.scale.set(tf.widthM, tf.heightM, 1);
      let px = tf.x;
      let py = tf.y;
      let pz = tf.z;
      if (e.couchLying || e.restSeatFacingRad !== undefined) {
        const el = Math.atan2(Math.max(0.01, e.kz), Math.max(0.01, ky));
        const cosEl = Math.cos(el);
        const sinEl = Math.sin(el);
        const camFront = e.restSeatFacingRad !== undefined ? Math.cos(e.restSeatFacingRad + headingRad) : 1;
        const frontGate = Math.max(0, Math.min(1, (camFront + 0.35) / 0.5));
        const bias = e.couchLying
          ? Math.min(0.5, Math.max(0, camFront + 0.35) * 0.34 + sinEl * 0.32)
          : Math.min(0.84, Math.max(Math.max(0, camFront) * 0.44, sinEl * 0.88)) * frontGate;
        px += -Math.sin(headingRad) * cosEl * bias;
        py += sinEl * bias;
        pz += Math.cos(headingRad) * cosEl * bias;
      }
      slot.card.position.set(px, py, pz);
      light?.tint(e.x, e.z, slot.card.material.color);
      const sunWay = light?.sunWay ?? null;
      slot.caster.visible = sunWay !== null && !e.couchLying;
      if (sunWay !== null) {
        slot.caster.position.set(e.x, tf.y, e.z);
        slot.caster.scale.copy(slot.card.scale);
        slot.caster.rotation.set(0, sunWay, 0);
      }

      const above = Math.max(0, e.y - e.floorY);
      const shrink = 1 / (1 + above * 0.12);
      const sx = (e.actor.fallen ? 2.4 : 0.85) * shrink;
      const sz = (e.actor.fallen ? 0.9 : 0.65) * shrink;
      slot.shadow.visible = !e.couchLying && e.restSeatFacingRad === undefined;
      slot.shadow.position.set(e.x, e.floorY + 0.02, e.z);
      slot.shadow.scale.set(sx, 1, sz);

      const showRing = e.selected || (e.actor.isPlayer && tilted > 0.25 && !e.couchLying && e.restSeatFacingRad === undefined);
      slot.ring.visible = showRing;
      if (showRing) {
        slot.ring.material = e.selected ? this.selectedRingMat : this.playerRingMat;
        slot.ring.position.set(e.x, e.floorY + 0.03, e.z);
      }
    }

    for (const [id, slot] of this.entries) {
      if (active.has(id)) continue;
      this.group.remove(slot.group);
      slot.tex.dispose();
      slot.card.material.dispose();
      slot.caster.material.dispose();
      slot.canvas.width = 0;
      slot.canvas.height = 0;
      this.entries.delete(id);
    }
  }

  clear(): void {
    for (const slot of this.entries.values()) {
      this.group.remove(slot.group);
      slot.tex.dispose();
      slot.card.material.dispose();
      slot.caster.material.dispose();
      slot.canvas.width = 0;
      slot.canvas.height = 0;
    }
    this.entries.clear();
  }

  dispose(): void {
    this.clear();
    this.planeGeo.dispose();
    this.shadowGeo.dispose();
    this.ringGeo.dispose();
    this.shadowMat.dispose();
    this.playerRingMat.dispose();
    this.selectedRingMat.dispose();
  }
}

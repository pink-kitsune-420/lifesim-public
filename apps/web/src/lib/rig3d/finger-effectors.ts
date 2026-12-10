// Finger effectors (T-2519): hands that work a port with 1–4 fingers plus the thumb. A hand comes from the character
// (self-left / self-right: the existing 2-bone arm IK brings the wrist in, then the distal finger bones are posed) or
// from a free examiner hand (examiner-1 / examiner-2: a lightweight hand mesh in the character's own material, so it
// isn't limited by arm reach). Either way the fingertips are emitted as `finger` contacts to the port's solver, laid
// out by a spread preset: together, scissor, V-spread, ring or hook-pull.
import * as THREE from 'three';
import type { Rig3DPortBinding } from './body-ports';
import { FINGER_CAPSULE_RADIUS_MM } from './object-profiles';
import type { Rig3DPortContact } from './contact-solver';
import type { HandPoseId } from './rig3d-types';
import type { Rig3DSkinContact } from './skin-contacts';

export type Rig3DHandSource = 'self-left' | 'self-right' | 'examiner-1' | 'examiner-2';
export type Rig3DFingerSpreadPreset = 'together' | 'scissor' | 'V-spread' | 'ring' | 'hook-pull';
export type Rig3DFingerName = 'index' | 'middle' | 'ring' | 'pinky';

export const RIG3D_HAND_SOURCES: readonly Rig3DHandSource[] = ['self-left', 'self-right', 'examiner-1', 'examiner-2'];
export const RIG3D_FINGER_SPREAD_PRESETS: readonly Rig3DFingerSpreadPreset[] = ['together', 'scissor', 'V-spread', 'ring', 'hook-pull'];
const FINGER_ORDER: readonly Rig3DFingerName[] = ['index', 'middle', 'ring', 'pinky'];

export interface Rig3DFingerEffectorSpec {
  source: Rig3DHandSource;
  portId: string;
  /** Fingers from the index outward. */
  fingerCount: 1 | 2 | 3 | 4;
  /** Add the thumb on the rim opposite the fingers. */
  thumb?: boolean;
  spread: Rig3DFingerSpreadPreset;
  /** Fingertip depth along the canal (mm); < 0 rests the pads on the skin beside the opening. */
  depthMm: number;
  /** How far the spread pulls the tissue outward (mm). */
  pullMm?: number;
  /** Rotation of the hand around the canal axis (deg); 0 spreads fingers along the port's u. */
  rollDeg?: number;
  /** Curl the fingertips and pull outward at the rim (implied by 'hook-pull'). */
  hook?: boolean;
  /** Finger capsule radius (mm). */
  fingerRadiusMm?: number;
  /** Examiner hands: nitrile glove instead of bare skin. */
  gloved?: boolean;
  adultOnly?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const DEG = Math.PI / 180;

export interface Rig3DFingerLayout {
  finger: Rig3DFingerName | 'thumb';
  angle: number;
  pullMm: number;
  depthMm: number;
  hook: boolean;
}

/** Where each finger sits around the opening for a spread preset. Pure; used for contacts and for posing hands. */
export function fingerLayout(spec: Rig3DFingerEffectorSpec): Rig3DFingerLayout[] {
  const n = clamp(Math.round(spec.fingerCount), 1, 4);
  const rf = Math.max(2, spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM);
  const pull = Math.max(0, spec.pullMm ?? (spec.spread === 'together' ? 0 : 8));
  const roll = (spec.rollDeg ?? 0) * DEG;
  const hook = spec.hook === true || spec.spread === 'hook-pull';
  const out: Rig3DFingerLayout[] = [];
  const add = (i: number, angle: number, pullMm: number) =>
    out.push({ finger: FINGER_ORDER[i]!, angle: angle + roll, pullMm, depthMm: spec.depthMm, hook });
  switch (spec.spread) {
    case 'together':
    case 'hook-pull': {
      // Side by side across the hand; hook-pull then drags the whole bundle toward the roll angle.
      const gap = rf * 1.8;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * gap;
        const dirAngle = x >= 0 ? 0 : Math.PI;
        if (spec.spread === 'hook-pull') {
          // Offsets across the bundle, then the pull, combined into one polar position.
          const px = pull;
          const py = x;
          add(i, Math.atan2(py, px), Math.hypot(px, py));
        } else add(i, dirAngle, Math.abs(x) + pull);
      }
      break;
    }
    case 'scissor': {
      // Alternate fingers to opposite sides.
      for (let i = 0; i < n; i++) add(i, i % 2 === 0 ? 0 : Math.PI, pull + Math.floor(i / 2) * rf * 0.4);
      break;
    }
    case 'V-spread': {
      // A fan across 150°, opening toward the roll angle's sides.
      if (n === 1) add(0, 0, pull);
      else for (let i = 0; i < n; i++) add(i, (-75 + (150 * i) / (n - 1)) * DEG + Math.PI / 2, pull);
      break;
    }
    case 'ring': {
      for (let i = 0; i < n; i++) add(i, (i / n) * Math.PI * 2, pull);
      break;
    }
  }
  if (spec.thumb) {
    // The thumb opposes the fingers: on the rim, outside, on the far side of the fingers' mean direction.
    let sx = 0;
    let sy = 0;
    for (const f of out) {
      sx += Math.cos(f.angle) * Math.max(1, f.pullMm);
      sy += Math.sin(f.angle) * Math.max(1, f.pullMm);
    }
    const opp = Math.hypot(sx, sy) > 1e-6 ? Math.atan2(sy, sx) + Math.PI : roll - Math.PI / 2;
    out.push({ finger: 'thumb', angle: opp, pullMm: Math.max(3, pull * 0.6), depthMm: Math.min(spec.depthMm, -2), hook: false });
  }
  return out;
}

/** The contacts a hand spec puts on its port. */
export function fingerContactsFor(spec: Rig3DFingerEffectorSpec): Rig3DPortContact[] {
  const rf = Math.max(2, spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM);
  return fingerLayout(spec).map((f) => ({
    id: `${spec.source}:${f.finger}`,
    kind: 'finger',
    source: spec.source,
    depthMm: f.depthMm,
    angle: f.angle,
    pullMm: f.pullMm,
    hook: f.hook,
    radiusMm: f.finger === 'thumb' ? rf * 1.1 : rf,
    adultOnly: spec.adultOnly,
  }));
}

/**
 * Two hands stretching one port from opposite sides: a mirrored pair of specs (roll and roll + 180°). Defaults to
 * both examiner hands; pass ['self-left', 'self-right'] (or any mix) for the character's own hands.
 */
export function twoHandStretch(
  portId: string,
  opts: Partial<Omit<Rig3DFingerEffectorSpec, 'source' | 'portId'>> & { sources?: [Rig3DHandSource, Rig3DHandSource] } = {},
): [Rig3DFingerEffectorSpec, Rig3DFingerEffectorSpec] {
  const { sources = ['examiner-1', 'examiner-2'], ...rest } = opts;
  const base: Omit<Rig3DFingerEffectorSpec, 'source'> = {
    portId,
    fingerCount: 2,
    spread: 'hook-pull',
    depthMm: 12,
    pullMm: 12,
    rollDeg: 0,
    ...rest,
  };
  const roll = base.rollDeg ?? 0;
  return [
    { ...base, source: sources[0], rollDeg: roll + 180 },
    { ...base, source: sources[1], rollDeg: roll },
  ];
}

// ---------------------------------------------------------------------------------------------------------------
// Runtime: posing self hands, building examiner hands, emitting contacts.

export interface Rig3DFingerEffectorStatus {
  source: Rig3DHandSource;
  portId: string;
  /** False when a self hand can't reach the port; its fingers then stop short (depth reduced or no contact). */
  reachable: boolean;
  /** Depth actually reached (mm). */
  depthMm: number;
  contacts: number;
}

export interface FingerEffectorSystemOptions {
  bonesByName: Record<string, THREE.Bone>;
  /** Parent for examiner hands (the hips bone, so they ride the pelvis). */
  examinerParent: THREE.Object3D;
  /** Inverse bind matrix of `examinerParent` (model → parent local). */
  examinerParentInverseBind: THREE.Matrix4;
  getPort: (id: string) => Rig3DPortBinding | undefined;
  setHandIkTarget: (side: 'left' | 'right', worldPos: THREE.Vector3 | null, pose?: HandPoseId) => void;
  /** Bare examiner hands use the character's own skin material, so they match the art style. */
  createSkinMaterial?: () => THREE.Material;
  /** Root of the rig, for world/model conversion of self-hand targets. */
  root: THREE.Object3D;
  allowAdult?: boolean;
  /**
   * Skin contacts (T-2520): fingers resting outside the opening (depth < 0, and the thumb) press the skin there.
   * Called every update with this hand's contacts in torso model space; an empty list when the hand leaves.
   */
  setSkinContacts?: (source: Rig3DHandSource, contacts: Rig3DSkinContact[]) => void;
}

/** Skin presses for the fingers of a layout that rest beside the opening, in the port's model frame. */
export function fingerSkinContactsFor(
  spec: Rig3DFingerEffectorSpec,
  layout: readonly Rig3DFingerLayout[],
  socket: { position: THREE.Vector3; axis: THREE.Vector3; up: THREE.Vector3 },
  rimRadiusMm: number,
): Rig3DSkinContact[] {
  const rf = Math.max(2, spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM);
  const out = socket.axis.clone().normalize();
  const up = socket.up.clone().addScaledVector(out, -socket.up.dot(out)).normalize();
  const right = new THREE.Vector3().crossVectors(up, out).normalize();
  const contacts: Rig3DSkinContact[] = [];
  for (const f of layout) {
    if (f.depthMm >= 0) continue;
    const r = f.finger === 'thumb' ? rf * 1.1 : rf;
    // Pads sit at the layout's polar radius, never inside the rim.
    const rho = Math.max(rimRadiusMm + r, f.hook ? f.pullMm * 1.2 : f.pullMm);
    const dir = right.clone().multiplyScalar(Math.cos(f.angle)).addScaledVector(up, Math.sin(f.angle));
    const point = socket.position.clone().addScaledVector(dir, rho * 0.001);
    contacts.push({
      id: f.finger,
      mode: 'press',
      worldPoint: point,
      normal: out.clone(),
      radiusMm: r,
      depthMm: clamp(r * 0.35 + Math.min(4, -f.depthMm * 0.1), 1, 8),
      // A spreading hand drags the skin outward with it.
      pullVector: f.pullMm > 0 ? dir.clone().multiplyScalar(Math.min(12, f.pullMm * 0.35)) : undefined,
      space: 'model',
      adultOnly: spec.adultOnly,
    });
  }
  return contacts;
}

export interface FingerEffectorSystem {
  /** Set (or clear with null) the hand for one source. Returns false when refused. */
  set: (source: Rig3DHandSource, spec: Rig3DFingerEffectorSpec | null) => boolean;
  get: (source: Rig3DHandSource) => Rig3DFingerEffectorSpec | null;
  status: () => Rig3DFingerEffectorStatus[];
  /** After body animation: pose hands, place examiner meshes and push contacts to ports. */
  update: (dtSeconds: number) => void;
  dispose: () => void;
}

const FINGER_BONE: Record<Rig3DFingerName | 'thumb', string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
};

const FINGER_LENGTH_MM: Record<Rig3DFingerName | 'thumb', number> = { thumb: 55, index: 75, middle: 80, ring: 72, pinky: 60 };

interface ExaminerHand {
  group: THREE.Group;
  fingers: Map<string, THREE.Mesh>;
  palm: THREE.Mesh;
  material: THREE.Material;
  ownsMaterial: boolean;
  geometries: THREE.BufferGeometry[];
}

function buildExaminerHand(material: THREE.Material, ownsMaterial: boolean, rf: number, mirror: boolean): ExaminerHand {
  const group = new THREE.Group();
  group.name = 'examiner_hand';
  group.userData.isExaminerHand = true;
  const geometries: THREE.BufferGeometry[] = [];
  // One capsule per finger at its real size, axis along Z, so caps stay round.
  const fingers = new Map<string, THREE.Mesh>();
  for (const name of ['thumb', ...FINGER_ORDER] as const) {
    const r = name === 'thumb' ? rf * 1.1 : rf;
    const fingerGeo = new THREE.CapsuleGeometry(r * 0.001, Math.max(1, FINGER_LENGTH_MM[name] - 2 * r) * 0.001, 6, 12);
    fingerGeo.rotateX(Math.PI / 2);
    geometries.push(fingerGeo);
    const m = new THREE.Mesh(fingerGeo, material);
    m.name = `examiner_${name}`;
    m.visible = false;
    group.add(m);
    fingers.set(name, m);
  }
  const palmGeo = new THREE.BoxGeometry(rf * 8.5, rf * 2.6, rf * 10);
  palmGeo.translate(0, 0, rf * 5);
  geometries.push(palmGeo);
  const palm = new THREE.Mesh(palmGeo, material);
  palm.name = 'examiner_palm';
  palm.scale.setScalar(0.001);
  if (mirror) palm.scale.x *= -1;
  palm.userData.mirrored = mirror;
  group.add(palm);
  const wristGeo = new THREE.CylinderGeometry(rf * 3, rf * 3.4, rf * 12, 14);
  wristGeo.rotateX(Math.PI / 2);
  wristGeo.translate(0, 0, rf * 15);
  geometries.push(wristGeo);
  const wrist = new THREE.Mesh(wristGeo, material);
  wrist.name = 'examiner_wrist';
  wrist.scale.setScalar(0.001);
  group.add(wrist);
  return { group, fingers, palm, material, ownsMaterial, geometries };
}

export function createFingerEffectorSystem(opts: FingerEffectorSystemOptions): FingerEffectorSystem {
  const specs = new Map<Rig3DHandSource, Rig3DFingerEffectorSpec>();
  const examiners = new Map<Rig3DHandSource, ExaminerHand>();
  const statuses = new Map<Rig3DHandSource, Rig3DFingerEffectorStatus>();
  const touchedPorts = new Map<Rig3DHandSource, string>();
  const allowAdult = opts.allowAdult ?? false;
  const bones = opts.bonesByName;
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const v3 = new THREE.Vector3();
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();

  // Rest geometry of each hand: wrist → fingertip length and per-finger flex axes in the hand's local frame.
  const handRest = (side: 'l' | 'r') => {
    const hand = bones[`${side}Hand`];
    const i1 = bones[`${side}Index1`];
    const i2 = bones[`${side}Index2`];
    const p1 = bones[`${side}Pinky1`];
    if (!hand || !i1 || !i2 || !p1) return null;
    const reach = i1.position.length() + i2.position.length() * 2;
    const fwd = i1.position.clone().normalize();
    const across = p1.position.clone().sub(i1.position).normalize();
    const palmN = new THREE.Vector3().crossVectors(fwd, across).normalize();
    if (side === 'l') palmN.negate();
    return { hand, reachM: reach, palmN, across };
  };
  const rest = { l: handRest('l'), r: handRest('r') };

  const clearPort = (source: Rig3DHandSource) => {
    const id = touchedPorts.get(source);
    if (id) opts.getPort(id)?.setContacts([], `fingers:${source}`);
    if (id) opts.setSkinContacts?.(source, []);
    touchedPorts.delete(source);
  };

  const removeExaminer = (source: Rig3DHandSource) => {
    const h = examiners.get(source);
    if (!h) return;
    h.group.removeFromParent();
    for (const g of h.geometries) g.dispose();
    if (h.ownsMaterial) h.material.dispose();
    examiners.delete(source);
  };

  const poseSelfFingers = (side: 'l' | 'r', spec: Rig3DFingerEffectorSpec, layout: Rig3DFingerLayout[]) => {
    const r = rest[side];
    if (!r) return;
    const used = new Set(layout.map((f) => f.finger));
    const hook = spec.hook === true || spec.spread === 'hook-pull';
    for (const name of ['thumb', ...FINGER_ORDER] as const) {
      const b1 = bones[`${side}${FINGER_BONE[name]}1`];
      const b2 = bones[`${side}${FINGER_BONE[name]}2`];
      if (!b1 || !b2) continue;
      const dir = b2.position.clone().normalize();
      const flexAxis = new THREE.Vector3().crossVectors(dir, r.palmN).normalize();
      if (flexAxis.dot(r.across) * (side === 'l' ? 1 : -1) < 0) flexAxis.negate();
      const inUse = used.has(name);
      const l = layout.find((f) => f.finger === name);
      // Used fingers extend (and splay toward their layout angle); the rest fold into the palm.
      const curl1 = inUse ? (hook ? 0.25 : 0.04) : name === 'thumb' ? 0.6 : 1.35;
      const curl2 = inUse ? (hook ? 1.0 : 0.05) : name === 'thumb' ? 0.7 : 1.45;
      const splay = inUse && l && name !== 'thumb' ? clamp(Math.sin(l.angle - (spec.rollDeg ?? 0) * DEG) * 0.28, -0.3, 0.3) : 0;
      q1.setFromAxisAngle(r.palmN, splay);
      q2.setFromAxisAngle(flexAxis, curl1);
      b1.quaternion.copy(q1).multiply(q2);
      b2.quaternion.setFromAxisAngle(flexAxis, curl2);
    }
  };

  const updateExaminer = (source: Rig3DHandSource, spec: Rig3DFingerEffectorSpec, port: Rig3DPortBinding, layout: Rig3DFingerLayout[]) => {
    const rf = Math.max(2, spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM);
    let h = examiners.get(source);
    const wantGlove = spec.gloved === true;
    if (h && ((h.group.userData.gloved as boolean) !== wantGlove || h.group.userData.rf !== rf)) {
      removeExaminer(source);
      h = undefined;
    }
    if (!h) {
      const skin = !wantGlove ? opts.createSkinMaterial?.() : undefined;
      const material = skin ?? new THREE.MeshStandardMaterial({ color: wantGlove ? '#6f9fe0' : '#e3b49c', roughness: wantGlove ? 0.42 : 0.6 });
      h = buildExaminerHand(material, true, rf, source === 'examiner-2');
      h.group.userData.gloved = wantGlove;
      h.group.userData.rf = rf;
      opts.examinerParent.add(h.group);
      examiners.set(source, h);
    }
    // The hand lives in the port frame: +Z out of the opening, X/Y along the port's u/v.
    const sock = port.socketLocal(opts.examinerParentInverseBind);
    const out = sock.axis.clone().normalize();
    const up = sock.up.clone().addScaledVector(out, -sock.up.dot(out)).normalize();
    const right = new THREE.Vector3().crossVectors(up, out).normalize();
    const m = new THREE.Matrix4().makeBasis(right, up, out);
    h.group.position.copy(sock.position);
    h.group.quaternion.setFromRotationMatrix(m);
    // Each hand turns with its roll, so two hands on one port sit on opposite sides instead of overlapping.
    const roll = (spec.rollDeg ?? 0) * DEG;
    h.group.rotateZ(roll);
    // Fingers: capsules from outside the opening to the tip, at the layout's polar position.
    for (const mesh of h.fingers.values()) mesh.visible = false;
    let deepest = 0;
    for (const f of layout) {
      const mesh = h.fingers.get(f.finger);
      if (!mesh) continue;
      // Inside the body is −Z: the capsule's tip sits at z = −depth and the finger runs back out of the opening.
      const tip = f.depthMm;
      const rho = f.hook ? f.pullMm * 1.2 : f.pullMm;
      const local = f.angle - roll;
      mesh.position.set(Math.cos(local) * rho * 0.001, Math.sin(local) * rho * 0.001, (-tip + FINGER_LENGTH_MM[f.finger] / 2) * 0.001);
      mesh.visible = true;
      if (f.finger !== 'thumb') deepest = Math.max(deepest, tip);
    }
    // The palm sits out of the opening, shifted toward the hand's own side (+u after roll).
    const pull = Math.max(0, spec.pullMm ?? 0);
    h.palm.position.set((pull + rf * 2) * 0.001, 0, (-deepest + 70) * 0.001);
    const wrist = h.group.getObjectByName('examiner_wrist');
    if (wrist) wrist.position.copy(h.palm.position);
  };

  const system: FingerEffectorSystem = {
    set(source, spec) {
      if (!spec) {
        specs.delete(source);
        clearPort(source);
        removeExaminer(source);
        statuses.delete(source);
        if (source === 'self-left') opts.setHandIkTarget('left', null);
        if (source === 'self-right') opts.setHandIkTarget('right', null);
        return true;
      }
      if (spec.adultOnly && !allowAdult) return false;
      const port = opts.getPort(spec.portId);
      if (!port || (port.adultOnly && !allowAdult)) return false;
      if (touchedPorts.get(source) && touchedPorts.get(source) !== spec.portId) clearPort(source);
      specs.set(source, { ...spec, source });
      return true;
    },
    get: (source) => specs.get(source) ?? null,
    status: () => [...statuses.values()].map((s) => ({ ...s })),
    update() {
      for (const [source, spec] of specs) {
        const port = opts.getPort(spec.portId);
        if (!port) {
          clearPort(source);
          continue;
        }
        let layout = fingerLayout(spec);
        let reachable = true;
        if (source === 'self-left' || source === 'self-right') {
          const side = source === 'self-left' ? 'l' : 'r';
          const r = rest[side];
          const upper = bones[`${side}UpperArm`];
          const fore = bones[`${side}Forearm`];
          if (r && upper && fore) {
            // The live socket rides the posed hips: bind space → hips local → world.
            opts.root.updateMatrixWorld(true);
            const sock = port.socketLocal(opts.examinerParentInverseBind);
            const sockW = opts.examinerParent.localToWorld(sock.position.clone());
            const inward = sock.axis.clone().transformDirection(opts.examinerParent.matrixWorld).negate();
            const shoulder = upper.getWorldPosition(v1);
            const armLen = fore.position.length() + r.hand.position.length() + r.reachM;
            const tipTarget = v2.copy(sockW).addScaledVector(inward, Math.max(0, spec.depthMm) * 0.001);
            const shortBy = shoulder.distanceTo(tipTarget) - armLen * 0.98;
            reachable = shortBy <= 0;
            const effDepth = spec.depthMm - Math.max(0, shortBy) * 1000;
            if (!reachable) layout = layout.map((f) => ({ ...f, depthMm: Math.min(f.depthMm, effDepth) }));
            // Wrist so the fingertips land on the tip target, approaching along the canal axis.
            const wrist = v3.copy(tipTarget).addScaledVector(inward, -r.reachM);
            opts.setHandIkTarget(side === 'l' ? 'left' : 'right', wrist.clone(), 'point');
            poseSelfFingers(side, spec, layout);
            if (!reachable && effDepth < -12) layout = [];
          }
        } else {
          updateExaminer(source, spec, port, layout);
        }
        const rf = Math.max(2, spec.fingerRadiusMm ?? FINGER_CAPSULE_RADIUS_MM);
        const contacts: Rig3DPortContact[] = layout.map((f) => ({
          id: `${source}:${f.finger}`,
          kind: 'finger',
          source,
          depthMm: f.depthMm,
          angle: f.angle,
          pullMm: f.pullMm,
          hook: f.hook,
          radiusMm: f.finger === 'thumb' ? rf * 1.1 : rf,
          adultOnly: spec.adultOnly,
        }));
        port.setContacts(contacts, `fingers:${source}`);
        if (opts.setSkinContacts) {
          const rimR = Math.max(1, Math.sqrt(port.getMetrics().apertureMm.w * port.getMetrics().apertureMm.h) / 2);
          opts.setSkinContacts(source, fingerSkinContactsFor(spec, layout, port.socketLocal(), rimR));
        }
        touchedPorts.set(source, spec.portId);
        statuses.set(source, {
          source,
          portId: spec.portId,
          reachable,
          depthMm: layout.reduce((d, f) => (f.finger !== 'thumb' ? Math.max(d, f.depthMm) : d), -Infinity),
          contacts: contacts.length,
        });
      }
    },
    dispose() {
      for (const source of [...specs.keys()]) system.set(source, null);
      for (const source of [...examiners.keys()]) removeExaminer(source);
    },
  };
  return system;
}

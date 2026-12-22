// Port scenes (T-2519): one plain-JSON description of what is happening at a character's ports, for any situation a
// scene or roleplay calls for: an examination with a flat blade in the mouth, a drink through a straw, two examiner
// hands opening a port for inspection, or an add-on's adult object (adult-only content stays gated to characters 18+
// with an enabled 18+ edition). A scene lists ports; each port gets tone, hands and objects with simple motion.
// Shapes can be registered profiles (by id) or inline JSON shape specs. Everything is validated as untrusted input.
import { isAdultHooksAllowed } from '@lifesim/bundled';
import { RIG3D_FINGER_SPREAD_PRESETS, RIG3D_HAND_SOURCES, type Rig3DFingerEffectorSpec, type Rig3DHandSource } from './finger-effectors';
import {
  getRig3DObjectProfile,
  normalizeObjectShapeSpec,
  registerRig3DObjectProfile,
  unregisterRig3DObjectProfile,
  type Rig3DObjectProfile,
  type Rig3DObjectShapeSpec,
} from './object-profiles';
import { resolveOrificeContacts, type Rig3DContactMotion, type Rig3DOrificeAction, type Rig3DOrificeContactInput } from './orifice-system';
import type { Rig3DInstance } from './rig3d-types';
import { RIG3D_SKIN_CONTACT_MODES, type Rig3DSkinContactMode } from './skin-contacts';
import * as THREE from 'three';
import { buildObjectProfileGeometry } from './object-profiles';
import type { Rig3DOrificeInput } from './orifice-system';

interface ActiveScene {
  owner: symbol;
  hands: Set<Rig3DHandSource>;
  restricted: boolean;
  allowAdult: boolean;
  rig: Rig3DInstance;
  previous: Map<string, Rig3DOrificeInput>;
  objectIds: Map<string, Map<number, string>>;
  sources: Map<string, Rig3DOrificeContactInput[]>;
  profiles: Map<string, Rig3DObjectProfile>;
}
const active = new WeakMap<THREE.Object3D, ActiveScene>();
export function releasePortScene(root: THREE.Object3D, disposing = false) {
  const scene = active.get(root);
  if (!scene) return;
  active.delete(root);
  if (!disposing) {
    for (const [id, input] of scene.previous) scene.rig.setOrificeState?.(id, { ...input, contacts: input.contacts ?? [] });
    for (const h of scene.rig.getPorts?.() ?? [])
      if (scene.sources.has(h.id)) {
        h.setContacts([], 'scene');
        h.setTone({ open01: 0, clench01: 0, wetness01: 0.4 });
      }
    for (const source of scene.hands) scene.rig.setPortFingers?.(source, null, scene.owner);
    scene.rig.clearSkinContacts?.('scene');
  }
  for (const [id, p] of scene.profiles) if (getRig3DObjectProfile(id, { includeAdult: true }) === p) unregisterRig3DObjectProfile(id);
}
/** Revoke the complete restricted scene before applying IK, including on a frozen frame. */
export function checkPortSceneAccess(root: THREE.Object3D) {
  const scene = active.get(root);
  if (scene?.restricted && !scene.rig.adultContactsAllowed) releasePortScene(root);
}

export function updatePortSceneHand(rig: Rig3DInstance, hand: Rig3DFingerEffectorSpec) {
  const scene = active.get(rig.root);
  if (!scene || scene.rig !== rig || !scene.hands.has(hand.source)) return false;
  const restricted = !!(hand.adultOnly || hand.motion || hand.limb === 'fist' || hand.limb === 'forearm');
  if ((scene.restricted || restricted) && !(scene.allowAdult && rig.adultContactsAllowed)) return false;
  if (!rig.setPortFingers?.(hand.source, hand, scene.owner)) return false;
  scene.restricted ||= restricted;
  return true;
}

export function advanceSceneContacts(root: THREE.Object3D, time: number) {
  const scene = active.get(root);
  if (!scene?.sources.size) return;
  for (const h of scene.rig.getPorts?.() ?? []) {
    const inputs = scene.sources.get(h.id);
    if (inputs) h.setContacts(resolveOrificeContacts(inputs, scene.rig.adultContactsAllowed === true, time), 'scene');
  }
}

export interface Rig3DPortSceneObject {
  id?: string;
  /** A registered profile (built-in or add-on)... */
  profileId?: string;
  /** ...or a shape described inline. It is registered as `scene:<sceneId>:<shape.id>`. */
  shape?: Rig3DObjectShapeSpec;
  grip?: 'free' | 'friction' | 'locked';
  grip01?: number;
  depthMm: number;
  rollDeg?: number;
  pitchDeg?: number;
  yawDeg?: number;
  motion?: Rig3DContactMotion;
}

/** Change motion on an existing object. Keep its profile, mesh, solver history and unrelated contacts. */
export function updatePortSceneObject(rig: Rig3DInstance, portId: string, index: number, item: Rig3DPortSceneObject): boolean {
  const scene = active.get(rig.root);
  const id = scene?.objectIds.get(portId)?.get(index);
  if (!scene || scene.rig !== rig || !id || !Number.isFinite(item.depthMm)) return false;
  if (scene.restricted && !rig.adultContactsAllowed) return false;
  const direct = scene.sources.get(portId);
  const inputs = direct ?? rig.getOrificeState?.(portId)?.contacts;
  const object = inputs?.find((c) => c.kind === 'object' && c.source === 'scene' && c.id === id);
  if (!object) return false;
  object.depthMm = num(item.depthMm, -20, 300) ?? 0;
  object.grip = item.grip === 'locked' || item.grip === 'friction' ? item.grip : 'free';
  object.grip01 = num(item.grip01, 0, 1);
  object.rollDeg = num(item.rollDeg, -360, 360);
  object.axisOffset = { pitchDeg: num(item.pitchDeg, -60, 60) ?? 0, yawDeg: num(item.yawDeg, -60, 60) ?? 0 };
  object.motion = normalizeMotion(item.motion);
  if (!direct) rig.setOrificeState?.(portId, { contacts: inputs });
  return true;
}

export type Rig3DPortSceneHand = Omit<Rig3DFingerEffectorSpec, 'portId'>;

export interface Rig3DPortScenePort {
  portId: string;
  openPct?: number;
  clenchPct?: number;
  wetness?: number;
  action?: Rig3DOrificeAction;
  actionSpeed?: number;
  actionIntensity?: number;
  /** Any number of hands (self and/or examiner) on this port at once. */
  hands?: Rig3DPortSceneHand[];
  objects?: Rig3DPortSceneObject[];
  /** Raw finger contacts, for anything the hand presets don't cover. */
  contacts?: Rig3DOrificeContactInput[];
}

/** A press, grab, pinch or pull on the skin at a named site (T-2520). */
export interface Rig3DPortSceneSkinContact {
  id: string;
  mode: Rig3DSkinContactMode;
  /** A named site on the character: 'belly', 'gluteL', 'chestR', 'innerThighL', 'pelvisPosterior', 'sternum', ... */
  site: string;
  /** Shift from the site in its tangent frame (mm): u across, v up. */
  offsetMm?: { u?: number; v?: number };
  radiusMm: number;
  depthMm?: number;
  /** Drag in the site's frame (mm): u across, v up, n outward. Required for 'pull'. */
  pullMm?: { u?: number; v?: number; n?: number };
  recoverySec?: number;
  adultOnly?: boolean;
}

export interface Rig3DPortSceneSpec {
  version: 1;
  id?: string;
  label?: string;
  adultOnly?: boolean;
  /** May be empty when the scene only touches the skin. */
  ports: Rig3DPortScenePort[];
  /** Optional skin contacts (T-2520); they replace the previous scene's skin contacts. */
  skinContacts?: Rig3DPortSceneSkinContact[];
}

export interface Rig3DPortSceneResult {
  applied: string[];
  refused: Array<{ what: string; reason: string }>;
  registeredProfiles: string[];
}

const ACTIONS: readonly Rig3DOrificeAction[] = [
  'rest',
  'breathe',
  'dilate-hold',
  'clench-pulse',
  'stroke-slow',
  'stroke-fast',
  'deep-insert',
  'wave-ripple',
];
const MOTIONS: readonly Rig3DContactMotion['kind'][] = ['hold', 'stroke', 'pulse', 'twist', 'circle'];

const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined;
const str = (v: unknown, max = 80): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

function normalizeMotion(raw: unknown): Rig3DContactMotion | undefined {
  const m = raw as Rig3DContactMotion;
  if (!m || !MOTIONS.includes(m.kind)) return undefined;
  return {
    kind: m.kind,
    amplitudeMm: num(m.amplitudeMm, 0, 200),
    amplitudeDeg: num(m.amplitudeDeg, 0, 360),
    hz: num(m.hz, 0, 20),
    phaseDeg: num(m.phaseDeg, -360, 360),
  };
}

/** Validate a scene from untrusted JSON (AI output, saves, mods). Unknown fields are dropped; null when unusable. */
export function normalizePortScene(raw: unknown): Rig3DPortSceneSpec | null {
  const x = raw as Rig3DPortSceneSpec;
  if (!x || typeof x !== 'object' || x.version !== 1 || !Array.isArray(x.ports)) return null;
  const ports: Rig3DPortScenePort[] = [];
  for (const p of x.ports.slice(0, 8)) {
    const portId = str(p?.portId);
    if (!portId) continue;
    const hands: Rig3DPortSceneHand[] = [];
    for (const h of Array.isArray(p.hands) ? p.hands.slice(0, 4) : []) {
      if (!RIG3D_HAND_SOURCES.includes(h?.source) || !RIG3D_FINGER_SPREAD_PRESETS.includes(h.spread)) continue;
      hands.push({
        source: h.source,
        limb: h.limb === 'fist' || h.limb === 'forearm' || h.limb === 'fingers' ? h.limb : undefined,
        motion: normalizeMotion(h.motion),
        spread: h.spread,
        fingerCount: Math.round(num(h.fingerCount, 1, 4) ?? 1) as 1 | 2 | 3 | 4,
        thumb: h.thumb === true,
        depthMm: num(h.depthMm, -20, h.limb === 'forearm' ? 500 : 200) ?? 0,
        pullMm: num(h.pullMm, 0, 60),
        rollDeg: num(h.rollDeg, -360, 360),
        hook: h.hook === true,
        fingerRadiusMm: num(h.fingerRadiusMm, 3, 14),
        gloved: h.gloved === true,
        adultOnly: h.adultOnly === true || h.limb === 'forearm' || h.limb === 'fist' || !!normalizeMotion(h.motion),
      });
    }
    const objects: Rig3DPortSceneObject[] = [];
    for (const o of Array.isArray(p.objects) ? p.objects.slice(0, 4) : []) {
      const shape = o?.shape ? (normalizeObjectShapeSpec(o.shape) ?? undefined) : undefined;
      const profileId = str(o?.profileId);
      if (!shape && !profileId) continue;
      objects.push({
        id: str(o.id, 40),
        profileId,
        shape,
        grip: o.grip === 'locked' || o.grip === 'friction' ? o.grip : 'free',
        grip01: num(o.grip01, 0, 1),
        depthMm: num(o.depthMm, -20, 300) ?? 0,
        rollDeg: num(o.rollDeg, -360, 360),
        pitchDeg: num(o.pitchDeg, -60, 60),
        yawDeg: num(o.yawDeg, -60, 60),
        motion: normalizeMotion(o.motion),
      });
    }
    const contacts: Rig3DOrificeContactInput[] = [];
    for (const c of Array.isArray(p.contacts) ? p.contacts.slice(0, 10) : []) {
      const id = str(c?.id, 40);
      if (!id || c.kind !== 'finger') continue;
      contacts.push({
        id,
        kind: 'finger',
        depthMm: num(c.depthMm, -20, 200) ?? 0,
        angle: num(c.angle, -100, 100),
        pullMm: num(c.pullMm, 0, 60),
        hook: c.hook === true,
        radiusMm: num(c.radiusMm, 2, 20),
        adultOnly: c.adultOnly === true,
        motion: normalizeMotion(c.motion),
      });
    }
    ports.push({
      portId,
      openPct: num(p.openPct, 0, 100),
      clenchPct: num(p.clenchPct, 0, 100),
      wetness: num(p.wetness, 0, 100),
      action: ACTIONS.includes(p.action as Rig3DOrificeAction) ? p.action : undefined,
      actionSpeed: num(p.actionSpeed, 0.25, 3),
      actionIntensity: num(p.actionIntensity, 0, 1),
      hands,
      objects,
      contacts,
    });
  }
  const skinContacts: Rig3DPortSceneSkinContact[] = [];
  for (const c of Array.isArray(x.skinContacts) ? x.skinContacts.slice(0, 10) : []) {
    const id = str(c?.id, 40);
    const site = str(c?.site, 40);
    const radiusMm = num(c?.radiusMm, 1, 150);
    if (!id || !site || radiusMm === undefined || !RIG3D_SKIN_CONTACT_MODES.includes(c.mode)) continue;
    const pull = c.pullMm ? { u: num(c.pullMm.u, -60, 60) ?? 0, v: num(c.pullMm.v, -60, 60) ?? 0, n: num(c.pullMm.n, -30, 30) ?? 0 } : undefined;
    if (c.mode === 'pull' && (!pull || Math.hypot(pull.u, pull.v, pull.n) < 0.1)) continue;
    skinContacts.push({
      id,
      mode: c.mode,
      site,
      offsetMm: c.offsetMm ? { u: num(c.offsetMm.u, -120, 120) ?? 0, v: num(c.offsetMm.v, -120, 120) ?? 0 } : undefined,
      radiusMm,
      depthMm: num(c.depthMm, 0, 30),
      pullMm: pull,
      recoverySec: num(c.recoverySec, 0.05, 5),
      adultOnly: c.adultOnly === true,
    });
  }
  if (!ports.length && !skinContacts.length) return null;
  return {
    version: 1,
    id: str(x.id, 60),
    label: str(x.label),
    adultOnly: x.adultOnly === true,
    ports,
    ...(skinContacts.length ? { skinContacts } : {}),
  };
}

/**
 * Apply a scene to a rig. The scene is authoritative for the hands it uses and the ports it names: their contacts
 * are replaced. Adult-only scenes, shapes, objects, hands and contacts are refused unless `actorAge` is 18+ with an
 * enabled 18+ edition (and the rig itself filters them again).
 */
export function applyPortScene(rig: Rig3DInstance, raw: unknown, opts: { actorAge?: number } = {}): Rig3DPortSceneResult {
  const result: Rig3DPortSceneResult = { applied: [], refused: [], registeredProfiles: [] };
  const scene = normalizePortScene(raw);
  if (!scene) {
    result.refused.push({ what: 'scene', reason: 'invalid' });
    return result;
  }
  const allowAdult = Number.isFinite(opts.actorAge) && isAdultHooksAllowed(opts.actorAge) && rig.adultContactsAllowed === true;
  if (scene.adultOnly && !allowAdult) {
    result.refused.push({ what: 'scene', reason: 'adult-only' });
    return result;
  }
  releasePortScene(rig.root);
  const usedHands = new Set<Rig3DHandSource>();
  const live: ActiveScene = {
    owner: Symbol('scene'),
    hands: usedHands,
    restricted: !!scene.adultOnly,
    allowAdult,
    rig,
    objectIds: new Map(),
    previous: new Map(),
    profiles: new Map(),
    sources: new Map(),
  };
  active.set(rig.root, live);
  const definitions = [...(rig.getPorts?.() ?? []), ...(rig.getOrifices?.() ?? [])];
  const knownPorts = new Set(definitions.map((p) => p.id));
  const restrictedPorts = new Set(definitions.filter((p) => p.adultOnly).map((p) => p.id));
  for (const port of scene.ports) {
    if (live.previous.has(port.portId) || live.sources.has(port.portId)) {
      result.refused.push({ what: 'port:' + port.portId, reason: 'duplicate port' });
      continue;
    }
    if (!knownPorts.has(port.portId)) {
      result.refused.push({ what: `port:${port.portId}`, reason: 'not on this character' });
      continue;
    }
    if (restrictedPorts.has(port.portId)) {
      if (!allowAdult) {
        result.refused.push({ what: 'port:' + port.portId, reason: 'adult-only' });
        continue;
      }
      live.restricted = true;
    }
    const contacts: Rig3DOrificeContactInput[] = [];
    for (const c of port.contacts ?? []) {
      if (c.adultOnly && !allowAdult) result.refused.push({ what: `contact:${c.id}`, reason: 'adult-only' });
      else {
        live.restricted ||= !!c.adultOnly;
        contacts.push(c);
      }
    }
    const objectIds = new Map<number, string>();
    live.objectIds.set(port.portId, objectIds);
    port.objects?.forEach((o, i) => {
      let profileId = o.profileId;
      if (o.shape) {
        if (o.shape.adultOnly && !allowAdult) {
          result.refused.push({ what: `shape:${o.shape.id}`, reason: 'adult-only' });
          return;
        }
        profileId = `scene:${scene.id ?? 'inline'}:${o.shape.id}`;
        const base = profileId.slice(0, 70);
        profileId = base;
        let copy = 1;
        while (getRig3DObjectProfile(profileId, { includeAdult: true })) profileId = base + '-' + ++copy;
        if (!registerRig3DObjectProfile({ ...o.shape, adultOnly: scene.adultOnly || o.shape.adultOnly, id: profileId })) {
          result.refused.push({ what: `shape:${o.shape.id}`, reason: 'invalid shape' });
          return;
        }
        result.registeredProfiles.push(profileId);
        live.profiles.set(profileId, getRig3DObjectProfile(profileId, { includeAdult: true })!);
      }
      if ((!o.shape && profileId?.startsWith('scene:')) || !getRig3DObjectProfile(profileId, { includeAdult: allowAdult })) {
        result.refused.push({ what: `object:${profileId}`, reason: 'unknown or adult-only profile' });
        return;
      }
      live.restricted ||= !!getRig3DObjectProfile(profileId, { includeAdult: allowAdult })?.adultOnly;
      const name = o.id ?? `object-${i + 1}`;
      let id = name,
        duplicate = 1;
      while (contacts.some((c) => c.id === id)) id = name + '-' + ++duplicate;
      objectIds.set(i, id);
      contacts.push({
        id,
        source: 'scene',
        kind: 'object',
        profileId,
        depthMm: o.depthMm,
        grip: o.grip,
        grip01: o.grip01,
        rollDeg: o.rollDeg,
        axisOffset: { pitchDeg: o.pitchDeg ?? 0, yawDeg: o.yawDeg ?? 0 },
        motion: o.motion,
      });
    });
    const tone = {
      openPct: port.openPct,
      clenchPct: port.clenchPct,
      wetness: port.wetness,
      action: port.action,
      actionSpeed: port.actionSpeed,
      actionIntensity: port.actionIntensity,
    };
    const definedTone = Object.fromEntries(Object.entries(tone).filter(([, v]) => v !== undefined));
    const saved = rig.getOrificeState?.(port.portId);
    if (saved) {
      live.previous.set(port.portId, saved);
      rig.setOrificeState?.(port.portId, { ...definedTone, enabled: true, contacts });
    } else {
      // A port nobody wrapped in an orifice controller: drive its binding directly.
      const handle = rig.getPorts?.().find((p) => p.id === port.portId);
      live.sources.set(port.portId, contacts);
      handle?.setContacts(resolveOrificeContacts(contacts, allowAdult), 'scene');
      handle?.setTone({
        open01: (port.openPct ?? 0) / 100,
        clench01: (port.clenchPct ?? 0) / 100,
        wetness01: port.wetness !== undefined ? port.wetness / 100 : undefined,
      });
    }
    for (const h of port.hands ?? []) {
      if (h.adultOnly && !allowAdult) {
        result.refused.push({ what: `hand:${h.source}`, reason: 'adult-only' });
        continue;
      }
      if (usedHands.has(h.source)) {
        result.refused.push({ what: `hand:${h.source}`, reason: 'hand already used in this scene' });
        continue;
      }
      if (rig.setPortFingers?.(h.source, { ...h, portId: port.portId }, live.owner)) {
        live.restricted ||= !!h.adultOnly;
        usedHands.add(h.source);
        result.applied.push(`hand:${h.source}@${port.portId}`);
      } else result.refused.push({ what: `hand:${h.source}`, reason: 'refused by rig' });
    }
    result.applied.push(`port:${port.portId}`);
  }
  // Skin contacts replace the previous scene's; the rig refuses restricted or adult-only ones again.
  rig.clearSkinContacts?.('scene');
  const siteIds = new Set<string>();
  for (const c of scene.skinContacts ?? []) {
    let contactId = c.id,
      index = 1;
    while (siteIds.has(contactId)) contactId = c.id + '-' + ++index;
    siteIds.add(contactId);
    if (c.adultOnly && !allowAdult) {
      result.refused.push({ what: `skin:${c.id}`, reason: 'adult-only' });
      continue;
    }
    const site = rig.resolveSkinSite?.(c.site, c.offsetMm);
    if (!site) {
      result.refused.push({ what: `skin:${c.id}`, reason: 'unknown site' });
      continue;
    }
    live.restricted ||= !!c.adultOnly;
    const n = site.modelNormal.clone().normalize();
    const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(up, n).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const pull = c.pullMm
      ? u
          .clone()
          .multiplyScalar(c.pullMm.u ?? 0)
          .addScaledVector(v, c.pullMm.v ?? 0)
          .addScaledVector(n, c.pullMm.n ?? 0)
      : undefined;
    const ok = rig.addSkinContact?.({
      id: `scene:${contactId}`,
      mode: c.mode,
      worldPoint: site.modelPoint,
      normal: n,
      radiusMm: c.radiusMm,
      depthMm: c.depthMm,
      pullVector: pull,
      space: 'model',
      source: 'scene',
      recoverySec: c.recoverySec,
      adultOnly: c.adultOnly,
    });
    if (ok) result.applied.push(`skin:${c.id}@${c.site}`);
    else result.refused.push({ what: `skin:${c.id}`, reason: 'refused by rig' });
  }
  return result;
}

// Reuse each loft until its shape changes. Reconstruct from its immutable
// section samples every frame so scrubbing cannot accumulate pose rotations.
export function createSceneObjectRenderer(root: THREE.Object3D) {
  const items = new Map<
    string,
    { profile: Rig3DObjectProfile; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; rest: Float32Array }
  >();
  const colliders: import('./soft-tissue').Rig3DSceneCollider[] = [];
  const clear = (id: string) => {
    const item = items.get(id);
    if (!item) return;
    item.mesh.removeFromParent();
    item.mesh.geometry.dispose();
    item.mesh.material.dispose();
    items.delete(id);
  };
  const origin = new THREE.Vector3(),
    right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    point = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  return {
    colliders,
    dispose() {
      for (const id of items.keys()) clear(id);
      colliders.length = 0;
    },
    update() {
      const scene = active.get(root);
      if (!scene && !items.size) return;
      colliders.length = 0;
      const keep = new Set<string>();
      root.updateWorldMatrix(true, false);
      inverse.copy(root.matrixWorld).invert();
      if (scene)
        for (const id of [...scene.previous.keys(), ...scene.sources.keys()]) {
          const port = scene.rig.getInspectionPort?.(id);
          if (!port) continue;
          const metrics = port.getMetrics();
          const contacts = port.getContacts();
          const lanes = contacts.filter((c) => c.kind === 'object').length > 1;
          for (const c of contacts) {
            if (c.source !== 'scene' || !c.profile || c.kind !== 'object') continue;
            const m = metrics.contacts.find((v) => v.id === c.id && v.source === 'scene');
            if (!m) continue;
            const key = JSON.stringify([id, c.id]);
            keep.add(key);
            if (items.get(key)?.profile !== c.profile) {
              clear(key);
              const geo = buildObjectProfileGeometry(c.profile, { radial: 20, stepMm: 3 });
              const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c.profile.colorHex ?? '#94bbb9', roughness: 0.46 }));
              mesh.name = 'scene-object:' + id + ':' + c.id;
              mesh.userData.isOrificeProp = true;
              mesh.frustumCulled = false;
              root.add(mesh);
              items.set(key, { mesh, profile: c.profile, rest: Float32Array.from(geo.getAttribute('position').array) });
            }
            const { mesh, rest } = items.get(key)!;
            mesh.userData.contactStatus = m.blocked ? 'outside' : m.stopped ? 'stopped' : 'free';
            const pos = mesh.geometry.getAttribute('position');
            const length = Math.max(1, metrics.lengthMm);
            const roll = ((c.rollDeg ?? 0) * Math.PI) / 180,
              cos = Math.cos(roll),
              sin = Math.sin(roll);
            let lastZ = NaN;
            for (let i = 0; i < pos.count; i++) {
              const x = rest[i * 3]!,
                y = rest[i * 3 + 1]!,
                z = rest[i * 3 + 2]!;
              if (z !== lastZ) {
                lastZ = z;
                const d = m.depthMm - z * 1000;
                const frame = port.frameAt(Math.max(0, Math.min(1, d / length)));
                origin.copy(frame.position).applyMatrix4(inverse);
                right.copy(frame.right).transformDirection(inverse);
                up.copy(frame.up).transformDirection(inverse);
                axis.copy(frame.axis).transformDirection(inverse);
                if (d < 0) origin.addScaledVector(axis, -d * 0.001);
                // Roll is relative to each curved section. Subtract the rotation
                // of its baked centre so the solver, mesh and colliders agree.
                const off = roll ? c.profile.centerOffset?.(Math.min(c.profile.lengthMm, z * 1000)) : undefined;
                if (off)
                  origin
                    .addScaledVector(right, (off.x * (1 - cos) + off.y * sin) * 0.001)
                    .addScaledVector(up, (off.y * (1 - cos) - off.x * sin) * 0.001);
                const gain = lanes ? 0 : d * 0.00025 * Math.min(1, Math.abs(d) / length);
                origin
                  .addScaledVector(right, (m.offsetMm ?? 0) * 0.001 + Math.tan(((c.axisOffset?.yawDeg ?? 0) * Math.PI) / 180) * gain)
                  .addScaledVector(up, (m.offsetYMm ?? 0) * 0.001 + Math.tan(((c.axisOffset?.pitchDeg ?? 0) * Math.PI) / 180) * gain);
              }
              point
                .copy(origin)
                .addScaledVector(right, x * cos - y * sin)
                .addScaledVector(up, x * sin + y * cos);
              pos.setXYZ(i, point.x, point.y, point.z);
            }
            pos.needsUpdate = true;
            mesh.geometry.computeVertexNormals();
            mesh.geometry.computeBoundingSphere();
            // Cover only the exposed shaft. The lumen solver owns the inside.
            const exposed = c.profile.lengthMm - Math.max(0, m.depthMm);
            if (exposed > 12) {
              const start = port.frameAt(0),
                L = c.profile.lengthMm;
              for (let j = 0; j < 3; j++) {
                const s = L - (exposed * (j + 0.5)) / 3;
                const section = c.profile.section(s),
                  r = Math.max(section.a, section.b);
                const gap = s - m.depthMm;
                if (gap < r || !(r > 0)) continue;
                const center = start.position
                  .clone()
                  .addScaledVector(start.axis, gap * 0.001)
                  .addScaledVector(start.right, (m.offsetMm ?? 0) * 0.001);
                const off = c.profile.centerOffset?.(s);
                const yaw = lanes ? 0 : Math.tan(((c.axisOffset?.yawDeg ?? 0) * Math.PI) / 180);
                const pitch = lanes ? 0 : Math.tan(((c.axisOffset?.pitchDeg ?? 0) * Math.PI) / 180);
                const gain = -gap * 0.00025 * Math.min(1, gap / length);
                center
                  .addScaledVector(start.right, gain * yaw + 0.001 * (off?.x ?? 0))
                  .addScaledVector(start.up, gain * pitch + 0.001 * ((off?.y ?? 0) + (m.offsetYMm ?? 0)));
                const direction = start.axis
                  .clone()
                  .addScaledVector(start.right, -0.25 * yaw)
                  .addScaledVector(start.up, -0.25 * pitch)
                  .normalize();
                const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
                colliders.push({
                  id: 'scene:' + key + ':' + j,
                  shape: { kind: 'capsule', radiusMm: r, halfLengthMm: Math.max(0, Math.min(gap - r, exposed / 6 - r * 0.5)) },
                  matrixWorld: new THREE.Matrix4().compose(center, rot, new THREE.Vector3(1, 1, 1)),
                });
              }
            }
          }
        }
      for (const id of items.keys()) if (!keep.has(id)) clear(id);
    },
  };
}

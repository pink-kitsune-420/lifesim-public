// Port scenes (T-2519): one plain-JSON description of what is happening at a character's ports, for any situation a
// scene or roleplay calls for: an examination with a flat blade in the mouth, a drink through a straw, two examiner
// hands opening a port for inspection, or an add-on's adult object (adult-only content stays gated to characters 18+
// with an enabled 18+ edition). A scene lists ports; each port gets tone, hands and objects with simple motion.
// Shapes can be registered profiles (by id) or inline JSON shape specs. Everything is validated as untrusted input.
import { isAdultHooksAllowed } from '@lifesim/bundled';
import { RIG3D_FINGER_SPREAD_PRESETS, RIG3D_HAND_SOURCES, type Rig3DFingerEffectorSpec, type Rig3DHandSource } from './finger-effectors';
import { getRig3DObjectProfile, normalizeObjectShapeSpec, registerRig3DObjectProfile, type Rig3DObjectShapeSpec } from './object-profiles';
import { resolveOrificeContacts, type Rig3DContactMotion, type Rig3DOrificeAction, type Rig3DOrificeContactInput } from './orifice-system';
import type { Rig3DInstance } from './rig3d-types';
import { RIG3D_SKIN_CONTACT_MODES, type Rig3DSkinContactMode } from './skin-contacts';
import * as THREE from 'three';

export interface Rig3DPortSceneObject {
  id?: string;
  /** A registered profile (built-in or add-on)... */
  profileId?: string;
  /** ...or a shape described inline. It is registered as `scene:<sceneId>:<shape.id>`. */
  shape?: Rig3DObjectShapeSpec;
  depthMm: number;
  rollDeg?: number;
  pitchDeg?: number;
  yawDeg?: number;
  motion?: Rig3DContactMotion;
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
        spread: h.spread,
        fingerCount: Math.round(num(h.fingerCount, 1, 4) ?? 1) as 1 | 2 | 3 | 4,
        thumb: h.thumb === true,
        depthMm: num(h.depthMm, -20, 200) ?? 0,
        pullMm: num(h.pullMm, 0, 60),
        rollDeg: num(h.rollDeg, -360, 360),
        hook: h.hook === true,
        fingerRadiusMm: num(h.fingerRadiusMm, 3, 14),
        gloved: h.gloved === true,
        adultOnly: h.adultOnly === true,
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
  const allowAdult = isAdultHooksAllowed(opts.actorAge);
  if (scene.adultOnly && !allowAdult) {
    result.refused.push({ what: 'scene', reason: 'adult-only' });
    return result;
  }
  const knownPorts = new Set<string>(['mouth', ...(rig.getPorts?.() ?? []).map((p) => p.id), ...(rig.getOrifices?.() ?? []).map((d) => d.id)]);
  const usedHands = new Set<Rig3DHandSource>();
  for (const port of scene.ports) {
    if (!knownPorts.has(port.portId)) {
      result.refused.push({ what: `port:${port.portId}`, reason: 'not on this character' });
      continue;
    }
    const contacts: Rig3DOrificeContactInput[] = [];
    for (const c of port.contacts ?? []) {
      if (c.adultOnly && !allowAdult) result.refused.push({ what: `contact:${c.id}`, reason: 'adult-only' });
      else contacts.push(c);
    }
    port.objects?.forEach((o, i) => {
      let profileId = o.profileId;
      if (o.shape) {
        if (o.shape.adultOnly && !allowAdult) {
          result.refused.push({ what: `shape:${o.shape.id}`, reason: 'adult-only' });
          return;
        }
        profileId = `scene:${scene.id ?? 'inline'}:${o.shape.id}`;
        if (!registerRig3DObjectProfile({ ...o.shape, id: profileId })) {
          result.refused.push({ what: `shape:${o.shape.id}`, reason: 'invalid shape' });
          return;
        }
        result.registeredProfiles.push(profileId);
      }
      if (!getRig3DObjectProfile(profileId, { includeAdult: allowAdult })) {
        result.refused.push({ what: `object:${profileId}`, reason: 'unknown or adult-only profile' });
        return;
      }
      contacts.push({
        id: o.id ?? `object-${i + 1}`,
        kind: 'object',
        profileId,
        depthMm: o.depthMm,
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
    if (rig.getOrificeState?.(port.portId)) {
      rig.setOrificeState?.(port.portId, { ...definedTone, contacts });
    } else {
      // A port nobody wrapped in an orifice controller: drive its binding directly.
      const handle = rig.getPorts?.().find((p) => p.id === port.portId);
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
      if (rig.setPortFingers?.(h.source, { ...h, portId: port.portId })) {
        usedHands.add(h.source);
        result.applied.push(`hand:${h.source}@${port.portId}`);
      } else result.refused.push({ what: `hand:${h.source}`, reason: 'refused by rig' });
    }
    result.applied.push(`port:${port.portId}`);
  }
  // Hands the scene doesn't use are taken off.
  for (const source of RIG3D_HAND_SOURCES) if (!usedHands.has(source)) rig.setPortFingers?.(source, null);
  // Skin contacts replace the previous scene's; the rig refuses restricted or adult-only ones again.
  rig.clearSkinContacts?.('scene');
  for (const c of scene.skinContacts ?? []) {
    if (c.adultOnly && !allowAdult) {
      result.refused.push({ what: `skin:${c.id}`, reason: 'adult-only' });
      continue;
    }
    const site = rig.resolveSkinSite?.(c.site, c.offsetMm);
    if (!site) {
      result.refused.push({ what: `skin:${c.id}`, reason: 'unknown site' });
      continue;
    }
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
      id: `scene:${c.id}`,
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

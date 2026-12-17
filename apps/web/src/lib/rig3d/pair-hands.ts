import { Object3D } from 'three';
import type { Rig3DPortBinding } from './body-ports';
import type { Rig3DPortContact } from './contact-solver';
import type { FingerEffectorSystem, Rig3DFingerEffectorSpec } from './finger-effectors';
import type { Rig3DObjectProfile } from './object-profiles';
import type { PairAction } from './mod-hooks';
import type { Rig3DOrificeController } from './orifice-system';

type Endpoint = {
  root: Object3D;
  hands: FingerEffectorSystem;
  sites: () => Rig3DOrificeController[];
  allowed: () => boolean;
};
type Remote = { binding: Rig3DPortBinding; socket: Rig3DOrificeController['getSocketWorld']; allowed: () => boolean };
const ports = new WeakMap<Object3D, Map<string, Remote>>();
const actors = new WeakMap<Object3D, Endpoint>();
// Several independently releasable sources can target one rig.
const receivers = new WeakMap<Object3D, Set<string>>();
export function receivesHandContact(root: Object3D) {
  return !!receivers.get(root)?.size;
}

export function registerHandEndpoint(endpoint: Endpoint) {
  const { root } = endpoint;
  actors.set(root, endpoint);
  ports.set(root, new Map());
  return () => {
    actors.delete(root);
    ports.delete(root);
  };
}
export function partnerPort(root: Object3D, id: string) {
  const remote = ports.get(root)?.get(id);
  return remote?.allowed() ? remote : undefined;
}

// Offer capabilities to a registered edition only. A staged contact is
// committed after the pair's clearance checks, on a separate channel.
export function handActions(first: Object3D, second: Object3D): PairAction[] {
  const result: PairAction[] = [];
  const a = actors.get(first),
    b = actors.get(second);
  if (!a?.allowed() || !b?.allowed() || first === second) return result;
  for (const [from, to, dir, sign] of [
    [a, b, 'ab', 1],
    [b, a, 'ba', -1],
  ] as const) {
    const sides = ['Right', 'Left'].filter((s) => from.root.getObjectByName((s === 'Left' ? 'l' : 'r') + 'Hand'));
    if (!sides.length) continue;
    for (const site of to.sites()) {
      if (!site.binding) continue;
      const port = site.binding;
      if (site.getState().enabled === false) continue;
      const name = site.definition.label;
      const id = dir + '.hand.' + site.definition.id;
      const limit = Math.max(1, Math.min(500, Math.round(site.definition.biomechanics.canalDepthMm)));
      const modes = ['Index', 'Two fingers', 'Three fingers', 'Four fingers', 'Closed hand', 'Hand and forearm'];
      result.push({
        id,
        category: 'activity',
        label: (sign === 1 ? 'A → B' : 'B → A') + ' · Hand · ' + name,
        placement: { 'pair.x': 560, 'pair.z': 0, 'pair.y': 0, 'pair.turnA': 90, 'pair.turnB': -90, 'pair.motionA': 'idle', 'pair.motionB': 'idle' },
        controls: [
          { kind: 'choice', id: 'side', label: 'Reaching hand', options: sides, initial: sides[0]! },
          { kind: 'choice', id: 'surface', label: 'Hand pose', options: modes, initial: modes[0]! },
          { kind: 'range', id: 'depth', label: 'Reach depth', unit: 'mm', min: 0, max: limit, initial: 0 },
          { kind: 'range', id: 'roll', label: 'Wrist roll', unit: '°', min: -180, max: 180, initial: 0 },
          { kind: 'range', id: 'travel', label: 'Travel', unit: 'mm', min: 0, max: Math.min(limit, 120), initial: 0 },
          { kind: 'range', id: 'speed', label: 'Cycles per minute', min: 1, max: 120, initial: 24 },
        ],
        connect(consent) {
          const table = ports.get(from.root);
          if (!table) return null;
          let closed = false;
          const eligible = () =>
            !closed &&
            actors.get(from.root) === from &&
            actors.get(to.root) === to &&
            from.allowed() &&
            to.allowed() &&
            consent(from.root) === true &&
            consent(to.root) === true &&
            site.getState().enabled !== false &&
            site.binding === port;
          if (!eligible()) return null;
          const token = 'pair-hand:' + from.root.uuid + ':' + to.root.uuid + ':' + id;
          if (table.has(token)) return null;
          let source: 'self-left' | 'self-right' = sides[0] === 'Left' ? 'self-left' : 'self-right';
          let index = 0,
            depth = 0,
            roll = 0,
            travel = 0,
            speed = 24;
          // Hand shape is expressed in the source rig. The destination
          // binding measures dimensions in the receiving rig's millimetres.
          const scale = () => from.root.scale.x / to.root.scale.x;
          let ratio = scale();
          let last: Rig3DObjectProfile | undefined, converted: Rig3DObjectProfile | undefined;
          const scaled = (profile: Rig3DObjectProfile | undefined) => {
            if (!profile || ratio === 1) return profile;
            if (profile !== last) {
              const k = ratio;
              last = profile;
              converted = {
                ...profile,
                lengthMm: profile.lengthMm * k,
                section(d) {
                  const { a, b } = profile.section(d / k);
                  return { a: a * k, b: b * k };
                },
              };
            }
            return converted;
          };
          let staged: Rig3DPortContact[] = [];
          const adapter: Rig3DPortBinding = {
            ...port,
            id: token,
            adultOnly: true,
            getMetrics: () => {
              const m = port.getMetrics();
              return ratio === 1 ? m : { ...m, lengthMm: m.lengthMm / ratio };
            },
            getRings: () => (ratio === 1 ? port.getRings() : port.getRings().map((r) => ({ ...r, maxMm: r.maxMm / ratio }))),
            setContacts: (contacts) => {
              staged = contacts.map((c) => ({
                ...c,
                id: token + ':' + c.id,
                adultOnly: true,
                depthMm: c.depthMm * ratio,
                radiusMm: c.radiusMm === undefined ? undefined : c.radiusMm * ratio,
                pullMm: c.pullMm === undefined ? undefined : c.pullMm * ratio,
                profile: scaled(c.profile),
              }));
            },
          };
          table.set(token, { binding: adapter, socket: () => site.getSocketWorld(), allowed: eligible });
          const incoming = receivers.get(to.root) ?? new Set<string>();
          receivers.set(to.root, incoming);
          incoming.add(token);
          function release() {
            if (from.hands.get(source)?.portId === token) from.hands.set(source, null);
            staged = [];
            port.setContacts([], token);
          }
          function dispose() {
            if (closed) return;
            closed = true;
            try {
              release();
            } finally {
              incoming.delete(token);
              table!.delete(token);
            }
          }
          function apply() {
            if (!eligible()) return false;
            const current = from.hands.get(source);
            if (current && current.portId !== token) return false;
            const spec: Rig3DFingerEffectorSpec = {
              source,
              portId: token,
              adultOnly: true,
              spread: 'together',
              limb: index === 4 ? 'fist' : index === 5 ? 'forearm' : 'fingers',
              fingerCount: (index < 4 ? index + 1 : 1) as 1 | 2 | 3 | 4,
              depthMm: depth / ratio,
              rollDeg: roll,
              motion: travel ? { kind: 'stroke', amplitudeMm: Math.min(depth, travel) / ratio, hz: speed / 60 } : undefined,
            };
            return from.hands.set(source, spec);
          }
          return {
            step() {
              if (!eligible()) {
                dispose();
                return 'Released';
              }
              if (ratio !== scale()) {
                release();
                ratio = scale();
                last = undefined;
              }
              if (from.hands.get(source)?.portId !== token) {
                release();
                return apply() ? 'Approaching' : 'Hand unavailable';
              }
              port.setContacts(staged, token);
              const state = from.hands.status().find((s) => s.source === source && s.portId === token);
              if (!state?.contacts) return 'No contact';
              return (state.reachable ? 'Reached' : 'Limited') + ' · ' + Math.round(state.depthMm * ratio) + ' mm';
            },
            adjust(k, v) {
              if (!eligible()) {
                dispose();
                return null;
              }
              if (k === 'side' && typeof v === 'string' && sides.includes(v)) {
                release();
                source = v === 'Left' ? 'self-left' : 'self-right';
              } else if (k === 'surface' && typeof v === 'string' && modes.includes(v)) {
                index = modes.indexOf(v);
                staged = [];
                port.setContacts([], token);
              } else if (typeof v === 'number' && Number.isSafeInteger(v)) {
                if (k === 'roll' && Math.abs(v) <= 180) roll = v;
                else if (k === 'depth' && v >= 0 && v <= limit) depth = v;
                else if (k === 'travel' && v >= 0 && v <= Math.min(limit, 120)) travel = v;
                else if (k === 'speed' && v >= 1 && v <= 120) speed = v;
                else return null;
              } else return null;
              return apply() ? modes[index]! : 'Hand unavailable';
            },
            dispose,
          };
        },
      });
    }
  }
  return result;
}

/** Portable clothing rules. Only appearance property IDs cross the save boundary. */
export type WearableSpec = {
  version: 1;
  layer: number;
  slots: readonly string[];
  covers: readonly string[];
  mounts: readonly { cut: string; sockets: readonly string[] }[];
  symmetry?: 'paired' | 'center' | 'left' | 'right';
  requires?: readonly string[];
};
export type WardrobePiece = WearableSpec & {
  id: string;
  label: string;
  material: 'fabric' | 'rigid';
  initial: 'worn' | 'removed';
};
type ReadValue = (id: string) => unknown;
export type FittedPiece = WardrobePiece & {
  worn: boolean;
  mount?: WearableSpec['mounts'][number];
  problem?: string;
  stowed?: string;
};
const top = 'lifesim.look.topLayer',
  bottom = 'lifesim.look.bottomLayer',
  shoes = 'lifesim.look.shoeLayer';
const style = 'lifesim.look.topStyle';
const builtin = (id: string, label: string, slot: string, sockets: string[]): WardrobePiece => ({
  id,
  label,
  version: 1,
  layer: 10,
  slots: [slot],
  covers: [slot],
  mounts: [{ cut: 'standard', sockets }],
  material: id === shoes ? 'rigid' : 'fabric',
  initial: 'worn',
  symmetry: id === shoes ? 'paired' : 'center',
});
const standard = [
  builtin(top, 'Top', 'torso', ['chest']),
  builtin(bottom, 'Bottoms', 'legs', ['hips']),
  builtin(shoes, 'Shoes', 'feet', ['lFoot', 'rFoot']),
];
const key = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9_-]+(?:[.:][a-zA-Z0-9_-]+)*$/.test(v) && v.length <= 200;
const keys = (list: readonly string[], min = 1) =>
  Array.isArray(list) && list.length >= min && list.length <= 32 && new Set(list).size === list.length && list.every(key);
export function validateWearable(p: WardrobePiece) {
  if (
    !key(p.id) ||
    !p.id.includes(':') ||
    !p.label?.trim() ||
    p.version !== 1 ||
    !Number.isInteger(p.layer) ||
    p.layer <= 10 ||
    p.layer > 100 ||
    !keys(p.slots) ||
    !keys(p.covers) ||
    !keys(p.requires ?? [], 0) ||
    p.requires?.includes(p.id) ||
    !Array.isArray(p.mounts) ||
    !keys(p.mounts.map((m) => m.cut)) ||
    p.mounts.some((m) => !keys(m.sockets)) ||
    !['worn', 'removed'].includes(p.initial) ||
    !['fabric', 'rigid'].includes(p.material) ||
    !['paired', 'center', 'left', 'right'].includes(p.symmetry ?? 'center')
  )
    throw Error('Invalid wearable ' + p.id);
}
const overlaps = (a: WardrobePiece, b: WardrobePiece) => a.layer === b.layer && a.slots.some((k) => b.slots.includes(k));
const compare = (a: WardrobePiece, b: WardrobePiece) => a.layer - b.layer || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export function createWardrobe(additions: WardrobePiece[], sockets: readonly string[]) {
  const capabilities = new Set(sockets),
    pieces = new Map<string, WardrobePiece>();
  for (const p of additions) validateWearable(p);
  for (const p of [...standard, ...additions].sort(compare)) {
    if (pieces.has(p.id)) throw Error('Duplicate wearable ' + p.id);
    pieces.set(p.id, {
      ...p,
      slots: Object.freeze([...p.slots]),
      covers: Object.freeze([...p.covers]),
      requires: Object.freeze([...(p.requires ?? [])]),
      mounts: Object.freeze(p.mounts.map((m) => Object.freeze({ cut: m.cut, sockets: Object.freeze([...m.sockets]) }))),
    });
  }
  function resolve(read: ReadValue) {
    const states = new Map<string, FittedPiece>();
    const dress = read(style) === 'dress';
    for (const p of pieces.values()) {
      const worn = (read(p.id) ?? p.initial) === 'worn';
      const mount = p.mounts.find((m) => m.sockets.every((s) => capabilities.has(s)));
      const row: FittedPiece = { ...p, mount, worn };
      if (dress && p.id === top) Object.assign(row, { label: 'Dress', slots: ['torso', 'legs'], covers: ['torso', 'legs'] });
      if (dress && p.id === bottom && (read(top) ?? 'worn') === 'worn') row.stowed = 'Stored under the dress. Take off the dress to use the bottoms.';
      if (!mount) row.problem = 'Needs ' + p.mounts.map((m) => m.sockets.join(' + ')).join(' or ') + '.';
      for (const id of p.requires ?? []) {
        const support = states.get(id);
        if (!support || support.layer >= p.layer) {
          row.problem = 'Missing lower layer ' + id + '.';
          break;
        }
        if (!support.worn || support.stowed || support.problem) {
          row.problem = 'Requires ' + support.label + '.';
          break;
        }
      }
      if (!row.problem && worn && !row.stowed) {
        const other = [...states.values()].find((q) => q.worn && !q.stowed && !q.problem && overlaps(q, row));
        if (other) row.problem = 'Shares a slot with ' + other.label + '.';
      }
      states.set(p.id, row);
    }
    return states;
  }
  // Invalid or unsupported legacy pieces stay dormant. Never turn an unrelated
  // slider edit into a request to rewrite old data.
  function check(before: ReadValue, after: ReadValue, ids: readonly string[]) {
    if (!ids.some((id) => pieces.has(id) || id === style)) return;
    const previous = resolve(before);
    for (const p of resolve(after).values()) {
      if (!p.worn || p.stowed || !p.problem) continue;
      const old = previous.get(p.id);
      if (old?.worn && old.problem === p.problem && !old.stowed) continue;
      throw Error(p.label + ' · ' + p.problem + ' Use Clothing → Layers to review the outfit.');
    }
  }
  function plan(read: ReadValue, id: string) {
    const state = resolve(read);
    const chosen = state.get(id);
    if (!chosen) throw Error('Piece is unavailable.');
    if (chosen.stowed) throw Error(chosen.stowed);
    const patch: Record<string, 'worn' | 'removed'> = {};
    const next = (k: string) => patch[k] ?? read(k);
    const wearing = (p: WardrobePiece) => (next(p.id) ?? p.initial) === 'worn';
    const keep = new Set<string>();
    function takeOff(p: WardrobePiece) {
      if (keep.has(p.id)) throw Error('Incompatible requirements for ' + chosen!.label + '.');
      patch[p.id] = 'removed';
      for (const child of state.values()) if (wearing(child) && child.requires?.includes(p.id)) takeOff(child);
    }
    function putOn(p: FittedPiece) {
      if (!p.mount) throw Error(p.problem);
      if (keep.has(p.id)) return;
      keep.add(p.id);
      for (const required of p.requires ?? []) {
        const q = state.get(required);
        if (!q || q.layer >= p.layer) throw Error('Missing lower layer ' + required + '.');
        putOn(q);
      }
      // A dress stores the previous bottoms without changing the saved choice.
      if (p.layer > 10) for (const q of state.values()) if (q.id !== p.id && wearing(q) && overlaps(q, p)) takeOff(q);
      if (!wearing(p)) patch[p.id] = 'worn';
    }
    if (chosen.worn) takeOff(chosen);
    else putOn(chosen);
    check(read, next, Object.keys(patch));
    return patch;
  }
  return { resolve, plan, check };
}

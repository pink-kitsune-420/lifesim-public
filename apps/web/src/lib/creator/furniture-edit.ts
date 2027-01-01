import {
  BUILTIN_FURNITURE,
  FURNITURE_FORMAT,
  FURNITURE_LIMITS,
  PROP_PART,
  boxOfSolids,
  designSolids,
  designUses,
  readFurnitureDesign,
  type FurnitureBook,
  type FurnitureDesign,
  type FurniturePart,
  type FurnitureSlot,
  type FurnitureUse,
  type FurnitureUseKind,
  type Turns,
} from '@lifesim/bundled';
import { CREATOR_PROP_CATALOG } from '../export/asset-catalog-exporter';
import { DEFAULT_PROP_COLORS, buildProp, type PropKind } from '../world/prop-parts';
import type { CreatorAssetRecord, CreatorPropPayload } from './creator-library';

// What the furniture builder does to a design. Every function gives a new design and leaves the old one as it was, which
// is all that undo needs.

/** Whole millimetres, and no minus zero. */
const mm = (v: number) => Math.round(v * 1000) / 1000 + 0;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const { minM, maxM } = FURNITURE_LIMITS;

export const freshId = (): string => `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
/** A design of one's own from a starting point or somebody else's. */
export const copyOf = (design: FurnitureDesign, name = design.name): FurnitureDesign => ({ ...structuredClone(design), id: freshId(), name });

export const partLabel = (part: FurniturePart, book: FurnitureBook): string =>
  part.kind === PROP_PART
    ? (CREATOR_PROP_CATALOG.find((e) => e.kind === part.opts?.prop)?.label ?? 'Built-in piece')
    : (book.part(part.kind)?.label ?? part.kind);

// ------------------------------------------------------------------------------------------------------------ uses

/** Where a use would be if no part is made for it: on its broadest top, or the piece as a whole. */
function guessUse(design: FurnitureDesign, book: FurnitureBook, kind: FurnitureUseKind): FurnitureUse {
  const solids = designSolids(design, book);
  const b = boxOfSolids(solids);
  const whole = { kind, x: mm((b.minX + b.maxX) / 2), z: mm((b.minZ + b.maxZ) / 2), w: mm(b.maxX - b.minX), d: mm(b.maxZ - b.minZ) };
  if (kind === 'store' || kind === 'light') return { ...whole, y: mm(b.maxY * 0.85) };
  // A whole built-in piece has no parts to go by: one sits in it, not on top of it.
  const prop = design.parts.length === 1 && design.parts[0]!.kind === PROP_PART;
  if (prop && kind === 'sit') return { ...whole, y: mm(Math.min(b.maxY, 0.45)) };
  if (prop && kind === 'lie') return { ...whole, y: mm(Math.min(b.maxY, 0.5)) };
  const area = (s: { w: number; d: number }) => s.w * s.d;
  const broad = solids.reduce((m, s) => Math.max(m, area(s)), 0);
  const top = solids.filter((s) => area(s) > broad * 0.6).sort((p, q) => q.y + q.h - (p.y + p.h))[0];
  return top ? { kind, x: mm(top.x), y: mm(top.y + top.h), z: mm(top.z), w: mm(top.w), d: mm(top.d) } : { ...whole, y: mm(b.maxY) };
}
function usesOf(design: FurnitureDesign, book: FurnitureBook, kinds: readonly FurnitureUseKind[]): FurnitureUse[] {
  const { uses: _, ...bare } = design;
  const own = designUses(bare, book);
  return kinds.flatMap((k) => {
    const made = own.filter((u) => u.kind === k);
    return made.length ? made : [guessUse(bare, book, k)];
  });
}
const kindsIn = (uses: readonly FurnitureUse[]) => [...new Set(uses.map((u) => u.kind))];
export const useKinds = (design: FurnitureDesign, book: FurnitureBook): FurnitureUseKind[] => kindsIn(designUses(design, book));

/** Uses somebody chose follow the parts they belong to. Ones that were placed by hand stay where they were put. */
function followed(before: FurnitureDesign, after: FurnitureDesign, book: FurnitureBook): FurnitureDesign {
  if (!before.uses || after.uses !== before.uses) return after;
  const kinds = kindsIn(before.uses);
  const ours = JSON.stringify(usesOf(before, book, kinds)) === JSON.stringify(before.uses);
  return ours ? { ...after, uses: usesOf(after, book, kinds) } : after;
}
export function toggleUse(design: FurnitureDesign, book: FurnitureBook, kind: FurnitureUseKind): FurnitureDesign {
  const now = useKinds(design, book);
  const kinds = now.includes(kind) ? now.filter((k) => k !== kind) : [...now, kind];
  const { uses: _, ...bare } = design;
  // What its parts are for anyway needn't be said.
  const usual = useKinds(bare, book);
  if (kinds.length === usual.length && kinds.every((k) => usual.includes(k))) return bare;
  return { ...design, uses: usesOf(design, book, kinds) };
}

// ----------------------------------------------------------------------------------------------------------- parts

const withParts = (design: FurnitureDesign, book: FurnitureBook, parts: FurniturePart[]): FurnitureDesign =>
  followed(design, { ...design, parts }, book);
export const findPart = (design: FurnitureDesign, id: string | null): FurniturePart | undefined => design.parts.find((p) => p.id === id);

function freePartId(design: FurnitureDesign): string {
  let n = design.parts.length + 1;
  while (design.parts.some((p) => p.id === `p${n}`)) n++;
  return `p${n}`;
}

/** The slot made of a material, or a new one for it while there is room. */
function slotFor(design: FurnitureDesign, book: FurnitureBook, material: string | undefined): { design: FurnitureDesign; slot: string } {
  const first = Object.keys(design.slots)[0]!;
  const def = material ? book.material(material) : undefined;
  if (!def) return { design, slot: first };
  const known = Object.entries(design.slots).find(([, s]) => s.material === def.id);
  if (known) return { design, slot: known[0] };
  const added = addSlot(design, book, def.id);
  return added ? { design: added.design, slot: added.slot } : { design, slot: first };
}

export function addSlot(design: FurnitureDesign, book: FurnitureBook, material = 'wood'): { design: FurnitureDesign; slot: string } | null {
  if (Object.keys(design.slots).length >= FURNITURE_LIMITS.slots) return null;
  const def = book.material(material) ?? book.materials()[0]!;
  let slot = def.id;
  for (let i = 2; Object.hasOwn(design.slots, slot); i++) slot = `${def.id}-${i}`;
  const label = Object.values(design.slots).some((s) => s.label === def.label) ? `${def.label} ${Object.keys(design.slots).length + 1}` : def.label;
  return { design: { ...design, slots: { ...design.slots, [slot]: { label, material: def.id, color: def.color } } }, slot };
}
export const setSlot = (design: FurnitureDesign, id: string, to: Partial<FurnitureSlot>): FurnitureDesign =>
  Object.hasOwn(design.slots, id) ? { ...design, slots: { ...design.slots, [id]: { ...design.slots[id]!, ...to } } } : design;
/** Materials no part uses any more. */
export function dropUnusedSlots(design: FurnitureDesign): FurnitureDesign {
  const used = new Set(design.parts.flatMap((p) => [p.slot, p.trim]));
  const kept = Object.entries(design.slots).filter(([id]) => used.has(id));
  return kept.length && kept.length < Object.keys(design.slots).length ? { ...design, slots: Object.fromEntries(kept) } : design;
}

/** One more part, where that kind of part usually goes on what is there already. */
export function addPart(
  design: FurnitureDesign,
  book: FurnitureBook,
  kind: string,
  prop?: { kind: string; w: number; d: number },
): { design: FurnitureDesign; part: string } | null {
  if (design.parts.length >= FURNITURE_LIMITS.parts) return null;
  const def = book.part(kind);
  if (!def && !prop) return null;
  const b = boxOfSolids(designSolids(design, book));
  const empty = !design.parts.length;
  const [W, D] = [b.maxX - b.minX, b.maxZ - b.minZ];
  const size = prop ? { w: prop.w, h: propHeight(prop.kind, prop.w, prop.d), d: prop.d } : { ...def!.size };
  const at = { x: mm((b.minX + b.maxX) / 2), y: mm(b.maxY), z: mm((b.minZ + b.maxZ) / 2) };
  const seat = designUses(design, book).find((u) => u.kind === 'sit' || u.kind === 'lie');
  const more: Partial<FurniturePart> = {};
  let lift = 0;
  if (empty || prop) Object.assign(at, { x: prop && !empty ? mm(b.maxX + size.w / 2 + 0.05) : 0, y: 0, z: 0 });
  else if (def!.group === 'Base') {
    Object.assign(size, { w: mm(W), d: mm(D) });
    at.y = 0;
    // Under what has no feet yet, which goes up by as much.
    if (!design.parts.some((p) => book.part(p.kind)?.group === 'Base')) lift = Math.max(0, mm(size.h - b.minY));
  } else if (def!.group === 'Surface') Object.assign(size, { w: mm(W), d: mm(D) });
  else if (kind === 'backrest' || kind === 'headboard') {
    size.w = mm(W);
    Object.assign(at, { y: kind === 'headboard' ? 0 : mm(seat?.y ?? at.y), z: mm(b.minZ + (kind === 'headboard' ? -size.d / 2 : size.d / 2)) });
  } else if (kind === 'armrest') {
    Object.assign(at, { x: mm(b.minX + size.w / 2), y: mm(seat?.y ?? at.y) });
    size.d = mm(Math.min(D, 1.2));
    more.mirror = true;
  }
  let next = design;
  const main = slotFor(next, book, prop ? undefined : def!.likes);
  next = main.design;
  if (def?.recipe.some((r) => r.trim)) {
    const trim = slotFor(next, book, def.gives?.use === 'light' ? 'glow' : def.likes === 'fabric' ? 'fabric' : 'metal');
    next = trim.design;
    more.trim = trim.slot;
  }
  const part: FurniturePart = {
    id: freePartId(design),
    kind: prop ? PROP_PART : kind,
    ...at,
    w: clamp(size.w, minM, maxM),
    h: clamp(size.h, minM, maxM),
    d: clamp(size.d, minM, maxM),
    slot: main.slot,
    ...more,
    ...(prop ? { opts: { prop: prop.kind } } : {}),
  };
  const before = lift ? design.parts.map((p) => ({ ...p, y: mm(Math.min(maxM, p.y + lift)) })) : design.parts;
  return { design: followed(design, { ...next, parts: [...before, part] }, book), part: part.id };
}

export function updatePart(design: FurnitureDesign, book: FurnitureBook, id: string, to: Partial<Omit<FurniturePart, 'id'>>): FurnitureDesign {
  return withParts(
    design,
    book,
    design.parts.map((p) => {
      if (p.id !== id) return p;
      const q: FurniturePart = { ...p, ...to };
      for (const k of ['w', 'h', 'd'] as const) q[k] = mm(clamp(Number.isFinite(q[k]) ? q[k] : p[k], minM, maxM));
      for (const k of ['x', 'z'] as const) q[k] = mm(clamp(Number.isFinite(q[k]) ? q[k] : p[k], -maxM, maxM));
      q.y = mm(clamp(Number.isFinite(q.y) ? q.y : p.y, 0, maxM));
      if (!q.mirror) delete q.mirror;
      if (!q.turns) delete q.turns;
      if (!q.trim) delete q.trim;
      return q;
    }),
  );
}
/** A quarter turn to the left, about its own middle. */
export function turnPart(design: FurnitureDesign, book: FurnitureBook, id: string): FurnitureDesign {
  const p = findPart(design, id);
  return p ? updatePart(design, book, id, { w: p.d, d: p.w, turns: (((p.turns ?? 0) + 1) % 4) as Turns }) : design;
}
export function duplicatePart(design: FurnitureDesign, book: FurnitureBook, id: string): { design: FurnitureDesign; part: string } | null {
  const p = findPart(design, id);
  if (!p || design.parts.length >= FURNITURE_LIMITS.parts) return null;
  const copy = { ...structuredClone(p), id: freePartId(design), x: mm(clamp(p.x + p.w + 0.02, -maxM, maxM)) };
  return { design: withParts(design, book, [...design.parts, copy]), part: copy.id };
}
/** Without a part. The last one stays: there is no such thing as a piece made of nothing. */
export const removePart = (design: FurnitureDesign, book: FurnitureBook, id: string): FurnitureDesign =>
  design.parts.length > 1
    ? withParts(
        design,
        book,
        design.parts.filter((p) => p.id !== id),
      )
    : design;

const SNAP = 0.03;
/** To the nearest whole centimetre, or onto the edge, middle or top of another part when that is close. */
function snapTo(value: number, half: readonly [number, number], lines: readonly number[]): number {
  let best = Math.round(value * 100) / 100;
  let off = SNAP;
  for (const line of lines)
    for (const own of [-half[0], 0, half[1]]) {
      const gap = Math.abs(value + own - line);
      if (gap < off) [off, best] = [gap, line - own];
    }
  return mm(best);
}
export function snapPart(design: FurnitureDesign, id: string, to: { x?: number; y?: number; z?: number }): { x: number; y: number; z: number } {
  const p = findPart(design, id)!;
  const others = design.parts.filter((q) => q.id !== id).flatMap((q) => (q.mirror ? [q, { ...q, x: -q.x }] : [q]));
  const edges = (at: 'x' | 'z', size: 'w' | 'd') => [0, ...others.flatMap((q) => [q[at] - q[size] / 2, q[at], q[at] + q[size] / 2])];
  return {
    x: to.x === undefined ? p.x : snapTo(to.x, [p.w / 2, p.w / 2], edges('x', 'w')),
    z: to.z === undefined ? p.z : snapTo(to.z, [p.d / 2, p.d / 2], edges('z', 'd')),
    y: to.y === undefined ? p.y : Math.max(0, snapTo(to.y, [0, p.h], [0, ...others.flatMap((q) => [q.y, q.y + q.h])])),
  };
}

// ------------------------------------------------------------------------------------------------- undo and redo

export interface Edits {
  past: readonly FurnitureDesign[];
  now: FurnitureDesign;
  future: readonly FurnitureDesign[];
  /** What the last change was about, so that one drag or one slider is one step back. */
  about?: string;
}
const STEPS = 100;
export const startEdits = (design: FurnitureDesign): Edits => ({ past: [], now: design, future: [] });
export function edit(e: Edits, next: FurnitureDesign, about?: string): Edits {
  if (next === e.now) return e;
  const past = about !== undefined && about === e.about ? e.past : [...e.past, e.now].slice(-STEPS);
  return { past, now: next, future: [], ...(about !== undefined ? { about } : {}) };
}
/** The next change is a step of its own, even if it is about the same thing. */
export const settle = (e: Edits): Edits => (e.about === undefined ? e : { past: e.past, now: e.now, future: e.future });
export const undo = (e: Edits): Edits => (e.past.length ? { past: e.past.slice(0, -1), now: e.past.at(-1)!, future: [e.now, ...e.future] } : e);
export const redo = (e: Edits): Edits => (e.future.length ? { past: [...e.past, e.now], now: e.future[0]!, future: e.future.slice(1) } : e);

// ------------------------------------------------------------------------------------- what is kept in the library

function propHeight(kind: string, w: number, d: number): number {
  const parts = buildProp(kind as PropKind, w, d, DEFAULT_PROP_COLORS) ?? [];
  return mm(clamp(parts.reduce((m, p) => Math.max(m, p.y + p.h), 0) || 0.5, minM, maxM));
}

/** A built-in piece as a design of one part, to recolour, resize and build onto. */
export function designFromProp(
  catalogId: string,
  more: { name?: string; color?: string; scale?: number; posture?: string } = {},
): FurnitureDesign | null {
  const entry = CREATOR_PROP_CATALOG.find((e) => e.id === catalogId && e.category !== 'vehicle');
  if (!entry) return null;
  const k = clamp(more.scale ?? 1, 0.1, 4);
  const [w, d] = [clamp(mm(entry.defaultW * k), minM, maxM), clamp(mm(entry.defaultD * k), minM, maxM)];
  const h = clamp(mm(propHeight(entry.kind, entry.defaultW, entry.defaultD) * k), minM, maxM);
  const bare: FurnitureDesign = {
    format: FURNITURE_FORMAT,
    version: 1,
    id: freshId(),
    name: more.name ?? entry.label,
    slots: { main: { label: 'Main colour', material: 'painted', color: more.color ?? DEFAULT_PROP_COLORS.fabric } },
    parts: [{ id: 'p1', kind: PROP_PART, x: 0, y: 0, z: 0, w, h, d, slot: 'main', opts: { prop: entry.kind } }],
  };
  const kind = more.posture === 'sit' || more.posture === 'lie' ? more.posture : null;
  return kind ? toggleUse(bare, BUILTIN_FURNITURE, kind) : bare;
}

/** The furniture design in a library entry: as it was saved, or made from a prop of the older kind. */
export function designOfRecord(
  rec: Pick<CreatorAssetRecord, 'kind' | 'name' | 'payload' | 'customSlotKey'>,
  book?: FurnitureBook,
): FurnitureDesign | null {
  if (rec.kind !== 'prop') return null;
  const payload = rec.payload as Partial<CreatorPropPayload>;
  if (payload.design) return readFurnitureDesign(payload.design, book).design;
  // A model somebody brought in is that model, not the prop it was saved over.
  if (rec.customSlotKey || payload.customSlotKey || !payload.baseCatalogId) return null;
  return designFromProp(payload.baseCatalogId, {
    name: rec.name,
    ...(payload.colorHex ? { color: payload.colorHex } : {}),
    ...(payload.scale ? { scale: payload.scale } : {}),
    ...(payload.posture ? { posture: payload.posture } : {}),
  });
}

const WORD: Record<FurnitureUseKind, string> = {
  sit: 'Sit',
  lie: 'Lie down',
  surface: 'Put things on',
  store: 'Store things',
  light: 'Gives light',
  work: 'Work at',
  wash: 'Wash at',
};
export const useLabel = (kind: FurnitureUseKind): string => WORD[kind];
/** How a design is kept in the library: the same id again replaces it. */
export const libraryDraft = (design: FurnitureDesign, book: FurnitureBook, thumbnail?: string) => {
  const kinds = useKinds(design, book);
  return {
    id: `furniture-${design.id}`,
    kind: 'prop' as const,
    name: design.name,
    description: [`${design.parts.length} ${design.parts.length === 1 ? 'part' : 'parts'}`, ...kinds.map(useLabel)].join(' · '),
    tags: ['furniture', ...kinds],
    era: design.era ?? 'any',
    ...(design.author ? { author: design.author } : {}),
    payload: {
      category: 'furniture',
      posture: kinds.includes('lie') ? 'lie' : kinds.includes('sit') ? 'sit' : 'stand',
      scale: 1,
      design,
    } satisfies CreatorPropPayload as unknown as Record<string, unknown>,
    ...(thumbnail ? { thumbnailDataUrl: thumbnail } : {}),
  };
};

import {
  FURNITURE_FORMAT,
  FURNITURE_LIMITS,
  OpenAIProvider,
  PROP_PART,
  designSize,
  designUses,
  optionOf,
  readFurnitureDesign,
  resizeDesign,
  type FurnitureBook,
  type FurnitureDesign,
  type FurnitureStarterDef,
} from '@lifesim/bundled';
import { copyOf } from './furniture-edit';

// A first version of a piece of furniture from a few words. By itself this picks a starting point and sizes and colours
// it; with a model it may be put together part by part, out of the parts and materials there are and nothing else.

export interface FurnitureDraft {
  design: FurnitureDesign;
  /** What was made of the words, in words. */
  notes: string[];
}

const MATERIALS: readonly [words: string, material: string, color?: string][] = [
  ['oak', 'wood', '#b58a58'],
  ['pine', 'wood', '#d8b680'],
  ['birch|maple|ash', 'wood', '#dcc39a'],
  ['walnut', 'wood', '#6b4a32'],
  ['mahogany|cherry', 'wood', '#7b3b2a'],
  ['ebony', 'wood', '#33281f'],
  ['teak', 'wood', '#9a6a3c'],
  ['wood|wooden|timber', 'wood'],
  ['wrought iron|iron', 'iron'],
  ['steel|metal|metallic|chrome|aluminium|aluminum', 'metal'],
  ['brass|gold|golden', 'brass'],
  ['marble', 'stone', '#e8e5df'],
  ['granite|slate', 'stone', '#6d6f73'],
  ['stone|concrete', 'stone'],
  ['glass', 'glass'],
  ['leather', 'leather'],
  ['velvet|linen|cotton|wool|fabric|cloth|upholstered', 'fabric'],
  ['plastic', 'plastic'],
  ['ceramic|porcelain', 'ceramic'],
  ['glowing|neon|luminous', 'glow'],
];
const COLORS: readonly [words: string, color: string][] = [
  ['white|ivory', '#f0ece2'],
  ['cream|beige', '#dccfb4'],
  ['black', '#2b2a2c'],
  ['gr[ae]y', '#8b8f94'],
  ['dark blue|navy', '#2f3f63'],
  ['light blue|sky blue', '#9cc3dd'],
  ['blue', '#4a74ad'],
  ['dark green', '#2f5140'],
  ['green|sage', '#6c8f67'],
  ['teal|turquoise', '#3c8c8a'],
  ['dark red|burgundy|wine', '#6e2533'],
  ['red', '#b0403a'],
  ['orange', '#d07f3c'],
  ['yellow|mustard', '#d9b145'],
  ['pink|rose', '#dc9aae'],
  ['purple|violet', '#7a5a9c'],
  ['lavender|lilac', '#b3a2d1'],
  ['brown', '#7d5838'],
];
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const PLENTY: readonly [words: string, axis: 'w' | 'h' | 'd' | 'all', times: number][] = [
  ['low', 'h', 0.72],
  ['tall|high', 'h', 1.3],
  ['wide|long|broad', 'w', 1.3],
  ['narrow|slim|short', 'w', 0.7],
  ['deep', 'd', 1.25],
  ['shallow', 'd', 0.75],
  ['small|tiny|little|compact', 'all', 0.75],
  ['big|large|huge|giant', 'all', 1.3],
];
const has = (text: string, words: string): RegExpMatchArray | null => text.match(new RegExp(`\\b(?:${words})\\b`));
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The starting point words are about: the longest name in them, and the last of those, as in “table for a lamp”. */
function starterIn(text: string, starters: readonly FurnitureStarterDef[]): FurnitureStarterDef | null {
  let best: { starter: FurnitureStarterDef; long: number; at: number } | null = null;
  for (const starter of starters)
    for (const word of [starter.label, ...starter.words]) {
      const m = text.match(new RegExp(`\\b${escaped(word.toLowerCase())}(?:s|es)?\\b`));
      // What comes after “for”, “with” or “under” is not what is being made.
      const before = m && /\b(?:for|with|under|beside|near|by|like)\b/.test(text.slice(0, m.index));
      const long = m ? word.length - (before ? 100 : 0) : 0;
      if (m && (!best || long > best.long)) best = { starter, long, at: m.index! };
    }
  return best?.starter ?? null;
}

const UNITS: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, metre: 1, metres: 1, meter: 1, meters: 1, in: 0.0254, inch: 0.0254, inches: 0.0254, ft: 0.3048, feet: 0.3048, foot: 0.3048 }; // prettier-ignore
const UNIT = '(mm|cm|metres|meters|metre|meter|m|inches|inch|in|feet|foot|ft)';
function sizesIn(text: string): Partial<Record<'w' | 'h' | 'd', number>> {
  const out: Partial<Record<'w' | 'h' | 'd', number>> = {};
  const num = '(\\d+(?:[.,]\\d+)?)';
  const value = (n: string, unit: string) => Number(n.replace(',', '.')) * UNITS[unit]!;
  const by = text.match(new RegExp(`${num}\\s*${UNIT}?\\s*(?:x|×|by)\\s*${num}(?:\\s*${UNIT}?\\s*(?:x|×|by)\\s*${num})?\\s*${UNIT}\\b`));
  if (by) {
    const unit = by[6]!;
    out.w = value(by[1]!, by[2] ?? unit);
    out.d = value(by[3]!, by[4] ?? unit);
    if (by[5]) out.h = value(by[5], unit);
  }
  const rest = by ? text.replace(by[0], ' ') : text;
  for (const m of rest.matchAll(new RegExp(`${num}\\s*${UNIT}\\b(?:[\\s-]*(wide|long|across|high|tall|deep|width|height|depth|length))?`, 'g'))) {
    const before = rest.slice(Math.max(0, m.index - 12), m.index).match(/(width|height|depth|length)\s*(?:of|:)?\s*$/)?.[1];
    const said = m[3] ?? before ?? '';
    const axis = /high|tall|height/.test(said) ? 'h' : /deep|depth/.test(said) ? 'd' : 'w';
    out[axis] ??= value(m[1]!, m[2]!);
  }
  return out;
}

/** Without a model. Null when the words name no kind of furniture there is. */
export function draftFromWords(words: string, book: FurnitureBook): FurnitureDraft | null {
  const text = words.toLowerCase().replace(/[“”"']/g, ' ');
  const starter = starterIn(text, book.starters());
  if (!starter) return null;
  const notes = [`Started from: ${starter.label}.`];
  let design = copyOf(starter.design);
  // Called what it was called, without its measures: those change.
  const clean = words
    .replace(new RegExp(`,?\\s*\\d+(?:[.,]\\d+)?\\s*${UNIT}?\\b(?:\\s*(?:x|×|by|and|wide|long|across|high|tall|deep)\\b)*`, 'gi'), '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[,.].*$/, '');
  design.name = clean.length > 2 && clean.length <= 40 ? clean.charAt(0).toUpperCase() + clean.slice(1) : starter.label;

  // How many drawers, doors, shelves, cushions.
  design.parts = design.parts.map((p) => {
    const def = book.part(p.kind);
    const option = def?.options?.find((o) => o.id === 'n');
    if (!def || option?.type !== 'number') return p;
    const noun =
      ({ doors: 'doors?', cushion: '(?:seater|seats?|cushions?)', backrest: '(?:seater|seats?|cushions?)' } as Record<string, string>)[p.kind] ??
      `${escaped(def.label.toLowerCase().replace(/s$/, ''))}s?`;
    const m = text.match(new RegExp(`\\b(\\d+|${Object.keys(NUMBERS).join('|')})[\\s-]+(?:\\w+\\s+)?${noun}\\b`));
    const n = m && (NUMBERS[m[1]!] ?? Number(m[1]));
    return n ? { ...p, opts: { ...p.opts, n: Number(optionOf(def, { opts: { n } }, 'n')) } } : p;
  });
  if (has(text, 'round|circular')) {
    const round = new Set(design.parts.filter((p) => book.part(p.kind)?.options?.some((o) => o.id === 'round')).map((p) => p.id));
    design.parts = design.parts.map((p) => (round.has(p.id) && p.kind !== 'legs' ? { ...p, opts: { ...p.opts, round: true } } : p));
  }

  // Cloth and leather go on what is soft, everything else on what holds it up.
  const entries = Object.entries(design.slots);
  const soft = entries.filter(([, s]) => s.material === 'fabric').map(([id]) => id);
  const cover = soft.at(-1);
  const hard = entries.find(([id]) => !soft.includes(id))?.[0];
  let found = text;
  const coloured = new Set<string>();
  const nearColor = (at: number) => COLORS.find(([w]) => new RegExp(`\\b(?:${w})\\s+$`).test(found.slice(0, at)));
  for (const [w, id, color] of MATERIALS) {
    const m = has(found, w);
    const def = m && book.material(id);
    if (!m || !def) continue;
    const isSoft = id === 'fabric' || id === 'leather';
    const top = id === 'stone' || id === 'glass' ? design.parts.find((p) => p.kind === 'top') : undefined;
    let to = isSoft ? cover : hard;
    if (top && !isSoft) {
      to = `${id}-top`;
      design.slots = { ...design.slots, [to]: { label: 'Top', material: id, color: def.color } };
      design.parts = design.parts.map((p) => (p === top ? { ...p, slot: to! } : p));
    }
    if (!to || coloured.has(`m:${to}`)) continue;
    coloured.add(`m:${to}`);
    const own = nearColor(m.index!);
    design.slots = { ...design.slots, [to]: { ...design.slots[to]!, material: def.id, color: own?.[1] ?? color ?? def.color } };
    if (own) {
      coloured.add(to);
      found = found.replace(new RegExp(`\\b(?:${own[0]})\\s+${escaped(m[0])}`), ' ');
    } else found = found.replace(m[0], ' ');
    notes.push(`${design.slots[to]!.label}: ${m[0]}.`);
  }
  const color = COLORS.find(([w]) => has(found, w));
  const plain = cover && !coloured.has(cover) ? cover : hard && !coloured.has(hard) ? hard : undefined;
  if (color && plain) {
    const was = design.slots[plain]!;
    // Coloured wood is painted wood.
    const material =
      was.material === 'wood' && color[0] !== 'brown' && !coloured.has(`m:${plain}`) && book.material('painted') ? 'painted' : was.material;
    design.slots = { ...design.slots, [plain]: { ...was, material, color: color[1] } };
    notes.push(`${was.label}: ${has(found, color[0])![0]}.`);
  }

  const said = sizesIn(text);
  const now = designSize(design, book);
  const to: Partial<Record<'w' | 'h' | 'd', number>> = {};
  const bare = text
    .replace(new RegExp(`\\d+(?:[.,]\\d+)?\\s*${UNIT}\\b[\\s-]*(?:wide|long|across|high|tall|deep)?`, 'g'), ' ')
    .replace(starter.label.toLowerCase(), ' ');
  for (const [w, axis, k] of PLENTY)
    if (has(bare, w)) for (const a of axis === 'all' ? (['w', 'h', 'd'] as const) : [axis]) to[a] = (to[a] ?? now[a]) * k;
  // Nobody sits lower because the sofa is small.
  if (designUses(design, book).some((u) => u.kind === 'sit') && !has(bare, 'low|tall|high')) delete to.h;
  Object.assign(to, said);
  if (Object.keys(to).length) design = resizeDesign(design, to, book);
  const size = designSize(design, book);
  const cm = (m: number) => Math.round(m * 100);
  notes.push(`${cm(size.w)} × ${cm(size.d)} cm, ${cm(size.h)} cm high.`);
  return { design: readFurnitureDesign(design, book).design ?? design, notes };
}

export interface DraftServer {
  endpoint: string;
  model: string;
  apiKey: string;
  strict: boolean;
}

const MAX_PARTS = 24;
/** What a reply has to look like. Parts, materials and options are the ones there are. */
function replyShape(book: FurnitureBook) {
  const metre = (minimum: number, maximum: number) => ({ type: 'number' as const, minimum, maximum });
  const { minM, maxM } = FURNITURE_LIMITS;
  const properties = {
    kind: { type: 'string' as const, enum: book.parts().map((p) => p.id) },
    x: metre(-maxM, maxM),
    y: metre(0, maxM),
    z: metre(-maxM, maxM),
    w: metre(minM, maxM),
    h: metre(minM, maxM),
    d: metre(minM, maxM),
    turns: { type: 'integer' as const, minimum: 0, maximum: 3 },
    mirror: { type: 'boolean' as const },
    slot: { type: 'string' as const, maxLength: 24 },
    trim: { type: 'string' as const, maxLength: 24 },
    options: {
      type: 'array' as const,
      maxItems: 4,
      items: {
        type: 'object' as const,
        additionalProperties: false,
        required: ['name', 'value'],
        properties: {
          name: { type: 'string' as const, enum: [...new Set(book.parts().flatMap((p) => (p.options ?? []).map((o) => o.id)))] },
          value: { type: 'number' as const },
        },
      },
    },
  };
  return {
    type: 'object' as const,
    additionalProperties: false,
    required: ['name', 'slots', 'parts'],
    properties: {
      name: { type: 'string' as const, maxLength: 64 },
      slots: {
        type: 'array' as const,
        minItems: 1,
        maxItems: 6,
        items: {
          type: 'object' as const,
          additionalProperties: false,
          required: ['id', 'label', 'material', 'color'],
          properties: {
            id: { type: 'string' as const, maxLength: 24 },
            label: { type: 'string' as const, maxLength: 40 },
            material: { type: 'string' as const, enum: book.materials().map((m) => m.id) },
            color: { type: 'string' as const, maxLength: 7 },
          },
        },
      },
      parts: {
        type: 'array' as const,
        minItems: 1,
        maxItems: MAX_PARTS,
        items: { type: 'object' as const, additionalProperties: false, required: Object.keys(properties), properties },
      },
    },
  };
}

interface Reply {
  name: string;
  slots: { id: string; label: string; material: string; color: string }[];
  parts: (Record<'x' | 'y' | 'z' | 'w' | 'h' | 'd' | 'turns', number> & {
    kind: string;
    mirror: boolean;
    slot: string;
    trim: string;
    options: { name: string; value: number }[];
  })[];
}
const asReply = (design: FurnitureDesign, book: FurnitureBook): Reply => ({
  name: design.name,
  slots: Object.entries(design.slots).map(([id, s]) => ({ id, ...s })),
  parts: design.parts
    .filter((p) => p.kind !== PROP_PART)
    .map(({ id: _, opts, turns = 0, mirror = false, trim = '', ...p }) => ({
      ...p,
      turns,
      mirror,
      trim,
      options: (book.part(p.kind)?.options ?? []).flatMap((o) => (opts?.[o.id] === undefined ? [] : [{ name: o.id, value: Number(opts[o.id]) }])),
    })),
});

/** Put a reply into a design, through the same checks as a file from a stranger. Exported for tests. */
export function designFromReply(raw: unknown, book: FurnitureBook): FurnitureDraft {
  const reply = raw as Reply;
  const slotId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'main'; // prettier-ignore
  const { design, notes } = readFurnitureDesign(
    {
      format: FURNITURE_FORMAT,
      version: 1,
      name: reply.name,
      slots: Object.fromEntries(reply.slots.map(({ id, ...s }) => [slotId(id), s])),
      parts: reply.parts.map(({ options, slot, trim, ...p }) => {
        const def = book.part(p.kind);
        const opts = Object.fromEntries(
          options.flatMap(({ name, value }) => {
            const o = def?.options?.find((q) => q.id === name);
            return o ? [[name, o.type === 'flag' ? value > 0 : value]] : [];
          }),
        );
        return { ...p, slot: slotId(slot), ...(trim ? { trim: slotId(trim) } : {}), opts };
      }),
    },
    book,
  );
  if (!design) throw Error('The model gave nothing that can be built. Try other words.');
  return { design: copyOf(design), notes };
}

/** Ask a model. `from`: the piece to change, instead of a new one. */
export async function draftWithModel(
  server: DraftServer,
  words: string,
  book: FurnitureBook,
  from: FurnitureDesign | null,
  signal: AbortSignal,
): Promise<FurnitureDraft> {
  const provider = new OpenAIProvider({
    endpoint: server.endpoint,
    model: server.model,
    apiKey: server.apiKey,
    enabled: true,
    timeout: 120,
    structured: server.strict ? 'json_schema' : 'json_object',
  });
  const parts = book.parts().map((p) => {
    const options = (p.options ?? []).map((o) => (o.type === 'flag' ? `${o.id} (0 or 1: ${o.label})` : `${o.id} (${o.min} to ${o.max}: ${o.label})`));
    return `${p.id}: ${p.label}, usually ${p.size.w}×${p.size.h}×${p.size.d}${options.length ? `; options ${options.join(', ')}` : ''}`;
  });
  const example = book.starters().find((s) => s.id === 'chair') ?? book.starters()[0];
  const response = await provider.complete({
    signal,
    maxTokens: 4000,
    temperature: 0.3,
    messages: [
      {
        role: 'system',
        content: [
          'You design furniture as JSON out of ready-made parts.',
          'Lengths are metres. x is left to right and z is back to front, both measured to the middle of the part; the front faces +z. y is the height of the bottom of the part above the floor. w, h and d are the full width, height and depth.',
          'Parts must touch each other or the floor. What stands on legs starts at the top of the legs. mirror adds a second copy at -x. A seat is about 0.45 high, a table 0.75.',
          'Every slot is a material with a colour like #a9794f. slot is what a part is made of; trim is for its handles, shade or blanket, or empty.',
          `Parts:\n${parts.join('\n')}`,
          `Materials: ${book.materials().map((m) => `${m.id} (${m.label})`).join(', ')}.`, // prettier-ignore
          ...(example ? [`Example:\n${JSON.stringify(asReply(example.design, book))}`] : []),
          ...(from ? [`Change this piece as asked and give all of it back:\n${JSON.stringify(asReply(from, book))}`] : []),
        ].join('\n\n'),
      },
      { role: 'user', content: words.slice(0, 1200) },
    ],
    schemaName: 'furniture',
    schema: replyShape(book),
  });
  if (!response.ok) throw Error(response.error.message);
  if (response.repaired) throw Error('The model’s answer was cut short. Try a simpler piece.');
  return designFromReply(response.json, book);
}

// What people have on, layer by layer, for clothes a modern wardrobe has no word for: tunics, gowns, habits, padded
// coats, mail. One description that every view draws from, so someone in a mail shirt wears it in all of them.
//
// Two sources. A `wardrobes` entry says what people of a setting wear; a world picks one by its kit or by the
// `wardrobe` world flag. A `worn-looks` entry says how an item somebody has on looks, such as armour.
import type { Character, Game, Id } from '@lifesim/engine';

export type GarbCloth = 'linen' | 'wool' | 'leather' | 'quilted' | 'mail';

/**
 * Where on someone a point is, whatever their size. `arm` runs from 0 at the shoulder to 1 at the wrist and is 0 for the
 * trunk. `down` is 0 at the base of the neck, 1 at the hip joints, 2 at the knees and 3 at the ankles. `round` is 0 in
 * the middle of the front and 1 in the middle of the back.
 */
export interface GarbPoint {
  arm: number;
  down: number;
  round: number;
}

export interface GarbLayer {
  id: Id;
  cloth: GarbCloth;
  color: string;
  /** The border at the hem, the cuffs and the neck. */
  trim?: string;
  /** How far down the arm it reaches: 0 none, 0.5 the elbow, 1 the wrist. */
  sleeve: number;
  /** How far down the body it reaches, on the same scale as `GarbPoint.down`. */
  hem: number;
}
export interface GarbHead {
  id: Id;
  /** A `bubble` is a globe of glass in this colour, on a ring in the `trim`. */
  kind: 'iron-cap' | 'coif' | 'hood' | 'straw-hat' | 'bubble';
  color: string;
  trim?: string;
}
export interface Garb {
  /** The one next to the body first. */
  layers: GarbLayer[];
  belt?: string;
  /** With a bib it starts at the chest, otherwise at the waist. */
  apron?: { color: string; bib?: boolean };
  legs: { color: string; /** Tall boots over them. */ boots?: string; /** Bands wound up to the knee. */ wraps?: string };
  /** Hangs from the shoulders down the back. */
  cloak?: { color: string; trim?: string; hem: number };
  head?: GarbHead;
  /** A box on the back. */
  pack?: { color: string; trim: string };
  gloves?: string;
}

/** How a colour is come by: named here, or somebody's own out of the wardrobe's dyes. */
type Dye = 'own' | 'second' | (string & {});
export interface OutfitDef {
  id: Id;
  label: string;
  /** Whose it usually is, when nobody said. Leave it out for clothes that go with a trade. */
  suits?: readonly ('she' | 'he' | 'they')[];
  layers: readonly (Omit<GarbLayer, 'color' | 'trim'> & { color: Dye; trim?: Dye })[];
  belt?: Dye;
  apron?: { color: Dye; bib?: boolean };
  legs?: { boots?: string; wraps?: string };
  cloak?: { color: Dye; trim?: Dye; hem: number };
  head?: Omit<GarbHead, 'color' | 'trim'> & { color: Dye; trim?: Dye };
  shoes?: { style: string; color: string };
}
export interface WardrobeDef {
  id: Id;
  /** World kits (see `worldKit`) this is the usual wardrobe for. */
  kits?: readonly Id[];
  dyes: readonly string[];
  hose: readonly string[];
  outfits: readonly OutfitDef[];
  /** What stands in for a top or bottom somebody chose that this world doesn't have. */
  insteadOf?: Readonly<Record<string, Id>>;
}
/** How something looks on whoever has it on. Its id is the item's. */
export interface WornLookDef {
  id: Id;
  layer?: Omit<GarbLayer, 'id'>;
  head?: Omit<GarbHead, 'id'>;
}

/** What somebody has on from head to foot where there is no air, in place of what they wear indoors. Its id is the item's. */
export interface SuitLookDef {
  id: Id;
  suit: Garb;
}

const LINEN = '#e4d9c0';
const HIDE = '#6b4a30';

export const MEDIEVAL_WARDROBE: WardrobeDef = {
  id: 'medieval',
  kits: ['medieval', 'fey'],
  dyes: ['#8a3f35', '#3f5a78', '#5f7345', '#b08a3e', '#7a5a3c', '#6d4a63', '#4f7470', '#a2623a', '#77705f'],
  hose: ['#5d4d3f', '#7b6f5c', '#3f4750', '#6a5b3c', '#54443f'],
  outfits: [
    {
      id: 'tunic',
      label: 'Tunic and hose',
      suits: ['he', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: LINEN, sleeve: 1, hem: 1.1 },
        { id: 'tunic', cloth: 'wool', color: 'own', trim: 'second', sleeve: 0.8, hem: 1.62 },
      ],
      belt: HIDE,
      legs: { boots: '#5a3d28' },
    },
    {
      id: 'work-tunic',
      label: 'Work tunic',
      suits: ['he', 'they', 'she'],
      layers: [{ id: 'tunic', cloth: 'linen', color: 'own', sleeve: 1, hem: 1.5 }],
      belt: HIDE,
      legs: { wraps: '#a08f70' },
    },
    {
      id: 'gown',
      label: 'Gown',
      suits: ['she', 'they'],
      layers: [
        { id: 'shift', cloth: 'linen', color: LINEN, sleeve: 1, hem: 2.9 },
        { id: 'gown', cloth: 'wool', color: 'own', trim: 'second', sleeve: 0.72, hem: 2.8 },
      ],
      belt: HIDE,
    },
    {
      id: 'apron-gown',
      label: 'Gown and apron',
      suits: ['she'],
      layers: [
        { id: 'shift', cloth: 'linen', color: LINEN, sleeve: 1, hem: 2.75 },
        { id: 'gown', cloth: 'wool', color: 'own', sleeve: 0.55, hem: 2.65 },
      ],
      apron: { color: LINEN },
      belt: LINEN,
      head: { id: 'kerchief', kind: 'coif', color: LINEN },
    },
    {
      id: 'surcoat',
      label: 'Long coat',
      layers: [
        { id: 'shirt', cloth: 'linen', color: LINEN, sleeve: 1, hem: 1.1 },
        { id: 'coat', cloth: 'wool', color: 'own', trim: '#c9a35a', sleeve: 0.9, hem: 2.25 },
      ],
      belt: '#3a2a20',
      legs: { boots: '#3f2c20' },
    },
    {
      id: 'hooded-tunic',
      label: 'Hooded tunic',
      layers: [
        { id: 'tunic', cloth: 'wool', color: 'own', sleeve: 1, hem: 1.55 },
        { id: 'mantle', cloth: 'wool', color: 'second', sleeve: 0.28, hem: 0.34 },
      ],
      belt: HIDE,
      legs: { boots: '#5a3d28' },
      head: { id: 'hood', kind: 'hood', color: 'second' },
    },
    {
      id: 'smith',
      label: 'Smith’s leathers',
      layers: [{ id: 'shirt', cloth: 'linen', color: '#b9a888', sleeve: 1, hem: 1.45 }],
      belt: '#3a2a20',
      apron: { color: '#5c3c26', bib: true },
      legs: { boots: '#3f2c20' },
    },
    {
      id: 'baker',
      label: 'Baker’s whites',
      layers: [{ id: 'tunic', cloth: 'linen', color: '#cbb78e', sleeve: 1, hem: 1.5 }],
      belt: LINEN,
      apron: { color: '#efe8d8', bib: true },
      legs: { wraps: '#a08f70' },
      head: { id: 'coif', kind: 'coif', color: '#efe8d8' },
    },
    {
      id: 'farmhand',
      label: 'Field clothes',
      layers: [{ id: 'tunic', cloth: 'linen', color: 'own', sleeve: 1, hem: 1.5 }],
      belt: HIDE,
      legs: { wraps: '#a08f70' },
      head: { id: 'straw-hat', kind: 'straw-hat', color: '#d2b46a', trim: '#7a5a3c' },
    },
    {
      id: 'shepherd',
      label: 'Gown and cloak',
      layers: [
        { id: 'shift', cloth: 'linen', color: LINEN, sleeve: 1, hem: 2.6 },
        { id: 'gown', cloth: 'wool', color: 'own', sleeve: 0.8, hem: 2.45 },
      ],
      belt: HIDE,
      cloak: { color: 'second', hem: 2.3 },
    },
    {
      id: 'habit',
      label: 'Habit',
      layers: [
        { id: 'habit', cloth: 'wool', color: '#7d7a74', sleeve: 1, hem: 2.85 },
        { id: 'cowl', cloth: 'wool', color: '#6b6862', sleeve: 0.25, hem: 0.36 },
      ],
      belt: '#cfc09a',
    },
    {
      id: 'guard',
      label: 'Guard’s coat',
      layers: [
        { id: 'coat', cloth: 'quilted', color: '#7c3b34', trim: '#c9a35a', sleeve: 1, hem: 1.7 },
        { id: 'mantle', cloth: 'leather', color: '#4a3526', sleeve: 0.2, hem: 0.24 },
      ],
      belt: '#33251c',
      legs: { boots: '#33251c' },
    },
    {
      id: 'wayfarer',
      label: 'Travelling clothes',
      layers: [
        { id: 'tunic', cloth: 'linen', color: '#a3987d', sleeve: 1, hem: 1.55 },
        { id: 'jerkin', cloth: 'leather', color: '#5c4230', sleeve: 0.12, hem: 1.4 },
      ],
      belt: '#33251c',
      legs: { boots: '#3f2c20' },
      cloak: { color: 'own', hem: 2.2 },
    },
  ],
  insteadOf: {
    dress: 'gown',
    skirt: 'gown',
    hoodie: 'hooded-tunic',
    jacket: 'wayfarer',
    parka: 'wayfarer',
    blazer: 'surcoat',
    'button-up': 'surcoat',
    tank: 'work-tunic',
    tee: 'work-tunic',
    sweater: 'tunic',
  },
};

const seedOf = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
};

export function wardrobeOf(game: Game): WardrobeDef | undefined {
  const { wardrobe, worldKit } = game.world.flags as { wardrobe?: Id; worldKit?: Id };
  const all = game.content.customRegistry<WardrobeDef>('wardrobes')?.all() ?? [];
  return (wardrobe ? all.find((w) => w.id === wardrobe) : undefined) ?? (worldKit ? all.find((w) => w.kits?.includes(worldKit)) : undefined);
}

/** Which of a wardrobe's outfits is somebody's: the one they were given, the nearest to what they picked, or one that suits them. */
export function outfitOf(wardrobe: WardrobeDef, c: Pick<Character, 'id' | 'pronouns' | 'flags'>): OutfitDef | undefined {
  const byId = (id: unknown) => wardrobe.outfits.find((o) => o.id === id);
  const given = byId(c.flags.outfit);
  if (given) return given;
  const look = c.flags.visualLook as { topStyle?: string; bottomStyle?: string } | undefined;
  const picked =
    byId(look?.topStyle) ?? byId(wardrobe.insteadOf?.[look?.bottomStyle === 'skirt' && look.topStyle !== 'dress' ? 'skirt' : (look?.topStyle ?? '')]);
  if (picked) return picked;
  const they = String(c.pronouns).startsWith('she') ? 'she' : String(c.pronouns).startsWith('he') ? 'he' : 'they';
  const fits = wardrobe.outfits.filter((o) => o.suits?.includes(they));
  return fits.length ? fits[seedOf(`${c.id}|outfit`) % fits.length] : wardrobe.outfits[0];
}

/** An outfit in somebody's own colours. */
export function dressIn(wardrobe: WardrobeDef, outfit: OutfitDef, id: Id, own?: string): Garb {
  const seed = seedOf(`${id}|dye`);
  const first = own ?? wardrobe.dyes[seed % wardrobe.dyes.length]!;
  const others = wardrobe.dyes.filter((d) => d !== first);
  const second = others[(seed >>> 8) % others.length] ?? first;
  const dye = (d: Dye) => (d === 'own' ? first : d === 'second' ? second : d);
  const trimmed = <T extends { color: Dye; trim?: Dye }>(o: T) => ({ ...o, color: dye(o.color), ...(o.trim ? { trim: dye(o.trim) } : {}) });
  const cloak = outfit.cloak && trimmed(outfit.cloak);
  return {
    // A cloak is fastened over the shoulders.
    layers: [...outfit.layers.map(trimmed), ...(cloak ? [{ id: 'cape', cloth: 'wool' as const, color: cloak.color, sleeve: 0.2, hem: 0.29 }] : [])],
    ...(outfit.belt ? { belt: dye(outfit.belt) } : {}),
    ...(outfit.apron ? { apron: { ...outfit.apron, color: dye(outfit.apron.color) } } : {}),
    legs: { color: wardrobe.hose[(seed >>> 16) % wardrobe.hose.length]!, ...outfit.legs },
    ...(cloak ? { cloak } : {}),
    ...(outfit.head ? { head: trimmed(outfit.head) } : {}),
  };
}

/** Modern clothes as the layer under whatever goes over them. */
export function plainLayer(top: string, style = 'tee'): GarbLayer {
  const sleeve = /tank|sleeveless/.test(style) ? 0.08 : style === 'tee' || style === 'dress' ? 0.42 : 1;
  return { id: 'clothes', cloth: 'linen', color: top, sleeve, hem: style === 'dress' ? 1.9 : 1.05 };
}

/** The clothes with what is worn over them. What goes on the head replaces what was there. */
export function wearOver(garb: Garb, looks: readonly WornLookDef[]): Garb {
  const layers = [...garb.layers];
  for (const l of looks) if (l.layer) layers.push({ id: l.id, ...l.layer });
  const hat = looks.filter((l) => l.head).at(-1);
  const heavy = looks.some((l) => l.layer);
  return {
    ...garb,
    layers,
    ...(hat?.head ? { head: { id: hat.id, ...hat.head } } : {}),
    ...(heavy ? { belt: garb.belt ?? '#33251c', apron: undefined } : {}),
  };
}

/** The outermost layer at a point, or null where there is none. */
export function layerAt(garb: Garb, { arm, down }: GarbPoint): GarbLayer | null {
  for (let i = garb.layers.length - 1; i >= 0; i--) {
    const l = garb.layers[i]!;
    if (arm > 0.001 ? arm <= l.sleeve : down <= l.hem) return l;
  }
  return null;
}

/** Where a belt sits, on the `down` scale. */
export const BELT = { from: 0.7, to: 0.79 } as const;
/** The layer that makes up most of what is seen: the outermost that covers the body, not a cape. */
export const mainLayer = (garb: Garb): GarbLayer => garb.layers.filter((l) => l.hem > 0.9).at(-1) ?? garb.layers.at(-1)!;

/** How far down the longest layer comes. */
export const hemOf = (garb: Garb): number => garb.layers.reduce((n, l) => Math.max(n, l.hem), 0);
/** Long enough that nothing shows of the legs but the feet. */
export const isGown = (garb: Garb): boolean => hemOf(garb) >= 2.4;

/** Everything about a garb that changes how it is built or painted. */
export const garbKey = (garb: Garb | undefined): string => (garb ? JSON.stringify(garb) : '');

export const PRIMITIVE_WARDROBE: WardrobeDef = {
  id: 'primitive',
  kits: ['primitive'],
  dyes: ['#8c5a3c', '#73533a', '#a67b5b', '#5e4633', '#9e6b43', '#6b5c43'],
  hose: ['#5c4330', '#4a3728', '#6b5139'],
  outfits: [
    {
      id: 'hide-tunic',
      label: 'Woven hide tunic',
      suits: ['he', 'they'],
      layers: [{ id: 'hide', cloth: 'leather', color: 'own', trim: '#c9ad85', sleeve: 0.35, hem: 1.48 }],
      belt: '#4a3220',
      legs: { wraps: '#a68b67' },
      shoes: { style: 'sandals', color: '#5c3c26' },
    },
    {
      id: 'woven-wrap',
      label: 'Woven fiber wrap',
      suits: ['she', 'they'],
      layers: [
        { id: 'under', cloth: 'linen', color: '#cbb796', sleeve: 0.22, hem: 1.85 },
        { id: 'pelt', cloth: 'leather', color: 'own', sleeve: 0.15, hem: 1.25 },
      ],
      belt: '#4a3220',
      legs: { wraps: '#a68b67' },
      shoes: { style: 'sandals', color: '#5c3c26' },
    },
    {
      id: 'gatherer',
      label: 'Gatherer’s tunic',
      suits: ['she', 'he', 'they'],
      layers: [{ id: 'tunic', cloth: 'linen', color: 'own', trim: '#73533a', sleeve: 0.45, hem: 1.6 }],
      belt: '#5e4633',
      cloak: { color: 'second', hem: 1.9 },
      legs: { wraps: '#9e8460' },
      shoes: { style: 'sandals', color: '#5a3d28' },
    },
  ],
  insteadOf: {
    tee: 'hide-tunic',
    tank: 'hide-tunic',
    hoodie: 'gatherer',
    sweater: 'hide-tunic',
    jacket: 'gatherer',
    dress: 'woven-wrap',
    skirt: 'woven-wrap',
    'button-up': 'hide-tunic',
    blazer: 'gatherer',
  },
};

export const INDUSTRIAL_WARDROBE: WardrobeDef = {
  id: 'industrial',
  kits: ['industrial'],
  dyes: ['#3d4047', '#4e3f35', '#344757', '#5a4338', '#465245', '#6b4d3e'],
  hose: ['#2f3338', '#433932', '#3c4047', '#524942'],
  outfits: [
    {
      id: 'waistcoat-coat',
      label: 'Waistcoat & wool coat',
      suits: ['he', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: '#e8e0d0', sleeve: 1, hem: 1.15 },
        { id: 'waistcoat', cloth: 'wool', color: 'second', sleeve: 0.1, hem: 1.1 },
        { id: 'coat', cloth: 'wool', color: 'own', sleeve: 0.95, hem: 1.82 },
      ],
      belt: '#33251c',
      legs: { boots: '#2f241d' },
      shoes: { style: 'boots', color: '#2f241d' },
    },
    {
      id: 'wool-skirt',
      label: 'Blouse & wool skirt',
      suits: ['she', 'they'],
      layers: [
        { id: 'blouse', cloth: 'linen', color: '#e6dfd1', sleeve: 0.92, hem: 1.05 },
        { id: 'skirt', cloth: 'wool', color: 'own', trim: 'second', sleeve: 0.18, hem: 2.68 },
      ],
      belt: '#3a2a20',
      legs: { boots: '#33261f' },
      shoes: { style: 'boots', color: '#33261f' },
    },
    {
      id: 'mill-worker',
      label: 'Foundry work coat',
      suits: ['he', 'she', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: '#c8bfb0', sleeve: 1, hem: 1.2 },
        { id: 'jacket', cloth: 'wool', color: 'own', sleeve: 0.9, hem: 1.55 },
      ],
      apron: { color: '#5c4330', bib: true },
      belt: '#2f241d',
      legs: { boots: '#29201b' },
      shoes: { style: 'boots', color: '#29201b' },
    },
  ],
  insteadOf: {
    tee: 'mill-worker',
    tank: 'mill-worker',
    hoodie: 'waistcoat-coat',
    sweater: 'waistcoat-coat',
    jacket: 'waistcoat-coat',
    dress: 'wool-skirt',
    skirt: 'wool-skirt',
    'button-up': 'waistcoat-coat',
    blazer: 'waistcoat-coat',
  },
};

export const STEAMPUNK_WARDROBE: WardrobeDef = {
  id: 'steampunk',
  kits: ['steampunk'],
  dyes: ['#6b3e26', '#4a3f35', '#2e4a52', '#5c2c2c', '#3d4f3d', '#4d3a59'],
  hose: ['#2f2620', '#3f3834', '#4a3f38'],
  outfits: [
    {
      id: 'brass-coat',
      label: 'Brass-trimmed coat',
      suits: ['he', 'she', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: '#efe5d0', sleeve: 1, hem: 1.15 },
        { id: 'coat', cloth: 'leather', color: 'own', trim: '#d97706', sleeve: 0.95, hem: 1.95 },
      ],
      belt: '#3f2a1d',
      legs: { boots: '#3a2519' },
      shoes: { style: 'boots', color: '#3a2519' },
    },
    {
      id: 'artificer-dress',
      label: 'Engineer corset dress',
      suits: ['she', 'they'],
      layers: [
        { id: 'blouse', cloth: 'linen', color: '#e9dfc9', sleeve: 0.85, hem: 1.15 },
        { id: 'dress', cloth: 'wool', color: 'own', trim: '#d97706', sleeve: 0.25, hem: 2.55 },
      ],
      belt: '#4a3220',
      legs: { boots: '#33221a' },
      shoes: { style: 'boots', color: '#33221a' },
    },
  ],
  insteadOf: {
    tee: 'brass-coat',
    hoodie: 'brass-coat',
    sweater: 'brass-coat',
    jacket: 'brass-coat',
    dress: 'artificer-dress',
    skirt: 'artificer-dress',
    'button-up': 'brass-coat',
    blazer: 'brass-coat',
  },
};

export const ARCANE_WARDROBE: WardrobeDef = {
  id: 'arcane',
  kits: ['arcane'],
  dyes: ['#312e81', '#4c1d95', '#1e3a5f', '#14532d', '#7f1d1d', '#581c87'],
  hose: ['#2a2640', '#3d3752', '#26293d'],
  outfits: [
    {
      id: 'scholar-robe',
      label: 'Gilded scholar robe',
      suits: ['she', 'he', 'they'],
      layers: [
        { id: 'shift', cloth: 'linen', color: '#ece7f5', sleeve: 1, hem: 2.8 },
        { id: 'robe', cloth: 'wool', color: 'own', trim: '#eab308', sleeve: 0.92, hem: 2.75 },
      ],
      belt: '#ca8a04',
      shoes: { style: 'boots', color: '#332c45' },
    },
    {
      id: 'arcane-doublet',
      label: 'Arcane doublet & mantle',
      suits: ['he', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: '#ece7f5', sleeve: 1, hem: 1.15 },
        { id: 'doublet', cloth: 'wool', color: 'own', trim: '#38bdf8', sleeve: 0.88, hem: 1.68 },
      ],
      belt: '#ca8a04',
      cloak: { color: 'second', trim: '#eab308', hem: 2.2 },
      legs: { boots: '#2e2740' },
      shoes: { style: 'boots', color: '#2e2740' },
    },
  ],
  insteadOf: {
    tee: 'arcane-doublet',
    tank: 'arcane-doublet',
    hoodie: 'scholar-robe',
    sweater: 'arcane-doublet',
    jacket: 'arcane-doublet',
    dress: 'scholar-robe',
    skirt: 'scholar-robe',
    'button-up': 'arcane-doublet',
    blazer: 'arcane-doublet',
  },
};

export const SOLARPUNK_WARDROBE: WardrobeDef = {
  id: 'solarpunk',
  kits: ['solarpunk'],
  dyes: ['#059669', '#0d9488', '#65a30d', '#d97706', '#0284c7', '#4d7c0f'],
  hose: ['#e2e0d5', '#c8c4b4', '#475569'],
  outfits: [
    {
      id: 'linen-tunic',
      label: 'Botanical linen tunic',
      suits: ['he', 'she', 'they'],
      layers: [
        { id: 'tunic', cloth: 'linen', color: '#f0fdf4', trim: 'own', sleeve: 0.65, hem: 1.48 },
        { id: 'vest', cloth: 'linen', color: 'own', sleeve: 0.12, hem: 1.12 },
      ],
      belt: '#92623a',
      shoes: { style: 'sandals', color: '#7a5230' },
    },
    {
      id: 'solar-wrap',
      label: 'Woven canopy wrap',
      suits: ['she', 'they'],
      layers: [
        { id: 'shift', cloth: 'linen', color: '#f5f5f0', sleeve: 0.45, hem: 2.45 },
        { id: 'sash', cloth: 'linen', color: 'own', trim: '#eab308', sleeve: 0.1, hem: 1.2 },
      ],
      belt: '#92623a',
      shoes: { style: 'sandals', color: '#7a5230' },
    },
  ],
  insteadOf: {
    tee: 'linen-tunic',
    hoodie: 'linen-tunic',
    sweater: 'linen-tunic',
    dress: 'solar-wrap',
    skirt: 'solar-wrap',
  },
};

export const SCIFI_WARDROBE: WardrobeDef = {
  id: 'scifi',
  kits: ['station', 'sci-fi', 'lunar', 'martian', 'otherworld'],
  dyes: ['#0284c7', '#475569', '#d97706', '#0f766e', '#64748b', '#4f46e5'],
  hose: ['#1e293b', '#334155', '#27272a'],
  outfits: [
    {
      id: 'crew-jumpsuit',
      label: 'Deck crew jumpsuit',
      suits: ['he', 'she', 'they'],
      layers: [{ id: 'suit', cloth: 'quilted', color: 'own', trim: '#e2e8f0', sleeve: 1, hem: 1.62 }],
      belt: '#0f172a',
      legs: { boots: '#1e293b' },
      shoes: { style: 'boots', color: '#1e293b' },
    },
    {
      id: 'officer-tunic',
      label: 'Collar utility tunic',
      suits: ['she', 'he', 'they'],
      layers: [
        { id: 'base', cloth: 'quilted', color: '#e2e8f0', sleeve: 1, hem: 1.25 },
        { id: 'tunic', cloth: 'quilted', color: 'own', trim: '#38bdf8', sleeve: 0.85, hem: 1.55 },
      ],
      belt: '#0f172a',
      legs: { boots: '#0f172a' },
      shoes: { style: 'boots', color: '#0f172a' },
    },
  ],
  insteadOf: {
    tee: 'crew-jumpsuit',
    hoodie: 'crew-jumpsuit',
    sweater: 'officer-tunic',
    jacket: 'officer-tunic',
    dress: 'officer-tunic',
    blazer: 'officer-tunic',
  },
};

export const RUINED_WARDROBE: WardrobeDef = {
  id: 'ruined',
  kits: ['ruined'],
  dyes: ['#5e5548', '#4a5248', '#63493f', '#4f4d4b', '#6b5c43'],
  hose: ['#3c3833', '#4a453e', '#353733'],
  outfits: [
    {
      id: 'patched-coat',
      label: 'Patched trail coat',
      suits: ['he', 'she', 'they'],
      layers: [
        { id: 'shirt', cloth: 'linen', color: '#b5aa98', sleeve: 1, hem: 1.25 },
        { id: 'coat', cloth: 'leather', color: 'own', trim: '#3f3a34', sleeve: 0.9, hem: 1.85 },
      ],
      belt: '#2f2822',
      cloak: { color: 'second', hem: 2.1 },
      legs: { boots: '#332820' },
      shoes: { style: 'boots', color: '#332820' },
    },
    {
      id: 'scavenger-jerkin',
      label: 'Weathered jerkin',
      suits: ['he', 'she', 'they'],
      layers: [
        { id: 'tunic', cloth: 'wool', color: '#9c9282', sleeve: 0.95, hem: 1.5 },
        { id: 'jerkin', cloth: 'leather', color: 'own', sleeve: 0.14, hem: 1.38 },
      ],
      belt: '#332820',
      legs: { wraps: '#7a7060', boots: '#2f241c' },
      shoes: { style: 'boots', color: '#2f241c' },
    },
  ],
  insteadOf: {
    tee: 'scavenger-jerkin',
    hoodie: 'patched-coat',
    jacket: 'patched-coat',
    sweater: 'scavenger-jerkin',
    dress: 'patched-coat',
  },
};

export const BUILTIN_WARDROBES: readonly WardrobeDef[] = [
  MEDIEVAL_WARDROBE,
  PRIMITIVE_WARDROBE,
  INDUSTRIAL_WARDROBE,
  STEAMPUNK_WARDROBE,
  ARCANE_WARDROBE,
  SOLARPUNK_WARDROBE,
  SCIFI_WARDROBE,
  RUINED_WARDROBE,
];

/** Default starter visual look tokens matched to the selected setting or world kit. */
export function eraStarterVisualLook(kitOrSetting: string | undefined, pronouns = 'they', seed = 0): Record<string, string> {
  const key = (kitOrSetting ?? 'city').toLowerCase();
  const pick = (arr: readonly string[]) => arr[Math.abs(seed) % arr.length]!;
  const isFem = pronouns.startsWith('she');
  if (key === 'stone-hearth' || key === 'primitive') {
    return {
      topStyle: isFem ? 'dress' : 'sweater',
      bottomStyle: isFem ? 'skirt' : 'joggers',
      shoeStyle: 'sandals',
      outfitColor: pick(['clay', 'ochre', 'brown']),
    };
  }
  if (key === 'aldermere' || key === 'glimmerfell' || key === 'medieval' || key === 'fey') {
    return {
      topStyle: isFem ? 'dress' : 'sweater',
      bottomStyle: isFem ? 'skirt' : 'joggers',
      shoeStyle: 'boots',
      outfitColor: pick(['forest', 'burgundy', 'navy']),
    };
  }
  if (key === 'ironbridge' || key === 'new-foundry' || key === 'industrial' || key === 'brassworks' || key === 'steampunk') {
    return {
      topStyle: isFem ? 'button-up' : 'blazer',
      bottomStyle: isFem ? 'skirt' : 'joggers',
      shoeStyle: 'boots',
      outfitColor: pick(['charcoal', 'brown', 'navy']),
    };
  }
  if (key === 'highspire' || key === 'arcane') {
    return {
      topStyle: isFem ? 'dress' : 'button-up',
      bottomStyle: isFem ? 'skirt' : 'joggers',
      shoeStyle: 'boots',
      outfitColor: pick(['plum', 'navy', 'teal']),
    };
  }
  if (key === 'sunreach' || key === 'solarpunk') {
    return {
      topStyle: isFem ? 'dress' : 'button-up',
      bottomStyle: isFem ? 'skirt' : 'shorts',
      shoeStyle: 'sandals',
      outfitColor: pick(['sage', 'teal', 'cream']),
    };
  }
  if (key === 'farlight' || key === 'station' || key === 'sci-fi' || key === 'lunar' || key === 'martian' || key === 'otherworld') {
    return {
      topStyle: 'jacket',
      bottomStyle: 'joggers',
      shoeStyle: 'boots',
      outfitColor: pick(['slate', 'navy', 'teal']),
    };
  }
  if (key === 'wrenfield' || key === 'ruined') {
    return {
      topStyle: 'jacket',
      bottomStyle: 'joggers',
      shoeStyle: 'boots',
      outfitColor: pick(['olive', 'brown', 'charcoal']),
    };
  }
  return {};
}

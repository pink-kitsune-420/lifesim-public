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
  kind: 'iron-cap' | 'coif' | 'hood' | 'straw-hat';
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

const LINEN = '#e4d9c0';
const HIDE = '#6b4a30';

export const MEDIEVAL_WARDROBE: WardrobeDef = {
  id: 'medieval',
  kits: ['medieval'],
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
  const all = [...(game.content.customRegistry<WardrobeDef>('wardrobes')?.all() ?? []), MEDIEVAL_WARDROBE];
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
    layers: [...outfit.layers.map(trimmed), ...(cloak ? [{ id: 'cape', cloth: 'wool' as const, color: cloak.color, sleeve: 0.2, hem: 0.2 }] : [])],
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

export const BELT = { from: 0.7, to: 0.79 } as const;
const BORDER = { hem: 0.05, cuff: 0.05, neck: 0.04 };

/** Whether a point is under the apron. It widens from the bib to the hips. */
export const underApron = (garb: Garb, { arm, down, round }: GarbPoint): boolean =>
  !!garb.apron && arm < 0.001 && down > (garb.apron.bib ? 0.3 : BELT.from) && down < 2.1 && round < (down < BELT.from ? 0.19 : 0.27);

/** The colour at a point. Null where the body shows. */
export function garbColorAt(garb: Garb, at: GarbPoint): string | null {
  const l = layerAt(garb, at);
  if (!l) return null;
  if (garb.belt && at.arm < 0.001 && at.down > BELT.from && at.down < BELT.to) return garb.belt;
  if (garb.apron && underApron(garb, at)) return garb.apron.color;
  if (l.trim && (at.arm > 0.001 ? at.arm > l.sleeve - BORDER.cuff : at.down > l.hem - BORDER.hem || at.down < BORDER.neck)) return l.trim;
  return l.color;
}

/** The layer that makes up most of what is seen: the outermost that covers the body, not a cape. */
export const mainLayer = (garb: Garb): GarbLayer => garb.layers.filter((l) => l.hem > 0.9).at(-1) ?? garb.layers.at(-1)!;

/** How far down the longest layer comes. */
export const hemOf = (garb: Garb): number => garb.layers.reduce((n, l) => Math.max(n, l.hem), 0);
/** Long enough that nothing shows of the legs but the feet. */
export const isGown = (garb: Garb): boolean => hemOf(garb) >= 2.4;

/** Everything about a garb that changes how it is built or painted. */
export const garbKey = (garb: Garb | undefined): string => (garb ? JSON.stringify(garb) : '');

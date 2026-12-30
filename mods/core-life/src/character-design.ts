import type { Content, Game, ModApi } from '@lifesim/engine';
import { BODY_TYPE_LIMITS, FACE_TYPE_BASES, FACE_TYPE_PARTS, type BodyTypeShape, type FaceTypeShape, type FaceTypeBase } from './figure-types';

export const DESIGN_HAIR = ['short', 'side-part', 'bob', 'wavy', 'long', 'curly', 'bun', 'braids', 'buzz'] as const;
export const DESIGN_GLASSES = ['none', 'round', 'rectangular', 'wire', 'sunglasses'] as const;
export type DesignDetails = {
  hairStyle?: (typeof DESIGN_HAIR)[number];
  glassesStyle?: (typeof DESIGN_GLASSES)[number];
  hair?: string;
  eyeColor?: string;
  skin?: string;
};
export type CharacterDesign = {
  format: 'lifesim.character.v1';
  label: string;
  body: BodyTypeShape;
  face: FaceTypeShape;
  like?: FaceTypeBase;
  details: DesignDetails;
};
export type DesignPreset = CharacterDesign & { id: string };
function fields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a set of character features.');
  return value as Record<string, unknown>;
}
function numbers(raw: unknown, limits: Readonly<Record<string, readonly [number, number]>>) {
  const out: Record<string, number> = {};
  for (const [part, n] of Object.entries(fields(raw))) {
    const range = Object.hasOwn(limits, part) ? limits[part] : null;
    if (!range || typeof n !== 'number' || !Number.isFinite(n) || n < range[0] || n > range[1])
      throw Error('Unknown or out-of-range feature: ' + part);
    out[part] = n;
  }
  return out;
}
const faceLimits = Object.fromEntries(FACE_TYPE_PARTS.map((key) => [key, [-1, 1] as const]));

export function readCharacterDesign(raw: unknown): CharacterDesign {
  const value = fields(raw);
  if (value.format !== 'lifesim.character.v1' || typeof value.label !== 'string' || !value.label.trim() || value.label.length > 40)
    throw Error('Choose a character design with a name of up to 40 characters.');
  const like = value.like as FaceTypeBase | undefined;
  if (like !== undefined && !FACE_TYPE_BASES.includes(like)) throw Error('Unknown face type.');
  const details: DesignDetails = {};
  for (const [part, v] of Object.entries(fields(value.details === undefined ? {} : value.details))) {
    if (v === undefined) continue;
    if (part === 'hairStyle' && DESIGN_HAIR.some((t) => t === v)) details.hairStyle = v as DesignDetails['hairStyle'];
    else if (part === 'glassesStyle' && DESIGN_GLASSES.some((t) => t === v)) details.glassesStyle = v as DesignDetails['glassesStyle'];
    else if ((part === 'hair' || part === 'skin' || part === 'eyeColor') && typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)) details[part] = v;
    else throw Error('Unknown or invalid appearance detail: ' + part);
  }
  return {
    format: 'lifesim.character.v1',
    label: value.label.trim(),
    body: numbers(value.body, BODY_TYPE_LIMITS),
    face: numbers(value.face, faceLimits),
    ...(like ? { like } : {}),
    details,
  };
}
export function registerCharacterDesigns(api: ModApi) {
  api.defineRegistry<DesignPreset>('character-designs');
}
export function characterDesignsOf(content: Content) {
  return content.customRegistry<DesignPreset>('character-designs')?.all() ?? [];
}
const cache = new WeakMap<object, CharacterDesign | null>();
export function characterDesign(game: Game, who: string): CharacterDesign | null {
  const raw = game.world.characters[who]?.flags.figure2D;
  if (!raw || typeof raw !== 'object') return null;
  if (!cache.has(raw)) {
    try {
      const v = readCharacterDesign(raw);
      Object.freeze(v.body);
      Object.freeze(v.face);
      Object.freeze(v.details);
      cache.set(raw, Object.freeze(v));
    } catch {
      cache.set(raw, null);
    }
  }
  return cache.get(raw) ?? null;
}
/** A chibi can temporarily cover a regular design. Removing the chibi reveals it again. */
export function setCharacterDesign(game: Game, who: string, design: CharacterDesign | null) {
  if (!Object.hasOwn(game.world.characters, who)) throw Error('Choose an existing character.');
  const value = design === null ? null : readCharacterDesign(design);
  game.emit('flag.set', { who, key: 'figure2D', value });
  if (value && game.char(who).flags.chibi2D) game.emit('flag.set', { who, key: 'chibi2D', value: null });
}

// The parts of a pack about what people look like: `bodyTypes`, `faceTypes`, and the `look` a scenario starts with.
import type { ModApi, ScenarioLook } from '@lifesim/engine';
import { isArtStyleId } from '@lifesim/images';
import {
  readChibiShape,
  readCharacterDesign,
  readScaleTradition,
  type DesignPreset,
  type ChibiPreset,
  type ScaleTraditionDef,
  BODY_TYPE_LIMITS,
  FACE_TYPE_BASES,
  FACE_TYPE_PARTS,
  type BodyTypeDef,
  type FaceTypeBase,
  type FaceTypeDef,
} from '@lifesim/mod-core-life';

type Raw = Record<string, unknown>;
type Err = (where: string, what: string) => void;
type OwnId = (where: string, v: unknown) => string;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function readShape(raw: unknown, where: string, limits: Readonly<Record<string, readonly [number, number]>>, err: Err): Record<string, number> {
  if (raw === undefined) return {};
  if (!isObj(raw)) {
    err(where, 'must be an object of numbers');
    return {};
  }
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(raw)) {
    const range = Object.hasOwn(limits, key) ? limits[key] : undefined;
    if (!range) err(`${where}.${key}`, `isn't one of ${Object.keys(limits).join(', ')}`);
    else if (typeof v !== 'number' || !(v >= range[0] && v <= range[1])) err(`${where}.${key}`, `must be a number from ${range[0]} to ${range[1]}`);
    else out[key] = v;
  }
  return out;
}

const FACE_LIMITS = Object.fromEntries(FACE_TYPE_PARTS.map((key) => [key, [-1, 1] as const]));

export interface PackLooks {
  chibiShapes: ChibiPreset[];
  characterDesigns: DesignPreset[];
  scaleTraditions: ScaleTraditionDef[];
  bodyTypes: BodyTypeDef[];
  faceTypes: FaceTypeDef[];
}

export function readPackLooks(
  bodies: readonly Raw[],
  faces: readonly Raw[],
  ownId: OwnId,
  err: Err,
  chibis: readonly Raw[] = [],
  designs: readonly Raw[] = [],
  traditions: readonly Raw[] = [],
): PackLooks {
  const named = (raw: Raw, where: string) => {
    const label = text(raw.label, 40);
    if (!label) err(`${where}.label`, 'is required');
    return { id: ownId(where, raw.id), label, description: text(raw.description, 200) };
  };
  return {
    scaleTraditions: traditions.flatMap((raw, i) => {
      const where = 'scaleTraditions[' + i + ']';
      const id = ownId(where, raw.id);
      try {
        return [readScaleTradition({ ...raw, id })];
      } catch (e) {
        err(where, (e as Error).message);
        return [];
      }
    }),
    characterDesigns: designs.flatMap((raw, i) => {
      const where = 'characterDesigns[' + i + ']';
      const id = ownId(where, raw.id);
      try {
        return [{ id, ...readCharacterDesign({ ...raw, format: 'lifesim.character.v1' }) }];
      } catch (e) {
        err(where, (e as Error).message);
        return [];
      }
    }),
    chibiShapes: chibis.map((raw, i) => {
      const where = `chibiShapes[${i}]`;
      const { id, label } = named(raw, where);
      try {
        return { id, label, shape: readChibiShape(raw.shape) };
      } catch (e) {
        err(where + '.shape', (e as Error).message);
        return { id, label, shape: {} };
      }
    }),
    bodyTypes: bodies.map((raw, i) => {
      const where = `bodyTypes[${i}]`;
      return { ...named(raw, where), shape: readShape(raw.shape, `${where}.shape`, BODY_TYPE_LIMITS, err) };
    }),
    faceTypes: faces.map((raw, i) => {
      const where = `faceTypes[${i}]`;
      const like = raw.like as FaceTypeBase | undefined;
      if (like !== undefined && !FACE_TYPE_BASES.includes(like)) err(`${where}.like`, `must be one of ${FACE_TYPE_BASES.join(', ')}`);
      return { ...named(raw, where), ...(like ? { like } : {}), shape: readShape(raw.shape, `${where}.shape`, FACE_LIMITS, err) };
    }),
  };
}

/** Types from other mods are taken on trust: without that mod, that part is left to the art style. */
export function readLook(raw: unknown, where: string, prefix: string, looks: PackLooks, err: Err): ScenarioLook | undefined {
  if (raw === undefined) return undefined;
  if (!isObj(raw)) {
    err(where, 'must be an object with "artStyle", "bodyType" or "faceType"');
    return undefined;
  }
  const look: ScenarioLook = {};
  for (const [key, v] of Object.entries(raw)) {
    if (key !== 'artStyle' && key !== 'bodyType' && key !== 'faceType') err(`${where}.${key}`, 'isn\'t one of "artStyle", "bodyType" and "faceType"');
    else if (typeof v !== 'string' || !v) err(`${where}.${key}`, 'must be an id');
    else if (key === 'artStyle' ? !isArtStyleId(v) || v === 'custom' : v.startsWith(prefix) && !looks[`${key}s`].some((t) => t.id === v))
      err(`${where}.${key}`, key === 'artStyle' ? `"${v}" isn't an art style` : `"${v}" isn't in this pack's ${key}s`);
    else look[key] = v;
  }
  return Object.keys(look).length ? look : undefined;
}

export function registerPackLooks(api: ModApi, looks: PackLooks): void {
  for (const t of looks.scaleTraditions ?? []) api.registry<ScaleTraditionDef>('scale-traditions').add(t);
  for (const t of looks.characterDesigns ?? []) api.registry<DesignPreset>('character-designs').add(t);
  for (const t of looks.chibiShapes ?? []) api.registry<ChibiPreset>('chibi-shapes').add(t);
  for (const t of looks.bodyTypes) api.registry<BodyTypeDef>('body-types').add(t);
  for (const t of looks.faceTypes) api.registry<FaceTypeDef>('face-types').add(t);
}

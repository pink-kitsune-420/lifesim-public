import type { Content, Game, ModApi } from '@lifesim/engine';

/** A complete numeric recipe travels with the character, even without the mod that offered it. */
export const CHIBI_CONTROLS = [
  ['compact', 'Compactness', 0, 100, 0],
  ['head', 'Head size', 85, 115, 100],
  ['eyes', 'Eyes', 75, 120, 100],
  ['width', 'Body width', 85, 115, 100],
  ['arms', 'Arm length', 80, 120, 100],
  ['legs', 'Leg length', 80, 120, 100],
  ['feet', 'Shoe size', 80, 120, 100],
] as const;
export type ChibiShape = Record<(typeof CHIBI_CONTROLS)[number][0], number>;
export type ChibiPreset = { id: string; label: string; shape: Partial<ChibiShape> };
export type ChibiLook = { format: 'lifesim.chibi.v1'; label: string; shape: ChibiShape };

export const CHIBI_PRESETS: readonly ChibiPreset[] = [
  { id: 'rounded', label: 'A · Rounded', shape: { compact: 0 } },
  { id: 'compact', label: 'B · Compact', shape: { compact: 100 } },
];

export function readChibiShape(raw: unknown): ChibiShape {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Choose a chibi shape.');
  for (const key of Object.keys(raw)) if (!CHIBI_CONTROLS.some(([part]) => part === key)) throw Error('Unknown chibi control.');
  const shape = {} as ChibiShape;
  for (const [key, label, min, max, initial] of CHIBI_CONTROLS) {
    const n = Object.hasOwn(raw, key) ? (raw as Record<string, unknown>)[key] : initial;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw Error(`${label} must be a whole number from ${min} to ${max}.`);
    shape[key] = n;
  }
  return shape;
}

export function chibiLook(label: string, shape: unknown): ChibiLook {
  if (typeof label !== 'string' || !label.trim() || label.length > 40) throw Error('Give the chibi a name of up to 40 characters.');
  return { format: 'lifesim.chibi.v1', label: label.trim(), shape: readChibiShape(shape) };
}

export function readChibiLook(raw: unknown): ChibiLook {
  const file = raw as Partial<ChibiLook> | null;
  if (file?.format !== 'lifesim.chibi.v1' || typeof file.label !== 'string') throw Error('Choose a LifeSim chibi file.');
  return chibiLook(file.label, file.shape);
}
export function chibiPresetsOf(content: Content): readonly ChibiPreset[] {
  return content.customRegistry<ChibiPreset>('chibi-shapes')?.all() ?? CHIBI_PRESETS;
}

const saved = new WeakMap<object, ChibiLook | null>();
export function characterChibi(game: Game, who: string): ChibiLook | null {
  const raw = game.world.characters[who]?.flags.chibi2D;
  if (!raw || typeof raw !== 'object') return null;
  if (!saved.has(raw)) {
    try {
      const look = readChibiLook(raw);
      Object.freeze(look.shape);
      saved.set(raw, Object.freeze(look));
    } catch {
      saved.set(raw, null);
    }
  }
  return saved.get(raw) ?? null;
}
export function setCharacterChibi(game: Game, who: string, look: ChibiLook | null) {
  if (!Object.hasOwn(game.world.characters, who)) throw Error('Choose an existing character.');
  game.emit('flag.set', { who, key: 'chibi2D', value: look === null ? null : readChibiLook(look) });
}
export function registerChibis(api: ModApi) {
  const registry = api.defineRegistry<ChibiPreset>('chibi-shapes');
  for (const entry of CHIBI_PRESETS) registry.add(entry);
}

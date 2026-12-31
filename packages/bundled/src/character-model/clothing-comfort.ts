// Everyday base underlayer options, pajamas/fabric comfort profiles, and open extension hook.
// 100% base-boundary clean: third-party / adult extensions register additional styles via
// `registerUnderwearStyle` with optional `adultOnly: true`.

export type UnderwearSlot = 'top' | 'bottom';
export type UnderwearFabric = 'cotton' | 'knit' | 'swim' | 'silk' | 'linen';
export type BedAttireMode = 'outfit' | 'pajamas' | 'underwear';

export interface UnderwearStyleDef {
  id: string;
  slot: UnderwearSlot;
  label: string;
  fabric: UnderwearFabric;
  breathability01: number;
  adultOnly?: boolean;
}

export interface UnderwearColorOption {
  id: string;
  label: string;
  swatch: string;
}

export interface ClothingComfortProfile {
  fabric: string;
  breathability01: number;
  warmth01: number;
  sleepComfortMul: number;
  bonusPct: number;
  label: string;
}

export const BASE_UNDERWEAR_TOP_OPTIONS: readonly UnderwearStyleDef[] = [
  { id: 'none', slot: 'top', label: 'Bare / None', fabric: 'cotton', breathability01: 1.0 },
  { id: 'sports-bra', slot: 'top', label: 'Sports Bra / Bralette', fabric: 'knit', breathability01: 0.88 },
  { id: 'undershirt', slot: 'top', label: 'Tank Undershirt', fabric: 'cotton', breathability01: 0.9 },
  { id: 'swim-top', slot: 'top', label: 'Swim Top', fabric: 'swim', breathability01: 0.78 },
];

export const BASE_UNDERWEAR_BOTTOM_OPTIONS: readonly UnderwearStyleDef[] = [
  { id: 'briefs', slot: 'bottom', label: 'Briefs', fabric: 'cotton', breathability01: 0.92 },
  { id: 'boxers', slot: 'bottom', label: 'Boxers', fabric: 'cotton', breathability01: 0.94 },
  { id: 'boyshorts', slot: 'bottom', label: 'Boyshorts', fabric: 'knit', breathability01: 0.89 },
  { id: 'swim-trunks', slot: 'bottom', label: 'Swim Trunks', fabric: 'swim', breathability01: 0.8 },
  { id: 'one-piece', slot: 'bottom', label: 'One-Piece Swimsuit', fabric: 'swim', breathability01: 0.76 },
];

export const UNDERWEAR_COLOR_OPTIONS: readonly UnderwearColorOption[] = [
  { id: 'slate', label: 'Slate', swatch: '#334155' },
  { id: 'white', label: 'Off-White', swatch: '#f1f5f9' },
  { id: 'black', label: 'Ink Black', swatch: '#1e293b' },
  { id: 'navy', label: 'Navy', swatch: '#1e3a5f' },
  { id: 'sage', label: 'Sage', swatch: '#4d7c6f' },
  { id: 'rose', label: 'Dusty Rose', swatch: '#b86b77' },
  { id: 'heather', label: 'Heather Gray', swatch: '#64748b' },
  { id: 'sky', label: 'Sky Blue', swatch: '#3882b8' },
];

const extraUnderwearStyles: UnderwearStyleDef[] = [];

/** Register a custom underlayer or sleepwear style from a mod or extension. Returns an unregister function. */
export function registerUnderwearStyle(def: UnderwearStyleDef): () => void {
  const existingIdx = extraUnderwearStyles.findIndex((s) => s.id === def.id && s.slot === def.slot);
  if (existingIdx >= 0) extraUnderwearStyles.splice(existingIdx, 1, def);
  else extraUnderwearStyles.push(def);
  return () => {
    const idx = extraUnderwearStyles.indexOf(def);
    if (idx >= 0) extraUnderwearStyles.splice(idx, 1);
  };
}

/** List built-in and registered underlayer styles for a slot, filtering out `adultOnly` unless requested. */
export function underwearStylesFor(slot: UnderwearSlot, opts?: { includeAdult?: boolean }): readonly UnderwearStyleDef[] {
  const base = slot === 'top' ? BASE_UNDERWEAR_TOP_OPTIONS : BASE_UNDERWEAR_BOTTOM_OPTIONS;
  const allowAdult = opts?.includeAdult === true;
  const extras = extraUnderwearStyles.filter((s) => s.slot === slot && (!s.adultOnly || allowAdult));
  return extras.length ? [...base, ...extras] : base;
}

/** Resolve an underwear color swatch id (or raw hex string) to a safe hex color. */
export function resolveUnderwearHex(colorId?: string, fallback = '#334155'): string {
  if (!colorId) return fallback;
  if (/^#[0-9a-f]{6}$/i.test(colorId)) return colorId;
  return UNDERWEAR_COLOR_OPTIONS.find((c) => c.id === colorId)?.swatch ?? fallback;
}

/** Compute fabric breathability, warmth, and rest/sleep comfort bonus for a character's outfit or bed attire. */
export function clothingComfortOf(spec: {
  topStyle?: string;
  bottomStyle?: string;
  shoeStyle?: string;
  shoeLayer?: string;
  dressState?: string;
  bedAttire?: BedAttireMode;
}): ClothingComfortProfile {
  const top = (spec.topStyle ?? '').toLowerCase();
  const bot = (spec.bottomStyle ?? '').toLowerCase();
  const barefoot = spec.shoeLayer === 'removed' || spec.shoeStyle === 'barefoot';

  if (spec.bedAttire === 'pajamas' || top === 'pajamas' || bot === 'pajama-pants') {
    return {
      fabric: 'brushed cotton',
      breathability01: 0.94,
      warmth01: 0.72,
      sleepComfortMul: 1.18,
      bonusPct: 18,
      label: 'Cozy Pajamas (+18% rest)',
    };
  }
  if (spec.bedAttire === 'underwear' || spec.dressState === 'basewear') {
    return {
      fabric: 'soft knit',
      breathability01: 0.9,
      warmth01: 0.48,
      sleepComfortMul: 1.12,
      bonusPct: 12,
      label: 'Breathable Underlayer (+12% rest)',
    };
  }
  if ((top === 'tee' || top === 'tank') && (bot === 'joggers' || bot === 'shorts') && barefoot) {
    return {
      fabric: 'cotton',
      breathability01: 0.8,
      warmth01: 0.55,
      sleepComfortMul: 1.05,
      bonusPct: 5,
      label: 'Light Cotton (+5% rest)',
    };
  }
  const heavyTop = top === 'parka' || top === 'blazer' || top === 'jacket';
  const stiffBot = bot === 'jeans';
  if ((heavyTop || stiffBot) && !barefoot) {
    return {
      fabric: 'heavy outerwear',
      breathability01: 0.42,
      warmth01: 0.88,
      sleepComfortMul: 0.92,
      bonusPct: -8,
      label: 'Heavy Outfit (-8% rest)',
    };
  }
  return {
    fabric: 'everyday blend',
    breathability01: 0.68,
    warmth01: 0.6,
    sleepComfortMul: 1.0,
    bonusPct: 0,
    label: 'Everyday Clothes',
  };
}

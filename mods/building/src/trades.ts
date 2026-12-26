// Dedicated trade skills, tools, step-by-step fitting techniques (electrical, plumbing, chimney, gutters),
// live-power shock and pressure-test leak hazards, and final building code inspection.
import type { Game, Id, ItemDef } from '@lifesim/engine';
import { ageNamed, ageOf, diceFor, hasPower, inflictLocalizedInjury } from '@lifesim/mod-core-life';
import type { FrameKind } from './frame';
import type { BuildMotion } from './methods';
import type { ExtraSlot } from './plan';

export const CARPENTRY = 'skill.carpentry';
export const MASONRY = 'skill.masonry';
export const ELECTRICAL = 'skill.electrical';
export const PLUMBING = 'skill.plumbing';

export type TradeKind = 'carpentry' | 'masonry' | 'electrical' | 'plumbing';

export const TRADE_SKILL_ID: Record<TradeKind, Id> = {
  carpentry: CARPENTRY,
  masonry: MASONRY,
  electrical: ELECTRICAL,
  plumbing: PLUMBING,
};

export const TRADE_LABELS: Record<TradeKind, string> = {
  carpentry: 'Carpentry',
  masonry: 'Masonry & steel',
  electrical: 'Electrical',
  plumbing: 'Plumbing',
};

export interface TradeFaults {
  electrical?: string;
  plumbing?: string;
}

export const TRADE_TOOLS: readonly ItemDef[] = [
  {
    id: 'pipe-wrench',
    label: 'Pipe wrench',
    price: 22,
    weightKg: 2.1,
    size: 'small',
    tags: ['tool', 'tool:plumbing', 'tool:fixing', 'sold:gear', 'sold:smith'],
    description: 'Heavy serrated jaws for gripping iron, copper, and flanged supply pipes.',
  },
  {
    id: 'solder-torch',
    label: 'Soldering torch',
    price: 34,
    weightKg: 1.4,
    size: 'small',
    tags: ['tool', 'tool:solder', 'tool:plumbing', 'sold:gear'],
    description: 'Handheld brazing torch for fluxing and sweating watertight copper joints.',
  },
  {
    id: 'voltage-tester',
    label: 'Voltage tester',
    price: 28,
    weightKg: 0.4,
    size: 'small',
    tags: ['tool', 'tool:electrical', 'sold:gear'],
    description: 'Non-contact tester and multimeter for confirming dead circuits before wiring.',
  },
  {
    id: 'trowel',
    label: 'Brick trowel',
    price: 16,
    weightKg: 0.6,
    size: 'small',
    tags: ['tool', 'tool:masonry', 'tool:fixing', 'sold:gear', 'sold:smith'],
    description: 'Pointed steel blade for buttering courses of brick, stone, and mortar joints.',
  },
  {
    id: 'spirit-level',
    label: 'Spirit level',
    price: 19,
    weightKg: 0.9,
    size: 'medium',
    tags: ['tool', 'tool:level', 'tool:carpentry', 'sold:gear', 'sold:smith'],
    description: 'Bubble vials in an aluminium frame to keep studs, sills, and gutters true.',
  },
];

const MASONRY_PARTS = [
  'wall.brick',
  'wall.stone',
  'wall.battlement',
  'wall.curtain',
  'wall.industrial',
  'inner.brick',
  'floor.concrete',
  'post.steel',
  'post.core',
  'beam.steel',
  'beam.truss',
  'roof.truss',
  'roof.battlement',
];

/** Map any structural piece or fitting to its primary trade skill. */
export function tradeForItem(item: { kind: 'piece'; piece: { kind: FrameKind; part: Id } } | { kind: 'fitting'; slot: ExtraSlot }): TradeKind {
  if (item.kind === 'fitting') {
    if (item.slot === 'wiring') return 'electrical';
    if (item.slot === 'plumbing' || item.slot === 'gutter') return 'plumbing';
    return 'masonry';
  }
  if (item.piece.kind === 'footing') return 'masonry';
  if (MASONRY_PARTS.some((p) => item.piece.part.startsWith(p))) return 'masonry';
  return 'carpentry';
}

/** Combined skill score (0–100) weighting the dedicated trade skill ahead of general building skill. */
export function effectiveTradeSkill(game: Game, who: Id, trade: TradeKind, baseBuildingSkill?: number): number {
  const tradeSkill = game.stat(who, TRADE_SKILL_ID[trade]);
  const buildingSkill = baseBuildingSkill ?? game.stat(who, 'skill.building');
  return Math.min(100, Math.round(tradeSkill * 0.7 + buildingSkill * 0.35));
}

export interface FittingStep {
  says: string;
  motion: BuildMotion;
  share: number;
  tool?: string;
  optionalTool?: boolean;
  hazard?: 'shock' | 'leak';
}

export interface FittingMethod {
  id: Id;
  slot: ExtraSlot;
  of?: readonly string[];
  label: string;
  about: string;
  from: Id;
  until?: Id;
  steps: readonly FittingStep[];
}

export const FITTING_METHODS: readonly FittingMethod[] = [
  {
    id: 'fit.wiring-standard',
    slot: 'wiring',
    of: ['wiring.copper', 'wiring.industrial'],
    label: 'Conduit & panel rough-in',
    about: 'Pull insulated cables, ground the breaker panel, terminate devices, and test polarity.',
    from: 'electric',
    steps: [
      { says: 'pulling conduit & cable through the studs', motion: 'drilling', share: 2, tool: 'tool:drill' },
      { says: 'mounting the breaker panel & driving the ground rod', motion: 'hammering', share: 2, tool: 'tool:fixing' },
      { says: 'wiring outlets, switches & switchgear', motion: 'laying', share: 2, tool: 'tool:electrical', optionalTool: true },
      { says: 'testing circuits & polarity', motion: 'guiding', share: 1, hazard: 'shock' },
    ],
  },
  {
    id: 'fit.plumbing-lead',
    slot: 'plumbing',
    of: ['plumbing.lead'],
    label: 'Cast-iron & wiped lead',
    about: 'Lay cast-iron waste stacks, wipe lead supply joints, and check for weeping traps.',
    from: 'ancient',
    until: 'steam',
    steps: [
      { says: 'laying cast-iron drains & soil stack', motion: 'laying', share: 2 },
      { says: 'wiping lead supply joints & traps', motion: 'daubing', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'filling pipes & checking for seepage', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.plumbing-copper',
    slot: 'plumbing',
    of: ['plumbing.copper'],
    label: 'Sweated copper & DWV',
    about: 'Run copper cold/hot risers and vents, flux and solder every elbow, then pressure-test.',
    from: 'electric',
    steps: [
      { says: 'running copper cold/hot risers & DWV vents', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'fluxing & soldering copper joints', motion: 'chiselling', share: 2, tool: 'tool:solder', optionalTool: true },
      { says: 'pressure-testing supply & P-traps', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.plumbing-pex',
    slot: 'plumbing',
    of: ['plumbing.pex'],
    label: 'PEX manifold & crimps',
    about: 'Mount a central distribution manifold, route flexible PEX lines, crimp brass rings, and test.',
    from: 'digital',
    steps: [
      { says: 'mounting the manifold & routing PEX lines', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'crimping brass fittings & setting DWV traps', motion: 'hammering', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'pressure-testing the manifold', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.plumbing-mains',
    slot: 'plumbing',
    of: ['plumbing.mains'],
    label: 'Flanged industrial mains',
    about: 'Set heavy flanged headers, bolt pump manifolds and backflow valves, then hydro-test.',
    from: 'steam',
    steps: [
      { says: 'setting flanged pressure headers & valves', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'bolting pump manifolds & backflow checks', motion: 'hammering', share: 2, tool: 'tool:fixing' },
      { says: 'running a hydrostatic pressure test', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.chimney-masonry',
    slot: 'chimney',
    of: ['chimney.brick', 'chimney.stone'],
    label: 'Masonry flue & hearth',
    about: 'Build the firebox hearth pad, lay flue liners with mortar, and crown with terracotta pots.',
    from: 'ancient',
    steps: [
      { says: 'building the firebox & hearth pad', motion: 'laying', share: 2, tool: 'tool:masonry', optionalTool: true },
      { says: 'laying flue liners & parging mortar', motion: 'daubing', share: 2, tool: 'tool:masonry', optionalTool: true },
      { says: 'capping the crown & setting terracotta pots', motion: 'laying', share: 1 },
    ],
  },
  {
    id: 'fit.chimney-flue',
    slot: 'chimney',
    of: ['chimney.flue'],
    label: 'Double-wall stovepipe',
    about: 'Cut the ceiling thimble heat shield, lock insulated pipe sections, and flash the roof boot.',
    from: 'steam',
    steps: [
      { says: 'cutting the ceiling thimble & heat shield', motion: 'sawing', share: 1, tool: 'tool:saw' },
      { says: 'locking insulated double-wall flue sections', motion: 'drilling', share: 2, tool: 'tool:drill' },
      { says: 'sealing roof flashing & fitting the rain cap', motion: 'laying', share: 1 },
    ],
  },
  {
    id: 'fit.gutter-standard',
    slot: 'gutter',
    label: 'Eaves run & downpipe',
    about: 'Pitch fascia brackets toward the hopper, hang eaves gutters and elbows, and test drainage.',
    from: 'ancient',
    steps: [
      { says: 'setting fascia brackets to drainage slope', motion: 'laying', share: 1, tool: 'tool:level', optionalTool: true },
      { says: 'hanging eaves runs & downpipe elbows', motion: 'hammering', share: 2, tool: 'tool:hammer' },
      { says: 'sealing the hopper & testing flow', motion: 'laying', share: 1 },
    ],
  },
];

/** Pick the fitting installation method matching `slot`, `partId`, and the current tech age. */
export function fittingMethodFor(game: Game, slot: ExtraSlot, partId: Id): FittingMethod {
  const now = ageOf(game).order;
  const ord = (id: Id | undefined, fallback: number) => (id ? (ageNamed(game, id)?.order ?? fallback) : fallback);
  const all = FITTING_METHODS.filter((m) => m.slot === slot);
  const exact = all.filter((m) => !m.of || m.of.some((o) => partId.startsWith(o)));
  const pool = exact.length ? exact : all;
  return pool.find((m) => ord(m.from, 0) <= now && now <= ord(m.until, Infinity)) ?? pool[0]!;
}

const hasToolTag = (game: Game, who: Id, tag: string): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));

/** Evaluate live-power shock hazard while testing/installing wiring by hand. Carrying a voltage tester prevents shocks. */
export function checkElectricalHazard(
  game: Game,
  who: Id,
  placeOrHouseId: Id,
  salt: string,
  effSkill: number,
  liveDistrict = true,
): { shocked: boolean; message?: string } {
  if (hasToolTag(game, who, 'tool:electrical')) return { shocked: false };
  const live = liveDistrict && (game.world.places[placeOrHouseId] ? hasPower(game.world, placeOrHouseId) : true);
  if (!live) return { shocked: false };
  const chance = Math.max(0.05, 0.38 - effSkill * 0.004);
  if (diceFor(game, `shock|${salt}`).next() >= chance) return { shocked: false };
  inflictLocalizedInjury(game, who, 'inj.wrist-sprain', { severity: 1, cause: 'an electrical shock on site', silent: true });
  game.addStats(who, { 'need.energy': -8 });
  const message = 'A live conductor snaps against your hand — a sharp shock jolts up your arm. A voltage tester prevents that.';
  game.narrate(message, 'bad');
  return { shocked: true, message };
}

/** Check whether a hand-fitted plumbing run passes pressure testing without weeping joints. */
export function checkPlumbingPressure(game: Game, salt: string, effSkill: number): { leak: boolean; reason?: string } {
  if (effSkill >= 45) return { leak: false };
  const chance = (45 - effSkill) / 70;
  if (diceFor(game, `leak|${salt}`).next() < chance) {
    return { leak: true, reason: 'A supply joint weeps under pressure.' };
  }
  return { leak: false };
}

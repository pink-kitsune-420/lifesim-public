// Dedicated trade skills, tools, step-by-step fitting techniques (electrical, plumbing, chimney, gutters),
// live-power shock and pressure-test leak hazards, and final building code inspection.
import type { Game, Id, ItemDef } from '@lifesim/engine';
import { ageNamed, diceFor, hasPower, inflictLocalizedInjury, timelineTagsOf, trackAgeOf } from '@lifesim/mod-core-life';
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
    tags: ['from:steam', 'tool', 'tool:solder', 'tool:plumbing', 'sold:gear'],
    description: 'Handheld brazing torch for fluxing and sweating watertight copper joints.',
  },
  {
    id: 'voltage-tester',
    label: 'Voltage tester',
    price: 28,
    weightKg: 0.4,
    size: 'small',
    tags: ['from:electric', 'tool', 'tool:electrical', 'sold:gear'],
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
  'wall.mill-brick',
  'wall.stone',
  'wall.adobe',
  'wall.roman-concrete',
  'wall.reinforced-concrete',
  'wall.prefab',
  'wall.battlement',
  'wall.curtain',
  'wall.industrial',
  'wall.brass-riveted',
  'wall.rune-stone',
  'inner.brick',
  'inner.limewash',
  'floor.concrete',
  'floor.hypocaust',
  'floor.vault',
  'post.steel',
  'post.cast-iron',
  'post.core',
  'post.brass-clockwork',
  'post.crystal-pillar',
  'beam.steel',
  'beam.wrought-iron',
  'beam.truss',
  'beam.brass-truss',
  'roof.truss',
  'roof.battlement',
  'roof.slate',
  'footing.launch-pad',
  'wall.pressure-hull',
  'roof.pressure-dome',
  'footing.ley-ring',
  'wall.portal-arch',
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
  timelines?: readonly string[];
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
  {
    id: 'fit.chimney-firepit',
    slot: 'chimney',
    of: ['chimney.firepit'],
    label: 'Stone firepit hearth',
    about: 'Dig a shallow fire bowl, ring it with river stones, and cut a smoke vent under the ridge.',
    from: 'primitive',
    until: 'ancient',
    steps: [
      { says: 'scooping the hearth pit & lining it with clay', motion: 'digging', share: 2 },
      { says: 'ringing the firepit with river stones', motion: 'laying', share: 2 },
      { says: 'opening the roof smoke vent', motion: 'raising', share: 1 },
    ],
  },
  {
    id: 'fit.chimney-boiler',
    slot: 'chimney',
    of: ['chimney.boiler'],
    label: 'Riveted boiler smokestack',
    about: 'Brick a firebox flue base, hoist riveted iron stack drums, and tension guy wires.',
    from: 'steam',
    until: 'electric',
    steps: [
      { says: 'laying the brick boiler flue base', motion: 'laying', share: 2, tool: 'tool:masonry', optionalTool: true },
      { says: 'hoisting & riveting iron stack drums', motion: 'hammering', share: 2, tool: 'tool:hammer' },
      { says: 'anchoring guy wires & spark cap', motion: 'raising', share: 1 },
    ],
  },
  {
    id: 'fit.plumbing-aqueduct',
    slot: 'plumbing',
    of: ['plumbing.aqueduct'],
    label: 'Aqueduct channel & lead trough',
    about: 'Grade stone troughs to a gentle slope, seal lime mortar, and fit soldered lead spouts.',
    from: 'ancient',
    until: 'renaissance',
    steps: [
      { says: 'grading stone aqueduct troughs', motion: 'laying', share: 2 },
      { says: 'sealing channels with lime pozzolana', motion: 'daubing', share: 2 },
      { says: 'testing gravity flow & lead spouts', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.plumbing-pvc',
    slot: 'plumbing',
    of: ['plumbing.pvc'],
    label: 'Copper & solvent-welded PVC',
    about: 'Run copper hot/cold risers, glue PVC waste stacks, and pressure-test every trap.',
    from: 'digital',
    steps: [
      { says: 'solvent-welding PVC waste lines', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'running & soldering copper supply risers', motion: 'chiselling', share: 2, tool: 'tool:solder', optionalTool: true },
      { says: 'pressure-testing lines & P-traps', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.wiring-knob-tube',
    slot: 'wiring',
    of: ['wiring.knob-tube'],
    label: 'Knob-and-tube porcelain run',
    about: 'Mount porcelain knobs along joists, loom cloth-insulated copper, and wire glass fuses.',
    from: 'electric',
    until: 'digital',
    steps: [
      { says: 'drilling joists & setting porcelain tubes', motion: 'drilling', share: 2 },
      { says: 'stringing cloth copper across knobs', motion: 'laying', share: 2, tool: 'tool:electrical', optionalTool: true },
      { says: 'testing the glass fuse block', motion: 'guiding', share: 1, hazard: 'shock' },
    ],
  },
  {
    id: 'fit.wiring-pneumatic',
    slot: 'wiring',
    of: ['wiring.pneumatic'],
    label: 'Brass pneumatic & gas lines',
    about: 'Braze polished brass air tubes, set pressure valves, and test whistles and lamps.',
    from: 'steam',
    timelines: ['steampunk'],
    steps: [
      { says: 'bending & mounting brass conduit tubes', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'fitting governor valves & pressure dials', motion: 'hammering', share: 2, tool: 'tool:fixing' },
      { says: 'pressurizing air bells & lamps', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.wiring-microgrid',
    slot: 'wiring',
    of: ['wiring.microgrid'],
    label: 'DC microgrid & mesh bus',
    about: 'Link solar shingles, solid-state storage cells, and low-voltage mesh sensors.',
    from: 'connected',
    timelines: ['solarpunk'],
    steps: [
      { says: 'mounting the smart inverter & battery bus', motion: 'drilling', share: 2, tool: 'tool:drill' },
      { says: 'snapping low-voltage DC distribution loops', motion: 'laying', share: 2, tool: 'tool:electrical', optionalTool: true },
      { says: 'balancing solar array & mesh nodes', motion: 'guiding', share: 1 },
    ],
  },
  {
    id: 'fit.wiring-crystal',
    slot: 'wiring',
    of: ['wiring.crystal-conduit'],
    label: 'Crystal conduit inlay',
    about: 'Chisel narrow channels into stone, seat quartz resonators, and seal with brass.',
    from: 'medieval',
    timelines: ['arcane'],
    steps: [
      { says: 'chiselling brass conduit grooves', motion: 'chiselling', share: 2, tool: 'tool:cutting' },
      { says: 'seating quartz focus crystals', motion: 'laying', share: 2 },
      { says: 'tuning the ward lamp circuit', motion: 'guiding', share: 1 },
    ],
  },
  {
    id: 'fit.plumbing-alchemy',
    slot: 'plumbing',
    of: ['plumbing.alchemy-cistern'],
    label: 'Ward-filtered brass cistern',
    about: 'Hoist the cistern tank, run frost-warded brass risers, and seal with filter quartz.',
    from: 'medieval',
    timelines: ['arcane'],
    steps: [
      { says: 'mounting the rooftop cistern & quartz filter', motion: 'raising', share: 2 },
      { says: 'brazing frost-warded brass risers', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'testing ward pressure & taps', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
  {
    id: 'fit.wiring-life-support',
    slot: 'wiring',
    of: ['wiring.life-support'],
    label: 'Life-support & O₂ loop rough-in',
    about: 'Mount CO₂ scrubbers, run sensor harnesses, and verify redundant atmospheric alarms.',
    from: 'digital',
    steps: [
      { says: 'mounting O₂ scrubber & thermal racks', motion: 'drilling', share: 2, tool: 'tool:drill' },
      { says: 'wiring air-quality sensors & pressure relays', motion: 'laying', share: 2, tool: 'tool:electrical', optionalTool: true },
      { says: 'testing cabin pressure & power backup', motion: 'guiding', share: 1, hazard: 'shock' },
    ],
  },
  {
    id: 'fit.plumbing-recycler',
    slot: 'plumbing',
    of: ['plumbing.water-recycler'],
    label: 'Closed-loop water reclamation',
    about: 'Fit stainless recovery headers, install membrane cartridges, and leak-test cabin loops.',
    from: 'digital',
    steps: [
      { says: 'fitting stainless greywater recovery headers', motion: 'laying', share: 2, tool: 'tool:plumbing', optionalTool: true },
      { says: 'seating membrane & UV filtration banks', motion: 'drilling', share: 2, tool: 'tool:drill' },
      { says: 'pressure-testing reclamation loops', motion: 'guiding', share: 1, hazard: 'leak' },
    ],
  },
];

/** Pick the fitting installation method matching `slot`, `partId`, and the current domain track age & timeline. */
export function fittingMethodFor(game: Game, slot: ExtraSlot, partId: Id): FittingMethod {
  const track = slot === 'wiring' ? 'power' : slot === 'plumbing' || slot === 'gutter' ? 'water' : 'building';
  const now = trackAgeOf(game.world, track, game).order;
  const tags = timelineTagsOf(game.world, game);
  const ord = (id: Id | undefined, fallback: number) => (id ? (ageNamed(game, id)?.order ?? fallback) : fallback);
  const all = FITTING_METHODS.filter((m) => m.slot === slot);
  const exact = all.filter((m) => !m.of || m.of.some((o) => partId.startsWith(o)));
  const pool = exact.length ? exact : all;
  return (
    pool.find((m) => (!m.timelines || m.timelines.some((t) => tags.includes(t))) && ord(m.from, 0) <= now && now <= ord(m.until, Infinity)) ??
    pool[0]!
  );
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

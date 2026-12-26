// Cesspits, privies, septic tanks, and realistic 4-stage sewage treatment chains across all 5 eras.
// Event-sourced via `water.sanitation` — NEVER mutates `game.rng`.
import { dayOf, money, type Game, type Id, type ItemDef, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { cutIn, groundOfDistrict, keptAt, KEPT_MOST, keepWater, pay, tapsOf } from '@lifesim/mod-core-life';
import { netOf, waterOf } from './net';
import { breakPipe, howOften } from './state';

export type SanitationMode = 'off' | 'gentle' | 'realistic';
export type SanitationEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type SanitationKind = 'privy-cesspit' | 'septic-tank' | 'treatment-works' | 'rune-cistern' | 'bio-reclaimer';

export interface SanitationSiteState {
  id: Id;
  district: Id;
  era: SanitationEra;
  kind: SanitationKind;
  label: string;
  fill: number;
  stage: 0 | 1 | 2 | 3;
  odor: number;
  treatedBatches: number;
  lastEmptied: number;
  overflowing?: boolean;
  keeperId?: Id;
  biologicalInputKg?: number;
  bioReclaimCredit?: number;
  lastDischargeAt?: number;
}

export interface SanitationWorldState {
  sites: Record<Id, SanitationSiteState>;
  lastTick: number;
}

export const SANITATION_MODE = 'water.sanitation';
export const SANITATION_STATE = 'sanitation';

export const TREATMENT_STAGES: readonly string[] = [
  'Bar-Screen & Grit Removal',
  'Primary Settling Clarifier',
  'Biological Aeration Basin',
  'Anaerobic Digester Harvest',
];

export const SANITATION_ITEMS: readonly ItemDef[] = [
  {
    id: 'raw-sludge',
    label: 'Cesspit Sludge',
    price: 3,
    size: 'large',
    description: 'Raw night-soil and sediment dredged from a privy cesspit or septic vault. Compost with quicklime before spreading.',
    tags: ['sanitation:raw'],
  },
  {
    id: 'compost-fertilizer',
    label: 'Cured Compost Fertilizer',
    price: 14,
    size: 'medium',
    description: 'Sanitized, nutrient-rich humus that speeds crop growth and increases harvest yields.',
    tags: ['fertilizer', 'farm:boost', 'sanitation:output'],
  },
  {
    id: 'reclaimed-water',
    label: 'Reclaimed Water Jug',
    price: 6,
    size: 'medium',
    description: 'Clarified, filtered non-potable water suitable for household tanks, washing, and gardens.',
    tags: ['sanitation:water', 'sanitation:output'],
  },
  {
    id: 'biogas-canister',
    label: 'Biogas Cylinder',
    price: 24,
    size: 'large',
    description: 'Captured methane fuel from an anaerobic sewage digester.',
    tags: ['sanitation:fuel', 'sanitation:output'],
  },
  {
    id: 'quicklime-sack',
    label: 'Quicklime Sack',
    price: 11,
    size: 'medium',
    description: 'Calcium oxide used to deodorize and sanitize cesspits, privies, and raw sludge compost.',
    tags: ['sanitation:reagent'],
  },
];

const EMPTY: SanitationWorldState = { sites: {}, lastTick: 0 };
const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

export function sanitationModeOf(game: Game): SanitationMode {
  if (!game.content.worldOptions.has(SANITATION_MODE)) return 'gentle';
  const v = game.option<string>(SANITATION_MODE);
  return v === 'off' || v === 'realistic' ? v : 'gentle';
}

export const sanitationOf = (world: World): SanitationWorldState =>
  (world.flags[SANITATION_STATE] as unknown as SanitationWorldState | undefined) ?? EMPTY;

export const sanitationSitesOf = (world: World): SanitationSiteState[] => Object.values(sanitationOf(world).sites);

export const sanitationAtDistrict = (world: World, district: Id | undefined): SanitationSiteState | null =>
  (district && sanitationOf(world).sites[`san:${district}`]) || null;

export const sanitationToken = (siteId: Id): string => `sanitation:${siteId}`;

export function inferSanitationEra(world: World, district?: Id): SanitationEra {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const age = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const timeline = String(world.flags.techTimeline ?? '').toLowerCase();
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const tag = `${kit} ${age} ${timeline}`;
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') return 'arcane';
  if (/\b(station|lunar|martian|otherworld|sci-?fi|space|future|orbit|colony|cyber|starfaring|automated|sunreach)\b/.test(tag)) return 'scifi';
  if (/\b(medieval|feudal|ancient|primitive|ruined|aldermere|shire|castle|stone-hearth)\b/.test(tag)) return 'medieval';
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge|new-foundry|188\d|189\d|190\d|191\d)\b/.test(tag)) return 'industrial';
  return 'modern';
}

export function sanitationKindFor(world: World, district: Id, era: SanitationEra): { kind: SanitationKind; label: string } {
  const net = netOf(world, district);
  const hasSewer = !!net?.sewage && net.districts.includes(district);
  if (era === 'arcane') return { kind: 'rune-cistern', label: 'Rune-Cistern & Reed Filter' };
  if (era === 'scifi') return { kind: 'bio-reclaimer', label: 'Closed-Loop Bio-Reclaimer' };
  if (era === 'medieval' || (net?.carried?.includes(district) && !hasSewer)) {
    return { kind: 'privy-cesspit', label: 'Village Privy & Cesspit' };
  }
  if (!hasSewer) {
    return era === 'industrial'
      ? { kind: 'septic-tank', label: 'Brick Cesspool & Lime Pit' }
      : { kind: 'septic-tank', label: 'Septic Vault & Leach Field' };
  }
  return {
    kind: 'treatment-works',
    label: era === 'industrial' ? 'Lime Settling & Sewage Works' : 'Sewage Treatment Plant',
  };
}

export function registerSanitationEvents(api: ModApi): void {
  api.event<{ state: SanitationWorldState }>({
    id: 'water.sanitation',
    noise: true,
    reduce(world, d) {
      world.flags[SANITATION_STATE] = structuredClone(d.state) as never;
    },
  });
}

function initialFillFor(district: Id, kind: SanitationKind): number {
  let h = 0;
  for (let i = 0; i < district.length; i++) h = (h * 31 + district.charCodeAt(i)) >>> 0;
  if (kind === 'privy-cesspit' || kind === 'septic-tank') return 28 + (h % 24);
  return 20 + (h % 16);
}

/** Idempotently create one sanitation site per non-void district without touching `game.rng`. */
export function ensureSanitationWorld(game: Game): void {
  const cur = sanitationOf(game.world);
  const nextSites: Record<Id, SanitationSiteState> = { ...cur.sites };
  let changed = false;

  for (const dist of Object.values(game.world.districts)) {
    if (dist.ground === 'open-space' || dist.ground === 'passage' || dist.id === 'the-passage') continue;
    const id = `san:${dist.id}`;
    if (nextSites[id]) continue;
    const era = inferSanitationEra(game.world, dist.id);
    const { kind, label } = sanitationKindFor(game.world, dist.id, era);
    const fill = initialFillFor(dist.id, kind);
    nextSites[id] = {
      id,
      district: dist.id,
      era,
      kind,
      label,
      fill,
      stage: 0,
      odor: fill >= 70 ? Math.min(100, Math.round((fill - 55) * 2)) : 0,
      treatedBatches: 0,
      lastEmptied: game.world.time,
      overflowing: fill >= 95,
    };
    changed = true;
  }

  if (changed) {
    game.emit('water.sanitation', { state: { sites: nextSites, lastTick: game.world.time } });
  }
}

/** Advance cesspit fill, odor, treatment stages, and realistic overflow contamination. */
export function stepSanitation(game: Game): void {
  const mode = sanitationModeOf(game);
  if (mode === 'off') return;
  const cur = sanitationOf(game.world);
  if (!Object.keys(cur.sites).length) return;

  const scale = mode === 'realistic' ? 2.2 : 0.9;
  const nextSites: Record<Id, SanitationSiteState> = {};
  const newlyOverflowed: Id[] = [];
  let changed = false;

  for (const [id, site] of Object.entries(cur.sites)) {
    let { fill, stage, odor, overflowing } = site;
    const prevOverflow = !!overflowing;

    if (site.kind === 'privy-cesspit' || site.kind === 'septic-tank') {
      fill = clampPct(fill + scale);
      odor = fill >= 70 ? Math.min(100, Math.round((fill - 55) * 2)) : Math.max(0, Math.round(odor * 0.85));
      overflowing = fill >= 95;
      if (overflowing && !prevOverflow) newlyOverflowed.push(site.district);
    } else {
      const net = netOf(game.world, site.district);
      const powered = !(net?.sewage?.powered && cutIn(game.world, net.sewage.powered));
      const backed = !!tapsOf(game.world).backed[site.district];
      if (powered && !backed) {
        if (Math.floor(game.world.time / 60) % 3 === 0) stage = ((stage + 1) % 4) as 0 | 1 | 2 | 3;
        fill = clampPct(Math.min(45, fill + (fill < 32 ? 0.8 : -0.6)));
        odor = Math.min(15, Math.max(0, Math.round(odor * 0.7)));
        overflowing = false;
      } else {
        fill = clampPct(fill + scale * 1.4);
        odor = fill >= 60 ? Math.min(100, Math.round((fill - 45) * 1.8)) : Math.min(35, odor + 4);
        overflowing = fill >= 95;
      }
    }

    if (fill !== site.fill || stage !== site.stage || odor !== site.odor || !!overflowing !== prevOverflow) {
      changed = true;
      nextSites[id] = { ...site, fill, stage, odor, overflowing };
    } else {
      nextSites[id] = site;
    }
  }

  if (changed) {
    game.emit('water.sanitation', { state: { sites: nextSites, lastTick: game.world.time } });
  }

  if (mode === 'realistic' && howOften(game) !== 'never') {
    for (const district of newlyOverflowed) {
      if (!waterOf(game.world).troubles[`foul:${district}`]) {
        breakPipe(game, `foul:${district}`, 'worn', { hours: 18 });
      }
    }
  }
}

export function receiveWasteAtDistrict(
  game: Game,
  district: Id | undefined,
  input: { urineGrams: number; solidGrams: number; fluidGrams?: number; totalGrams?: number; source?: string },
): { ok: boolean; siteId?: Id; fillDelta: number; newFill?: number } {
  const mode = sanitationModeOf(game);
  if (mode === 'off' || !district) return { ok: false, fillDelta: 0 };
  if (!sanitationAtDistrict(game.world, district)) ensureSanitationWorld(game);
  const cur = sanitationOf(game.world);
  const site = cur.sites[`san:${district}`];
  if (!site) return { ok: false, fillDelta: 0 };
  const totalGrams = Math.max(
    0,
    Number(input.totalGrams) || (Number(input.urineGrams) || 0) + (Number(input.solidGrams) || 0) + (Number(input.fluidGrams) || 0),
  );
  if (totalGrams <= 0) return { ok: false, fillDelta: 0 };
  const kg = totalGrams / 1000;
  const scale = mode === 'realistic' ? 2.4 : 1.15;
  const fillDelta = Math.max(0.05, Math.min(8, Math.round(kg * scale * 100) / 100));
  const fill = clampPct(site.fill + fillDelta);
  const odor = fill >= 70 ? Math.min(100, Math.round((fill - 55) * 2)) : site.odor;
  const overflowing = fill >= 95;
  const nextSite: SanitationSiteState = {
    ...site,
    fill,
    odor,
    overflowing,
    biologicalInputKg: Math.round(((site.biologicalInputKg ?? 0) + kg) * 1000) / 1000,
    bioReclaimCredit: Math.round(((site.bioReclaimCredit ?? 0) + kg * 0.5) * 1000) / 1000,
    lastDischargeAt: game.world.time,
  };
  game.emit('water.sanitation', { state: { sites: { ...cur.sites, [site.id]: nextSite }, lastTick: game.world.time } });
  return { ok: true, siteId: site.id, fillDelta, newFill: fill };
}

export function emptyCesspit(game: Game, who: Id, siteId: Id): { ok: boolean; reason?: string; usedLime: boolean; wage: number } {
  const cur = sanitationOf(game.world);
  const site = cur.sites[siteId];
  if (!site) return { ok: false, reason: 'Sanitation site not found.', usedLime: false, wage: 0 };
  if (site.kind !== 'privy-cesspit' && site.kind !== 'septic-tank') {
    return { ok: false, reason: 'Use treatment operations on piped works.', usedLime: false, wage: 0 };
  }

  const usedLime = (game.char(who).inventory['quicklime-sack'] ?? 0) > 0;
  if (usedLime) {
    game.give(who, 'quicklime-sack', -1);
    game.give(who, 'compost-fertilizer', 1);
    game.give(who, 'raw-sludge', 1);
  } else {
    game.give(who, 'raw-sludge', 2);
  }
  const wage = usedLime ? 28 : 18;
  pay(game, who, wage, { with: site.label, category: 'work', note: 'Cleared cesspit' });
  game.addStats(who, { 'need.energy': -12, 'need.hygiene': usedLime ? -10 : -24 });

  const nextSites = {
    ...cur.sites,
    [siteId]: { ...site, fill: 0, odor: 0, overflowing: false, lastEmptied: game.world.time },
  };
  game.emit('water.sanitation', { state: { sites: nextSites, lastTick: game.world.time } });
  if (game.char(who).isPlayer) {
    game.narrate(
      usedLime
        ? `You lime and empty ${site.label}, earning ${money(wage)} plus cured compost and sludge.`
        : `You dredge ${site.label} clean, earning ${money(wage)} and hauling away 2× Cesspit Sludge.`,
      'good',
    );
  }
  return { ok: true, usedLime, wage };
}

export function compostSludge(game: Game, who: Id): { ok: boolean; reason?: string; produced: number } {
  const inv = game.char(who).inventory;
  const sludge = inv['raw-sludge'] ?? 0;
  const lime = inv['quicklime-sack'] ?? 0;
  if (sludge >= 1 && lime >= 1) {
    game.give(who, 'raw-sludge', -1);
    game.give(who, 'quicklime-sack', -1);
  } else if (sludge >= 2) {
    game.give(who, 'raw-sludge', -2);
  } else {
    return { ok: false, reason: 'Need 2× Cesspit Sludge (or 1× Sludge + 1× Quicklime Sack).', produced: 0 };
  }
  game.give(who, 'compost-fertilizer', 2);
  if (game.content.stats.has('skill.growing')) game.addStats(who, { 'skill.growing': 1.5 });
  if (game.char(who).isPlayer) {
    game.narrate('You turn and cure the sludge into 2× Cured Compost Fertilizer ready for garden beds.', 'good');
  }
  return { ok: true, produced: 2 };
}

export function operateTreatmentStage(game: Game, who: Id, siteId: Id): { ok: boolean; reason?: string; completedCycle: boolean; wage: number } {
  const cur = sanitationOf(game.world);
  const site = cur.sites[siteId];
  if (!site) return { ok: false, reason: 'Treatment site not found.', completedCycle: false, wage: 0 };
  if (site.kind === 'privy-cesspit' || site.kind === 'septic-tank') {
    return { ok: false, reason: 'Empty this cesspit or septic tank instead.', completedCycle: false, wage: 0 };
  }

  const prevStage = site.stage;
  const completedCycle = prevStage === 3;
  const nextStage = ((prevStage + 1) % 4) as 0 | 1 | 2 | 3;
  const fill = clampPct(site.fill - 30);
  const odor = Math.max(0, Math.round(site.odor - 25));
  const overflowing = fill >= 90;
  const treatedBatches = completedCycle ? site.treatedBatches + 1 : site.treatedBatches;
  const wage = 22;

  pay(game, who, wage, { with: site.label, category: 'work', note: TREATMENT_STAGES[prevStage]! });
  game.addStats(who, { 'need.energy': -8, 'need.hygiene': -6 });

  let bioReclaimCredit = site.bioReclaimCredit ?? 0;
  if (completedCycle) {
    const bonusCompost = bioReclaimCredit >= 1 ? Math.floor(bioReclaimCredit) : 0;
    bioReclaimCredit = Math.max(0, Math.round((bioReclaimCredit - bonusCompost) * 1000) / 1000);
    game.give(who, 'compost-fertilizer', 2 + (bonusCompost > 0 ? 1 : 0));
    game.give(who, 'reclaimed-water', 1);
    if (site.era === 'industrial' || site.era === 'modern' || site.era === 'scifi') {
      game.give(who, 'biogas-canister', 1);
    }
    if (site.treatedBatches === 0) {
      const entry: LoreEntry = {
        id: `sanitation-cycle:${siteId}:${dayOf(game.world.time)}`,
        title: `Completed Cycle: ${site.label}`,
        category: 'Civic',
        body: `Processed a full 4-stage sanitation batch at ${site.label}, reclaiming water, compost fertilizer${site.era === 'industrial' || site.era === 'modern' || site.era === 'scifi' ? ', and biogas' : ''}.`,
        t: game.world.time,
      };
      game.emit('lore.add', { entry });
    }
  }

  const nextSites = {
    ...cur.sites,
    [siteId]: { ...site, stage: nextStage, fill, odor, overflowing, treatedBatches, bioReclaimCredit },
  };
  game.emit('water.sanitation', { state: { sites: nextSites, lastTick: game.world.time } });

  if (game.char(who).isPlayer) {
    game.narrate(
      completedCycle
        ? `Finished ${TREATMENT_STAGES[prevStage]} at ${site.label}! Earned ${money(wage)}, 2× Compost Fertilizer, Reclaimed Water${site.era === 'industrial' || site.era === 'modern' || site.era === 'scifi' ? ', and a Biogas Cylinder' : ''}.`
        : `Completed ${TREATMENT_STAGES[prevStage]} at ${site.label} (+${money(wage)}). Next stage: ${TREATMENT_STAGES[nextStage]}.`,
      'good',
    );
  }
  return { ok: true, completedCycle, wage };
}

export function useReclaimedWater(game: Game, who: Id): { ok: boolean; reason?: string; added: number } {
  const home = game.char(who).homeId;
  if (!home || game.char(who).location !== home) return { ok: false, reason: 'Go home to pour reclaimed water into your tank.', added: 0 };
  if ((game.char(who).inventory['reclaimed-water'] ?? 0) < 1) return { ok: false, reason: 'You do not have a Reclaimed Water Jug.', added: 0 };
  const before = keptAt(game.world, home);
  if (before >= KEPT_MOST) return { ok: false, reason: 'Your household water storage is already full.', added: 0 };
  game.give(who, 'reclaimed-water', -1);
  const after = Math.min(KEPT_MOST, before + 25);
  keepWater(game, home, after);
  const added = Math.round(after - before);
  if (game.char(who).isPlayer) game.narrate(`Poured reclaimed water into household storage (+${added} L).`, 'good');
  return { ok: true, added };
}

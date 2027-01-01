import type { Game, Id, ModApi } from '@lifesim/engine';
import { biologyProfileOf, syntheticTrainingStateOf } from './biology-profiles';
import { bodyConditioningOf, bodyZonesForCharacter } from './body-conditioning';
import type { TravelMode } from './index';
import { getSpeciesEntry, type SpeciesLowerBodyId, type SpeciesRegistryEntry } from './species-registry';
import { travelEnergyRate } from './carry';
import { physicsRulesOf } from './physics-rules';

// How strong somebody is, worked out from the body they have: what they are, how they are built, what they have trained,
// how old they are and how they are doing. Nothing is stored; an ordinary grown human comes to 1.

/** What an ordinary grown human can push with, in newtons, feet braced. */
export const HUMAN_PUSH_N = 400;

/** Something that makes `who` stronger or weaker for now. Register more with api.registry<StrengthFactor>('strength-factors'). */
export interface StrengthFactor {
  id: Id;
  label: string;
  /** Times as strong; 1 = no difference. */
  times(game: Game, who: Id): number;
}

export type Heft = 'push' | 'pull' | 'lift';

export interface Strength {
  /** Times as strong as an ordinary grown human. */
  times: number;
  /** The same without what they have trained and how they feel: their frame alone. */
  frame: number;
  /** What it comes from, the largest difference first. */
  parts: { label: string; times: number }[];
  /** "Strong", "Weak"... */
  word: string;
}

interface Look {
  speciesModel?: string;
  lowerBody?: string;
  wingMount?: string;
  armPairs?: string;
  heightPct?: string;
  buildPct?: string;
  shoulderPct?: string;
  muscleTonePct?: string;
}

/** The muscles that do most of the work, on a human plan. Other plans use the average of what they have. */
const MUSCLES: Record<Heft, Record<string, number>> = {
  push: { quads: 0.25, glutes: 0.15, calves: 0.1, 'lower-back': 0.1, abs: 0.1, chest: 0.12, shoulders: 0.1, triceps: 0.08 },
  pull: { 'upper-back': 0.2, biceps: 0.12, forearms: 0.13, 'lower-back': 0.15, quads: 0.15, glutes: 0.15, hamstrings: 0.1 },
  lift: { 'lower-back': 0.2, 'upper-back': 0.15, forearms: 0.15, biceps: 0.1, quads: 0.2, glutes: 0.2 },
};
/** How much there is to brace with, by what they stand on. */
const FOOTING: Record<SpeciesLowerBodyId, number> = {
  biped: 1,
  digitigrade: 1,
  quadruped: 2,
  serpentine: 1.2,
  arachnid: 1.25,
  'aquatic-fin': 0.8,
  'cecaelia-tentacles': 1.2,
  gelatinous: 0.7,
};
const ORDINARY_TONE = 32;
const AGELESS = new Set(['synthetic', 'undead', 'celestial', 'infernal', 'eldritch', 'fae']);

const between = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const pct = (v: unknown, or = 100) => {
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : or;
};

/** Muscle of a level (0 to 100) against an ordinary one: 0.8 to 2.1 times. */
const muscle = (level: number) => {
  const ordinary = 10 + ORDINARY_TONE * 0.65;
  return level < ordinary ? 0.8 + (0.2 * level) / ordinary : 1 + (1.1 * (level - ordinary)) / (100 - ordinary);
};

/** How strong this kind is for its frame. Kinds that don't say are judged by their stature. */
export function speciesStrength(entry: SpeciesRegistryEntry | undefined): number {
  if (!entry) return 1;
  if (entry.strength !== undefined) return entry.strength;
  const { height = 1, build = 1 } = entry.stature ?? {};
  return height ** 2 * build * FOOTING[entry.bodyPlan.lowerBody];
}

/** At their strongest until forty or so, and slowly less after. */
const ofAge = (age: number, ageless: boolean) => (ageless || age <= 40 ? 1 : Math.max(0.5, 1 - (age - 40) * 0.0095));

function trained(game: Game, who: Id, heft: Heft, tone: number): { level: number; sore: number } {
  const zones = bodyConditioningOf(game, who);
  const plan = MUSCLES[heft];
  const of = Object.keys(plan).every((z) => zones[z])
    ? Object.entries(plan)
    : bodyZonesForCharacter(game, who)
        .filter((z) => z.region !== 'systemic')
        .map((z) => [z.id, 1] as const);
  const all = of.reduce((n, [, w]) => n + w, 0) || 1;
  // What they started out with, and what they have put on since.
  const born = 10 + tone * 0.65;
  let [level, sore] = [0, 0];
  for (const [z, w] of of) {
    level += (w / all) * (born + ((100 - born) * between((zones[z]?.level ?? 10) - 10, 0, 90)) / 90);
    sore += (w / all) * (zones[z]?.fatigue ?? 0);
  }
  return { level, sore };
}

/** Hurt arms, legs or back, 0.35 to 1. */
function unhurt(game: Game, who: Id): number {
  const hurt = (
    game.world.characters[who]?.flags.medicalState as { injuries?: Record<string, { severity: number; healProgress: number }> } | undefined
  )?.injuries;
  if (!hurt) return 1;
  return Math.max(
    0.35,
    Object.values(hurt).reduce((n, i) => n - (i.severity / 3) * (1 - i.healProgress / 100) * 0.4, 1),
  );
}

/** Anything they have that wears them out counts against them: a fever, a flare, a hangover. */
function well(game: Game, who: Id): number {
  const ill = Object.keys(game.char(who).conditions).filter((id) => {
    if (!game.hasCondition(who, id)) return false;
    const def = game.content.conditions.get(id);
    return def?.tone === 'bad' && (def.drains?.['need.energy'] ?? 1) > 1;
  });
  return Math.max(0.6, 0.88 ** ill.length);
}

const WORDS: readonly [number, string][] = [
  [0.35, 'Very weak'],
  [0.75, 'Weak'],
  [1.3, 'Ordinary'],
  [1.9, 'Strong'],
  [3.2, 'Very strong'],
  [6, 'Superhuman'],
];
const wordFor = (times: number) => WORDS.find(([under]) => times < under)?.[1] ?? 'Colossal';
const round = (n: number) => Math.round(n * 100) / 100;

export function strengthOf(game: Game, who: Id, heft: Heft = 'push'): Strength {
  const c = game.char(who);
  const look = (c.flags.visualLook ?? {}) as Look;
  const entry = getSpeciesEntry(look.speciesModel);
  const plan = entry?.bodyPlan;
  const own = (v: string | undefined) => (v && v !== 'auto' ? v : undefined);

  // A body put together otherwise than its kind usually is.
  const legs = own(look.lowerBody) as SpeciesLowerBodyId | undefined;
  const kindLegs = plan?.lowerBody ?? 'biped';
  let limbs = legs ? (FOOTING[legs] ?? 1) / FOOTING[kindLegs] : 1;
  if (own(look.wingMount) === 'wing-arm' && plan?.wingMount !== 'wing-arm') limbs *= 0.6;
  const arms = Number(own(look.armPairs) ?? NaN);
  if (Number.isFinite(arms)) limbs *= between(1 + (arms - (plan?.armPairs ?? 1)) * 0.25, 0.4, 2);

  const size = (pct(look.heightPct) / 100) ** 1.6 * (pct(look.buildPct) / 100) ** 0.7 * (pct(look.shoulderPct) / 100) ** 0.3;
  const kind = speciesStrength(entry);
  const origin = entry?.recipe.origin;
  const age = ofAge(c.age, !!origin && AGELESS.has(origin));
  const frame = kind * limbs * size * age;

  const bio = biologyProfileOf(game, who);
  const grows = bio.hasOrganicMuscleGrowth || bio.canSimulateMyomerHypertrophy;
  const { level, sore } = trained(game, who, heft, pct(look.muscleTonePct, ORDINARY_TONE));
  const fit = grows ? muscle(level) : 1 + between(syntheticTrainingStateOf(game, who).servoCalibration, 0, 100) / 100;

  const energy = game.stat(who, 'need.energy');
  const parts = [
    { label: entry?.label.replace(/ \(.*/, '') ?? 'Human', times: kind },
    { label: 'Body plan', times: limbs },
    { label: 'Height and build', times: size },
    { label: 'Age', times: age },
    { label: grows ? 'Muscle and training' : 'Calibration', times: fit },
    { label: 'Injuries', times: unhurt(game, who) },
    { label: 'Illness', times: well(game, who) },
    { label: 'Sore muscles', times: grows && sore >= 70 ? 0.88 : 1 },
    { label: 'Tired', times: energy < 30 ? 0.6 + (0.4 * Math.max(0, energy)) / 30 : 1 },
    { label: 'Hungry', times: game.stat(who, 'need.food') < 15 ? 0.88 : 1 },
    ...(game.content.customRegistry<StrengthFactor>('strength-factors')?.all() ?? []).map((f) => ({ label: f.label, times: f.times(game, who) })),
  ];
  const times = round(parts.reduce((n, p) => n * Math.max(0, p.times), 1));
  return {
    times,
    frame: round(frame),
    parts: parts
      .map((p) => ({ ...p, times: round(p.times) }))
      .filter((p) => Math.abs(p.times - 1) >= 0.03)
      .sort((a, b) => Math.abs(Math.log(b.times || 0.01)) - Math.abs(Math.log(a.times || 0.01))),
    word: wordFor(times),
  };
}

/** Pulling is a little harder than pushing, and what one carries has to be held up all the time. */
const SHARE: Record<Heft, number> = { push: 1, pull: 0.9, lift: 0.85 };
/** What they can push, pull or carry with, in newtons. */
export const forceOf = (game: Game, who: Id, heft: Heft = 'push'): number =>
  strengthOf(game, who, heft).times * HUMAN_PUSH_N * SHARE[heft] * physicsRulesOf(game).strength;

/** Pushing and pulling heavy things about by hand: easily, and with all they have. */
const labour = (id: string, label: string, energy: number, fitness: number): TravelMode => ({
  id,
  label,
  order: 3,
  exposed: true,
  minutes: (km) => Math.max(5, Math.round((km * 25) / 5) * 5),
  available: () => false,
  tick: (game, who, m) =>
    game.addStats(who, {
      'skill.fitness': (fitness * m) / 60,
      'need.energy': (-travelEnergyRate(game, who, energy, true) * m) / 60,
      'need.hygiene': (-energy * 0.4 * m) / 60,
    }),
});
/** Energy an hour of it costs. */
export const LABOUR = { haul: 14, heave: 70 };
export const labourModes: readonly TravelMode[] = [labour('haul', 'Haul', LABOUR.haul, 1), labour('heave', 'Heave', LABOUR.heave, 3)];

export function registerStrength(api: ModApi): void {
  api.defineRegistry<StrengthFactor>('strength-factors');
}

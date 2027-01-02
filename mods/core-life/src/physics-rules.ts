// How things fall, hold and break in a world. Realistic worlds behave as at home, storybook ones more kindly, and a moon
// pulls less whatever the world is like. Packs add rules of their own and say which world goes by them.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { pullAt } from './grounds';

/** One way for things to behave. Registry `physics-rules`. */
export interface PhysicsRulesDef {
  id: Id;
  label: string;
  description?: string;
  /** Times the pull of the ground people are on. */
  gravity: number;
  /** Times as strong as people are anyway. */
  strength: number;
  /** Times as bouncy, and times as grippy, as the thing itself. */
  bounce: number;
  grip: number;
  /** What can fall over: everything, only what one person could carry, or nothing. */
  tips: 'all' | 'light' | 'none';
  /** What happens to what falls hard: it breaks and spills, it only spills, or nothing. */
  breaks: 'all' | 'spills' | 'none';
  /** What happens to people who trip, run into something or are hit by it: they may go down, only lose their balance, or nothing. */
  body: 'falls' | 'stumbles' | 'none';
  /** A hard knock can leave a bruise. */
  hurts: boolean;
  /** Nothing falls or rolls at all: things stay where they are put. */
  still?: true;
}
/** Which rules a world goes by when nobody has chosen. Registry `world-physics`; the id is that of a scenario. */
export interface WorldPhysicsDef {
  id: Id;
  rules: Id;
}
export type PhysicsRules = Omit<PhysicsRulesDef, 'description'>;

export const PHYSICS_RULES: readonly PhysicsRulesDef[] = [
  {
    id: 'real',
    label: 'Like real life',
    description: 'Things weigh what they weigh.',
    gravity: 1,
    strength: 1,
    bounce: 1,
    grip: 1,
    tips: 'all',
    breaks: 'all',
    body: 'falls',
    hurts: true,
  },
  {
    id: 'storybook',
    label: 'Storybook',
    description: 'Things are lighter and bounce, and nothing breaks.',
    gravity: 0.8,
    strength: 1.8,
    bounce: 1.8,
    grip: 1,
    tips: 'all',
    breaks: 'none',
    body: 'falls',
    hurts: false,
  },
  {
    id: 'easy',
    label: 'Easy',
    description: 'Everybody is very strong, big things stay upright and nothing breaks.',
    gravity: 1,
    strength: 4,
    bounce: 1,
    grip: 1,
    tips: 'light',
    breaks: 'none',
    body: 'stumbles',
    hurts: false,
  },
  {
    id: 'still',
    label: 'Off: things stay where they are put',
    gravity: 1,
    strength: 1,
    bounce: 1,
    grip: 1,
    tips: 'none',
    breaks: 'none',
    body: 'none',
    hurts: false,
    still: true,
  },
];

const OPTION = 'core-life.physics';
const BODY = 'core-life.body';
const BREAKS = 'core-life.breaks';
const AS_THE_WORLD = 'world';
/** What players can choose for people, whatever the world does with things. */
const BODIES: Record<string, Pick<PhysicsRulesDef, 'body' | 'hurts'> & { label: string }> = {
  real: { body: 'falls', hurts: true, label: 'They stumble and fall, and it can leave a bruise' },
  soft: { body: 'falls', hurts: false, label: 'They stumble and fall, and nobody is hurt' },
  stumbles: { body: 'stumbles', hurts: false, label: 'They only stumble' },
  off: { body: 'none', hurts: false, label: 'Off: nothing knocks anybody about' },
};
/** What players can choose for breaking and spilling, whatever the world does with things. */
const BREAKING: Record<string, { breaks: PhysicsRulesDef['breaks']; label: string }> = {
  all: { breaks: 'all', label: 'Like real life: glass and china break, drinks spill' },
  spills: { breaks: 'spills', label: 'Only spills: drinks spill, nothing breaks' },
  none: { breaks: 'none', label: 'Nothing breaks or spills' },
};

const within = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const oneOf = <T extends string>(v: unknown, all: readonly T[], or: T): T => (all.includes(v as T) ? (v as T) : or);

/** Rules from a pack or a file, kept to what the engine can hold steady. */
export function cleanPhysicsRules(def: Partial<PhysicsRulesDef> & { id: Id }): PhysicsRules {
  return {
    id: def.id,
    label: typeof def.label === 'string' ? def.label : def.id,
    gravity: within(def.gravity, 0, 3, 1),
    strength: within(def.strength, 0.1, 50, 1),
    bounce: within(def.bounce, 0, 3, 1),
    grip: within(def.grip, 0.05, 3, 1),
    tips: oneOf(def.tips, ['all', 'light', 'none'], 'all'),
    breaks: oneOf(def.breaks, ['all', 'spills', 'none'], 'all'),
    body: oneOf(def.body, ['falls', 'stumbles', 'none'], 'falls'),
    hurts: def.hurts !== false,
    ...(def.still === true ? { still: true as const } : {}),
  };
}

/** The rules this world goes by: what was chosen, or else what suits the world. Unknown ones count as real life. */
export function physicsRulesOf(game: Game): PhysicsRules {
  const all = game.content.customRegistry<PhysicsRulesDef>('physics-rules');
  const chosen = game.content.worldOptions.has(OPTION) ? String(game.option(OPTION)) : AS_THE_WORLD;
  const id =
    chosen === AS_THE_WORLD ? (game.content.customRegistry<WorldPhysicsDef>('world-physics')?.get(game.world.scenario)?.rules ?? 'real') : chosen;
  const rules = cleanPhysicsRules(all?.get(id) ?? PHYSICS_RULES[0]!);
  const people = game.content.worldOptions.has(BODY) ? BODIES[String(game.option(BODY))] : undefined;
  const breaking = game.content.worldOptions.has(BREAKS) ? BREAKING[String(game.option(BREAKS))] : undefined;
  if (rules.still) return rules;
  return {
    ...rules,
    ...(people ? { body: people.body, hurts: people.hurts } : {}),
    ...(breaking ? { breaks: breaking.breaks } : {}),
  };
}

/** How hard things are pulled down at a place, as a share of Earth: the rules, times the ground it is on. */
export const gravityAt = (game: Game, place: Id = game.player.location): number =>
  within(physicsRulesOf(game).gravity * pullAt(game.world, place), 0, 3, 1);

export function registerPhysicsRules(api: ModApi): void {
  const rules = api.defineRegistry<PhysicsRulesDef>('physics-rules');
  for (const def of PHYSICS_RULES) rules.add(def);
  api.defineRegistry<WorldPhysicsDef>('world-physics');
  api.worldOption({
    id: OPTION,
    anytime: true,
    label: 'How things behave',
    type: 'select',
    default: AS_THE_WORLD,
    description:
      'How heavy things are and how they fall. Realistic worlds are like real life, and magical ones a little kinder. Moons pull less either way.',
    options: [{ value: AS_THE_WORLD, label: 'As suits the world' }, ...PHYSICS_RULES.map((r) => ({ value: r.id, label: r.label }))],
  });
  api.worldOption({
    id: BODY,
    anytime: true,
    label: 'Tripping and being knocked over',
    type: 'select',
    default: AS_THE_WORLD,
    description: 'What happens to you and others when you run into furniture, or it falls on somebody. Bruises heal by themselves.',
    options: [{ value: AS_THE_WORLD, label: 'As suits the world' }, ...Object.entries(BODIES).map(([value, { label }]) => ({ value, label }))],
  });
  api.worldOption({
    id: BREAKS,
    anytime: true,
    label: 'Breaking and spilling',
    type: 'select',
    default: AS_THE_WORLD,
    description: 'Whether glass and china shatter when they fall hard, and whether drinks spill. Broken pieces can be swept up.',
    options: [{ value: AS_THE_WORLD, label: 'As suits the world' }, ...Object.entries(BREAKING).map(([value, { label }]) => ({ value, label }))],
  });
}

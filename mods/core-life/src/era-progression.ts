// Optional live era progression: lets worlds advance from one `TechAge` to the next through player research,
// breakthroughs, or accelerated time — disabled by default (`core-life.era-progression: 'off'`) so static settings
// and existing saves never shift unexpectedly.
import { type Game, type Id, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { ageOf, agesOf, type TechAge } from './ages';
import { registerActionCategory } from './navigation';

export const ERA_PROGRESS_FLAG = 'eraProgress';

export type EraProgressionMode = 'off' | 'milestone' | 'accelerated';

export interface EraProgressState {
  points: number;
  lastDay: number;
  breakthroughs: string[];
  unlockedAges: Id[];
}

export const eraProgressionMode = (game: Game): EraProgressionMode => {
  if (!game.content.worldOptions.has('core-life.era-progression')) return 'off';
  const v = game.option<string>('core-life.era-progression');
  return v === 'milestone' || v === 'accelerated' ? v : 'off';
};

export const eraTargetPoints = (mode: EraProgressionMode): number => (mode === 'accelerated' ? 40 : 100);

export function nextTechAgeOf(game: Game): TechAge | null {
  const cur = ageOf(game).order;
  const later = agesOf(game)
    .filter((a) => a.order > cur)
    .sort((a, b) => a.order - b.order);
  return later[0] ?? null;
}

const rawState = (world: World): EraProgressState => {
  const cur = world.flags[ERA_PROGRESS_FLAG] as unknown as Partial<EraProgressState> | undefined;
  return {
    points: typeof cur?.points === 'number' ? cur.points : 0,
    lastDay: typeof cur?.lastDay === 'number' ? cur.lastDay : -1,
    breakthroughs: Array.isArray(cur?.breakthroughs) ? [...cur.breakthroughs] : [],
    unlockedAges: Array.isArray(cur?.unlockedAges) ? [...cur.unlockedAges] : [],
  };
};

export function eraProgressOf(world: World, game?: Game) {
  const state = rawState(world);
  const mode: EraProgressionMode = game ? eraProgressionMode(game) : 'milestone';
  const target = eraTargetPoints(mode);
  const nextAge = game ? nextTechAgeOf(game) : null;
  return {
    ...state,
    mode,
    target,
    pct: Math.min(100, Math.round((state.points / Math.max(1, target)) * 100)),
    nextAge,
  };
}

/** Advance the world live to `nextAge`, resetting progress points and logging a Lore Codex milestone. */
export function advanceWorldEra(game: Game, nextAge: TechAge, reason: string): void {
  const cur = rawState(game.world);
  const unlockedAges = cur.unlockedAges.includes(nextAge.id) ? cur.unlockedAges : [...cur.unlockedAges, nextAge.id];
  game.emit('flag.set', { key: 'techAge', value: nextAge.id });
  game.emit('core-life.era-progress', {
    state: {
      ...cur,
      points: 0,
      lastDay: Math.floor(game.world.time / 1440),
      unlockedAges,
    },
  });
  const entry: LoreEntry = {
    id: `era-advance:${nextAge.id}`,
    title: `Dawn of the ${nextAge.label} Era`,
    category: 'History',
    body: `${reason} ${nextAge.about}`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  game.narrate(`Breakthrough! The world enters the ${nextAge.label} era — ${nextAge.about}`, 'good');
  game.interrupt(`New era unlocked: ${nextAge.label}!`);
}

/** Record progress points toward the next era; automatically advances when threshold is reached. */
export function recordEraBreakthrough(game: Game, _id: string, label: string, points: number): { advanced: boolean; newAge?: TechAge } {
  const mode = eraProgressionMode(game);
  if (mode === 'off') return { advanced: false };
  const target = eraTargetPoints(mode);
  const cur = rawState(game.world);
  const breakthroughs = cur.breakthroughs.includes(label) ? cur.breakthroughs : [...cur.breakthroughs, label];
  const next: EraProgressState = {
    ...cur,
    points: cur.points + Math.max(0, points),
    lastDay: Math.floor(game.world.time / 1440),
    breakthroughs,
  };
  game.emit('core-life.era-progress', { state: next });
  const nextAge = nextTechAgeOf(game);
  if (next.points >= target && nextAge) {
    advanceWorldEra(game, nextAge, `${label} pushed knowledge across the threshold into ${nextAge.label}.`);
    return { advanced: true, newAge: nextAge };
  }
  return { advanced: false };
}

export function registerEraProgression(api: ModApi): void {
  api.worldOption({
    id: 'core-life.era-progression',
    anytime: true,
    label: 'Live era progression',
    type: 'select',
    default: 'off',
    description: 'Whether research breakthroughs and time can advance the world into newer technology ages during play.',
    options: [
      { value: 'off', label: 'Off (fixed era)' },
      { value: 'milestone', label: 'Milestone breakthroughs' },
      { value: 'accelerated', label: 'Accelerated (every few days)' },
    ],
  });
  registerActionCategory(api, { id: 'Progress', group: 'purpose', order: 31, description: 'Research breakthroughs and era transitions' });
  api.event<{ state: EraProgressState }>({
    id: 'core-life.era-progress',
    reduce(world, d) {
      world.flags[ERA_PROGRESS_FLAG] = structuredClone(d.state) as never;
    },
  });
  api.system({
    id: 'core-life.era-tick',
    every: 1440,
    run(game) {
      const mode = eraProgressionMode(game);
      if (mode === 'off' || !nextTechAgeOf(game)) return;
      const day = Math.floor(game.world.time / 1440);
      const cur = rawState(game.world);
      if (day <= cur.lastDay) return;
      if (mode === 'accelerated') {
        recordEraBreakthrough(game, `day-${day}`, `Day ${day} civic advances`, 15);
        return;
      }
      const p = game.world.characters[game.world.playerId];
      const hasSkill = !!p && Object.entries(p.stats).some(([k, v]) => k.startsWith('skill.') && v >= 15);
      const hasSurvey = Object.keys((game.world.flags.spaceSurveys as Record<string, unknown> | undefined) ?? {}).length > 0;
      if (hasSkill || hasSurvey) {
        recordEraBreakthrough(game, `milestone-day-${day}`, 'Shared field notes and crafts', 5);
      }
    },
  });
  api.action({
    id: 'core-life.research-era',
    label: 'Research era breakthrough',
    category: 'Progress',
    description: 'Spend an hour documenting experiments and sharing techniques to advance the world’s technology age.',
    visible: (ctx) => !!ctx.actor.isPlayer && eraProgressionMode(ctx.game) !== 'off' && nextTechAgeOf(ctx.game) !== null,
    minutes: 60,
    perform(ctx) {
      const bonus = Math.floor((ctx.game.stat(ctx.actor.id, 'skill.building') + ctx.game.stat(ctx.actor.id, 'skill.charisma')) / 10);
      const gain = 25 + bonus;
      ctx.game.addStats(ctx.actor.id, { 'need.energy': -8 });
      const res = recordEraBreakthrough(ctx.game, `research-${ctx.game.world.time}`, 'Practical workshop trials', gain);
      if (!res.advanced) {
        const prog = eraProgressOf(ctx.world, ctx.game);
        ctx.game.narrate(
          `Your experiments add +${gain} points toward ${prog.nextAge?.label ?? 'the next era'} (${prog.points}/${prog.target}).`,
          'good',
        );
      }
    },
  });
}

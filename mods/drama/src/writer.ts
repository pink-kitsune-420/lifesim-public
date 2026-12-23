// An optional writer for life events (T-1604): when a writer is ready (the narrator, with a model that is answering),
// the director doesn't play its pick straight away. It hands the writer the casts it would choose from, as data (a
// write job). The writer has the model pick one and write it: the opening, two choices, what each leads to, and each
// choice's effects from a fixed menu with bounded sizes. The writer checks all of it; anything wrong and the
// director's own written pick plays instead. The model never sets a stat: effects are small deltas from the menu,
// checked here when the event is written and clamped again when it plays. With no writer ready, nothing changes.

import { money, type Game } from '@lifesim/engine';
import { MONEY, addStatsPaying } from '@lifesim/mod-core-life';
import type { StoryChoice, StoryCtx, StoryletDef } from '@lifesim/mod-story';
import type { Cast } from './situations';
import type { Valence } from './index';

/** A writer (another mod) that can write the next life event. */
export interface DramaWriterDef {
  id: string;
  /** Ready to write one now (a model answering, the option on). */
  ready(game: Game): boolean;
}

/** One of the casts the director would choose from. */
export interface WriteOption {
  situation: string;
  valence: Valence;
  cast: Cast;
}
/** The job a writer picks up (world.flags.dramaWrite). */
export interface WriteJob {
  at: number;
  options: WriteOption[];
}

// ---- the effect menu -----------------------------------------------------------------------------------------------

export type EffectKind = 'need' | 'money' | 'opinion' | 'remember';
export interface Effect {
  kind: EffectKind;
  /** need: food, energy, hygiene, fun, social. opinion: affection, trust. */
  target?: string;
  amount?: number;
}
/** What a written event may do, and how much (inclusive). */
export const EFFECT_MENU: Record<EffectKind, { targets?: string[]; min: number; max: number }> = {
  need: { targets: ['food', 'energy', 'hygiene', 'fun', 'social'], min: -20, max: 20 },
  money: { min: -40, max: 40 },
  opinion: { targets: ['affection', 'trust'], min: -6, max: 8 },
  remember: { min: 0, max: 0 },
};
/** At most this many effects per choice. */
export const MAX_EFFECTS = 3;

/** What is wrong with a choice's effects (none: fine). `withSomeone`: an opinion needs a person. */
export function effectIssues(effects: unknown, withSomeone: boolean): string[] {
  if (!Array.isArray(effects)) return ['effects-not-a-list'];
  const out: string[] = [];
  if (effects.length > MAX_EFFECTS) out.push('too-many-effects');
  for (const e of effects as Effect[]) {
    const menu = EFFECT_MENU[e?.kind as EffectKind];
    if (!menu) {
      out.push(`unknown-effect:${String(e?.kind)}`);
      continue;
    }
    if (menu.targets && !menu.targets.includes(String(e.target))) out.push(`unknown-target:${e.kind}:${String(e.target)}`);
    if (e.kind === 'opinion' && !withSomeone) out.push('opinion-without-person');
    if (e.kind !== 'remember') {
      if (typeof e.amount !== 'number' || !Number.isInteger(e.amount)) out.push(`amount-not-integer:${e.kind}`);
      else if (e.amount < menu.min || e.amount > menu.max) out.push(`out-of-bounds:${e.kind}:${e.amount}`);
    }
  }
  return out;
}

const clamp = (e: Effect) => {
  const m = EFFECT_MENU[e.kind];
  return Math.max(m.min, Math.min(m.max, Math.round(e.amount ?? 0)));
};
const parse = (s: string | undefined): Effect[] => {
  try {
    const v = JSON.parse(s ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Effect[]) : [];
  } catch {
    return [];
  }
};
const spend = (effects: Effect[]) => effects.filter((e) => e.kind === 'money' && (e.amount ?? 0) < 0).reduce((n, e) => n - clamp(e), 0);

/** Play a choice's effects: only menu effects, clamped to their bounds (again), through events. */
function apply(c: StoryCtx, effects: Effect[], outcome: string): void {
  const me = c.actor.id;
  const stats: Record<string, number> = {};
  for (const e of effects.slice(0, MAX_EFFECTS)) {
    const m = EFFECT_MENU[e.kind];
    if (!m || (m.targets && !m.targets.includes(String(e.target)))) continue;
    if (e.kind === 'need') stats[`need.${e.target}`] = (stats[`need.${e.target}`] ?? 0) + clamp(e);
    else if (e.kind === 'money') stats[MONEY] = (stats[MONEY] ?? 0) + clamp(e);
    else if (e.kind === 'opinion' && c.with && !c.timedOut) c.game.relate(c.with, me, { [`rel.${e.target}`]: clamp(e) });
    else if (e.kind === 'remember') c.game.remember(me, c.with ? [c.with] : [], outcome, { kind: 'life', salience: 4 });
  }
  if (Object.keys(stats).length)
    addStatsPaying(c.game, me, stats, {
      with: c.with ? c.game.char(c.with).name : c.game.place(c.game.player.location).name,
      category: (stats[MONEY] ?? 0) > 0 ? 'windfall' : c.with ? 'gifts and favours' : 'shopping',
      note: c.vars.title,
    });
}

const choice = (id: 'a' | 'b'): StoryChoice => ({
  id,
  label: (c) => c.vars[`label_${id}`] ?? (id === 'a' ? 'Go along with it' : 'Let it pass'),
  available: (c) => {
    const cost = spend(parse(c.vars[`effects_${id}`]));
    return !cost || c.game.stat(c.actor.id, MONEY) >= cost || `You can't spare ${money(cost, { compact: true })}.`;
  },
  ...(id === 'b' ? { fallback: true } : {}),
  choose(c) {
    const outcome = c.vars[`outcome_${id}`] ?? '';
    apply(c, parse(c.vars[`effects_${id}`]), outcome);
    return outcome ? { text: outcome } : {};
  },
});

/** A written event: all its words and effects are in its vars (from the `drama.event` that started it). */
export const WRITTEN_STORY: StoryletDef = {
  id: 'drama.written',
  title: (c) => c.vars.title ?? 'Something happens',
  picture: (c) => c.vars.picture ?? '',
  steps: { start: { text: (c) => c.vars.text ?? '', choices: [choice('a'), choice('b')] } },
};

// ---- the job -------------------------------------------------------------------------------------------------------

/** How long a job may wait for its writer before the director plays its own pick. */
export const WRITE_WAIT = 60;
export const writeJob = (game: Game): WriteJob | undefined => game.world.flags.dramaWrite as unknown as WriteJob | undefined;
export const writers = (game: Game) => game.content.customRegistry<DramaWriterDef>('drama-writers')?.all() ?? [];
export const writerReady = (game: Game) => writers(game).some((w) => w.ready(game));

/** What a writer hands back. */
export interface Written {
  /** Index into the job's options. */
  pick: number;
  title: string;
  text: string;
  choices: { label: string; outcome: string; effects: Effect[] }[];
}

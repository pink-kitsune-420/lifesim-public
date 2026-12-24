// Curses: something laid on a person that lasts until it wears off or somebody lifts it. Each is a condition like any
// other, so moods, needs and menus feel it, and it may change how they fight as well.
import type { ConditionDef, Game, Id, ModApi } from '@lifesim/engine';
import type { FightEffect, Footing } from '@lifesim/mod-combat';

export interface CurseDef {
  id: Id;
  label: string;
  description: string;
  hours: number;
  /** What it does to daily life. */
  life?: Pick<ConditionDef, 'mood' | 'gains' | 'drains' | 'impressions' | 'minutes'>;
  /** What it leaves of someone in a fight. */
  fight?: Partial<Footing>;
  /** Too slight to count as a curse: it wears off by itself and nobody lifts it. */
  slight?: boolean;
}

export const CURSES: readonly CurseDef[] = [
  {
    id: 'weakness',
    label: 'Weakness laid on you',
    description: 'Your arms are heavy and tire at once.',
    hours: 24,
    life: { mood: -4, drains: { 'need.energy': 1.35 } },
    fight: { power: 0.65, breath: 0.7 },
  },
  {
    id: 'stumbling',
    label: 'Stumbling laid on you',
    description: 'You trip on level ground and drop what you pick up.',
    hours: 24,
    life: { mood: -4, minutes: { '*': 1.15 } },
    fight: { legs: 0.6, skill: 0.75 },
  },
  {
    id: 'misfortune',
    label: 'Misfortune laid on you',
    description: 'Nothing goes quite right, and people notice.',
    hours: 72,
    life: { mood: -8, gains: { '*': 0.8 }, impressions: { general: -4 } },
    fight: { skill: 0.85 },
  },
  {
    id: 'chill',
    label: 'Chilled to the bone',
    description: 'Your legs are stiff with cold.',
    hours: 0.5,
    fight: { legs: 0.5, breath: 0.8 },
    slight: true,
  },
];

export const conditionOf = (curse: Id): Id => `curse.${curse}`;
const all = (game: Game) => game.content.customRegistry<CurseDef>('curses')?.all() ?? [];
export const curseById = (game: Game, id: Id) => game.content.customRegistry<CurseDef>('curses')?.get(id);
/** What has been laid on someone. */
export const cursesOn = (game: Game, who: Id): CurseDef[] =>
  all(game).filter((c) => game.content.conditions.has(conditionOf(c.id)) && game.hasCondition(who, conditionOf(c.id)));

/** Add a curse of your own: other mods and packs call this from their setup. */
export function registerCurse(api: ModApi, c: CurseDef): void {
  api.registry<CurseDef>('curses').add(c);
  api.condition({
    id: conditionOf(c.id),
    label: c.label,
    description: c.description,
    tone: 'bad',
    category: 'physical',
    remedyHint: c.slight ? 'It wears off by itself, sooner by a fire.' : 'It fades with time, or somebody who knows how can lift it.',
    ...c.life,
  });
}

/** What curses leave of someone in a fight. */
export const CURSED_FIGHTER: FightEffect = {
  id: 'curses',
  of(game, who) {
    const on = cursesOn(game, who).flatMap((c) => c.fight ?? []);
    if (!on.length) return null;
    const out: Partial<Footing> = {};
    for (const f of on) for (const [k, v] of Object.entries(f) as [keyof Footing, number][]) out[k] = (out[k] ?? 1) * v;
    return out;
  },
};

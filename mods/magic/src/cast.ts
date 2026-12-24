// Knowing spells, having the strength for them, and casting them.
import type { Game, Id } from '@lifesim/engine';
import { boutOf, fallenOf, type Side } from '@lifesim/mod-combat';
import { applySpell, type CastCtx } from './effects';
import type { Aim, SpellDef } from './spells';
import { asKnownHere, rarityOf, strengthOf, themeOf } from './themes';

export const MAGIC = 'skill.magic';
export const magicSkill = (game: Game, who: Id): number => {
  const c = game.world.characters[who];
  if (!c) return 0;
  // People who aren't simulated in full have what their setting says they have.
  return Math.max(Number(c.flags.magicSkill ?? 0), game.content.stats.has(MAGIC) ? (c.stats[MAGIC] ?? 0) : 0);
};

/** Every spell there is in this world, under the names it has here. */
export const spellsHere = (game: Game): SpellDef[] =>
  (game.content.customRegistry<SpellDef>('spells')?.all() ?? []).flatMap((s) => asKnownHere(game, s) ?? []);
export const spellHere = (game: Game, id: Id): SpellDef | null => {
  const s = game.content.customRegistry<SpellDef>('spells')?.get(id);
  return s ? asKnownHere(game, s) : null;
};
const idsOf = (game: Game, who: Id): Id[] => (game.world.characters[who]?.flags.spells as Id[] | undefined) ?? [];
export const spellsOf = (game: Game, who: Id): SpellDef[] => idsOf(game, who).flatMap((id) => spellHere(game, id) ?? []);
export const knows = (game: Game, who: Id, spell: Id): boolean => idsOf(game, who).includes(spell);
export function learn(game: Game, who: Id, spell: Id): void {
  if (!knows(game, who, spell)) game.setFlag(who, 'spells', [...idsOf(game, who), spell]);
}

// ---- What casting draws on

interface Focus {
  v: number;
  at: number;
}
/** Points that come back in an hour. */
const COMES_BACK = 9;
export function focusOf(game: Game, who: Id): number {
  const f = game.world.characters[who]?.flags.focus as unknown as Focus | undefined;
  return f ? Math.min(100, f.v + ((game.world.time - f.at) / 60) * COMES_BACK) : 100;
}
function spend(game: Game, who: Id, n: number): void {
  const v = Math.max(0, focusOf(game, who) - n);
  game.setFlag(who, 'focus', v >= 100 ? null : ({ v: Math.round(v * 10) / 10, at: game.world.time } as never));
}

/** Why someone can't cast that now, or null. */
export function cantCast(game: Game, who: Id, s: SpellDef): string | null {
  if (rarityOf(game) === 'none') return 'There is no such thing here.';
  if (fallenOf(game.world.characters[who])) return 'You are in no state for it.';
  if (focusOf(game, who) < s.cost) return `Not enough ${themeOf(game).energy} left.`;
  return null;
}

/** How likely it is to work. */
export const chanceOf = (skill: number, level: number): number => Math.max(0.3, Math.min(0.98, 0.78 + (skill - level) * 0.011));

export interface CastResult {
  worked: boolean;
  /** What happened, in pieces. */
  did: string[];
  ctx: CastCtx | null;
}

/** Cast something at someone. The caller says whether it may be tried at all; this decides whether it works. */
export function cast(game: Game, by: Id, spell: SpellDef, on: Id, side: Side | null = null): CastResult {
  const skill = magicSkill(game, by);
  const worked = game.rng.next() < chanceOf(skill, spell.level);
  // Getting it wrong still costs something.
  spend(game, by, worked ? spell.cost : spell.cost * 0.5);
  if (game.world.characters[by]?.isPlayer && game.content.stats.has(MAGIC)) {
    const room = Math.max(0.1, 1 - Math.max(0, skill - spell.level) / 45);
    game.addStats(by, { [MAGIC]: Math.round((worked ? 0.9 : 0.5) * room * 10) / 10 });
  }
  if (!worked) return { worked, did: [], ctx: null };
  const ctx: CastCtx = { game, by, on, spell, strength: strengthOf(game, skill), side };
  return { worked, did: applySpell(ctx), ctx };
}

/** The bout someone is in, and which of the two they are. */
export function sideOf(game: Game, who: Id): Side | null {
  const b = boutOf(game.world);
  return b?.who === who ? 'you' : b?.foe === who ? 'them' : null;
}
export const canAim = (s: SpellDef, aim: Aim): boolean => s.aims.includes(aim);

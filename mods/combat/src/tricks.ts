// Anything someone can do in a fight besides striking and guarding: a spell, a thrown bottle, a gadget. Mods add their
// own through the `fight-tricks` registry; menus, live views and the other side all use them the same way.
import type { Game, Id, ModApi } from '@lifesim/engine';
import { boutOf, type Ending, type Side } from './bout';

export interface Trick {
  /** Unique among everything they could do: `<source>:<own key>`. */
  key: string;
  label: string;
  /** Seconds it takes; being hit in that time spoils it. */
  seconds: number;
  /** Short note for a button: what it costs. */
  note?: string;
  /** Why not right now. */
  reason?: string | null;
  /** Done to the other one, or to themselves. */
  at: 'foe' | 'self';
  /** How a view shows it. */
  look?: string;
  tint?: string;
}
export interface TrickResult {
  said: string;
  /** It did something. */
  worked: boolean;
  winner?: Side;
  ending?: Ending;
  /** Metres it pushes the other one back. */
  push?: number;
}
export interface TrickSource {
  id: Id;
  /** What `who` could do right now, in this bout. */
  options(game: Game, who: Id, side: Side): Trick[];
  use(game: Game, side: Side, key: string): TrickResult;
}

export const registerTricks = (api: ModApi): void => void api.defineRegistry<TrickSource>('fight-tricks');
const sources = (game: Game) => game.content.customRegistry<TrickSource>('fight-tricks')?.all() ?? [];

export function tricksFor(game: Game, side: Side): Trick[] {
  const bout = boutOf(game.world);
  if (!bout) return [];
  const who = side === 'you' ? bout.who : bout.foe;
  if (!game.world.characters[who]) return [];
  return sources(game).flatMap((s) => s.options(game, who, side).map((t) => ({ ...t, key: `${s.id}:${t.key}` })));
}

export function useTrick(game: Game, side: Side, key: string): TrickResult {
  const cut = key.indexOf(':');
  const source = sources(game).find((s) => s.id === key.slice(0, cut));
  const trick = tricksFor(game, side).find((t) => t.key === key);
  if (!source || !trick) return { said: 'Nothing happens.', worked: false };
  if (trick.reason) return { said: trick.reason, worked: false };
  return source.use(game, side, key.slice(cut + 1));
}

/** Something the other one does in place of a stroke, now and then. */
export function theirTrick(game: Game, roll: number): Trick | null {
  const can = tricksFor(game, 'them').filter((t) => !t.reason);
  return can.length && roll < 0.3 ? can[Math.floor((roll / 0.3) * can.length)]! : null;
}

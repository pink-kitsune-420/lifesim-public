// Making a thing: what is missing, how likely it is to come out, and what is left when it doesn't.
import type { ActionCtx, Game, Id } from '@lifesim/engine';
import { runsNow, useCharge } from '@lifesim/mod-core-life';
import { MAKING, POWER_TOOLS, type CraftingRecipe, type Need, type RecipeSource, type SalvageDef } from './recipes';

const all = <T extends { id: string }>(game: Game, registry: string): readonly T[] => game.content.customRegistry<T>(registry)?.all() ?? [];
export const recipesOf = (game: Game) => all<CraftingRecipe>(game, 'crafting-recipes');
export const recipeOf = (game: Game, id: Id) => game.content.customRegistry<CraftingRecipe>('crafting-recipes')?.get(id);
export type Rules = 'easy' | 'usual' | 'exacting';
const rules = (game: Game) => game.option<Rules>('crafting.rules');

const learned = (game: Game, who: Id): Id[] => (game.char(who).flags.recipes as Id[] | undefined) ?? [];
/** Whether they know how it is done. */
export const knowsHow = (game: Game, who: Id, r: CraftingRecipe): boolean => !r.secret || learned(game, who).includes(r.id);
export function teachRecipe(game: Game, who: Id, id: Id): void {
  if (!learned(game, who).includes(id)) game.setFlag(who, 'recipes', [...learned(game, who), id]);
}

const real = (game: Game, n: Need) => !!n.tag || game.content.items.has(n.item!);
/** Whether it belongs in this world, and everything it speaks of exists here. */
export function belongs(game: Game, who: Id, r: CraftingRecipe): boolean {
  const kit = String(game.world.flags.worldKit ?? 'modern');
  if (r.kits && !r.kits.includes(kit)) return false;
  return game.content.items.has(r.makes.item) && [...r.needs, ...(r.tools ?? [])].every((n) => real(game, n)) && (r.heard?.(game, who) ?? true);
}

export const needLabel = (game: Game, n: Need): string =>
  n.label ?? (n.item ? (game.content.items.get(n.item)?.label ?? n.item).toLowerCase() : n.tag!.split(':').at(-1)!.replace(/-/g, ' '));
/** What they carry that would do, the least valuable first. */
function carried(game: Game, who: Id, n: Need): [Id, number][] {
  const has = Object.entries(game.char(who).inventory).filter(([, k]) => k > 0);
  if (n.item) return has.filter(([id]) => id === n.item);
  const item = (id: Id) => game.content.items.get(id);
  return has.filter(([id]) => item(id)?.tags.includes(n.tag!)).sort(([a], [b]) => (item(a)!.price ?? 0) - (item(b)!.price ?? 0) || (a < b ? -1 : 1));
}
export const holding = (game: Game, who: Id, n: Need): number => carried(game, who, n).reduce((sum, [, k]) => sum + k, 0);

/** Exactly what would be used up, or null when there isn't enough. Two needs never count the same thing twice. */
export function wouldUse(game: Game, who: Id, needs: readonly Need[]): Record<Id, number> | null {
  const use: Record<Id, number> = {};
  // Particular things first, so "any cloth" doesn't take the one that was asked for by name.
  for (const n of [...needs].sort((a, b) => Number(!!b.item) - Number(!!a.item))) {
    let left = n.n ?? 1;
    for (const [id, k] of carried(game, who, n)) {
      const take = Math.min(left, k - (use[id] ?? 0));
      if (take > 0) use[id] = (use[id] ?? 0) + take;
      left -= Math.max(0, take);
    }
    if (left > 0) return null;
  }
  return use;
}

/** Whether this is somewhere it can be done. */
export function placeFor(game: Game, who: Id, r: Pick<CraftingRecipe, 'at'>): boolean {
  if (!r.at) return true;
  const p = game.world.places[game.char(who).location];
  return !!p && r.at.some((t) => p.tags.includes(t) || p.kind === t || (p.rooms ?? []).some((room) => room.tags?.includes(t)));
}
const PLACES: Record<string, string> = { workshop: 'a workshop', kitchen: 'a kitchen', clinic: 'a clinic', lab: 'a laboratory', smithy: 'a smithy' };
const placeName = (r: CraftingRecipe) => r.at!.map((t) => PLACES[t] ?? `a ${t}`).join(' or ');

const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''));
/** What stands in the way, in words, or null when nothing does. */
export function missingFor(game: Game, who: Id, r: CraftingRecipe): string | null {
  if (!placeFor(game, who, r)) return `You need ${placeName(r)} for this.`;
  if (rules(game) !== 'easy') for (const a of r.able ?? []) if (game.stat(who, a.stat) < a.min) return a.reason;
  const tools = (r.tools ?? []).filter((n) => !holding(game, who, n)).map((n) => needLabel(game, n));
  if (tools.length) return `You need ${list(tools)}.`;
  const short = r.needs.flatMap((n) => {
    const gap = (n.n ?? 1) - holding(game, who, n);
    return gap > 0 ? [`${gap === 1 ? '' : `${gap} `}${(n.n ?? 1) > 1 ? 'more ' : ''}${needLabel(game, n)}`] : [];
  });
  if (short.length) return `You need ${list(short)}.`;
  return wouldUse(game, who, r.needs) ? null : 'You need more to make this with.';
}

const skillOf = (r: CraftingRecipe) => r.skill ?? MAKING;
/** 0 to 1: the chance that it is spoiled. */
export function spoilChance(game: Game, who: Id, r: CraftingRecipe): number {
  if (rules(game) === 'easy') return 0;
  const gap = Math.max(0, (r.hard ?? 0) - game.stat(who, skillOf(r)));
  return Math.min(0.75, (gap / 100) * (rules(game) === 'exacting' ? 1.6 : 1));
}
/** The power tools they would use for it: on wood and metal, whichever ones still run. */
const powerTools = (game: Game, who: Id, r: CraftingRecipe): Id[] =>
  r.needs.some((n) => n.tag === 'material:wood' || n.tag === 'material:metal')
    ? POWER_TOOLS.filter((t) => (game.char(who).inventory[t.id] ?? 0) > 0 && runsNow(game, who, t.id)).map((t) => t.id)
    : [];
export const minutesFor = (game: Game, who: Id, r: CraftingRecipe): number =>
  Math.max(5, Math.round((r.minutes * 0.65 ** powerTools(game, who, r).length * (1.15 - Math.min(100, game.stat(who, skillOf(r))) / 220)) / 5) * 5);

/** Sit down and do it. True if there is something to show for it. */
export function make(game: Game, who: Id, r: CraftingRecipe): boolean {
  const use = wouldUse(game, who, r.needs);
  if (!use) return false;
  // They run for a part of the time; the rest is measuring.
  const minutes = minutesFor(game, who, r);
  for (const id of powerTools(game, who, r)) useCharge(game, who, id, minutes * 0.4);
  const spoiled = game.rng.next() < spoilChance(game, who, r);
  // A spoiled piece wastes about half of what went in, and teaches more.
  for (const [id, n] of Object.entries(use)) {
    const lost = spoiled ? Math.ceil(n / 2) : n;
    game.give(who, id, -lost);
  }
  const { hard = 0 } = r;
  const gap = Math.max(0, hard + 12 - game.stat(who, skillOf(r)));
  if (game.content.stats.has(skillOf(r))) game.addStats(who, { [skillOf(r)]: Math.min(3, 0.3 + gap * 0.05) * (spoiled ? 1.3 : 1) });
  if (spoiled) {
    game.narrate(`${r.label}: no. Not this time. About half of what went into it can still be used.`, 'warn');
    return false;
  }
  const n = r.makes.n ?? 1;
  game.give(who, r.makes.item, n);
  const what = game.content.items.require(r.makes.item).label;
  game.narrate(`${r.says ? `${r.says} ` : ''}${n > 1 ? `${what}, ${n} of them.` : `${what}: done.`}`, 'good');
  return true;
}

/** What they carry that comes apart. */
export function comesApart(game: Game, who: Id): { item: Id; def: SalvageDef }[] {
  return Object.entries(game.char(who).inventory).flatMap(([item, n]) => {
    const tags = game.content.items.get(item)?.tags ?? [];
    const def = n > 0 && all<SalvageDef>(game, 'salvage').find((s) => (s.item ? s.item === item : tags.includes(s.tag!)));
    return def ? [{ item, def }] : [];
  });
}

/** Who and what here could show them something new. */
export function lessons(ctx: Pick<ActionCtx, 'game' | 'actor' | 'place'>): { source: RecipeSource; recipe: CraftingRecipe }[] {
  const { game, actor, place } = ctx;
  const here = new Set(game.presentAt(place.id, actor.id).map((c) => c.id));
  return all<RecipeSource>(game, 'recipe-sources')
    .filter((s) => (s.item ? game.has(actor.id, s.item) > 0 : s.who ? here.has(s.who) : s.place === place.id))
    .flatMap((source) =>
      source.recipes.flatMap((id) => {
        const recipe = recipeOf(game, id);
        return recipe && belongs(game, actor.id, recipe) && !knowsHow(game, actor.id, recipe) ? [{ source, recipe }] : [];
      }),
    );
}

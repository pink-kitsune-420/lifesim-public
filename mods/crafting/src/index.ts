// Crafting: making things out of other things, and taking them apart again. Setting-free: worlds and other mods add
// their own recipes, materials, salvage and teachers through registries, and every part of it is only data.
import { SLOTS, type ActionCtx, type Game, type Id, type ModDefinition, type Panel } from '@lifesim/engine';
import { registerActionCategory, type Rechargeable } from '@lifesim/mod-core-life';
import {
  belongs,
  comesApart,
  holding,
  knowsHow,
  lessons,
  make,
  minutesFor,
  missingFor,
  needLabel,
  recipeOf,
  recipesOf,
  spoilChance,
  teachRecipe,
} from './make';
import {
  MADE,
  MAKING,
  MATERIALS,
  POWER_TOOLS,
  RECIPES,
  SALVAGE,
  TOOLS,
  type CraftingRecipe,
  type Need,
  type RecipeSource,
  type SalvageDef,
} from './recipes';

export * from './make';
export * from './recipes';

const on = (game: Game) => game.option<boolean>('crafting.on');
const free = (ctx: ActionCtx) => !!ctx.actor.isPlayer && on(ctx.game);
/** Everything they could think of making here and now, the possible ones first. */
export const repertoire = (game: Game, who: Id): CraftingRecipe[] => recipesOf(game).filter((r) => belongs(game, who, r) && knowsHow(game, who, r));

const needs = (game: Game, who: Id, list: readonly Need[]) =>
  list.map((n) => `${needLabel(game, n)} ${Math.min(holding(game, who, n), 99)}/${n.n ?? 1}`).join(', ');
const ofVariant = (ctx: ActionCtx) => recipeOf(ctx.game, ctx.variant!.key)!;
const lessonOf = (ctx: ActionCtx) => lessons(ctx).find((l) => `${l.source.id}>${l.recipe.id}` === ctx.variant!.key);
const toolsFor = (ctx: ActionCtx, tools: readonly Need[] = []) => tools.find((n) => !holding(ctx.game, ctx.actor.id, n));

export const crafting: ModDefinition = {
  id: 'crafting',
  name: 'Crafting',
  version: '0.1.0',
  description:
    'Make things out of what you find, take old ones apart, and learn how from people and notebooks. Every world can have recipes of its own.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['items', 'skills'],
  setup(api) {
    api.worldOption({
      id: 'crafting.on',
      anytime: true,
      label: 'Crafting',
      type: 'boolean',
      default: true,
      description: 'Making things by hand out of materials, and taking things apart for them.',
    });
    api.worldOption({
      id: 'crafting.rules',
      anytime: true,
      label: 'How hard making things is',
      type: 'select',
      default: 'usual',
      options: [
        { value: 'easy', label: 'Easy: it always works' },
        { value: 'usual', label: 'Usual: skill matters' },
        { value: 'exacting', label: 'Exacting: a lot gets spoiled' },
      ],
      description: 'Whether you need the skill for something, and how often beginners spoil it.',
    });
    const recipes = api.defineRegistry<CraftingRecipe>('crafting-recipes');
    for (const r of RECIPES) recipes.add(r);
    const salvage = api.defineRegistry<SalvageDef>('salvage');
    for (const s of SALVAGE) salvage.add(s);
    api.defineRegistry<RecipeSource>('recipe-sources');
    for (const i of [...MATERIALS, ...TOOLS, ...MADE]) if (!api.content.items.has(i.id)) api.item(i);
    for (const { runs, hours, ...item } of POWER_TOOLS) {
      api.item(item);
      api.registry<Rechargeable>('rechargeables').add({ id: item.id, label: `the ${item.label.toLowerCase()}`, runs, hours });
    }
    registerActionCategory(api, { id: 'Crafting', group: 'living', order: 95, description: 'Making things, and taking them apart' });
    api.stat({ id: MAKING, label: 'Making things', kind: 'skill', skill: { category: 'Creative' }, min: 0, max: 100, initial: 0, format: 'level' });

    /** Those with something of what they need to hand. The rest are on the Crafting page under Me. */
    const inReach = (ctx: ActionCtx) =>
      repertoire(ctx.game, ctx.actor.id).filter((r) => r.needs.some((n) => holding(ctx.game, ctx.actor.id, n) >= (n.n ?? 1)));
    api.action({
      id: 'crafting.make',
      label: 'Make something',
      category: 'Crafting',
      visible: (ctx) => free(ctx) && inReach(ctx).length > 0,
      variants: (ctx) =>
        inReach(ctx).map((r) => {
          const spoil = Math.round(spoilChance(ctx.game, ctx.actor.id, r) * 100);
          return {
            key: r.id,
            label: `Make: ${r.label.toLowerCase()}`,
            description: [r.description, `Uses ${needs(ctx.game, ctx.actor.id, r.needs)}.`, spoil ? `${spoil}% chance of spoiling it.` : '']
              .filter(Boolean)
              .join(' '),
          };
        }),
      available: (ctx) => missingFor(ctx.game, ctx.actor.id, ofVariant(ctx)) ?? true,
      minutes: (ctx) => (ctx.variant ? minutesFor(ctx.game, ctx.actor.id, ofVariant(ctx)) : 30),
      perform: (ctx) => void make(ctx.game, ctx.actor.id, ofVariant(ctx)),
    });
    api.action({
      id: 'crafting.salvage',
      label: 'Take something apart',
      category: 'Crafting',
      visible: (ctx) => free(ctx) && comesApart(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) =>
        comesApart(ctx.game, ctx.actor.id).map(({ item, def }) => ({
          key: item,
          label: `Take apart: ${ctx.game.content.items.require(item).label.toLowerCase()}`,
          description: `For ${Object.entries(def.gives)
            .map(([id, n]) => `${n} × ${(ctx.game.content.items.get(id)?.label ?? id).toLowerCase()}`)
            .join(', ')}.`,
        })),
      available(ctx) {
        const def = comesApart(ctx.game, ctx.actor.id).find((s) => s.item === ctx.variant!.key)?.def;
        const lacks = toolsFor(ctx, def?.tools);
        return lacks ? `You need ${needLabel(ctx.game, lacks)}.` : !!def;
      },
      minutes: (ctx) => comesApart(ctx.game, ctx.actor.id).find((s) => s.item === ctx.variant?.key)?.def.minutes ?? 15,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const it = comesApart(g, actor.id).find((s) => s.item === ctx.variant!.key)!;
        g.give(actor.id, it.item, -1);
        for (const [id, n] of Object.entries(it.def.gives)) if (g.content.items.has(id)) g.give(actor.id, id, n);
        g.addStats(actor.id, { [MAKING]: 0.2 });
        g.narrate(`${g.content.items.require(it.item).label}: in pieces, and most of them useful.`, 'info');
      },
    });
    api.action({
      id: 'crafting.learn',
      label: 'Learn how it is made',
      category: 'Crafting',
      visible: (ctx) => free(ctx) && lessons(ctx).length > 0,
      variants: (ctx) =>
        lessons(ctx).map(({ source, recipe }) => ({
          key: `${source.id}>${recipe.id}`,
          label: `Learn: ${recipe.label.toLowerCase()}`,
          description: source.who ? `${ctx.game.displayName(ctx.actor.id, source.who)} can show you.` : `From ${source.label ?? 'the notes'}.`,
        })),
      available(ctx) {
        const need = lessonOf(ctx)?.source.needs;
        return !need || ctx.game.stat(ctx.actor.id, need.stat) >= need.min || need.reason;
      },
      minutes: (ctx) => (ctx.variant ? (lessonOf(ctx)?.source.minutes ?? 30) : 30),
      perform(ctx) {
        const l = lessonOf(ctx);
        if (!l) return;
        const { game: g, actor } = ctx;
        teachRecipe(g, actor.id, l.recipe.id);
        if (l.source.who) g.relate(l.source.who, actor.id, { 'rel.familiarity': 3, 'rel.affection': 1 });
        g.narrate(`${l.source.says ? `${l.source.says} ` : ''}You know how to make ${l.recipe.label.toLowerCase()} now.`, 'good');
      },
    });

    api.panel({
      id: 'crafting.you',
      slot: SLOTS.me,
      order: 58,
      render(game, ctx) {
        if (!on(game)) return null;
        const who = ctx.viewer;
        const known = repertoire(game, who).map((r) => ({ r, missing: missingFor(game, who, r) }));
        if (!known.length) return null;
        known.sort((a, b) => Number(!!a.missing) - Number(!!b.missing));
        const blocks: Panel['blocks'] = [
          {
            type: 'list',
            items: known.map(({ r, missing }) => ({ text: r.label, note: missing ? needs(game, who, r.needs) : 'you can make this now' })),
          },
        ];
        return { title: 'Crafting', blocks };
      },
    });
  },
};

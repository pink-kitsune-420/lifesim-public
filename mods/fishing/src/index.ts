// Fishing: cast from a bank, a jetty or a boat, wait, strike and bring it in. What bites depends on the water, how
// deep it is and the hour. Setting-free: quays and bathing places have water by their tags, and a setting lists others.
import { SLOTS, type ActionCtx, type Game, type Id, type ModDefinition, type Panel, type RecipeDef } from '@lifesim/engine';
import { registerActionCategory, say, type TradeGoods } from '@lifesim/mod-core-life';
import { BAIT, FILLET, FISH, fishItem, itemOfFish, ROD, TACKLE, type FishKind } from './fish';
import {
  biteChance,
  bookOf,
  fishHere,
  isRunning,
  lineOf,
  pullOn,
  waitFor,
  waterHere,
  type Caught,
  type FishingWater,
  type Line,
  type Pull,
} from './line';

export * from './fish';
export * from './line';

const RECIPES: readonly RecipeDef[] = [
  { id: 'recipe.fried-fish', label: 'Fried Fish', category: 'Dinner', description: 'Dusted, dropped in hot butter and left alone until it lets go of the pan.', ingredients: { [FILLET]: 1, 'ing.butter': 1 }, appliance: 'appliance:stovetop', minutes: 15, difficulty: 16, food: 46, fun: 9, energy: 7, portions: 1, dishes: 1 },
  { id: 'recipe.fishermans-stew', label: 'Fisherman’s Stew', category: 'Dinner', description: 'Whatever came up, with potatoes and onions. It feeds a boat.', ingredients: { [FILLET]: 2, 'ing.potatoes': 1, 'ing.onions': 1 }, appliance: 'appliance:stovetop', minutes: 40, difficulty: 22, food: 62, fun: 10, energy: 8, portions: 3, dishes: 1 },
]; // prettier-ignore

const kilos = (kg: number) => (kg < 1 ? `${Math.round(kg * 100) * 10} g` : `${kg.toFixed(1)} kg`);
const kindsOf = (game: Game) => game.content.customRegistry<FishKind>('fish');
const known = (game: Game, id: Id) => kindsOf(game)!.require(id);

/** Set the hook: it is on. */
export function hookFish(game: Game, who: Id): boolean {
  const line = lineOf(game, who);
  if (line?.phase !== 'bite') return false;
  game.emit('fishing.line', { line: { ...line, phase: 'reel' } });
  return true;
}

/** Bring in what is on the line, however the fight was played. */
export function landFish(game: Game, who: Id): boolean {
  const line = lineOf(game, who);
  if (line?.phase !== 'reel') return false;
  const fish = known(game, line.fish);
  const best = bookOf(game.world, who)[fish.id]?.best ?? 0;
  game.emit('fishing.caught', { who, fish: fish.id, kg: line.kg });
  game.give(who, fishItem(fish.id), 1);
  game.addStats(who, { 'skill.fishing': 0.8 + fish.fight * 2, 'need.fun': 6 + fish.fight * 10 });
  const note = !best ? ' Your first.' : line.kg > best ? ' Your best yet.' : '';
  game.narrate(`${say(game, 'fishing.landed', {}, { who })} ${fish.label}, ${kilos(line.kg)}.${note}`, 'good');
  return true;
}

/** It is gone. */
export function loseFish(game: Game, who: Id, why: 'missed' | 'snapped' | 'slipped'): void {
  if (!lineOf(game, who)) return;
  game.emit('fishing.line', { line: null });
  game.addStats(who, { 'skill.fishing': 0.3 });
  game.narrate(say(game, `fishing.${why}`, {}, { who }), 'warn');
}

export const fishing: ModDefinition = {
  id: 'fishing',
  name: 'Fishing',
  version: '0.1.0',
  description: 'Rod, line and patience: fish by water, depth and hour, to cook, sell or brag about.',
  requires: { 'core-life': '^0.3.2' },
  optional: { weather: '^0.2.0' },
  tags: ['countryside'],
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('fishing');
    const kinds = api.defineRegistry<FishKind>('fish');
    api.defineRegistry<FishingWater>('fishing-waters');
    for (const f of FISH) kinds.add(f);
    for (const i of [...TACKLE, ...FISH.map(itemOfFish)]) if (!api.content.items.has(i.id)) api.item(i);
    const goods = api.registry<TradeGoods>('trade-goods');
    for (const id of [...FISH.map((f) => fishItem(f.id)), FILLET]) goods.add({ id, buyers: ['fish-market', 'shop:groceries', 'market'] });
    for (const r of RECIPES) api.registry<RecipeDef>('recipes').add(r);
    registerActionCategory(api, { id: 'Fishing', group: 'living', order: 124, description: 'Casting a line, and what comes up on it' });
    api.stat({
      id: 'skill.fishing',
      label: 'Fishing',
      kind: 'skill',
      skill: { category: 'Professional' },
      min: 0,
      max: 100,
      initial: 3,
      format: 'level',
    });
    api.event<{ line: Line | null }>({
      id: 'fishing.line',
      noise: true,
      reduce(world, d) {
        if (d.line) world.flags.fishing = d.line as never;
        else delete world.flags.fishing;
      },
    });
    api.event<{ who: Id; fish: Id; kg: number }>({
      id: 'fishing.caught',
      reduce(world, d) {
        delete world.flags.fishing;
        const who = world.characters[d.who];
        if (!who) return;
        const book = { ...bookOf(world, d.who) };
        const was: Caught | undefined = book[d.fish];
        book[d.fish] = { n: (was?.n ?? 0) + 1, best: Math.max(was?.best ?? 0, d.kg) };
        who.flags.fishBook = book as never;
      },
    });

    const base = { category: 'Fishing' } as const;
    const mine = (ctx: ActionCtx) => (ctx.actor.isPlayer ? lineOf(ctx.game, ctx.actor.id) : null);
    api.action({
      ...base,
      id: 'fishing.cast',
      label: 'Cast a line',
      primary: true,
      visible: (ctx) => !!ctx.actor.isPlayer && !mine(ctx) && !!waterHere(ctx.game, ctx.actor.id),
      available(ctx) {
        if (!ctx.game.has(ctx.actor.id, ROD)) return 'You need a fishing rod. Grocers sell them.';
        return ctx.game.stat(ctx.actor.id, 'need.energy') < 5 ? 'You would fall asleep and lose the rod.' : true;
      },
      minutes: (ctx) => waitFor(ctx.game, ctx.actor.id),
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { 'need.fun': (6 * m) / 60, 'need.energy': (-4 * m) / 60, 'skill.fishing': (0.8 * m) / 60 }),
      perform(ctx) {
        const { game, actor } = ctx;
        const water = waterHere(game, actor.id);
        if (!water) return;
        const bites = game.rng.next() < biteChance(game, actor.id, water);
        const [pick, size] = [game.rng.next(), game.rng.next()];
        game.setFlag(actor.id, 'casts', Number(actor.flags.casts ?? 0) + 1);
        const there = fishHere(game, water);
        if (!bites || !there.length) {
          game.narrate(say(game, 'fishing.nothing', {}, { who: actor.id }), 'info');
          return;
        }
        // A tin lasts a good few bites.
        if (game.has(actor.id, BAIT) && game.rng.next() < 0.15) game.give(actor.id, BAIT, -1);
        let at = pick * there.reduce((n, f) => n + f.weight, 0);
        const { fish } = there.find((f) => (at -= f.weight) <= 0) ?? there.at(-1)!;
        // Most are small. Now and then one is not.
        const kg = Math.round((fish.kg[0] + (fish.kg[1] - fish.kg[0]) * size ** 3) * 100) / 100;
        const line: Line = {
          who: actor.id,
          place: actor.location,
          phase: 'bite',
          fish: fish.id,
          kg,
          at: game.world.time,
          out: 0.8,
          strain: 0.15,
          turn: 0,
        };
        game.emit('fishing.line', { line });
        game.narrate(say(game, 'fishing.bite', {}, { who: actor.id }), 'scene');
      },
    });
    api.action({
      ...base,
      id: 'fishing.strike',
      label: 'Strike',
      primary: true,
      visible: (ctx) => mine(ctx)?.phase === 'bite',
      minutes: 0,
      perform(ctx) {
        if (!hookFish(ctx.game, ctx.actor.id)) return;
        const { kg } = lineOf(ctx.game, ctx.actor.id)!;
        ctx.game.narrate(
          `It is on. ${kg > 8 ? 'The rod bends right down to the water.' : kg > 2 ? 'Something with some weight to it.' : 'You feel it dart about.'}`,
          'scene',
        );
      },
    });
    api.action({
      ...base,
      id: 'fishing.pull',
      label: 'Play the fish',
      primary: true,
      visible: (ctx) => mine(ctx)?.phase === 'reel',
      variants(ctx) {
        const line = mine(ctx);
        if (!line) return [];
        const how = isRunning(ctx.game, line) ? 'It is running.' : 'It is tiring.';
        const state = `${how} ${line.strain > 0.7 ? 'The line is singing.' : line.strain > 0.4 ? 'The line is tight.' : 'The line is easy.'}`;
        return [
          { key: 'steady', label: 'Reel in steadily', description: state },
          { key: 'heave', label: 'Heave', description: `${state} Quicker, and harder on the line.` },
          { key: 'give', label: 'Give it some line', description: `${state} Lets the line rest.` },
        ];
      },
      minutes: 1,
      perform(ctx) {
        const { game, actor } = ctx;
        const line = mine(ctx);
        if (!line) return;
        const { line: next, end } = pullOn(game, line, ctx.variant!.key as Pull);
        if (end === 'landed') landFish(game, actor.id);
        else if (end) loseFish(game, actor.id, end);
        else {
          game.emit('fishing.line', { line: next });
          const far = next.out > 0.6 ? 'It is still a long way out.' : next.out > 0.3 ? 'You can see it now.' : 'It is nearly at your feet.';
          game.narrate(
            `${far} ${isRunning(game, next) ? 'It runs again.' : 'It is tiring.'}${next.strain > 0.7 ? ' The line will not take much more.' : ''}`,
            'scene',
          );
        }
      },
    });
    api.action({
      ...base,
      id: 'fishing.let-go',
      label: 'Let it go',
      visible: (ctx) => !!mine(ctx),
      minutes: 0,
      perform(ctx) {
        ctx.game.emit('fishing.line', { line: null });
        ctx.game.narrate('You give it slack, and it takes the chance.', 'info');
      },
    });
    api.action({
      id: 'fishing.clean',
      label: 'Clean a fish',
      category: 'Needs',
      visible: (ctx) => !!ctx.actor.isPlayer && kinds.all().some((f) => ctx.game.has(ctx.actor.id, fishItem(f.id))),
      variants: (ctx) =>
        kinds
          .all()
          .filter((f) => ctx.game.has(ctx.actor.id, fishItem(f.id)))
          .map((f) => ({
            key: f.id,
            label: `Clean the ${f.label.toLowerCase()}`,
            description: `${f.fillets} ${f.fillets > 1 ? 'pieces' : 'piece'} for the pan.`,
          })),
      minutes: 10,
      perform(ctx) {
        const { game, actor } = ctx;
        const f = kinds.require(ctx.variant!.key);
        game.give(actor.id, fishItem(f.id), -1);
        game.give(actor.id, FILLET, f.fillets);
        game.addStats(actor.id, { 'need.hygiene': -4 });
        game.narrate(`Scales everywhere, and ${f.fillets > 1 ? `${f.fillets} good pieces` : 'one good piece'} for the pan.`, 'good');
      },
    });

    api.text('fishing.nothing', [
      'The float sits there like a painting of a float. You pull the line in.',
      'A nibble, a ripple, and nothing. They are not hungry, or they are not stupid.',
      'You bring up a good length of weed and put it back where it came from.',
    ]);
    api.text('fishing.bite', [
      'The float dips, comes up, and goes under.',
      'A tap on the line. Then another, and it means it.',
      'The float slides off sideways, against the wind.',
    ]);
    api.text('fishing.landed', [
      'You get it over the edge and onto dry ground.',
      'It comes in on its side, tired out, and so are your arms.',
      'One last splash all down your front, and it is yours.',
    ]);
    api.text('fishing.missed', ['You strike at nothing. It had the bait and left the hook.', 'Too late: the float is back up, bobbing innocently.']);
    api.text('fishing.snapped', [
      'The line goes with a crack like a whip, and you sit down hard.',
      'It parts, and the rod springs straight. That was a good one, too. They always are.',
    ]);
    api.text('fishing.slipped', ['The line goes slack. It has shaken the hook out.', 'One turn of its head and it is off, down into the dark.']);

    api.panel({
      id: 'fishing.book',
      slot: SLOTS.me,
      order: 44,
      render(game, ctx) {
        const book = Object.entries(bookOf(game.world, ctx.viewer)).filter(([id]) => kinds.get(id));
        if (!book.length) return null;
        const items = book
          .sort(([, a], [, b]) => b.best - a.best)
          .map(([id, c]) => ({ text: kinds.get(id)!.label, note: `${c.n} caught, best ${kilos(c.best)}` }));
        const blocks: Panel['blocks'] = [{ type: 'list', items }];
        return { title: 'What you have caught', blocks };
      },
    });
  },
};

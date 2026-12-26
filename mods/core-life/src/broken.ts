// Things out in the world that have been broken: a roof with a tree through it, a crushed car, a lamp post lying down.
// Whoever breaks something can say so here; views draw it broken for everybody until somebody has mended it. If it was
// somebody else's, whoever did it has to answer for it.

import { MINUTES_PER_DAY, money, owns, type ActionCtx, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { useCharge, workingTool } from './charge';
import { MONEY, pay } from './ledger';
import { say } from './lines';
import { registerActionCategory } from './navigation';

/** `tree` is one that stood on somebody else's land; it is owed for, and nothing is left to look at. */
export type BrokenKind = 'roof' | 'car' | 'thing' | 'tree';

export interface Broken {
  /** Where its middle is, in tenths of a metre: `2301:-604`. */
  id: string;
  what: BrokenKind;
  /** As it reads in a sentence: "the roof of the bakery". */
  name: string;
  x: number;
  z: number;
  /** The place it belongs to. */
  place?: Id;
  /** Which way the blow went: an angle like a walker's. */
  way?: number;
  /** Where it landed, `y` metres above the ground. */
  hit?: { x: number; z: number; y: number };
  at: number;
  /** What mending it costs. */
  worth: number;
  by?: Id;
  /** What `by` still has to pay for it. */
  owed?: number;
  /** When whoever looks after it will have mended it; never, by themselves, without this. */
  until?: number;
}

/** Someone who comes to collect when a bill isn't paid. The first that takes it on has it. */
export interface Claim {
  id: Id;
  press(game: Game, who: Id, it: { what: string; owed: number }): boolean;
}

export const brokenThings = (world: World): Record<string, Broken> => (world.flags.broken as unknown as Record<string, Broken> | undefined) ?? {};
export const spotId = (x: number, z: number): string => `${Math.round(x * 10)}:${Math.round(z * 10)}`;

/** How many days it stays broken where somebody looks after things, and what mending it costs there. */
const MENDING: Record<BrokenKind, { days: number; costs: number }> = {
  roof: { days: 4, costs: 1200 },
  car: { days: 1, costs: 1400 },
  thing: { days: 2, costs: 240 },
  tree: { days: 5, costs: 200 },
};
/** What work costs in this kind of world, against a modern one. Where nobody is left, nobody sends a bill. */
const DEAR: Record<string, number> = { medieval: 0.3, ruined: 0 };
/** Days somebody has to pay before they are made to. */
const PATIENCE = 3;

const five = (n: number) => Math.round(n / 5) * 5;
/** What it would cost to put right; `size` is 1 for an ordinary one. */
export const mendingCost = (world: World, what: BrokenKind, size = 1): number =>
  Math.max(5, five(MENDING[what].costs * size * (DEAR[String(world.flags.worldKit)] ?? 1)));

const ownedByPlayer = (game: Game, place?: Id): boolean => {
  const p = place ? game.world.places[place] : undefined;
  return !!p && Object.values(game.world.characters).some((c) => c.isPlayer && (owns(p, c.id) || c.homeId === p.id));
};
const mine = (game: Game, who: Id, b: Broken): boolean => {
  const p = b.place ? game.world.places[b.place] : undefined;
  return !!p && (owns(p, who) || game.char(who).homeId === p.id);
};

/** Break something. Returns what was written down. */
export function breakThing(
  game: Game,
  it: { what: BrokenKind; name: string; x: number; z: number; place?: Id; way?: number; hit?: Broken['hit']; size?: number; by?: Id },
): Broken {
  const { size, ...rest } = it;
  const { world } = game;
  const worth = mendingCost(world, it.what, size);
  const left = world.flags.worldKit === 'ruined';
  const kept = ownedByPlayer(game, it.place);
  const was = brokenThings(world)[spotId(it.x, it.z)];
  const own = !!it.by && kept && mine(game, it.by, { ...rest, id: '', at: 0, worth });
  const broken: Broken = {
    ...rest,
    id: spotId(it.x, it.z),
    at: world.time,
    worth: Math.max(worth, was?.worth ?? 0),
    ...(it.by && !left && !own ? { owed: worth + (was?.by === it.by ? (was?.owed ?? 0) : 0) } : {}),
    ...(left || kept ? {} : { until: world.time + MENDING[it.what].days * MINUTES_PER_DAY }),
  };
  game.emit('world.broken', { broken });
  return broken;
}
export function mendThing(game: Game, id: string): void {
  if (brokenThings(game.world)[id]) game.emit('world.broken', { mended: [id] });
}
/** What somebody still has to pay for. */
export const owedBy = (game: Game, who: Id): Broken[] => Object.values(brokenThings(game.world)).filter((b) => b.by === who && b.owed);

/** Boards for a roof, by hand. */
const BOARDS = 6;
const boards = (game: Game, who: Id): Id | undefined =>
  Object.entries(game.char(who).inventory).find(([id, n]) => n >= BOARDS && game.content.items.get(id)?.tags.includes('material:wood'))?.[0];

export function registerBroken(api: ModApi): void {
  api.defineRegistry<Claim>('claims');
  registerActionCategory(api, { id: 'Damage', group: 'purpose', order: 27, description: 'What you have broken, and putting it right' });
  api.event<{ broken: Broken } | { mended: string[] } | { settled: string }>({
    id: 'world.broken',
    noise: true,
    reduce(world, d) {
      const all = { ...brokenThings(world) };
      if ('broken' in d) all[d.broken.id] = d.broken;
      else if ('settled' in d) {
        const { owed: _paid, ...rest } = all[d.settled] ?? {};
        if (all[d.settled]) all[d.settled] = rest as Broken;
      } else for (const id of d.mended) delete all[id];
      world.flags.broken = all as never;
    },
  });
  api.system({
    id: 'core-life.mending',
    every: 60,
    offset: 15,
    run(game) {
      const now = game.world.time;
      for (const b of Object.values(brokenThings(game.world))) {
        if (b.owed && b.by && now - b.at >= PATIENCE * MINUTES_PER_DAY) {
          const it = { what: b.name, owed: b.owed };
          const taken = (game.content.customRegistry<Claim>('claims')?.all() ?? []).some((c) => c.press(game, b.by!, it));
          if (!taken) {
            const sum = Math.min(b.owed, Math.max(0, game.stat(b.by, MONEY)));
            if (sum) pay(game, b.by, -sum, { with: 'Damages', category: 'fees', note: b.name });
            if (game.char(b.by).isPlayer)
              game.narrate(`Nobody waits for ever. What you owe for ${b.name} is taken out of your account: ${money(sum)}.`, 'warn');
          }
          game.emit('world.broken', { settled: b.id });
        }
        if (b.until !== undefined && now >= b.until && !brokenThings(game.world)[b.id]?.owed) mendThing(game, b.id);
      }
    },
  });

  const chosen = (ctx: ActionCtx) => brokenThings(ctx.world)[ctx.variant?.key ?? ''];
  api.action({
    id: 'core-life.damages',
    label: 'Pay for what you broke',
    category: 'Damage',
    visible: (ctx) => !!ctx.actor.isPlayer && owedBy(ctx.game, ctx.actor.id).length > 0,
    variants: (ctx) => owedBy(ctx.game, ctx.actor.id).map((b) => ({ key: b.id, label: `Pay for ${b.name} (${money(b.owed!)})` })),
    available(ctx) {
      const b = chosen(ctx);
      return !b || ctx.game.stat(ctx.actor.id, MONEY) >= (b.owed ?? 0) || "You can't afford it yet.";
    },
    minutes: 10,
    perform(ctx) {
      const b = chosen(ctx);
      if (!b?.owed) return;
      pay(ctx.game, ctx.actor.id, -b.owed, { with: 'Damages', category: 'fees', note: b.name });
      ctx.game.emit('world.broken', { settled: b.id });
      ctx.game.narrate(say(ctx.game, 'core-life.damages', { what: b.name }, { who: ctx.actor.id }), 'info');
    },
  });

  /** Their own, or what they still owe for. */
  const toMend = (ctx: ActionCtx) =>
    Object.values(brokenThings(ctx.world)).filter(
      (b) => b.what === 'roof' && b.place === ctx.place.id && (mine(ctx.game, ctx.actor.id, b) || (b.by === ctx.actor.id && !!b.owed)),
    );
  api.action({
    id: 'core-life.mend',
    label: 'Mend the roof',
    category: 'Damage',
    visible: (ctx) => !!ctx.actor.isPlayer && toMend(ctx).length > 0,
    variants(ctx) {
      const b = toMend(ctx)[0];
      if (!b) return [];
      return [
        { key: 'self', label: `Mend ${b.name} yourself (${BOARDS} planks)` },
        ...(ctx.world.flags.worldKit === 'ruined' ? [] : [{ key: 'roofer', label: `Have ${b.name} mended (${money(b.worth)})` }]),
      ];
    },
    available(ctx) {
      const { game, actor } = ctx;
      const b = toMend(ctx)[0];
      if (ctx.variant?.key === 'roofer') return !b || game.stat(actor.id, MONEY) >= b.worth || "You can't afford it yet.";
      if (!boards(game, actor.id)) return `It takes ${BOARDS} planks.`;
      return game.stat(actor.id, 'need.energy') >= 20 || 'You are too tired to be up on a roof.';
    },
    minutes: (ctx) => (ctx.variant?.key === 'roofer' ? 20 : workingTool(ctx.game, ctx.actor.id, 'tool:power') ? 150 : 240),
    tick(ctx, m) {
      if (ctx.variant?.key === 'self') ctx.game.addStats(ctx.actor.id, { 'need.energy': (-10 * m) / 60, 'need.hygiene': (-8 * m) / 60 });
    },
    perform(ctx) {
      const { game, actor } = ctx;
      const b = toMend(ctx)[0];
      if (!b) return;
      if (ctx.variant?.key === 'roofer') pay(game, actor.id, -b.worth, { with: 'Builders', category: 'housing', note: b.name });
      else {
        const wood = boards(game, actor.id);
        if (!wood) return;
        game.give(actor.id, wood, -BOARDS);
        const drill = workingTool(game, actor.id, 'tool:power');
        if (drill) useCharge(game, actor.id, drill, 40);
      }
      mendThing(game, b.id);
      game.narrate(say(game, ctx.variant?.key === 'roofer' ? 'core-life.mend.roofer' : 'core-life.mend.self', {}, { who: actor.id }), 'good');
    },
  });
  api.text('core-life.damages', [
    'You pay for {what}. Nobody shakes hands, but nobody shouts any more either.',
    'The money goes over for {what}, and that is the end of it.',
  ]);
  api.text('core-life.mend.self', ['Up the ladder, down the ladder, and one thumb the worse for it. It will keep the rain out.']);
  api.text('core-life.mend.roofer', [
    'Two people and a van are done before you have finished worrying about it.',
    'They look at the hole, then at you, and get on with it.',
  ]);
}

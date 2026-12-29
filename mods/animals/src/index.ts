// Animals to live alongside: dogs, horses, cows and sheep that get hungry, want company and come to trust the people
// who are kind to them. Setting-free: a setting lists who lives where in the `animal-seeds` registry, and sells
// animals at places tagged `animals:<kind of trade>`.
import { hm, money, SLOTS, type ActionCtx, type ActionVariant, type Game, type Id, type ModDefinition, type Panel } from '@lifesim/engine';
import { MONEY, nobodyComesUpTo, pay, registerActionCategory, round5, worldPositionOf, type TravelMode } from '@lifesim/mod-core-life';
import {
  animalAt,
  animalKinds,
  animalsHere,
  animalsOf,
  bondOf,
  condition,
  feeling,
  kindOf,
  mountFor,
  needsOf,
  rideReason,
  saveAnimal,
  tend,
  type Animal,
} from './animals';
import { ANIMAL_ITEMS, KINDS, type AnimalKind } from './kinds';
import {
  acquireLivestock,
  collectManureCompost,
  ensureHusbandrySites,
  paddocksOf,
  stepHusbandry,
  treatAnimal,
  type HusbandryWorldState,
} from './husbandry';

export * from './animals';
export * from './husbandry';
export type { AnimalKind } from './kinds';

/** An animal that is in the world from the start, if its home is. */
export interface AnimalSeed {
  id: Id;
  kind: Id;
  name: string;
  coat: string;
  home: Id;
  owner?: Id;
  /** Goes about with its owner instead of staying at home. */
  withOwner?: boolean;
}

/** A cart someone owns: standing somewhere, or hitched to their horse. */
export interface Cart {
  /** null: hitched. */
  at: Id | null;
  spot?: { x: number; z: number; yaw: number };
}
export const cartOf = (game: Game, who: Id): Cart | null => (game.char(who).flags.cart as unknown as Cart | undefined) ?? null;
/** Somebody has moved it by hand, or run into it. */
export function moveCart(game: Game, who: Id, spot: { x: number; z: number; yaw: number }, at?: Id): void {
  const cart = cartOf(game, who);
  if (cart?.at) setCart(game, who, { at: at ?? cart.at, spot });
}
const setCart = (game: Game, who: Id, cart: Cart) => game.setFlag(who, 'cart', cart as never);

const CART_PRICE = 70;
const TIPSY = 'tipsy';
const pick = (game: Game, lines: string[]) => game.rng.pick(lines);

/** Add the animals that belong in this world and aren't there yet. */
function settle(game: Game): void {
  const seeds = game.content.customRegistry<AnimalSeed>('animal-seeds')?.all() ?? [];
  const known = new Set((game.world.flags.animalsSettled as string[] | undefined) ?? []);
  const fresh = seeds.filter((s) => !known.has(s.id) && game.world.places[s.home] && animalKinds(game)?.get(s.kind));
  if (!fresh.length) return;
  for (const s of fresh)
    saveAnimal(game, {
      id: s.id,
      kind: s.kind,
      name: s.name,
      coat: s.coat,
      home: s.home,
      at: s.home,
      ...(s.owner ? { owner: s.owner } : {}),
      ...(s.owner && s.withOwner ? { follows: s.owner } : {}),
      needs: { food: 78, coat: 75, rest: 100, company: 70 },
      since: game.world.time,
      bonds: s.owner ? { [s.owner]: { v: 80, day: 0, today: 0 } } : {},
    });
  game.emit('flag.set', { key: 'animalsSettled', value: [...known, ...fresh.map((s) => s.id)] });
}

/** What `who` carries that this animal eats, best first. */
export function feedFor(game: Game, who: Id, a: Animal): { id: Id; label: string } | null {
  const have = Object.entries(game.char(who).inventory).filter(([, n]) => n > 0);
  for (const want of kindOf(game, a)?.eats ?? []) {
    const found = have.find(([id]) => id === want || game.content.items.get(id)?.tags?.includes(want));
    if (found) return { id: found[0], label: game.content.items.get(found[0])?.label ?? found[0] };
  }
  return null;
}

/** The ways to look after an animal, in the order a view should offer them. */
export const ANIMAL_ACTIONS = [
  'animals.pet',
  'animals.feed',
  'animals.brush',
  'animals.gather',
  'animals.fetch',
  'animals.adopt',
  'animals.lead',
  'animals.stay',
  'animals.hitch',
  'animals.unhitch',
] as const;

/** Someone gets up on an animal. */
export function takeMount(game: Game, who: Id, id: Id): void {
  const a = animalsOf(game.world)[id];
  if (a) tend(game, a, who, { set: { ridden: true, follows: who, spot: undefined } });
}

/** Someone gets down and leaves it standing here. */
export function leaveMount(game: Game, who: Id, spot: { x: number; z: number; yaw: number }, at: Id = game.char(who).location): void {
  const a = riddenBy(game, who);
  if (a) tend(game, a, who, { bond: 1, set: { ridden: undefined, follows: undefined, at, spot } });
}

export const riddenBy = (game: Game, who: Id): Animal | null =>
  Object.values(animalsOf(game.world)).find((a) => a.ridden && a.follows === who) ?? null;

/** The horse used for a trip from `from`. */
function mountUsed(game: Game, who: Id, from: Id, cart: boolean): Animal | null {
  const mine = Object.values(animalsOf(game.world)).filter(
    (a) => a.owner === who && !!a.cart === cart && kindOf(game, a)?.ride && (a.ridden || a.follows === who || a.at === from),
  );
  return mine.sort((a, b) => Number(!!b.ridden) - Number(!!a.ridden) || Number(b.follows === who) - Number(a.follows === who))[0] ?? null;
}

const MODES = { horse: false, cart: true } as const;

function registerRiding(api: Parameters<ModDefinition['setup']>[0]): void {
  const modes = api.registry<TravelMode>('travel-modes');
  for (const [id, cart] of Object.entries(MODES))
    modes.add({
      id,
      label: cart ? 'Horse and cart' : 'Horse',
      verb: cart ? 'Drive the cart' : 'Ride',
      order: cart ? 9 : 8,
      exposed: true,
      minutes: (km) => round5(km * (cart ? 8 : 4.6) + 3),
      available(game, who) {
        if (game.hasCondition(who, TIPSY)) return mountUsed(game, who, game.char(who).location, cart) ? 'Not after drinks.' : false;
        const found = mountFor(game, who);
        if (found === null) return false;
        if (typeof found === 'string') return cart ? false : found;
        return !!found.animal.cart === cart;
      },
      tick(game, who, m) {
        game.addStats(who, { 'need.energy': (-3 * m) / 60, 'need.fun': (4 * m) / 60 });
        const a = mountUsed(game, who, game.char(who).location, cart);
        // It rests as time passes, so this is what the work itself takes.
        if (a) tend(game, a, who, { needs: { rest: (-(cart ? 34 : 26) * m) / 60 }, bond: m / 60 });
      },
      arrive(game, who, from, to) {
        const a = mountUsed(game, who, from.id, cart);
        if (a && a.at !== to.id) tend(game, a, who, { set: { at: to.id, follows: undefined, ridden: undefined, spot: undefined } });
      },
    });

  // Ridden to a door: it is left standing right there.
  api.on('move', (ev, game) => {
    const { who, to } = ev.data as { who: Id; to: Id };
    const a = riddenBy(game, who);
    if (!a) return;
    const pos = game.world.flags.worldPosition as unknown as { x: number; z: number; yaw: number; ride?: string } | undefined;
    const spot = who === game.world.playerId && pos?.ride ? { x: pos.x, z: pos.z, yaw: pos.yaw } : undefined;
    tend(game, a, who, { set: { ridden: undefined, follows: undefined, at: to, spot } });
  });
}

export const animals: ModDefinition = {
  id: 'animals',
  name: 'Animals',
  version: '0.1.0',
  description:
    'Dogs, horses, cows and sheep to feed, brush and befriend. They get hungry, enjoy company and come to trust you. Horses can be ridden.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['animals', 'countryside'],
  setup(api) {
    const kinds = api.defineRegistry<AnimalKind>('animal-kinds');
    api.defineRegistry<AnimalSeed>('animal-seeds');
    registerActionCategory(api, { id: 'Animals', group: 'living', order: 122, description: 'Petting, feeding and looking after animals' });
    for (const k of KINDS) kinds.add(k);
    for (const i of ANIMAL_ITEMS) if (!api.content.items.has(i.id)) api.item(i);

    api.event<{ animal: Animal }>({
      id: 'animals.set',
      noise: true,
      reduce(world, d) {
        world.flags.animals = { ...animalsOf(world), [d.animal.id]: d.animal } as never;
      },
    });
    api.event<{ state: HusbandryWorldState }>({
      id: 'animals.husbandry',
      reduce(world, d) {
        world.flags.husbandry = structuredClone(d.state) as never;
      },
      describe: () => null,
    });
    registerRiding(api);

    api.on('player.set', (_ev, game) => {
      settle(game);
      ensureHusbandrySites(game);
    });
    // A life begun before there were animals gets its own on the first new morning.
    api.system({
      id: 'animals.morning',
      every: 1440,
      offset: hm(6),
      run(game) {
        settle(game);
        stepHusbandry(game);
        const here = new Set(game.players());
        for (const a of Object.values(animalsOf(game.world))) {
          const needs = needsOf(game, a);
          const kept = !!a.owner && here.has(a.owner) && nobodyComesUpTo(game, a.owner);
          if (!a.owner || !here.has(a.owner) || kept) {
            // Somebody sees to those that aren't yours, or whose owner is kept from them; the strays manage.
            if (needs.food < (kept ? 90 : 65) || needs.coat < 50)
              tend(game, a, a.owner ?? game.world.playerId, {
                needs: { food: Math.max(0, 90 - needs.food), coat: Math.max(0, 80 - needs.coat), company: 20 },
              });
            continue;
          }
          const wants =
            needs.food < 30 ? 'is hungry' : needs.company < 20 ? 'has been alone a long while' : needs.coat < 20 ? 'badly needs brushing' : null;
          if (!wants) continue;
          if (needs.food < 8) tend(game, a, a.owner, { bond: -6 });
          game.as(a.owner, () => game.narrate(`${a.name} ${wants}.`, 'warn'));
        }
      },
    });

    // Nobody is locked up with their dog, or sits on a horse in there: somebody takes it home.
    api.system({
      id: 'animals.taken-home',
      each: 'player',
      every: 15,
      run(game) {
        const me = game.player.id;
        const with_ = Object.values(animalsOf(game.world)).filter((a) => a.follows === me);
        if (!with_.length || !nobodyComesUpTo(game, me)) return;
        for (const a of with_) {
          tend(game, a, me, {
            needs: { food: Math.max(0, 90 - needsOf(game, a).food) },
            set: { follows: undefined, ridden: undefined, cart: undefined, spot: undefined, at: a.home },
          });
          game.narrate(`Somebody takes ${a.name} home, and will see to the feeding.`, 'info');
        }
      },
    });

    const theirs = (ctx: ActionCtx) => animalsOf(ctx.game.world)[ctx.variant!.key]!;
    const each = (ctx: ActionCtx, label: (a: Animal, k: AnimalKind) => string | null): ActionVariant[] =>
      animalsHere(ctx.game, ctx.actor.id).flatMap((a) => {
        const k = kindOf(ctx.game, a);
        const text = k && label(a, k);
        return text ? [{ key: a.id, label: text }] : [];
      });
    /** Those of its kind and owner here that have something to give now. */
    const flock = (g: Game, who: Id, a: Animal): Animal[] =>
      animalsHere(g, who).filter((b) => {
        const gives = b.kind === a.kind && b.owner === a.owner ? kindOf(g, b)?.gives : undefined;
        return !!gives && needsOf(g, b).food >= 25 && (b.gave ?? -Infinity) + gives.everyHours * 60 <= g.world.time;
      });
    const calm = (ctx: ActionCtx) => (theirs(ctx).ridden ? 'Get down first.' : true);
    const some = (ctx: ActionCtx) => !!ctx.actor.isPlayer && animalsHere(ctx.game, ctx.actor.id).length > 0;
    api.action({
      id: 'animals.treat',
      label: 'Treat animal (vet care)',
      category: 'Animals',
      minutes: 20,
      visible: some,
      variants: (ctx) => each(ctx, (a) => `Treat ${a.name} (12)`),
      perform(ctx) {
        const id = ctx.variant?.key;
        if (!id) return;
        const r = treatAnimal(ctx.game, id, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not treat animal.', 'warn');
      },
    });
    api.action({
      id: 'animals.barn-compost',
      label: 'Tend barn & collect compost',
      category: 'Animals',
      minutes: 20,
      visible: (ctx) => !!ctx.actor.isPlayer && paddocksOf(ctx.game.world).length > 0,
      variants: (ctx) => paddocksOf(ctx.game.world).map((pd) => ({ key: pd.id, label: `Collect compost at ${pd.name} (${pd.manureStored} manure)` })),
      perform(ctx) {
        const id = ctx.variant?.key ?? paddocksOf(ctx.game.world)[0]?.id;
        if (!id) return;
        const r = collectManureCompost(ctx.game, id, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'No compost ready yet.', 'warn');
      },
    });
    api.action({
      id: 'animals.breed',
      label: 'Acquire adult livestock',
      category: 'Animals',
      minutes: 30,
      visible: (ctx) => !!ctx.actor.isPlayer && paddocksOf(ctx.game.world).length > 0,
      variants: (ctx) =>
        paddocksOf(ctx.game.world).flatMap((pd) => [
          { key: `${pd.id}:cow`, label: `Add adult cow to ${pd.name}` },
          { key: `${pd.id}:sheep`, label: `Add adult sheep to ${pd.name}` },
        ]),
      perform(ctx) {
        const [pdId, kind] = (ctx.variant?.key ?? '').split(':');
        if (!pdId || (kind !== 'cow' && kind !== 'sheep')) return;
        acquireLivestock(ctx.game, ctx.actor.id, kind, pdId);
      },
    });
    const learn = (game: Game, who: Id, points: number) => {
      if (game.content.stats.has('skill.husbandry')) game.addStats(who, { 'skill.husbandry': points });
    };
    const base = { category: 'Animals', visible: some } as const;

    api.action({
      ...base,
      id: 'animals.pet',
      label: 'Pet an animal',
      description: 'A quiet moment. Friendship grows a little each day.',
      primary: true,
      variants: (ctx) => each(ctx, (a) => `Pet ${a.name}`),
      available: calm,
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = theirs(ctx);
        const was = bondOf(a, actor.id);
        const where = pick(g, [...(kindOf(g, a)?.likes ?? ['on the head'])]);
        tend(g, a, actor.id, { needs: { company: 18 }, bond: was < 5 ? 5 : 3 });
        g.addStats(actor.id, { 'need.fun': 5, 'need.social': 3 });
        g.narrate(
          was < 5
            ? `You hold out a hand. ${a.name} thinks about it, then lets you scratch ${where}.`
            : was < 45
              ? pick(g, [`You scratch ${a.name} ${where}. That was the right place.`, `${a.name} leans into your hand.`])
              : pick(g, [
                  `${a.name} was already coming over. You scratch ${where} and are leaned on, heavily.`,
                  `${a.name} closes both eyes and stays exactly there.`,
                ]),
          'good',
        );
      },
    });

    api.action({
      ...base,
      id: 'animals.feed',
      label: 'Feed an animal',
      variants: (ctx) =>
        each(ctx, (a) => {
          const feed = feedFor(ctx.game, ctx.actor.id, a);
          return feed ? `Feed ${a.name} (${feed.label.toLowerCase()})` : `Feed ${a.name}`;
        }),
      available(ctx) {
        const a = theirs(ctx);
        if (a.ridden) return 'Get down first.';
        if (needsOf(ctx.game, a).food > 88) return `${a.name} is full.`;
        if (feedFor(ctx.game, ctx.actor.id, a)) return true;
        const likes = (kindOf(ctx.game, a)?.eats ?? []).flatMap((id) => ctx.game.content.items.get(id)?.label.toLowerCase() ?? []);
        return `You have nothing ${a.name} eats${likes.length ? `: try ${likes.slice(0, 2).join(' or ')}` : ''}.`;
      },
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = theirs(ctx);
        const feed = feedFor(g, actor.id, a);
        if (!feed) return;
        const starving = needsOf(g, a).food < 20;
        g.give(actor.id, feed.id, -1);
        // Apples are a treat, not a dinner.
        const meal = g.content.items.get(feed.id)?.tags?.includes('animal-feed');
        tend(g, a, actor.id, { needs: { food: meal ? 60 : 15, company: 6 }, bond: starving ? 9 : 5 });
        learn(g, actor.id, 0.6);
        g.narrate(
          starving ? `${a.name} eats as if it might be taken away again.` : `${a.name} eats out of your hand and checks it for more.`,
          'good',
        );
      },
    });

    api.action({
      ...base,
      id: 'animals.brush',
      label: 'Brush an animal',
      variants: (ctx) => each(ctx, (a) => `Brush ${a.name}`),
      available(ctx) {
        const a = theirs(ctx);
        if (a.ridden) return 'Get down first.';
        if (bondOf(a, ctx.actor.id) < 5) return `${a.name} doesn't know you well enough.`;
        return needsOf(ctx.game, a).coat > 90 ? `${a.name} is gleaming already.` : true;
      },
      minutes: 15,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = tend(g, theirs(ctx), actor.id, { needs: { coat: 70, company: 10 }, bond: 5 });
        g.addStats(actor.id, { 'need.fun': 3, 'need.hygiene': -3 });
        learn(g, actor.id, 1.2);
        g.narrate(`You work the brush through until ${a.name} shines and you do not.`, 'good');
      },
    });

    api.action({
      ...base,
      id: 'animals.gather',
      label: 'Milk, shear or collect eggs',
      variants(ctx) {
        const first = new Set<string>();
        return each(ctx, (a, k) => {
          if (!k.gives) return null;
          if (!k.gives.together) return `${k.gives.label} ${a.name}`;
          // One round for the whole flock.
          if (first.has(k.id)) return null;
          first.add(k.id);
          return k.gives.label;
        });
      },
      available(ctx) {
        const { game: g, actor } = ctx;
        const a = theirs(ctx);
        const gives = kindOf(g, a)!.gives!;
        if (a.owner && a.owner !== actor.id && !g.rel(actor.id, a.owner).flags.knowsName)
          return `${a.name} belongs to someone you don't know. Ask first.`;
        if (gives.together) return flock(g, actor.id, a).length ? true : 'They have laid all they are going to today.';
        if (bondOf(a, actor.id) < 10) return `${a.name} won't stand still for a stranger.`;
        if (needsOf(g, a).food < 25) return `${a.name} needs feeding first.`;
        const left = (a.gave ?? -Infinity) + gives.everyHours * 60 - g.world.time;
        if (left > 0) return left > 1440 ? `Not for another ${Math.ceil(left / 1440)} days.` : `Not for another ${Math.ceil(left / 60)} hours.`;
        return true;
      },
      minutes: (ctx) => (ctx.variant ? (kindOf(ctx.game, theirs(ctx))?.gives?.minutes ?? 20) : 20),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = theirs(ctx);
        const gives = kindOf(g, a)!.gives!;
        const all = gives.together ? flock(g, actor.id, a) : [a];
        for (const each of all)
          tend(g, each, actor.id, {
            needs: { food: gives.together ? -2 : -8, company: 5 },
            bond: gives.together ? 1 : 2,
            set: { gave: g.world.time },
          });
        // What is not yours, you get a share of.
        const qty = gives.qty * all.length;
        const share = a.owner && a.owner !== actor.id ? Math.max(1, Math.floor(qty / 2)) : qty;
        g.give(actor.id, gives.item, share);
        learn(g, actor.id, 2);
        g.narrate(share < qty ? `${gives.done} You keep a share and leave the rest on the step.` : gives.done, 'good');
      },
    });

    api.action({
      ...base,
      id: 'animals.fetch',
      label: 'Throw a stick',
      variants: (ctx) => each(ctx, (a, k) => (k.fetches ? `Throw a stick for ${a.name}` : null)),
      available(ctx) {
        const a = theirs(ctx);
        if (bondOf(a, ctx.actor.id) < 10) return `${a.name} looks at the stick, then at you.`;
        return needsOf(ctx.game, a).rest < 15 ? `${a.name} is too tired to run.` : true;
      },
      minutes: 15,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = tend(g, theirs(ctx), actor.id, { needs: { company: 35, rest: -14, food: -4 }, bond: 6 });
        g.addStats(actor.id, { 'need.fun': 12, 'need.energy': -3 });
        g.narrate(
          pick(g, [`${a.name} brings it back every time, and every time is the first time.`, `${a.name} returns with a different, larger stick.`]),
          'good',
        );
      },
    });

    api.action({
      ...base,
      id: 'animals.adopt',
      label: 'Take an animal in',
      visible: (ctx) => some(ctx) && animalsHere(ctx.game, ctx.actor.id).some((a) => !a.owner),
      variants: (ctx) => each(ctx, (a) => (a.owner ? null : `Take ${a.name} home`)),
      available(ctx) {
        const a = theirs(ctx);
        return bondOf(a, ctx.actor.id) >= kindOf(ctx.game, a)!.followsAt ? true : `${a.name} doesn't trust you enough yet.`;
      },
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const a = tend(g, theirs(ctx), actor.id, {
          bond: 10,
          set: { owner: actor.id, follows: actor.id, home: actor.homeId ?? ctx.place.id, spot: undefined },
        });
        g.narrate(`${a.name} walks off beside you as if it had been settled weeks ago.`, 'good');
        g.remember(actor.id, [], `Took in ${a.name}.`, { kind: 'life', salience: 6 });
      },
    });

    api.action({
      ...base,
      id: 'animals.lead',
      label: 'Call an animal along',
      variants: (ctx) => each(ctx, (a) => (a.follows ? null : !a.owner || a.owner === ctx.actor.id ? `Call ${a.name} along` : null)),
      available(ctx) {
        const a = theirs(ctx);
        if (a.cart) return `${a.name} is still in front of the cart. Drive it, or unhitch first.`;
        if (a.owner === ctx.actor.id) return needsOf(ctx.game, a).food < 8 ? `${a.name} is too weak to go far. Feed first.` : true;
        return bondOf(a, ctx.actor.id) >= kindOf(ctx.game, a)!.followsAt ? true : `${a.name} watches you go.`;
      },
      minutes: 0,
      perform(ctx) {
        const a = tend(ctx.game, theirs(ctx), ctx.actor.id, { set: { follows: ctx.actor.id, spot: undefined } });
        ctx.game.narrate(`${a.name} falls in beside you.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'animals.stay',
      label: 'Tell an animal to stay',
      variants: (ctx) => each(ctx, (a) => (a.follows === ctx.actor.id && !a.ridden ? `Tell ${a.name} to stay` : null)),
      minutes: 0,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const pos = worldPositionOf(g.world);
        const spot = pos?.room === null ? { x: pos.x, z: pos.z, yaw: pos.yaw } : undefined;
        const a = tend(g, theirs(ctx), actor.id, { set: { follows: undefined, at: actor.location, spot } });
        g.narrate(`${a.name} settles down to wait.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'animals.hitch',
      label: 'Hitch the cart',
      visible: (ctx) => some(ctx) && !!cartOf(ctx.game, ctx.actor.id)?.at,
      variants: (ctx) => each(ctx, (a, k) => (k.ride && a.owner === ctx.actor.id && !a.cart ? `Hitch ${a.name} to the cart` : null)),
      available(ctx) {
        const cart = cartOf(ctx.game, ctx.actor.id)!;
        if (cart.at !== ctx.place.id) return `Your cart is at ${ctx.game.world.places[cart.at!]?.name ?? 'somewhere else'}.`;
        return rideReason(ctx.game, theirs(ctx), ctx.actor.id) ?? true;
      },
      minutes: 5,
      perform(ctx) {
        const { spot } = cartOf(ctx.game, ctx.actor.id)!;
        setCart(ctx.game, ctx.actor.id, { at: null });
        const a = tend(ctx.game, theirs(ctx), ctx.actor.id, { set: { cart: true, follows: undefined, at: ctx.place.id, ...(spot ? { spot } : {}) } });
        ctx.game.narrate(`${a.name} backs up between the shafts without being asked twice.`, 'info');
      },
    });
    api.action({
      ...base,
      id: 'animals.unhitch',
      label: 'Unhitch the cart',
      visible: (ctx) => some(ctx) && animalsHere(ctx.game, ctx.actor.id).some((a) => a.cart),
      variants: (ctx) => each(ctx, (a) => (a.cart && a.owner === ctx.actor.id ? `Unhitch ${a.name}` : null)),
      available: calm,
      minutes: 5,
      perform(ctx) {
        const a = theirs(ctx);
        setCart(ctx.game, ctx.actor.id, { at: animalAt(ctx.game.world, a), ...(a.spot ? { spot: a.spot } : {}) });
        tend(ctx.game, a, ctx.actor.id, { set: { cart: undefined } });
        ctx.game.narrate(`${a.name} steps out of the shafts and shakes all over.`, 'info');
      },
    });

    const trades = (ctx: ActionCtx) => ctx.place.tags.filter((t) => t.startsWith('animals:')).map((t) => t.slice(8));
    api.action({
      id: 'animals.buy',
      label: 'Buy an animal',
      category: 'Shop',
      visible: (ctx) => !!ctx.actor.isPlayer && trades(ctx).length > 0,
      variants(ctx) {
        const sold = trades(ctx);
        const list = kinds
          .all()
          .filter((k) => k.soldAt && sold.includes(k.soldAt))
          .map((k): ActionVariant => ({ key: k.id, label: `Buy a ${k.label.toLowerCase()} (${money(k.price)})` }));
        if (sold.includes('horses'))
          list.push({
            key: 'cart',
            label: `Buy a cart (${money(CART_PRICE)})`,
            description: 'Two wheels, a bench and room for a harvest. Needs a horse.',
          });
        return list;
      },
      available(ctx) {
        const g = ctx.game;
        const { key } = ctx.variant!;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (key === 'cart' && cartOf(g, ctx.actor.id)) return 'You already have a cart.';
        return g.stat(ctx.actor.id, MONEY) < (key === 'cart' ? CART_PRICE : kinds.require(key).price) ? "You can't afford it." : true;
      },
      minutes: 30,
      perform(ctx) {
        const { game: g, actor, place } = ctx;
        const { key } = ctx.variant!;
        if (key === 'cart') {
          pay(g, actor.id, -CART_PRICE, { with: place.name, category: 'animals', note: 'Cart' });
          setCart(g, actor.id, { at: place.id });
          g.narrate('One cart, sound in both wheels. It is waiting outside.', 'good');
          return;
        }
        const k = kinds.require(key);
        const taken = new Set(Object.values(animalsOf(g.world)).map((a) => a.name));
        const name = pick(g, k.names.filter((n) => !taken.has(n)).length ? k.names.filter((n) => !taken.has(n)) : [...k.names]);
        let n = 1;
        while (animalsOf(g.world)[`${k.id}-${n}`]) n++;
        pay(g, actor.id, -k.price, { with: place.name, category: 'animals', note: k.label });
        saveAnimal(g, {
          id: `${k.id}-${n}`,
          kind: k.id,
          name,
          coat: pick(g, [...k.coats]),
          owner: actor.id,
          home: actor.homeId ?? place.id,
          at: place.id,
          follows: actor.id,
          needs: { food: 70, coat: 70, rest: 100, company: 50 },
          since: g.world.time,
          // Used to people, and told that you are a good one.
          bonds: { [actor.id]: { v: 16, day: 0, today: 0 } },
        });
        g.narrate(`This is ${name}. ${name} looks you over, gives nothing away, and follows you out.`, 'good');
        g.remember(actor.id, [], `Bought a ${k.label.toLowerCase()} called ${name}.`, { kind: 'purchase', salience: 6 });
      },
    });

    api.panel({
      id: 'animals.yours',
      slot: SLOTS.me,
      order: 42,
      render(game, ctx) {
        const mine = Object.values(animalsOf(game.world)).filter((a) => a.owner === ctx.viewer);
        if (!mine.length) return null;
        const blocks: Panel['blocks'] = [
          {
            type: 'list',
            items: mine.map((a) => ({
              text: `${a.name} the ${kindOf(game, a)?.label.toLowerCase() ?? a.kind}`,
              note: `${condition(needsOf(game, a))}, ${feeling(a, ctx.viewer)}, ${a.follows === ctx.viewer ? 'with you' : `at ${game.world.places[animalAt(game.world, a)]?.name ?? '?'}`}`,
            })),
          },
        ];
        return { title: 'Your animals', blocks };
      },
    });
  },
};

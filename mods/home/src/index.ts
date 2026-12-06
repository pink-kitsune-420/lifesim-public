// Home (T-503): furniture that changes how you live (a better bed means better sleep, a sofa makes TV better,
// decorations make a place cosy), and moving house as one event, so a setting can offer flats, hostels or evictions.
// Setting-free: homes are places tagged `home`; `dorm` marks a shared room (a hostel).

import { SLOTS, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import type { ImpressionDef } from '@lifesim/mod-core-life';

export interface FurnitureDef {
  /** Also the item id. */
  id: string;
  slot: 'bed' | 'seat' | 'decor';
  /** "a good mattress": for messages. */
  name: string;
  /** Multiplies the energy you get from sleeping (beds). */
  sleep?: number;
  /** Multiplies the fun from watching TV (seats). */
  tv?: number;
  /** Decoration points; 3 make a home cosy. */
  decor?: number;
}

const COSY_AT = 3;
const MAX_DECOR = 6;
/** Sleep in a shared dorm: bunks, snoring, lights at 3 am. */
const DORM_SLEEP = 0.75;

const defs = (game: Game) => game.content.customRegistry<FurnitureDef>('furniture')!;
export const furnitureAt = (game: Game, place: Id): string[] =>
  ((game.world.flags.furniture as Record<string, string[]> | undefined) ?? {})[place] ?? [];
const pieces = (game: Game, place: Id) =>
  furnitureAt(game, place)
    .map((id) => defs(game).get(id))
    .filter((d): d is FurnitureDef => !!d);
export const decorOf = (game: Game, place: Id) => pieces(game, place).reduce((s, d) => s + (d.decor ?? 0), 0);
const isHome = (game: Game, who: Id, place: { id: Id; owner?: Id; tags: string[] }) =>
  place.owner === who && game.char(who).homeId === place.id && place.tags.includes('home');

/**
 * Move someone's home (a new flat, a hostel after an eviction): the old home is given up (hidden, no owner), the new
 * one becomes theirs. Furniture comes along unless `leaveFurniture` (an eviction).
 */
export function moveHome(game: Game, who: Id, to: Id, opts: { leaveFurniture?: boolean } = {}): void {
  game.emit('home.move', { who, from: game.char(who).homeId ?? null, to, leaveFurniture: !!opts.leaveFurniture });
}

export const home: ModDefinition = {
  id: 'home',
  name: 'Home',
  version: '0.1.0',
  description: 'Furniture that changes your days (a better bed, a sofa, plants and posters), and moving house.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const reg = api.defineRegistry<FurnitureDef>('furniture');
    const add = (d: FurnitureDef, label: string, price: number, description: string) => {
      reg.add(d);
      api.item({ id: d.id, label, price, tags: ['furniture', 'sold:furniture'], description });
    };
    add(
      { id: 'good-mattress', slot: 'bed', name: 'a good mattress', sleep: 1.3 },
      'A good mattress',
      180,
      'Memory foam. You will wonder how you slept before.',
    );
    add({ id: 'sofa', slot: 'seat', name: 'a sofa', tv: 1.4 }, 'A sofa', 150, 'Second-hand, deep and very soft.');
    add({ id: 'houseplant', slot: 'decor', name: 'a houseplant', decor: 1 }, 'A houseplant', 15, 'A monstera that may outlive you.');
    add({ id: 'poster', slot: 'decor', name: 'a framed poster', decor: 1 }, 'A framed poster', 12, 'An exhibition you never went to, nicely framed.');
    add({ id: 'rug', slot: 'decor', name: 'a rug', decor: 2 }, 'A rug', 40, 'Warm underfoot, hides the worst of the floor.');
    api.condition({ id: 'cosy', label: 'Cosy', description: 'Home feels like home.', tone: 'good', mood: 5 });

    api.event<{ place: Id; item: string }>({
      id: 'home.furnish',
      reduce(world, d) {
        const all = { ...((world.flags.furniture as Record<string, string[]> | undefined) ?? {}) };
        all[d.place] = [...(all[d.place] ?? []), d.item];
        world.flags.furniture = all;
      },
    });
    api.event<{ who: Id; from: Id | null; to: Id; leaveFurniture: boolean }>({
      id: 'home.move',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const old = d.from ? world.places[d.from] : undefined;
        const next = world.places[d.to]!;
        const all = { ...((world.flags.furniture as Record<string, string[]> | undefined) ?? {}) };
        if (old) {
          delete old.owner;
          old.hidden = true;
          old.public = false;
          // Furniture comes along (or stays behind: an eviction); either way the old place is empty to us now.
          if (!d.leaveFurniture && all[old.id]?.length && !next.tags.includes('dorm')) all[next.id] = [...(all[next.id] ?? []), ...all[old.id]!];
          delete all[old.id];
        }
        world.flags.furniture = all;
        next.owner = d.who;
        next.hidden = false;
        c.homeId = d.to;
        if (c.location === d.from) c.location = d.to;
      },
      describe: (d, world) => `${world.characters[d.who]?.name ?? d.who} moves to ${world.places[d.to]?.name ?? d.to}.`,
    });

    api.action({
      id: 'home.set-up',
      label: 'Set up',
      category: 'Home',
      visible: (ctx) => ctx.place.owner === ctx.actor.id && ctx.place.tags.some((t) => t === 'home' || t === 'dorm'),
      variants: (ctx) =>
        Object.keys(ctx.actor.inventory)
          .map((id) => defs(ctx.game).get(id))
          .filter((d): d is FurnitureDef => !!d && (ctx.actor.inventory[d.id] ?? 0) > 0)
          .map((d) => ({ key: d.id, label: `Set up ${d.name}` })),
      available(ctx) {
        if (ctx.place.tags.includes('dorm')) return "There's nowhere to put it in a dorm.";
        const d = defs(ctx.game).require(ctx.variant!.key);
        const here = pieces(ctx.game, ctx.place.id);
        if (d.slot !== 'decor' && here.some((p) => p.slot === d.slot && p.id === d.id)) return `You already have ${d.name}.`;
        if (d.slot === 'decor' && decorOf(ctx.game, ctx.place.id) >= MAX_DECOR) return 'There is no room for more.';
        return true;
      },
      minutes: 30,
      perform(ctx) {
        const d = defs(ctx.game).require(ctx.variant!.key);
        ctx.game.give(ctx.actor.id, d.id, -1);
        ctx.game.emit('home.furnish', { place: ctx.place.id, item: d.id });
        ctx.game.narrate(`You set up ${d.name}. The place looks a little more like yours.`, 'good');
      },
    });

    // Sleep: a better bed adds energy; a dorm bunk takes some away.
    const bedFactor = (game: Game, place: Id) => {
      const p = game.world.places[place];
      if (p?.tags.includes('dorm')) return DORM_SLEEP;
      return Math.max(1, ...pieces(game, place).map((d) => d.sleep ?? 1));
    };
    api.patch('action', 'core-life.sleep', (def) => {
      const tick = def.tick;
      def.tick = (ctx, m) => {
        tick?.(ctx, m);
        const f = bedFactor(ctx.game, ctx.place.id);
        if (f !== 1) ctx.game.addStats(ctx.actor.id, { 'need.energy': ((f - 1) * 16.2 * m) / 60 });
      };
    });
    api.patch('action', 'core-life.tv', (def) => {
      const tick = def.tick;
      def.tick = (ctx, m) => {
        tick?.(ctx, m);
        const f = Math.max(1, ...pieces(ctx.game, ctx.place.id).map((d) => d.tv ?? 1));
        if (f !== 1) ctx.game.addStats(ctx.actor.id, { 'need.fun': ((f - 1) * 9 * m) / 60 });
      };
    });

    // A decorated home is cosy while you're in it.
    api.system({
      id: 'home.cosy',
      every: 60,
      run(game) {
        const p = game.char(game.world.playerId);
        const place = game.world.places[p.location];
        if (!place || !isHome(game, p.id, place) || decorOf(game, place.id) < COSY_AT) return;
        const until = p.conditions.cosy ?? -1;
        if (until - game.world.time <= 60) game.addCondition(p.id, 'cosy', 2);
      },
    });

    // No fixed address: a dorm bed as your home makes interviews harder.
    api.registry<ImpressionDef>('impressions').add({
      id: 'no-fixed-address',
      apply: (game, who, context) => (context === 'interview' && game.world.places[game.char(who).homeId ?? '']?.tags.includes('dorm') ? -0.08 : 0),
    });

    api.panel({
      id: 'home.home',
      slot: SLOTS.me,
      order: 35,
      render(game, ctx) {
        const me = game.char(ctx.viewer);
        const place = game.world.places[me.homeId ?? ''];
        if (!place) return null;
        const items = pieces(game, place.id).map((d) => ({ text: d.name.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase()) }));
        const blocks: { type: 'text'; text: string; tone?: 'muted' }[] = [{ type: 'text', text: place.name }];
        if (!items.length)
          blocks.push({ type: 'text', text: place.tags.includes('dorm') ? 'A bunk in a shared dorm.' : 'Bare walls for now.', tone: 'muted' });
        return { title: 'Home', blocks: items.length ? [...blocks, { type: 'list', items }] : blocks };
      },
    });
  },
};

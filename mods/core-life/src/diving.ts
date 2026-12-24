// Under the water: how long a breath lasts, how deep someone can go, and who needs no breath at all. Views draw it; the
// rules are here, so gills, a spell or a helmet from another mod only has to say who it lets breathe.

import type { ActionCtx, Game, Id, ModApi } from '@lifesim/engine';
import { bodyConditioningOf } from './body-conditioning';
import type { TravelMode } from './index';
import { say } from './lines';
import { getSpeciesEntry } from './species-registry';
import { worldPositionOf } from './street';
import { bornSwimmer, swimEffort, swimOf, SWIM_ENERGY, SWIM_PLACE } from './water';

/** Something that lets a character breathe water. Register more with `api.registry<WaterBreath>('water-breathing')`. */
export interface WaterBreath {
  id: string;
  /** What does it: "Gills", "Diving helmet". */
  label: string;
  breathes(game: Game, who: Id): boolean;
  /** How deep it is any good, in metres. Left out: as deep as the water goes. */
  metres?: number;
}

/** Something lying on the bottom that can be searched, as the view that was there last saw it. */
export interface Sunken {
  id: Id;
  what: 'wreck' | 'ruin' | 'boat';
}

export const DIVING_GEAR = 'diving-gear';

/** What lets `who` breathe under water, or null when they have to hold their breath. */
export function waterBreathOf(game: Game, who: Id): WaterBreath | null {
  const all = (game.content.customRegistry<WaterBreath>('water-breathing')?.all() ?? []).filter((w) => w.breathes(game, who));
  return all.sort((a, b) => (b.metres ?? Infinity) - (a.metres ?? Infinity))[0] ?? null;
}

export interface Dive {
  /** How long they can stay down, in seconds; Infinity for those who breathe water. */
  seconds: number;
  /** How deep they can go, in metres. */
  metres: number;
  breath: WaterBreath | null;
  /** Why they can't go under now. */
  reason: string | null;
}

/** What `who` can do under water right now. Holding your breath and standing the pressure both come with practice. */
export function diveOf(game: Game, who: Id): Dive {
  const breath = waterBreathOf(game, who);
  const skill = game.stat(who, 'skill.diving');
  const fit = Math.max(0, (bodyConditioningOf(game, who).chest?.level ?? 10) - 10) / 90;
  const held = { seconds: Math.round(35 + skill * 1.4 + fit * 20), metres: Math.round(6 + skill * 0.2) };
  return {
    seconds: breath ? Infinity : held.seconds,
    metres: breath ? Math.max(held.metres, breath.metres ?? Infinity) : held.metres,
    breath,
    reason: swimOf(game, who).reason,
  };
}

const practice = (game: Game, who: Id, m: number) =>
  game.addStats(who, {
    'skill.diving': (Math.max(0.6, 5 - game.stat(who, 'skill.diving') / 24) * m) / 60,
    'skill.swimming': (Math.max(0.3, 2 - game.stat(who, 'skill.swimming') / 50) * m) / 60,
    'need.fun': (12 * m) / 60,
    'need.energy': (-swimEffort(game, who) * m) / 60,
    'need.hygiene': (4 * m) / 60,
  });
const drip = (game: Game, who: Id) => void (bornSwimmer(game, who) || game.addCondition(who, 'soaked', 1));

/** Diving in person, in the views with a world to move in. Never on a travel menu. */
export const diveMode: TravelMode = {
  id: 'dive',
  label: 'Dive',
  order: 2,
  exposed: true,
  minutes: (km) => Math.max(5, Math.round((km * 34) / 5) * 5),
  available: () => false,
  tick: (game, who, m) => {
    practice(game, who, m);
    drip(game, who);
  },
};

/** What has been searched already. */
export const searchedSunken = (game: Game): readonly Id[] => (game.world.flags.sunkenSearched as unknown as Id[] | undefined) ?? [];

export function registerDiving(api: ModApi): void {
  api.stat({
    id: 'skill.diving',
    label: 'Diving',
    kind: 'skill',
    skill: { category: 'Movement', scale: 'specialist', parent: 'skill.swimming' },
    min: 0,
    max: 100,
    initial: 4,
    format: 'level',
  });
  const ways = api.defineRegistry<WaterBreath>('water-breathing');
  ways.add({
    id: 'gills',
    label: 'Gills',
    breathes: (game, who) => {
      const look = game.char(who).flags.visualLook as { speciesModel?: string } | undefined;
      return bornSwimmer(game, who) || !!getSpeciesEntry(look?.speciesModel)?.capabilities.aquaticRespiration;
    },
  });
  ways.add({
    id: 'water-breathing',
    label: 'Water breathing',
    breathes: (game, who) => game.hasCondition(who, 'water-breathing'),
  });
  ways.add({ id: DIVING_GEAR, label: 'Diving gear', metres: 30, breathes: (game, who) => (game.char(who).inventory[DIVING_GEAR] ?? 0) > 0 });
  api.condition({
    id: 'water-breathing',
    label: 'Breathing water',
    description: 'Water goes in and out as easily as air. It will not last for ever.',
    tone: 'good',
    mood: 2,
  });
  api.item({
    id: 'sea-shell',
    label: 'Seashell',
    price: 2,
    tags: ['keepsake', 'sea-find'],
    description: 'Spiralled and pink inside. Hold it to your ear.',
  });
  api.item({
    id: 'old-coin',
    label: 'Old coin',
    price: 18,
    tags: ['keepsake', 'sea-find'],
    description: 'Worn nearly smooth, from a long way down.',
  });
  api.item({ id: 'pearl', label: 'Pearl', price: 60, tags: ['keepsake', 'sea-find'], description: 'Small, not quite round, and glowing a little.' });

  const byWater = (ctx: ActionCtx) => {
    const pos = worldPositionOf(ctx.game.world);
    return ctx.place.tags.includes(SWIM_PLACE) || (pos?.room === null && !!pos.shore);
  };
  api.action({
    id: 'core-life.dive',
    label: 'Go diving',
    category: 'Leisure',
    description: 'Half an hour, mostly under the water.',
    visible: (ctx) => !!ctx.actor.isPlayer && byWater(ctx),
    available: ({ game, actor }) => {
      const { reason } = diveOf(game, actor.id);
      if (reason) return reason;
      return game.stat(actor.id, 'need.energy') < swimEffort(game, actor.id) / 2 + SWIM_ENERGY ? 'Too tired to dive that long.' : true;
    },
    minutes: 30,
    tick: (ctx, m) => practice(ctx.game, ctx.actor.id, m),
    perform(ctx) {
      const { game, actor } = ctx;
      drip(game, actor.id);
      const how = waterBreathOf(game, actor.id) ? 'breathing' : game.stat(actor.id, 'skill.diving') < 25 ? 'learning' : 'able';
      game.narrate(say(game, `core-life.dive.${how}`, {}, { who: actor.id, at: ctx.place.id }), 'good');
      if (game.rng.chance(0.2)) {
        game.give(actor.id, 'sea-shell', 1);
        game.narrate('You bring up a shell.', 'info');
      }
    },
  });
  api.text('core-life.dive.learning', [
    'You get a look at the bottom, and then your chest wants air and that is that. You go back down anyway.',
    'Down, a handful of sand to prove it, and up again gasping.',
    'Your ears complain. Below you something silver turns all at once and is gone.',
    'You stay under a little longer each time, and count.',
  ]);
  api.text('core-life.dive.able', [
    'You let yourself sink until the light goes green, and hang there without a sound.',
    'You follow the bottom down as it slopes away, weed brushing your hands.',
    'A shoal parts around you and closes again behind.',
    'Slow, easy kicks. Up for air, and down again before the rings have gone.',
  ]);
  api.text('core-life.dive.breathing', [
    'You breathe out, and in again, and keep going down. There is no hurry at all.',
    'You sit on the bottom for a while and watch the light move over the sand.',
    'Fish stop minding you after a few minutes. One keeps you company the whole way round.',
    'Up there is only a bright ceiling. You leave it for later.',
  ]);

  api.event<{ id: Id }>({
    id: 'core-life.sunken-searched',
    reduce(world, { id }) {
      world.flags.sunkenSearched = [...new Set([...((world.flags.sunkenSearched as unknown as Id[] | undefined) ?? []), id])] as never;
    },
  });
  const lying = (game: Game): Sunken | null => worldPositionOf(game.world)?.sunken ?? null;
  api.action({
    id: 'core-life.search-sunken',
    label: 'Search what lies here',
    category: 'Leisure',
    description: 'Something went down here, a long time ago.',
    visible: (ctx) => !!ctx.actor.isPlayer && !!lying(ctx.game),
    available: ({ game }) => (searchedSunken(game).includes(lying(game)!.id) ? 'You have been through this already.' : true),
    minutes: 5,
    perform({ game, actor }) {
      const { id, what } = lying(game)!;
      game.emit('core-life.sunken-searched', { id });
      const coins = what === 'boat' ? 0 : 1 + Math.floor(game.rng.next() * 3);
      const pearl = what !== 'boat' && game.rng.chance(0.35);
      if (coins) game.give(actor.id, 'old-coin', coins);
      else game.give(actor.id, 'sea-shell', 1);
      if (pearl) game.give(actor.id, 'pearl', 1);
      const found = [coins ? (coins > 1 ? `${coins} old coins` : 'an old coin') : 'a shell', ...(pearl ? ['a pearl'] : [])].join(' and ');
      game.narrate(say(game, `core-life.sunken.${what}`, { found }, { who: actor.id }), 'good');
      game.addStats(actor.id, { 'need.fun': 12 });
      const seen = { wreck: 'a wreck', ruin: 'ruins', boat: 'a sunken boat' }[what];
      game.remember(actor.id, [], `Dived down to ${seen}, and found ${found}.`, { kind: 'discovery', salience: 6 });
    },
  });
  api.text('core-life.sunken.wreck', [
    'You feel your way in between the ribs. In the silt under what was the cabin you find {found}.',
    'Fish have the run of the ship now. They let you look, and you come away with {found}.',
  ]);
  api.text('core-life.sunken.ruin', [
    'Steps, a doorway, the foot of a wall: people lived here once. Between two stones lies {found}.',
    'You brush the silt from a carved step. Someone left {found} here, or lost it.',
  ]);
  api.text('core-life.sunken.boat', ['A small boat, gone down with nobody in it by the look of things. All that is left is {found}.']);
}

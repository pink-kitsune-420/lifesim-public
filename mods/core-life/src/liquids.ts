// Liquids, and the marks they leave. A liquid is plain data that any mod can add. A mark is one saved spot on the floor,
// the ground or the side of something; what lands on clothes is told to whoever keeps track of clothes ('body.splash').

import { minuteOfDay, owns, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { bodyConfigurationOf, respiratoryPlan } from './body-capabilities';
import { snowOn, weatherOver } from './grounds';
import { currentRoomOf } from './rooms';
import { say } from './lines';
import { worldPositionOf } from './street';

export interface LiquidDef {
  id: Id;
  /** "blood", "mud": after "covered in". */
  label: string;
  /** Hex, fresh and once it has dried. */
  color: string;
  dried: string;
  /** Minutes until it has dried. */
  dries: number;
  /** Hours a mark lasts by itself. Left out: until somebody cleans it, or the rain does. */
  lasts?: number;
  /** Rain leaves it where it is. */
  oily?: boolean;
  /** 0 to 1: how much of it stays in cloth that is washed after it has dried. */
  holds: number;
  /** How slippery it makes the floor, 0 to 1. */
  slick?: number;
  /** How bad it looks on somebody, 0 to 1. */
  alarming?: number;
  /** Whether this world wants to see it at all. */
  shown?: (game: Game) => boolean;
}

export const LIQUIDS: LiquidDef[] = [
  { id: 'blood', label: 'blood', color: '#9c1c28', dried: '#5a2320', dries: 90, holds: 0.4, slick: 0.35, alarming: 1 },
  { id: 'coolant', label: 'coolant', color: '#3cc6d4', dried: '#4f9aa3', dries: 240, holds: 0.3, slick: 0.5, alarming: 0.5 },
  { id: 'sap', label: 'sap', color: '#b98a2e', dried: '#8a6424', dries: 180, holds: 0.6, alarming: 0.4 },
  { id: 'gel', label: 'slime', color: '#6fc98a', dried: '#7ba88a', dries: 360, holds: 0.2, slick: 0.8, alarming: 0.4 },
  { id: 'mud', label: 'mud', color: '#5b4630', dried: '#8a7355', dries: 120, holds: 0, slick: 0.45, alarming: 0.15 },
  { id: 'water', label: 'water', color: '#7f97a6', dried: '#7f97a6', dries: 40, lasts: 0.7, holds: 0, slick: 0.4 },
  { id: 'oil', label: 'oil', color: '#23211f', dried: '#34302b', dries: 2880, oily: true, holds: 0.75, slick: 0.86, alarming: 0.15 },
  { id: 'paint', label: 'paint', color: '#3f74b5', dried: '#4a78b0', dries: 120, oily: true, holds: 0.85, slick: 0.4 },
  { id: 'coffee', label: 'coffee', color: '#5a3a22', dried: '#7d5a3a', dries: 45, holds: 0.4, slick: 0.3 },
  { id: 'tea', label: 'tea', color: '#9a6328', dried: '#7d5b37', dries: 45, holds: 0.35, slick: 0.3 },
  { id: 'milk', label: 'milk', color: '#efeae0', dried: '#dfd9cc', dries: 50, holds: 0.25, slick: 0.35 },
  { id: 'juice', label: 'juice', color: '#d9902b', dried: '#a87634', dries: 50, holds: 0.35, slick: 0.35 },
  { id: 'beer', label: 'beer', color: '#c88d2c', dried: '#9a7a42', dries: 45, holds: 0.3, slick: 0.35 },
  { id: 'wine', label: 'red wine', color: '#7c1f3c', dried: '#6f3346', dries: 45, holds: 0.6, slick: 0.3 },
  { id: 'sauce', label: 'sauce', color: '#b8432a', dried: '#92442f', dries: 60, holds: 0.35, slick: 0.4 },
];

/** Something people do that now and then ends up on them. */
export interface SplashSource {
  id: Id;
  /** The action, or every action in a category. */
  action?: Id;
  category?: string;
  liquid: Id;
  /** 0 to 1 each: how much lands, and how often. */
  much: number;
  chance: number;
}
const SOURCES: SplashSource[] = [
  { id: 'cooking', action: 'core-life.cook', liquid: 'sauce', much: 0.35, chance: 0.12 },
  { id: 'coffee', action: 'core-life.brew-coffee', liquid: 'coffee', much: 0.3, chance: 0.06 },
  { id: 'soil', category: 'Farming', liquid: 'mud', much: 0.45, chance: 0.6 },
  { id: 'gutting', action: 'fishing.clean', liquid: 'blood', much: 0.25, chance: 0.4 },
];

/** One mark. Drops lie about its middle, a pool fills it, and a spray is drawn out along `dir`. */
export interface Mark {
  x: number;
  z: number;
  /** On the side of something: how high, and which way that side faces. On the ground without. */
  y?: number;
  face?: 'x' | '-x' | 'z' | '-z';
  /** Metres across, half of it. */
  r: number;
  dir?: number;
  shape: 'drops' | 'pool' | 'spray';
}
export interface Stain extends Mark {
  n: number;
  liquid: Id;
  place: Id;
  /** null = outdoors. */
  room: string | null;
  /** World time it landed. */
  at: number;
}
interface Marks {
  next: number;
  list: Stain[];
}
/** The oldest go first. Enough for a bad night, and little enough to save. */
const MOST = 80;
const WIDEST = 0.75;

const marksOf = (world: World): Marks => (world.flags.stains as unknown as Marks | undefined) ?? { next: 1, list: [] };
export const stainsOf = (world: World): readonly Stain[] => marksOf(world).list;
export const liquidOf = (game: Game, id: Id): LiquidDef | undefined => game.content.customRegistry<LiquidDef>('liquids')?.get(id);
/** False where the world has been asked not to show it. */
export const liquidShown = (game: Game, id: Id): boolean => {
  const l = liquidOf(game, id);
  return !!l && (l.shown?.(game) ?? true);
};
/** What somebody has in their veins, or null for those with nothing that runs. */
export function bodyLiquid(game: Game, who: Id): Id | null {
  const { medium } = respiratoryPlan(bodyConfigurationOf(game, who));
  return medium === 'none' ? null : medium;
}

/** What `liquid` looks like after so many minutes. */
export function liquidColor(l: LiquidDef, minutes: number): string {
  const t = Math.min(1, Math.max(0, minutes / l.dries));
  const part = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(part(l.color, i) + (part(l.dried, i) - part(l.color, i)) * t).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
}

const round = (n: number) => Math.round(n * 100) / 100;
/** Leave marks somewhere. */
export function spill(game: Game, liquid: Id, at: { place: Id; room: string | null }, marks: readonly Mark[]): void {
  if (!marks.length || !liquidOf(game, liquid)) return;
  game.emit('world.stain', {
    liquid,
    place: at.place,
    room: at.room,
    marks: marks.map((m) => ({ ...m, x: round(m.x), z: round(m.z), r: round(m.r) })),
  });
}
/** Get some of it on somebody: `much` from 0 to 1. */
export function splashOn(game: Game, who: Id, liquid: Id, much: number): void {
  if (much > 0 && liquidOf(game, liquid)) game.emit('body.splash', { who, liquid, much: round(Math.min(1, much)) });
}

const isOut = (s: { room: string | null }) => s.room === null;
/** The marks in reach of the player: the whole room, or a few steps of street. */
export function stainsHere(game: Game): Stain[] {
  const pos = worldPositionOf(game.world);
  const room = pos?.room === null ? null : (currentRoomOf(game)?.id ?? null);
  return stainsOf(game.world).filter(
    (s) =>
      liquidShown(game, s.liquid) && s.room === room && (isOut(s) ? Math.hypot(s.x - pos!.x, s.z - pos!.z) < 5 : s.place === game.player.location),
  );
}

/** What an hour does: rain and snow take what is outside, some of it dries to nothing, and shops get cleaned at night. */
function anHour(game: Game): void {
  const { list } = marksOf(game.world);
  if (!list.length) return;
  const { time, places } = game.world;
  const washed = weatherOver(game.world)?.id === 'rain' || snowOn(game.world);
  const night = Math.floor(minuteOfDay(time) / 60) === 5;
  const gone = list.filter((s) => {
    const l = liquidOf(game, s.liquid);
    const age = time - s.at;
    if (!l || (l.lasts !== undefined && age >= l.lasts * 60)) return true;
    if (isOut(s)) return (washed && !l.oily && age >= 60) || age > 14 * 1440;
    return night && age >= 60 && !places[s.place]?.owner;
  });
  if (gone.length) game.emit('world.stain.gone', { ids: gone.map((s) => s.n) });
}

export function registerLiquids(api: ModApi): void {
  const liquids = api.defineRegistry<LiquidDef>('liquids');
  for (const l of LIQUIDS) liquids.add(l);
  const sources = api.defineRegistry<SplashSource>('splash-sources');
  for (const s of SOURCES) sources.add(s);

  api.event<{ liquid: Id; place: Id; room: string | null; marks: Mark[] }>({
    id: 'world.stain',
    noise: true,
    reduce(world, d) {
      let { next, list } = marksOf(world);
      list = [...list];
      for (const m of d.marks) {
        // Pools that meet are one pool.
        const i = m.shape === 'pool' ? list.findIndex((s) => s.shape === 'pool' && s.liquid === d.liquid && s.place === d.place && s.room === d.room && Math.hypot(s.x - m.x, s.z - m.z) < s.r + m.r * 0.5) : -1; // prettier-ignore
        if (i >= 0) {
          const s = list[i]!;
          list[i] = { ...s, at: world.time, r: round(Math.min(WIDEST, Math.hypot(s.r, m.r))) };
        } else list.push({ ...m, n: next++, liquid: d.liquid, place: d.place, room: d.room, at: world.time });
      }
      world.flags.stains = { next, list: list.slice(-MOST) } as never;
    },
  });
  api.event<{ ids: number[] }>({
    id: 'world.stain.gone',
    noise: true,
    reduce(world, d) {
      const { next, list } = marksOf(world);
      const left = list.filter((s) => !d.ids.includes(s.n));
      if (left.length) world.flags.stains = { next, list: left } as never;
      else delete world.flags.stains;
    },
  });
  // Only for others to hear of: clothes are kept by whichever mod has them.
  api.event<{ who: Id; liquid: Id; much: number }>({ id: 'body.splash', noise: true, reduce() {} });
  api.system({ id: 'core-life.stains', every: 60, run: anHour });

  api.on('activity.set', (ev, game) => {
    const { who, activity } = ev.data as { who: Id; activity: { action: Id; from: number } | null };
    if (!activity || !game.world.characters[who]?.isPlayer) return;
    const category = game.content.actions.get(activity.action)?.category;
    for (const s of game.content.customRegistry<SplashSource>('splash-sources')!.all()) {
      if (s.action ? s.action !== activity.action : s.category !== category) continue;
      // Decided by the moment and not by the dice, so that nothing else in the world comes out differently for it.
      const lot = Math.sin(activity.from * 0.731 + s.id.length * 17.3 + game.world.seed) * 43758.5453;
      if (lot - Math.floor(lot) < s.chance) splashOn(game, who, s.liquid, s.much);
    }
  });

  api.action({
    id: 'core-life.mop',
    label: 'Clean up the mess',
    category: 'Home',
    visible: (ctx) => !!ctx.actor.isPlayer && stainsHere(ctx.game).length > 0,
    minutes: (ctx) => Math.min(30, 5 + 2 * stainsHere(ctx.game).length),
    perform(ctx) {
      const here = stainsHere(ctx.game);
      ctx.game.emit('world.stain.gone', { ids: here.map((s) => s.n) });
      const mine = owns(ctx.place, ctx.actor.id);
      ctx.game.narrate(say(ctx.game, mine ? 'core-life.mop.home' : 'core-life.mop', {}, { who: ctx.actor.id }), 'info');
    },
  });
  api.text('core-life.mop', ['On your knees with a wet cloth until there is nothing to see.', 'You scrub at it until the water runs clear.', 'It takes longer than you thought. It always does.']); // prettier-ignore
  api.text('core-life.mop.home', ['You fetch a bucket and get it out before it sets for good.', 'A cloth, hot water, and some patience. As if nothing had happened.', 'You mop the floor, then mop it again to be sure.']); // prettier-ignore
}

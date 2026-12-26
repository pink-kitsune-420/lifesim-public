// Street lamps that somebody has to light. Which districts have them, how many, and whose job it is, is data; a player
// who holds the post goes round and lights them one by one, and if nobody does, the street stays dark.

import { hm, startOfDay, type Game, type Id, type ModApi } from '@lifesim/engine';
import { mainsOf, registerActionCategory, say, spotId, worldPositionOf, type Mains } from '@lifesim/mod-core-life';
import { currentShift, getJob, jobsRegistry, type ShiftAt } from './index';

export interface LampRound {
  /** The district it is done in. */
  id: Id;
  /** The most street lamps there are; 0 for a place where nobody has put any up. */
  lamps: number;
  /** The job of lighting them, if it is one. Without, somebody simply sees to it. */
  job?: string;
  /** Who does it while no player has the job, as it reads in a sentence. */
  by: string;
}
const DUSK = hm(18);
const LATE = hm(19);
const DAWN = hm(6);
/** Minutes to a lamp: up the ladder, trim the wick, light it, and on to the next. */
const EACH = 5;

/** Views say which lamp someone stands under, and how many there are in that district. */
export const lampToken = (district: Id, x: number, z: number, of: number): string =>
  ['lamp', encodeURIComponent(district), Math.round(x * 10), Math.round(z * 10), of].join(':');
interface LampHere {
  district: Id;
  spot: string;
  of: number;
}
function lampHere(game: Game, who: Id): LampHere | null {
  const pos = worldPositionOf(game.world, who);
  if (pos?.room !== null) return null;
  const [, district, x, z, of] = pos.beside?.find((b) => b.startsWith('lamp:'))?.split(':') ?? [];
  if (!district || !Number.isFinite(Number(x)) || !Number.isFinite(Number(z)) || !(Number(of) > 0)) return null;
  return { district: decodeURIComponent(district), spot: spotId(Number(x) / 10, Number(z) / 10), of: Number(of) };
}

const lampsOf = (game: Game, district: Id) => mainsOf(game.world).lamps?.[district];
const set = (game: Game, district: Id, lamps: NonNullable<Mains['lamps']>[Id]) => game.emit('world.mains', { lamps: { [district]: lamps } });
const isDark = (time: number) => time % 1440 >= DUSK - 30 || time % 1440 < DAWN;
const nextDawn = (time: number) => startOfDay(time) + DAWN + (time % 1440 < DAWN ? 0 : 1440);
/** Lamps that burn are put out by daylight, not one at a time: nobody misses them. */
function lightAll(game: Game, r: LampRound): void {
  set(game, r.id, { until: nextDawn(game.world.time), most: r.lamps });
}

const shiftOf = (game: Game, who: Id, job: string): ShiftAt | null => {
  const def = jobsRegistry(game).get(job);
  return def && getJob(game, who)?.id === job ? currentShift(def, game.world.time) : null;
};
/** The player whose round it is tonight, or nobody. */
function onRound(game: Game, r: LampRound): Id | null {
  if (!r.job) return null;
  return game.people().find((c) => c.isPlayer && shiftOf(game, c.id, r.job!) && ((c.flags.excusedUntil as number | undefined) ?? -1) <= game.world.time)?.id ?? null; // prettier-ignore
}

export interface RoundWork {
  /** Close a shift that was worked outdoors, for the share of it that was done. */
  finish(game: Game, who: Id, shift: ShiftAt, share: number): void;
}

export function registerLamps(api: ModApi, { finish }: RoundWork): void {
  const rounds = api.defineRegistry<LampRound>('lamp-rounds');
  registerActionCategory(api, { id: 'Lamps', group: 'purpose', order: 28, description: 'Street lamps, where somebody has to light them' });

  const run = (game: Game) => {
    const now = game.world.time;
    for (const r of rounds.all()) {
      const was = lampsOf(game, r.id);
      if (!was || was.most !== r.lamps) set(game, r.id, { ...(was ?? { until: isDark(now) ? nextDawn(now) : 0 }), most: r.lamps });
      if (!r.lamps || now % 1440 !== (r.job ? LATE : DUSK)) continue;
      // Whoever has the post is out there with the ladder, or ought to be.
      if (onRound(game, r)) continue;
      lightAll(game, r);
    }
    for (const c of game.people()) {
      const done = c.flags.lampRound as { key: string; end: number; lit: number; of: number } | null | undefined;
      if (!done || now < done.end) continue;
      game.setFlag(c.id, 'lampRound', null);
      const job = getJob(game, c.id);
      if (!job || job.done.includes(done.key)) continue;
      game.as(c.id, () => finish(game, c.id, { key: done.key, start: done.end - 180, end: done.end }, done.lit / done.of));
    }
  };
  api.on('player.set', (_ev, game) => run(game));
  api.system({ id: 'work.lamps', every: 15, run });

  const carriesFlame = (game: Game, who: Id) =>
    Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && game.content.items.get(id)?.tags.includes('tool:flame'));
  const roundIn = (district: Id) => rounds.all().find((r) => r.id === district);
  const isLit = (game: Game, l: LampHere) => {
    const now = lampsOf(game, l.district);
    return !!now && now.until > game.world.time && (!now.some || now.some.includes(l.spot));
  };

  api.action({
    id: 'work.light-lamp',
    label: 'Light the lamp',
    category: 'Lamps',
    primary: true,
    visible(ctx) {
      const l = ctx.actor.isPlayer ? lampHere(ctx.game, ctx.actor.id) : null;
      return !!l && !!roundIn(l.district)?.lamps && !isLit(ctx.game, l);
    },
    available(ctx) {
      const { game } = ctx;
      const r = roundIn(lampHere(game, ctx.actor.id)!.district)!;
      if (!isDark(game.world.time)) return 'Not in daylight. Oil costs money.';
      if (r.job && shiftOf(game, ctx.actor.id, r.job)) return true;
      return carriesFlame(game, ctx.actor.id) || 'You have nothing to light it with. A tinderbox would do.';
    },
    minutes: EACH,
    perform(ctx) {
      const { game } = ctx;
      const who = ctx.actor.id;
      const l = lampHere(game, who);
      const r = l && roundIn(l.district);
      if (!l || !r) return;
      const now = lampsOf(game, l.district);
      const some = [...new Set([...((now && now.until > game.world.time && now.some) || []), l.spot])];
      const all = some.length >= l.of;
      set(game, l.district, { until: nextDawn(game.world.time), most: r.lamps, ...(all ? {} : { some }) });
      const shift = r.job ? shiftOf(game, who, r.job) : null;
      const job = getJob(game, who);
      if (!shift || !job || job.done.includes(shift.key)) {
        game.narrate(say(game, all ? 'work.lamp.all' : 'work.lamp', {}, { who }), all ? 'good' : 'info');
        return;
      }
      const lit = some.length;
      game.setFlag(who, 'lampRound', all ? null : { key: shift.key, end: shift.end, lit, of: l.of });
      game.narrate(
        all ? say(game, 'work.lamp.all', {}, { who }) : `${say(game, 'work.lamp', {}, { who })} ${lit} of ${l.of}.`,
        all ? 'good' : 'info',
      );
      if (all) finish(game, who, shift, 1);
    },
  });
  api.text('work.lamp', [
    'You trim the wick, touch the flame to it and close the little door. A yellow ring opens on the ground.',
    'It smokes, sulks and catches. The corner looks friendlier at once.',
    'Up the ladder, a drop of oil, a spark. Somebody below says goodnight to you.',
    'The glass is black on one side. You wipe it with your sleeve, and light it.',
  ]);
  api.text('work.lamp.all', [
    'That was the last of them. You look back down the street, and every light in it is yours.',
    'The last wick catches. Behind you the whole ward glows, and somebody opens a shutter to look.',
  ]);
}

/** A whole round done as one shift: every lamp in the district is lit by whoever works it. */
export function roundDone(game: Game, job: string, share: number): void {
  const r = game.content.customRegistry<LampRound>('lamp-rounds')?.all().find((q) => q.job === job); // prettier-ignore
  if (r && share > 0.8) lightAll(game, r);
}

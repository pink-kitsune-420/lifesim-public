// Keeping the water running, and what happens when it doesn't. Every change is an event; which districts are dry, told to
// boil it or have their drains coming up is worked out from the plan and written down for everything else to read (`tapsOf`).

import { playerIds, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import {
  carriedTo,
  cutIn,
  diceFor,
  dryAt,
  isStormy,
  keepWater,
  keptAt,
  outdoorTemp,
  tapsOf,
  waterOnGround,
  weatherOver,
  type PipeTrouble,
} from '@lifesim/mod-core-life';
import {
  netsOf,
  plannedNets,
  pumpsRun,
  runningTo,
  towerNow,
  troublesOf,
  waterOf,
  whyDry,
  type Tank,
  type Trouble,
  type TroubleCause,
  type WaterDef,
} from './net';

export const TROUBLE = 'water.trouble';
export const CARRY = 'water.carry';
export type HowOften = 'never' | 'some' | 'often';
export const howOften = (game: Game): HowOften => (game.option<string>(TROUBLE) as HowOften) ?? 'some';
const isCarried = (game: Game): boolean => game.option<boolean>(CARRY);

type Change =
  | { nets: Record<Id, WaterDef> }
  | { trouble: Trouble }
  | { mended: string[] }
  | { told: string[]; sooner: number }
  | { tank: Record<Id, Tank> }
  | { still: Record<Id, number | null> };

export function registerWaterState(api: ModApi): void {
  api.event<Change>({
    id: 'water.change',
    noise: true,
    reduce(world, d) {
      const was = waterOf(world);
      const troubles = { ...was.troubles };
      const still = { ...was.still };
      if ('trouble' in d) troubles[d.trouble.id] = d.trouble;
      if ('mended' in d) for (const id of d.mended) delete troubles[id];
      if ('told' in d)
        for (const id of d.told) {
          const t = troubles[id];
          if (t) troubles[id] = { ...t, told: true, until: world.time + Math.round((t.until - world.time) * d.sooner) };
        }
      if ('still' in d)
        for (const [id, at] of Object.entries(d.still)) {
          if (at === null) delete still[id];
          else still[id] = at;
        }
      world.flags.water = {
        nets: 'nets' in d ? d.nets : was.nets,
        tanks: 'tank' in d ? { ...was.tanks, ...d.tank } : was.tanks,
        troubles,
        still,
      } as never;
    },
  });
}

/** Write the plan down, if this world has none yet. */
export function layPipes(game: Game): void {
  if (game.world.flags.water) return;
  const all = plannedNets(game.world, game.content);
  if (all.length) game.emit('water.change', { nets: Object.fromEntries(all.map((n) => [n.id, n])) });
}

const HOURS: Record<string, number> = { main: 5, trunk: 7, pumps: 6, sewer: 7, foul: 22, lateral: 8, riser: 6 };
/** Something goes wrong under the street, until somebody has been to see to it. */
export function breakPipe(game: Game, id: string, cause: TroubleCause, at: { x?: number; z?: number; hours?: number } = {}): Trouble {
  const { hours, ...rest } = at;
  const { time } = game.world;
  const dice = diceFor(game, `pipe|${id}`);
  const along = Math.round(dice.next() * 100) / 100;
  const usual = (HOURS[id.split(':')[0]!] ?? 6) * (0.7 + 0.6 * dice.next()) * (cause === 'frost' ? 1.4 : 1);
  const trouble: Trouble = { id, cause, at: time, until: time + Math.max(60, Math.round((hours ?? usual) * 60)), along, ...rest };
  game.emit('water.change', { trouble });
  settleWater(game);
  return trouble;
}
/** Block one building's sewer lateral, backing up only that connected building. */
export const blockLateral = (
  game: Game,
  placeId: Id,
  cause: TroubleCause = 'blocked',
  at: { x?: number; z?: number; hours?: number } = {},
): Trouble => breakPipe(game, `lateral:${placeId}`, cause, at);
/** Clear a single building's blocked sewer lateral. */
export const clearLateral = (game: Game, placeId: Id): void => mendPipes(game, [`lateral:${placeId}`]);
/** Shut off or reopen a building's water stopcock. Returns the new shut-off state (`true` = off). */
export function toggleStopcock(game: Game, placeId: Id, off?: boolean): boolean {
  const nowOff = !!tapsOf(game.world).stopcockOff?.[placeId];
  const next = off ?? !nowOff;
  if (next !== nowOff) game.emit('world.taps', { stopcockOff: { [placeId]: next ? true : null } });
  return next;
}
/** Active blocked sewer laterals belonging to buildings in a district. */
export const blockedLateralsIn = (world: World, district: Id): { placeId: Id; placeName: string; trouble: Trouble }[] =>
  troublesOf(world).flatMap((t) => {
    if (!t.id.startsWith('lateral:')) return [];
    const placeId = t.id.slice(8);
    const place = world.places[placeId];
    return place?.district === district ? [{ placeId, placeName: place.name, trouble: t }] : [];
  });
/** Put things right. A main that has been open to the ground is not to be trusted until it has been flushed. */
export function mendPipes(game: Game, ids: string[]): void {
  if (!ids.length) return;
  game.emit('water.change', { mended: ids });
  for (const id of ids)
    if (id.startsWith('main:') && howOften(game) !== 'never' && diceFor(game, `flush|${id}`).next() < 0.45)
      breakPipe(game, `foul:${id.slice(5)}`, 'mended', { hours: 14 });
  settleWater(game);
}

/** Work out who has water now, and write it down if that has changed. */
export function settleWater(game: Game): void {
  const { world } = game;
  const was = tapsOf(world);
  const [dry, foul, backed]: Record<Id, PipeTrouble>[] = [{}, {}, {}];
  const placeDry: Record<Id, PipeTrouble> = {};
  const placeBacked: Record<Id, PipeTrouble> = {};
  const carried: Record<Id, string> = {};
  for (const net of netsOf(world)) {
    if (isCarried(game)) for (const d of net.carried ?? []) carried[d] = net.by ?? 'well';
    // How full the tower is follows from when the pumps last started or stopped.
    const pumping = pumpsRun(world, net);
    const tank = waterOf(world).tanks[net.id];
    if (tank ? tank.pumping !== pumping : !pumping)
      game.emit('water.change', { tank: { [net.id]: { full: towerNow(world, net), at: world.time, pumping } } });
    const lifted = !net.sewage?.powered || !cutIn(world, net.sewage.powered);
    const since = waterOf(world).still[net.id];
    if (lifted ? since !== undefined : since === undefined) game.emit('water.change', { still: { [net.id]: lifted ? null : world.time } });
    const full = !lifted && world.time - (since ?? world.time) >= SUMP_HOURS * 60;
    const runs = runningTo(world, net);
    const { troubles } = waterOf(world);
    for (const d of net.districts) {
      const [main, bad, sewer] = [troubles[`main:${d}`], troubles[`foul:${d}`], troubles[`sewer:${d}`]];
      // Without trouble there is always enough in the tower.
      if (runs[d] !== 'yes' && (main || howOften(game) !== 'never'))
        dry[d] = { since: was.dry[d]?.since ?? world.time, why: whyDry(world, net, d), ...(main ? { until: main.until } : {}) };
      if (bad) foul[d] = { since: bad.at, why: bad.cause === 'storm' ? 'the storm has washed mud into the works' : 'the pipes have been open and need flushing', until: bad.until }; // prettier-ignore
      if (sewer)
        backed[d] = { since: sewer.at, why: sewer.cause === 'storm' ? 'more rain came down than the sewers can carry' : 'something the size of a sofa is stuck in the sewer', until: sewer.until, ...(sewer.cause === 'storm' ? { full: true as const } : {}) }; // prettier-ignore
      else if (net.sewage && full)
        backed[d] = { since: was.backed[d]?.since ?? world.time, why: `there is no power to lift it to ${net.sewage.name}`, full: true };
    }
  }
  for (const t of troublesOf(world)) {
    if (t.id.startsWith('lateral:')) {
      placeBacked[t.id.slice(8)] = {
        since: t.at,
        why: t.cause === 'blocked' ? 'the building sewer lateral is blocked' : 'tree roots have choked the drain lateral',
        until: t.until,
      };
    } else if (t.id.startsWith('riser:')) {
      placeDry[t.id.slice(6)] = {
        since: t.at,
        why: 'the building supply pipe has sprung a leak',
        until: t.until,
      };
    }
  }
  const diffNullable = (next: Record<Id, PipeTrouble>, prev: Record<Id, PipeTrouble> = {}): Record<Id, PipeTrouble | null> => {
    const out: Record<Id, PipeTrouble | null> = {};
    for (const [k, v] of Object.entries(next)) out[k] = v;
    for (const k of Object.keys(prev)) if (!(k in next)) out[k] = null;
    return out;
  };
  const now = { dry, foul, backed, carried };
  const changed =
    JSON.stringify(now) !== JSON.stringify({ dry: was.dry, foul: was.foul, backed: was.backed, carried: was.carried }) ||
    JSON.stringify(placeDry) !== JSON.stringify(was.placeDry ?? {}) ||
    JSON.stringify(placeBacked) !== JSON.stringify(was.placeBacked ?? {});
  if (changed)
    game.emit('world.taps', {
      ...now,
      placeDry: diffNullable(placeDry, was.placeDry),
      placeBacked: diffNullable(placeBacked, was.placeBacked),
    });
}
/** Hours the sewers can fill up for before it shows. */
const SUMP_HOURS = 6;

const OFTEN: Record<HowOften, number> = { never: 0, some: 1, often: 3.5 };
/** What bursts, blocks or gets in, in an hour. */
function trouble(game: Game): void {
  const much = OFTEN[howOften(game)];
  if (!much) return;
  const { world } = game;
  const storm = isStormy(world);
  const soaked = storm && waterOnGround(world) >= 0.8;
  const frost = outdoorTemp(world) <= -4;
  for (const net of netsOf(world)) {
    const dice = diceFor(game, `water|${net.id}`);
    const roll = (id: string, chance: number, cause: TroubleCause) => {
      const r = dice.next();
      if (r < chance * much && !waterOf(world).troubles[id]) breakPipe(game, id, cause);
    };
    for (const d of net.districts) {
      const cold = frost && !net.inside;
      roll(`main:${d}`, cold ? 0.006 : 0.0008, cold ? 'frost' : 'worn');
      if (net.sewage) roll(`sewer:${d}`, soaked && !net.inside ? 0.02 : 0.0006, soaked && !net.inside ? 'storm' : 'blocked');
    }
    if (net.sewage)
      for (const home of homesOf(game)) {
        if (net.districts.includes(world.places[home]?.district ?? '')) roll(`lateral:${home}`, 0.0005, 'blocked');
      }
    roll(`trunk:${net.id}`, 0.0002, 'worn');
    if (net.works.powered) roll(`pumps:${net.id}`, 0.0004, 'trip');
    if (storm && !net.inside && dice.next() < 0.006 * much) for (const d of net.districts) breakPipe(game, `foul:${d}`, 'storm', { hours: 20 });
  }
}

const homesOf = (game: Game): Id[] => [...new Set(playerIds(game.world).flatMap((id) => game.char(id).homeId ?? []))];
export const DRIPPING = 'leftDripping';
/** Players' homes: jugs where water is carried in, barrels under the gutter, and pipes that freeze. */
function households(game: Game): void {
  const { world } = game;
  const temp = outdoorTemp(world);
  const furniture = (world.flags.furniture as Record<Id, string[]> | undefined) ?? {};
  for (const home of homesOf(game)) {
    const place = world.places[home];
    if (!place) continue;
    if (carriedTo(world, home) && !(home in tapsOf(world).kept)) keepWater(game, home, 60);
    if (world.time % 60) continue;
    if (furniture[home]?.includes('rain-barrel') && weatherOver(world)?.id === 'rain' && keptAt(world, home) < 90)
      keepWater(game, home, Math.min(90, keptAt(world, home) + 8));
    const net = netsOf(world).find((n) => n.districts.includes(place.district));
    if (!net || net.inside) continue;
    const frozen = home in tapsOf(world).frozen;
    if (frozen && temp >= 2) game.emit('world.taps', { frozen: { [home]: null } });
    const drip = Number((world.flags[DRIPPING] as Record<Id, number> | undefined)?.[home] ?? -1) > world.time;
    if (!frozen && !drip && temp <= -3 && !dryAt(world, home) && diceFor(game, `frozen|${home}`).next() < 0.03 * OFTEN[howOften(game)])
      game.emit('world.taps', { frozen: { [home]: world.time } });
  }
}

/** Nothing broken, nothing dry, and every pump turning: no tap can have changed since it was last looked at. */
function allRunning(world: World): boolean {
  const { troubles, tanks, still } = waterOf(world);
  const { dry, foul, backed, placeDry, placeBacked } = tapsOf(world);
  if ([troubles, still, dry, foul, backed, placeDry ?? {}, placeBacked ?? {}].some((o) => Object.keys(o).length > 0)) return false;
  return netsOf(world).every((n) => (tanks[n.id]?.pumping ?? true) && pumpsRun(world, n) && !(n.sewage?.powered && cutIn(world, n.sewage.powered)));
}

export function runWater(game: Game): void {
  layPipes(game);
  const { world } = game;
  if (!netsOf(world).length) return;
  mendPipes(game, troublesOf(world).filter((t) => t.until <= world.time).map((t) => t.id)); // prettier-ignore
  if (world.time % 60 === 0) trouble(game);
  // On most days there is nothing to work out.
  if (world.time % 60 === 0 || !allRunning(world)) settleWater(game);
  households(game);
}

/** What is wrong in a district that nobody has rung up about yet. */
export function unreportedLeaks(game: Game, district: Id): Trouble[] {
  const net = netsOf(game.world).find((n) => n.districts.includes(district));
  if (!net) return [];
  const ids = new Set([`main:${district}`, `sewer:${district}`, `trunk:${net.id}`, `pumps:${net.id}`]);
  return troublesOf(game.world).filter((t) => {
    if (t.told) return false;
    if (ids.has(t.id)) return true;
    if (t.id.startsWith('lateral:')) return game.world.places[t.id.slice(8)]?.district === district;
    if (t.id.startsWith('riser:')) return game.world.places[t.id.slice(6)]?.district === district;
    return false;
  });
}

// The work itself: what gets done in an hour, by whoever does it, and with what is lying there.
import { fmtDateTime, type Game, type Id } from '@lifesim/engine';
import { diceFor, inflictLocalizedInjury, isStormy, MONEY, pay, say } from '@lifesim/mod-core-life';
import { cargoDef, deliveryVehicleKind } from './cargo';
import { classCaps } from './classes';
import {
  costOf,
  goodsFor,
  housesOf,
  itemBaseHours,
  itemHours,
  itemNeeds,
  livable,
  patchHouse,
  placeOfHouse,
  stageOf,
  takeFrom,
  toCome,
  tradeIn,
  workRemaining,
  type House,
  type Step,
} from './house';
import { furnishHouse } from './furnishing';
import { activeMachinesOn } from './machines';
import { type PartNeed } from './parts';
import { effectiveTradeSkill, TRADE_SKILL_ID, tradeForItem } from './trades';
import { stepBuildingIncidents } from './incidents';
import { tickLivingStructures } from './living';

export const BUILDING = 'skill.building';

export interface WorkDone {
  step: Step;
  /** Hours that were of any use. */
  spent: number;
  /** What was missing when it stopped, if that is why. */
  short: PartNeed[];
  /** The last thing worked on. */
  stage?: string;
  /** Share of hours spent on each trade skill so callers can award trade XP. */
  tradeHours?: Partial<Record<'carpentry' | 'masonry' | 'electrical' | 'plumbing', number>>;
}

/**
 * As much of a house as `hours` are enough for. `skill` is that of whoever does it, 0 to 100; hired builders `buy` what isn't
 * there, as long as `afford` says there is money for it.
 */
export function workOn(game: Game, h: House, hours: number, skill: number, buy?: { afford(cost: number): boolean }, who?: Id): WorkDone {
  const stock = { ...h.stock };
  const step: Step = { id: h.id, done: [], into: h.into, ...(h.working ? { working: h.working } : {}), use: {} };
  const dice = diceFor(game, `building|${h.id}`);
  const machines = activeMachinesOn(game, h);
  const crewSize = classCaps(h.buildingClass).crewSize;
  const tradeHours: Partial<Record<'carpentry' | 'masonry' | 'electrical' | 'plumbing', number>> = {};
  let left = hours;
  let bill = 0;
  let short: PartNeed[] = [];
  let stage: string | undefined;
  const items = toCome(game, h);
  for (const [idx, item] of items.entries()) {
    if (left <= 0.001) break;
    const resuming = idx === 0 && step.into > 0 && (!h.working || h.working === item.id);
    if (!resuming) {
      step.into = 0;
      const needs = itemNeeds(game, item);
      const got = takeFrom(game, stock, needs);
      const hire = itemBaseHours(game, item) * (tradeIn(game.world)?.hire ?? 0) * costOf(game);
      if (got.short.length) {
        if (!buy) {
          short = got.short;
          break;
        }
        const goods = got.short.reduce((n, k) => n + k.n * (goodsFor(game, k)?.price ?? 0), 0) * 1.15;
        if (!buy.afford(bill + goods + hire)) {
          short = got.short;
          break;
        }
        bill += goods + hire;
      } else if (buy) {
        if (!buy.afford(bill + hire)) {
          short = needs;
          break;
        }
        bill += hire;
      }
      for (const [id, n] of Object.entries(got.use)) {
        stock[id] = stock[id]! - n;
        step.use[id] = (step.use[id] ?? 0) + n;
      }
    }
    const trade = tradeForItem(item);
    const effSkill = who && !buy ? effectiveTradeSkill(game, who, trade, skill) : skill;
    const speed = 0.6 + Math.min(100, effSkill) / 160;
    stage = stageOf(item);
    const takes = itemHours(game, item, { crew: !!buy, people: buy ? crewSize : 1, machines });
    const doing = Math.min(left * speed, takes - step.into);
    const spentHere = doing / speed;
    tradeHours[trade] = (tradeHours[trade] ?? 0) + spentHere;
    step.into = Math.round((step.into + doing) * 1000) / 1000;
    left -= spentHere;
    if (step.into < takes - 0.002) {
      step.working = item.id;
      break;
    }
    step.into = 0;
    delete step.working;
    step.done.push(item.id);
    // A first wall is seldom a straight one, and it shows later.
    const good = Math.round(Math.min(100, 64 + effSkill * 0.8 + dice.next() * 18));
    if (good < 96) (step.worn ??= {})[item.id] = good;
  }
  if (bill) step.bill = Math.round(bill * 100) / 100;
  return { step, spent: hours - Math.max(0, left), short, ...(stage ? { stage } : {}), tradeHours };
}

/** Award dedicated trade skill XP proportional to hours worked on each trade. */
export function awardTradeXp(game: Game, who: Id, tradeHours: WorkDone['tradeHours']): void {
  if (!tradeHours) return;
  const delta: Record<Id, number> = {};
  for (const [trade, hrs] of Object.entries(tradeHours)) {
    if (!hrs || hrs <= 0) continue;
    const statId = TRADE_SKILL_ID[trade as keyof typeof TRADE_SKILL_ID];
    delta[statId] = Math.max(0.4, 2.8 - game.stat(who, statId) / 40) * hrs;
  }
  if (Object.keys(delta).length) game.addStats(who, delta);
}

/** Wire a completed utility building (power station, waterworks, or sewage works) into the town's grid/water net once. */
function wireUtilityBuilding(game: Game, h: House): void {
  if (h.utilityOnline || workRemaining(h) > 0) return;
  const cls = h.buildingClass;
  if (cls === 'power-plant' && game.content.isLoaded('power') && game.world.flags.power) {
    const power = game.world.flags.power as {
      grids?: Record<Id, { id: Id; districts: Id[]; dead?: true; stations: { id: Id; name: string; kind: Id; mw: number; to?: Id }[] }>;
    };
    const grids = power.grids;
    if (grids) {
      const target = Object.values(grids).find((g) => g.districts.includes(h.district)) ?? Object.values(grids)[0];
      if (target) {
        const stationId = `built:${h.id}`;
        const nextStations = target.stations.some((s) => s.id === stationId)
          ? target.stations
          : [...target.stations, { id: stationId, name: h.name, kind: 'coal', mw: 20, to: h.district }];
        const nextGrid = { ...target, stations: nextStations };
        if (nextGrid.dead) delete nextGrid.dead;
        game.emit('power.change', { grids: { ...grids, [target.id]: nextGrid } });
        patchHouse(game, h.id, { utilityOnline: true });
        if (game.char(h.own).isPlayer) {
          game.narrate(`${h.name} connects to the grid, adding 20 MW for ${game.world.districts[h.district]?.name ?? h.district}.`, 'good');
        }
      }
    }
  } else if (cls === 'waterworks' && game.content.isLoaded('water') && game.world.flags.water) {
    const water = game.world.flags.water as {
      nets?: Record<Id, { id: Id; districts: Id[]; towerHours: number }>;
      tanks?: Record<Id, { level: number; at: number }>;
    };
    const net = Object.values(water.nets ?? {}).find((n) => n.districts.includes(h.district));
    if (net) {
      game.emit('water.change', {
        nets: { ...(water.nets ?? {}), [net.id]: { ...net, towerHours: net.towerHours + 4 } },
        tank: { [net.id]: { level: 1, at: game.world.time } },
      });
      patchHouse(game, h.id, { utilityOnline: true });
      if (game.char(h.own).isPlayer) {
        game.narrate(`${h.name} comes online, topping up the district water tower and adding 4 hours of reserve.`, 'good');
      }
    }
  } else if (cls === 'sewage-works' && game.content.isLoaded('water') && game.world.flags.water) {
    const water = game.world.flags.water as { troubles?: Record<string, { id: string }> };
    const clear = Object.keys(water.troubles ?? {}).filter((id) => id === `sewer:${h.district}` || id === `foul:${h.district}`);
    if (clear.length) game.emit('water.change', { mended: clear });
    patchHouse(game, h.id, { utilityOnline: true });
    if (game.char(h.own).isPlayer) {
      game.narrate(`${h.name} pumps come online, easing load on the ${game.world.districts[h.district]?.name ?? h.district} sewers.`, 'good');
    }
  } else if (cls === 'launch-pad' || cls === 'habitat-dome' || cls === 'realm-portal') {
    const prevSites =
      (game.world.flags.builtSpaceSites as unknown as
        | Record<Id, { id: Id; houseId: Id; placeId: Id; district: Id; name: string; kind: 'launch-pad' | 'habitat-dome' | 'realm-portal' }>
        | undefined) ?? {};
    const siteId = `site:${h.id}`;
    const placeId = h.place ?? `house.${h.id}`;
    game.emit('flag.set', {
      key: 'builtSpaceSites',
      value: {
        ...prevSites,
        [siteId]: { id: siteId, houseId: h.id, placeId, district: h.district, name: h.name, kind: cls },
      } as never,
    });
    patchHouse(game, h.id, { utilityOnline: true });
    if (game.char(h.own).isPlayer) {
      game.narrate(
        cls === 'launch-pad'
          ? `${h.name} pad is certified for orbital launches (25% propellant discount in ${game.world.districts[h.district]?.name ?? h.district}).`
          : cls === 'realm-portal'
            ? `${h.name} ley-rings flare cyan — the Realm Portal now resonates with paths between worlds.`
            : `${h.name} pressure dome seals tight — breathable air and closed-loop water are online.`,
        'good',
      );
    }
  }
}

/** Write down what was done, and what the house has become by it. */
export function bookWork(game: Game, was: House, work: WorkDone): void {
  const { step } = work;
  if (!step.done.length && step.into === was.into && step.working === was.working && !step.bill) return;
  game.emit('building.house', step);
  settleHouse(game, was.id);
}
/** Make a home of it once it is one, and keep that home in step with the house. */
export function settleHouse(game: Game, id: string): void {
  const h = housesOf(game.world)[id];
  if (!h) return;
  if (!h.place) {
    if (!livable(h)) return;
    const place = placeOfHouse(game, h);
    game.emit('place.add', { place });
    patchHouse(game, id, { place: place.id });
    if (game.char(h.own).isPlayer) {
      game.narrate(say(game, 'building.livable', {}, { who: h.own }), 'good');
      game.remember(h.own, [], `Built a ${classCaps(h.buildingClass).label.toLowerCase()} of my own.`, { kind: 'life', salience: 9 });
    }
    wireUtilityBuilding(game, housesOf(game.world)[id]!);
    furnishHouse(game, id);
    return;
  }
  const old = game.world.places[h.place];
  if (!old || (workRemaining(h) > 0 && !livable(h))) return;
  const { rooms, tags, name, kind } = placeOfHouse(game, h);
  if (JSON.stringify([old.rooms, old.tags, old.name, old.kind]) !== JSON.stringify([rooms, tags, name, kind]))
    game.emit('place.update', { id: h.place, patch: { rooms: rooms!, tags, name, kind } });
  wireUtilityBuilding(game, housesOf(game.world)[id]!);
  furnishHouse(game, id);
}

const CREW = 3;
const FROM = 8;
const TO = 17;
/** Whether hired people are at work now: weekdays and Saturdays, and not in a storm. */
export const crewWorks = (game: Game): boolean => {
  const t = game.world.time;
  const hour = Math.floor((t % 1440) / 60);
  return hour >= FROM && hour < TO && Math.floor(t / 1440) % 7 !== 6 && !isStormy(game.world);
};
/** Days a crew needs for what is left. */
export const crewDays = (hours: number): number => Math.max(1, Math.ceil(hours / (CREW * (TO - FROM) * 1.2)));

function payCrew(game: Game, h: House, leaves: boolean): void {
  const bill = Math.min(h.crew?.bill ?? 0, Math.max(0, game.stat(h.own, MONEY)));
  if (bill > 0) pay(game, h.own, -bill, { with: tradeIn(game.world)?.crew ?? 'Builders', category: 'housing', note: 'Work on the house' });
  patchHouse(game, h.id, leaves ? {} : { crew: { ...h.crew!, bill: 0 } }, leaves ? ['crew'] : []);
}

/** Once an hour: deliveries arrive, hired crews work, and builder bots keep going on their own. */
export function runSites(game: Game): void {
  const t = game.world.time;
  for (const { id } of Object.values(housesOf(game.world))) {
    let h = housesOf(game.world)[id]!;
    const mine = game.world.characters[h.own]?.isPlayer;
    const come = h.coming?.filter((c) => c.at <= t) ?? [];
    if (come.length) {
      const stock = { ...h.stock };
      for (const c of come) for (const [item, n] of Object.entries(c.items)) stock[item] = (stock[item] ?? 0) + n;
      const rest = h.coming!.filter((c) => c.at > t);
      patchHouse(game, id, { stock, deliveredAt: t, ...(rest.length ? { coming: rest } : {}) }, rest.length ? [] : ['coming']);
      if (mine) {
        const veh = cargoDef(game, deliveryVehicleKind(game))?.label.toLowerCase() ?? 'lorry';
        game.narrate(`A ${veh} drops off your building material beside the house.`, 'info');
      }
      h = housesOf(game.world)[id]!;
    }
    if (h.crew) {
      if (crewWorks(game)) {
        const purse = game.stat(h.own, MONEY) - h.crew.bill;
        const crewSize = classCaps(h.buildingClass).crewSize;
        const work = workOn(game, h, crewSize, 92, { afford: (cost) => cost <= purse });
        bookWork(game, h, work);
        h = housesOf(game.world)[id]!;
        if (!workRemaining(h)) {
          payCrew(game, h, true);
          if (mine) game.narrate(say(game, 'building.crew.done', {}, { who: h.own }), 'good');
        } else if (work.short.length) {
          payCrew(game, h, true);
          if (mine) game.narrate(say(game, 'building.crew.unpaid', {}, { who: h.own }), 'bad');
        }
      }
      if (h.crew && (t % 1440) / 60 >= TO && (h.crew?.bill ?? 0) > 0) payCrew(game, h, false);
    } else if (h.machines?.some((m) => m.kind === 'builder-bot') && workRemaining(h) > 0) {
      const work = workOn(game, h, 1.5, 96);
      bookWork(game, h, work);
      h = housesOf(game.world)[id]!;
      if (!workRemaining(h) && mine) game.narrate('The builder bots finish the last piece and power down neatly by the door.', 'good');
    }
    if (!workRemaining(h) && h.machines?.some((m) => m.hired)) {
      const kept = h.machines.filter((m) => !m.hired);
      patchHouse(game, id, kept.length ? { machines: kept } : {}, kept.length ? [] : ['machines']);
    }
  }
  tickLivingStructures(game);
  stepBuildingIncidents(game);
}

/** When an order placed now arrives. */
export const arrivesAt = (t: number): number => (Math.floor(t / 1440) + 1) * 1440 + FROM * 60;
export const arrivalSays = (t: number): string => `It comes ${fmtDateTime(arrivesAt(t))}.`;

/** Somebody fell `metres` off an upper floor, scaffold, ladder or roof. Purely event-driven so replay stays identical. */
export function fellFromBuilding(game: Game, who: Id, metres: number): 'landed' | 'hurt' {
  const dice = diceFor(game, `building-fall|${who}|${metres.toFixed(2)}`);
  const cause = 'a fall from a building';
  const bad = metres > 4.2 ? 3 : metres > 2.8 ? 2 : 1;
  const hurt = dice.next() < Math.min(0.95, 0.12 + (metres - 1.5) * 0.24);
  const parts = ['inj.ankle-sprain', 'inj.wrist-sprain'];
  if (dice.next() < 0.5) parts.reverse();
  if (bad === 3) parts.push('inj.lower-back-strain');
  const did = hurt ? parts.slice(0, bad).filter((p) => inflictLocalizedInjury(game, who, p, { severity: bad, cause, silent: true }).ok) : [];
  game.addStats(who, { 'need.energy': -4 * bad, 'need.fun': -5 });
  game.narrate(say(game, did.length ? 'building.fall.hurt' : 'building.fall.soft', {}, { who }), did.length ? 'bad' : 'warn');
  if (did.length) game.remember(who, [], 'Fell off a building.', { kind: 'life', salience: 4 });
  return did.length ? 'hurt' : 'landed';
}

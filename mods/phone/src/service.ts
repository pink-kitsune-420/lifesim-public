// Whether the phone works: how much battery is left, and how well it hears the nearest mast. Every district has a mast,
// and a mast runs off the same grid as everything else, with a few hours in reserve.

import { flagsOf, playerIds, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { chargeOf, cutIn, isStormy, pocketDeviceReport, setCharge, worldPositionOf, type Rechargeable } from '@lifesim/mod-core-life';
import type { Message, PhoneState } from './index';

export const PHONE = 'phone';
const BATTERY = 'phone.battery';
const SERVICE = 'phone.service';
/** What it loses in an hour in a pocket. */
const DRAIN: Record<string, number> = { never: 0, long: 1.4, day: 3, old: 7 };
/** Hours a mast goes on for by itself. */
const RESERVE = 4;
const TILE = 192;
/** Metres to the mast for four bars, three, two and one. */
const REACH = [230, 430, 780, 1250] as const;

const drainOf = (game: Game): number => DRAIN[game.option<string>(BATTERY)] ?? DRAIN.day!;
export const batteryOf = (game: Game, who: Id): number => (drainOf(game) ? chargeOf(game, who, PHONE) : 100);
/** Talking and looking at it take more than lying in a pocket. */
export function usePhone(game: Game, who: Id, percent: number): void {
  if (drainOf(game)) setCharge(game, who, PHONE, batteryOf(game, who) - percent);
}

type Tile = { cx: number; cy: number };
const plan = (game: Game) => (game.world.flags.townPlan as { districts?: Record<Id, Tile> } | undefined)?.districts ?? {};
const tileOf = (game: Game, district: Id): Tile | undefined => plan(game)[district] ?? (game.world.districts[district] as { tile?: Tile } | undefined)?.tile; // prettier-ignore
/** Whether the mast of a district is on the air. */
export function mastWorks(world: World, district: Id): boolean {
  const cut = cutIn(world, district);
  return !cut || (!cut.gone && world.time - cut.since < RESERVE * 60);
}

/** From 0, no service, to 4. */
export function barsFor(game: Game, who: Id): number {
  if (game.option<string>(SERVICE) === 'everywhere') return 4;
  const { world } = game;
  const pos = worldPositionOf(world, who);
  const place = world.places[game.char(who).location];
  // Rock and water let nothing through.
  if ((pos?.deep ?? 0) > 0.3 || place?.kind === 'cave') return 0;
  const here = place?.district;
  const own = here && tileOf(game, here);
  const at = pos?.room === null ? pos : own ? { x: (own.cx + 0.5) * TILE, z: (own.cy + 0.5) * TILE } : null;
  let best = 0;
  for (const d of Object.keys(world.districts)) {
    if (!mastWorks(world, d)) continue;
    const t = tileOf(game, d);
    const far = at && t ? Math.hypot(at.x - (t.cx + 0.5) * TILE, at.z - (t.cy + 0.5) * TILE) : d === here ? 0 : 500;
    const heard = REACH.findIndex((m) => far <= m);
    if (heard >= 0) best = Math.max(best, 4 - heard);
  }
  const under = pos?.room ? (place?.rooms?.find((r) => r.id === pos.room)?.level ?? 0) : 0;
  return Math.max(0, best - (under < 0 ? 2 : 0) - (isStormy(world) ? 1 : 0));
}

export interface PhoneStatus {
  battery: number;
  bars: number;
  /** Why nothing can be sent or looked up, or null. */
  why: string | null;
}
export function phoneStatus(game: Game, who: Id): PhoneStatus {
  const battery = batteryOf(game, who);
  const bars = barsFor(game, who);
  const dead = battery <= 0;
  const why = dead ? 'Your phone is dead. It charges at home, or from a charger or a power bank.' : bars ? null : noService(game, who);
  return { battery, bars: dead ? 0 : bars, why };
}
function noService(game: Game, who: Id): string {
  const here = game.world.places[game.char(who).location]?.district;
  return here && !mastWorks(game.world, here) ? 'No service: the masts have run down with the power out.' : 'No service here.';
}

type Queued = { contact: { key: string; name: string }; msg: Message };
export const waitingFor = (state: Partial<PhoneState> | undefined): Queued[] => (state as { waiting?: Queued[] } | undefined)?.waiting ?? [];

const EXTRAS = [
  { id: 'phone-charger', label: 'Phone charger', price: 12, size: 'small', weightKg: 0.1, tags: ['charger', 'sold:gear', 'sold:groceries'], description: 'A plug and a lead. There is a socket in most cafés, if you ask nicely.' },
  { id: 'power-bank', label: 'Power bank', price: 34, size: 'small', weightKg: 0.3, tags: ['power-bank', 'sold:gear'], description: 'A brick with most of a phone in it. It fills up again at home.' },
] as const; // prettier-ignore

export function registerService(api: ModApi): void {
  api.worldOption({
    id: BATTERY,
    anytime: true,
    label: 'Phone battery',
    type: 'select',
    default: 'day',
    description: 'How long a full phone lasts. It charges by itself at home, while there is power.',
    options: [
      { value: 'never', label: 'Never runs out' },
      { value: 'long', label: 'About three days' },
      { value: 'day', label: 'A day and a half' },
      { value: 'old', label: 'Half a day: it is an old one' },
    ],
  });
  api.worldOption({
    id: SERVICE,
    anytime: true,
    label: 'Phone signal',
    type: 'select',
    default: 'real',
    description: 'Masts stand by every part of town. Far out, in caves and under water there is nothing.',
    options: [
      { value: 'real', label: 'Depends where you are' },
      { value: 'everywhere', label: 'Good everywhere' },
    ],
  });
  for (const i of EXTRAS) api.item({ ...i, tags: [...i.tags] });
  const packs = api.registry<Rechargeable>('rechargeables');
  packs.add({ id: PHONE, label: 'your phone', hours: 2.5, has: (game, who) => pocketDeviceReport(game, who).activeDevice?.frame === 'smartphone' });
  packs.add({ id: 'power-bank', label: 'the power bank', hours: 5 });

  api.system({
    id: 'phone.battery',
    every: 60,
    run(game) {
      const drain = drainOf(game);
      for (const id of playerIds(game.world)) {
        const was = drain ? batteryOf(game, id) : 100;
        if (!drain || !was) continue;
        usePhone(game, id, drain);
        const now = batteryOf(game, id);
        if (now <= 15 && was > 15) game.as(id, () => game.narrate(`Your phone is down to ${Math.round(now)}%.`, 'info'));
        else if (!now) game.as(id, () => game.narrate('Your phone buzzes once, sadly, and goes dark.', 'warn'));
      }
    },
  });
  // Whatever could not get through comes in all at once.
  api.system({
    id: 'phone.catch-up',
    every: 15,
    run(game) {
      for (const id of playerIds(game.world)) {
        const n = waitingFor(flagsOf(game.world, id).phone as unknown as Partial<PhoneState>).length;
        if (!n) continue;
        game.as(id, () => {
          if (phoneStatus(game, id).why) return;
          game.emit('phone.add', { arrived: true } as unknown as Json);
          const what = n === 1 ? 'A message comes in, late' : `${n} messages come in at once`;
          game.narrate(`Your phone finds the network again. ${what}.`, 'info');
          game.interrupt(`${what}.`);
        });
      }
    },
  });

  /** Actions in other mods that are done on the phone, whatever they are listed under. */
  const calls = api.defineRegistry<{ id: string }>('needs-phone');
  api.gate({
    id: 'phone.reach',
    check(ctx, option) {
      if (!ctx.actor.isPlayer || (option.category !== 'Phone' && !calls.get(option.actionId))) return true;
      return phoneStatus(ctx.game, ctx.actor.id).why ?? true;
    },
  });
}

// Things that run on a battery: phones, drills, an electric saw. How full each is belongs to whoever carries it. They
// fill up at home by themselves while there is power, and elsewhere from a socket with a charger, or from a power bank.

import type { Game, Id, ModApi } from '@lifesim/engine';
import { registerActionCategory } from './navigation';
import { hasPower } from './mains';
import { worldPositionOf } from './street';

/** Register with `api.registry<Rechargeable>('rechargeables')`. */
export interface Rechargeable {
  /** The item, or another name for something that is not one item. */
  id: Id;
  label: string;
  /** Hours from empty to full. */
  hours: number;
  /** Minutes of use in a full one, for tools. */
  runs?: number;
  /** Whether somebody has one on them. Left out: when they carry the item. */
  has?(game: Game, who: Id): boolean;
}
const kinds = (game: Game): readonly Rechargeable[] => game.content.customRegistry<Rechargeable>('rechargeables')?.all() ?? [];
const kindOf = (game: Game, id: Id): Rechargeable | undefined => game.content.customRegistry<Rechargeable>('rechargeables')?.get(id);
const levels = (game: Game, who: Id) => (game.char(who).flags.batteries as Record<Id, number> | undefined) ?? {};
export const carriesTag = (game: Game, who: Id, tag: string): boolean =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!game.content.items.get(id)?.tags.includes(tag));

/** How full something is, from 0 to 100. New things come charged. */
export const chargeOf = (game: Game, who: Id, id: Id): number => levels(game, who)[id] ?? 100;
export function setCharge(game: Game, who: Id, id: Id, level: number): void {
  const next = Math.round(Math.max(0, Math.min(100, level)) * 10) / 10;
  if (next !== chargeOf(game, who, id)) game.setFlag(who, 'batteries', { ...levels(game, who), [id]: next } as never);
}
/** Whether they are indoors at home, where there is a socket with power in it. */
export function atSocket(game: Game, who: Id): boolean {
  const c = game.char(who);
  const place = game.world.places[c.location];
  if (!place || !hasPower(game.world, place.id) || worldPositionOf(game.world, who)?.room === null) return false;
  return c.homeId === place.id || place.owner === who || !!place.sharers?.includes(who);
}
/** Whether something can be used right now: it needs no battery, there is some left in it, or it can be plugged in. */
export const runsNow = (game: Game, who: Id, id: Id): boolean => !kindOf(game, id) || chargeOf(game, who, id) > 0 || atSocket(game, who);
/** Use a tool for some minutes. At a socket that costs it nothing. */
export function useCharge(game: Game, who: Id, id: Id, minutes: number): void {
  const kind = kindOf(game, id);
  if (kind?.runs && !atSocket(game, who)) setCharge(game, who, id, chargeOf(game, who, id) - (100 * minutes) / kind.runs);
}
/** The best thing they carry with a tag that works right now, those that need no battery first. */
export function workingTool(game: Game, who: Id, tag: string): Id | null {
  const all = Object.entries(game.char(who).inventory).flatMap(([id, n]) => (n > 0 && game.content.items.get(id)?.tags.includes(tag) ? [id] : []));
  return all.find((id) => !kindOf(game, id)) ?? all.find((id) => runsNow(game, who, id)) ?? null;
}

const ABOUT = 30;
/** Places that let you use a socket. */
const SOCKETS = ['cafe', 'library', 'study', 'work', 'office', 'bar', 'hotel'];

export function registerCharge(api: ModApi): void {
  api.defineRegistry<Rechargeable>('rechargeables');
  registerActionCategory(api, { id: 'Charging', group: 'purpose', order: 29, description: 'Batteries, and where to fill them' });
  const low = (game: Game, who: Id) =>
    kinds(game).filter((k) => (k.has ? k.has(game, who) : (game.char(who).inventory[k.id] ?? 0) > 0) && chargeOf(game, who, k.id) < 100);
  api.system({
    id: 'core-life.charge',
    every: 60,
    run(game) {
      for (const c of game.people()) {
        if (!c.isPlayer || !c.flags.batteries || !atSocket(game, c.id)) continue;
        for (const k of low(game, c.id)) setCharge(game, c.id, k.id, chargeOf(game, c.id, k.id) + 100 / k.hours);
      }
    },
  });
  /** What there is to fill something from, away from home. */
  const sources = (game: Game, who: Id, k: Rechargeable): ('socket' | Id)[] => {
    const place = game.world.places[game.char(who).location];
    const indoors = worldPositionOf(game.world, who)?.room !== null;
    const bank = workingTool(game, who, 'power-bank');
    return [
      ...(place && indoors && !atSocket(game, who) && SOCKETS.some((t) => place.tags.includes(t) || place.kind === t) ? ['socket'] : []),
      ...(bank && bank !== k.id && chargeOf(game, who, bank) > 0 ? [bank] : []),
    ];
  };
  api.action({
    id: 'core-life.charge',
    label: 'Charge something',
    category: 'Charging',
    visible: (ctx) => !!ctx.actor.isPlayer && low(ctx.game, ctx.actor.id).some((k) => sources(ctx.game, ctx.actor.id, k).length > 0),
    variants: (ctx) =>
      low(ctx.game, ctx.actor.id).flatMap((k) =>
        sources(ctx.game, ctx.actor.id, k).map((s) => ({
          key: `${k.id}/${s}`,
          label: `Charge ${k.label} ${s === 'socket' ? 'at a socket' : 'from your power bank'} (${Math.round(chargeOf(ctx.game, ctx.actor.id, k.id))}%)`,
        })),
      ),
    available(ctx) {
      const { game, actor } = ctx;
      if (!ctx.variant?.key.endsWith('/socket')) return true;
      if (!hasPower(game.world, actor.location)) return 'The power is out here too.';
      return carriesTag(game, actor.id, 'charger') || 'You left the charger at home, or never had one.';
    },
    minutes: (ctx) => (ctx.variant?.key.endsWith('/socket') ? ABOUT : 5),
    perform(ctx) {
      const { game, actor } = ctx;
      const [id, from] = ctx.variant!.key.split('/') as [Id, string];
      const kind = kindOf(game, id);
      if (!kind) return;
      const had = chargeOf(game, actor.id, id);
      if (from === 'socket') setCharge(game, actor.id, id, had + (100 / kind.hours) * (ABOUT / 60));
      else {
        // What the bank gives, it has less of; a little is lost on the way.
        const gives = Math.min(100 - had, chargeOf(game, actor.id, from) * 0.8);
        setCharge(game, actor.id, id, had + gives);
        setCharge(game, actor.id, from, chargeOf(game, actor.id, from) - gives / 0.8);
      }
      game.narrate(`${kind.label[0]!.toUpperCase()}${kind.label.slice(1)}: ${Math.round(chargeOf(game, actor.id, id))}%.`, 'info');
    },
  });
}

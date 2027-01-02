// Taking something into the hands, laying it down exactly where one wants to, and throwing it. Views with positions say
// where; the others use the actions, which find a spot themselves. What is held stays among somebody's things.

import type { ActionCtx, Game, Id, ModApi } from '@lifesim/engine';
import { evaluateImpact, markSpilled, shatterThing } from './breakables';
import { itemPhysical, syncEncumbrance, transferStorageItem } from './carry';
import { physicsRulesOf } from './physics-rules';
import { droppable, footing, groundPiles, nextPileId, pilesHere, worldPositionOf, type GroundItem } from './street';
import { bringLook, carryLook } from './small-things';
import { forceOf } from './strength';
import { cleanResting, inHandOf, takeInHand, type Tilt } from './things';

/** Where something is laid down: as with what comes to rest, but for the first time. */
export interface LaidDown {
  x: number;
  z: number;
  y?: number;
  tilt?: Tilt;
  up?: true;
  /** The room it is in; the one they are in if left out. */
  room?: string | null;
}

const labelOf = (game: Game, item: Id) => (game.content.items.get(item)?.label ?? item).toLowerCase();

/**
 * Out of a pile and into the hands. Takes one of what there are several of, unless `all`. Returns how many, or why not.
 * Whether they are strong enough is for the view to say: it knows how they take hold of it.
 */
export function takeUp(game: Game, pile: string, all = false, who: Id = game.player.id): { item: Id; qty: number } | string {
  const found = pilesHere(game).find((p) => p.id === pile);
  const [first, ...more] = found?.items ?? [];
  if (!found || !first) return "You can't reach that from here.";
  if (more.length) return 'There are several things in it. Pick them up, or push it along.';
  const qty = all ? first.qty : 1;
  const moved = transferStorageItem(game, who, `ground:${pile}`, 'person', first.id, qty);
  if (!moved.ok) return moved.message;
  carryLook(game, who, found, first.id);
  if (qty === first.qty) game.emit('world.ground.remove', { id: pile });
  takeInHand(game, first.id, who);
  return { item: first.id, qty };
}

/** Out of the hands, and exactly there, or just here when nobody knows where. Returns the new pile, or null when they can't part with it. */
export function layDown(game: Game, item: Id, at: LaidDown | null, qty = 1, who: Id = game.player.id): string | null {
  const n = Math.min(qty, game.world.characters[who]?.inventory[item] ?? 0);
  const [spot] = at ? cleanResting([{ id: '-', x: at.x, z: at.z, y: at.y, tilt: at.tilt, up: at.up }]) : [{ id: '-' }];
  if (!(n > 0) || !spot || !droppable(game, item)) return null;
  const { id: _id, ...clean } = spot;
  const { place, room } = footing(game);
  const pile: GroundItem = { id: nextPileId(game), place, room: at?.room === undefined ? room : at.room, ...clean, ...bringLook(game, who, item) };
  // First, for with the last one gone there would be nothing left to let go of.
  if (inHandOf(game, who) === item) takeInHand(game, null, who);
  game.emit('world.ground.add', pile);
  game.emit('storage.transfer', { who, from: 'person', to: `ground:${pile.id}`, item, qty: n });
  syncEncumbrance(game, who);
  return pile.id;
}

/** As fast as they can throw so many kilograms, in metres a second. Both hands from as much as one can hold out. */
export function throwSpeed(game: Game, kg: number, who: Id = game.player.id): number {
  return throwSpeedWith(forceOf(game, who, 'lift'), kg);
}
/** The same for so many newtons, when several throw together. */
export function throwSpeedWith(lift: number, kg: number): number {
  const arm = lift * 0.5;
  // The arm itself has to be swung as well, and the last metre of it is what counts.
  return Math.min(20, Math.sqrt((2 * arm * 0.9) / (Math.max(0, kg) + 0.8)));
}

export function registerHands(api: ModApi): void {
  const held = (ctx: ActionCtx) => (ctx.actor.isPlayer ? inHandOf(ctx.game, ctx.actor.id) : null);
  const mine = (ctx: ActionCtx) => Object.entries(ctx.actor.inventory).filter(([id, n]) => n > 0 && id !== held(ctx) && droppable(ctx.game, id));
  api.action({
    id: 'core-life.hold',
    label: 'Take something in your hands',
    category: 'Items',
    urgency: () => -1,
    visible: (ctx) => !!ctx.actor.isPlayer && mine(ctx).length > 0,
    variants: (ctx) => mine(ctx).map(([id]) => ({ key: id, label: `Hold ${labelOf(ctx.game, id)}` })),
    minutes: 0,
    perform(ctx) {
      const item = ctx.variant!.key;
      if (takeInHand(ctx.game, item, ctx.actor.id) === null) ctx.game.narrate(`You take the ${labelOf(ctx.game, item)} in your hands.`, 'info');
    },
  });
  api.action({
    id: 'core-life.stow',
    label: 'Put away what you hold',
    category: 'Items',
    urgency: () => -1,
    visible: (ctx) => !!held(ctx),
    minutes: 0,
    perform(ctx) {
      const item = held(ctx);
      if (!item) return;
      takeInHand(ctx.game, null, ctx.actor.id);
      ctx.game.narrate(`You put the ${labelOf(ctx.game, item)} away.`, 'info');
    },
  });
  api.action({
    id: 'core-life.throw',
    label: 'Throw what you hold',
    category: 'Items',
    urgency: () => -1,
    visible: (ctx) => !!held(ctx),
    available: (ctx) => droppable(ctx.game, held(ctx)!) || 'You would rather keep that on.',
    minutes: 0,
    perform(ctx) {
      const { game } = ctx;
      const item = held(ctx);
      if (!item) return;
      const pos = worldPositionOf(game.world);
      const { room, x, z } = footing(game);
      const def = game.content.items.get(item);
      // Across the room, or down the street. Views with positions throw it themselves, and it falls where it falls.
      const far = Math.min(room === null ? 12 : 1.6, throwSpeed(game, def ? itemPhysical(def).weightKg : 0.5, ctx.actor.id) * 0.8);
      const yaw = pos?.yaw ?? 0;
      const near = physicsRulesOf(game).still ? 0.6 : far;
      const pileId = layDown(
        game,
        item,
        x === undefined || z === undefined ? null : { x: x + Math.sin(yaw) * near, z: z + Math.cos(yaw) * near },
        1,
        ctx.actor.id,
      );
      if (pileId && !physicsRulesOf(game).still) {
        const speed = throwSpeed(game, def ? itemPhysical(def).weightKg : 0.5, ctx.actor.id);
        const outcome = evaluateImpact(game, def, speed);
        const landed = groundPiles(game).find((p) => p.id === pileId);
        const lx = landed?.x ?? x ?? 0;
        const lz = landed?.z ?? z ?? 0;
        const place = landed?.place ?? ctx.place.id;
        const landedRoom = landed?.room ?? room;
        if (outcome.shatters) {
          shatterThing(game, {
            pileId,
            itemId: item,
            place,
            room: landedRoom,
            x: lx,
            z: lz,
            material: outcome.material ?? 'glass',
            label: def?.label ?? item,
            liquid: outcome.spills,
            speed,
          });
          return;
        }
        if (outcome.spills) {
          markSpilled(game, {
            pileId,
            place,
            room: landedRoom,
            x: lx,
            z: lz,
            liquid: outcome.spills,
            label: def?.label ?? item,
          });
          return;
        }
      }
      game.narrate(`You throw the ${labelOf(game, item)}.`, 'info');
    },
  });
}

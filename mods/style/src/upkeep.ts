// What wearing clothes does to them. Every piece keeps its own record: how dirty it is, how worn, and until when it is
// damp. Pieces with a number carry it with them, into a closet, onto the floor or to somebody else. The outfits that
// are only a name (everyday clothes, gym clothes) keep theirs on whoever owns them.

import { minuteOfDay, money, owns, type ActionCtx, type Game, type GarmentDef, type Id, type ModApi, type World } from '@lifesim/engine';
import { homeContainerId, isRainedOn, isWet, MONEY, outdoorTemp, pay } from '@lifesim/mod-core-life';
import { carriedSerial, pieceRecords, type PieceRecord } from './garment-pieces';

/** Hours of ordinary wear before something looks worn, and before it is plainly dirty. */
export const WORN = 32;
export const DIRTY = 64;
const FILTHY = 120;
/** Hours of ordinary wear before it falls apart. */
const LASTS = 900;
/** What one wash takes out of the cloth, in hundredths of its life. */
const WASH_WEAR = 1;
const DRY_HOURS = 8;

export type Dirt = 'clean' | 'worn' | 'dirty';
export type Condition = 'good' | 'lived-in' | 'threadbare' | 'falling apart';
export interface Upkeep {
  /** Hours' worth of dirt. */
  dirt: number;
  /** 0 as new, 100 falling apart. */
  wear: number;
  /** World time at which it is dry again. */
  damp: number;
}
/** One thing out of somebody's wardrobe. Without a serial it is an outfit that is only a name. */
export interface Clothing {
  id: Id;
  serial?: number;
}
type Change = Clothing & Partial<Upkeep>;

const NEW: Upkeep = { dirt: 0, wear: 0, damp: 0 };
const tidy = (n: number) => Math.round(n * 100) / 100;
const garments = (game: Game) => game.content.customRegistry<GarmentDef>('garments');
const wornOf = (game: Game, who: Id) => (game.char(who).flags.worn as Record<string, string> | undefined) ?? {};
const outfitOf = (game: Game, who: Id) => (game.char(who).flags.wearing as string | undefined) ?? 'casual-clothes';
type Outfits = Record<string, Partial<Upkeep>>;

const fromPiece = (p?: PieceRecord): Upkeep => ({ dirt: p?.dirt ?? 0, wear: p?.wear ?? 0, damp: p?.damp ?? 0 });
export function upkeepOf(game: Game, who: Id, { id, serial }: Clothing): Upkeep {
  if (serial) return fromPiece(pieceRecords(game.world).find((p) => p.serial === serial));
  const c = game.char(who);
  const dirt = (c.flags.wear as Record<string, number> | undefined)?.[id] ?? 0;
  return { ...NEW, ...(c.flags.outfitUpkeep as Outfits | undefined)?.[id], dirt };
}

export const dirtOf = (u: Upkeep): Dirt => (u.dirt >= DIRTY ? 'dirty' : u.dirt >= WORN ? 'worn' : 'clean');
export const conditionOf = (u: Upkeep): Condition =>
  u.wear >= 100 ? 'falling apart' : u.wear >= 70 ? 'threadbare' : u.wear >= 35 ? 'lived-in' : 'good';
export const isDamp = (game: Game, u: Upkeep): boolean => u.damp > game.world.time;
/** In a few words, or nothing when there is nothing to say. */
export function upkeepWords(game: Game, u: Upkeep): string {
  const dirt = dirtOf(u);
  const c = conditionOf(u);
  return [isDamp(game, u) ? 'damp' : '', dirt === 'clean' ? '' : dirt === 'worn' ? 'could do with a wash' : 'dirty', c === 'good' ? '' : c]
    .filter(Boolean)
    .join(', ');
}

/** Everything somebody has on. The outfit underneath doesn't show, or suffer, under a top and trousers of its own. */
export function clothesOn(game: Game, who: Id): Clothing[] {
  const worn = wornOf(game, who);
  const on: Clothing[] = Object.values(worn).map((id) => ({ id, serial: carriedSerial(game, who, id) }));
  return worn.top && worn.bottom ? on : [{ id: outfitOf(game, who) }, ...on];
}
/** Everything they own and can lay hands on: worn, carried, and at home when they are there. */
export function wardrobeOf(game: Game, who: Id, owned: readonly Id[]): Clothing[] {
  const me = game.char(who);
  const closet = me.homeId && me.location === me.homeId ? homeContainerId(me.homeId, 'closet') : undefined;
  const known = garments(game);
  return [
    ...owned.map((id) => ({ id })),
    ...pieceRecords(game.world)
      .filter((p) => known?.get(p.item) && (p.at === who || p.at === closet || (p.kind === 'floor' && p.owner === who && !!closet)))
      .map((p) => ({ id: p.item, serial: p.serial })),
  ];
}

/** 0 to 1 for the dirt and the wear of what they have on, for the views that show it. */
export function shabbinessOf(game: Game, who: Id): { grime: number; faded: number } {
  const on = clothesOn(game, who).map((c) => upkeepOf(game, who, c));
  const most = (f: (u: Upkeep) => number) => on.reduce((m, u) => Math.max(m, f(u)), 0);
  const step = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 4) / 4;
  return { grime: step((most((u) => u.dirt) - WORN) / (FILTHY - WORN)), faded: step((most((u) => u.wear) - 35) / 65) };
}

const label = (game: Game, id: Id) =>
  garments(game)?.get(id)?.wear ?? game.content.customRegistry<{ id: Id; wear: string }>('outfits')?.get(id)?.wear ?? id;
const price = (game: Game, id: Id) => game.content.items.get(id)?.price ?? 30;

/** Things you do in clothes, and how many times faster it dirties them. */
const DIRTY_WORK: Record<string, number> = { Fitness: 3, Farming: 4, Crafting: 1.5, Work: 1.25 };

/** Set down what an hour, a wash or a needle did. */
function change(world: World, who: Id, changes: readonly Change[]): void {
  const c = world.characters[who];
  if (!c) return;
  for (const { id, serial, ...to } of changes) {
    if (serial) {
      const piece = pieceRecords(world).find((p) => p.serial === serial);
      if (!piece) continue;
      for (const [k, v] of Object.entries(to) as [keyof Upkeep, number][]) {
        if (v) piece[k] = v;
        else delete piece[k];
      }
      continue;
    }
    const { dirt, ...rest } = to;
    if (dirt !== undefined) {
      const wear = { ...((c.flags.wear as Record<string, number> | undefined) ?? {}) };
      if (dirt) wear[id] = dirt;
      else delete wear[id];
      if (Object.keys(wear).length) c.flags.wear = wear;
      else delete c.flags.wear;
    }
    if (Object.keys(rest).length) {
      const all = (c.flags.outfitUpkeep as Outfits | undefined) ?? {};
      c.flags.outfitUpkeep = { ...all, [id]: { ...all[id], ...rest } } as never;
    }
  }
}
const record = (game: Game, who: Id, items: Change[]) => {
  if (items.length) game.emit('style.upkeep', { who, items });
};

/** An hour in what they have on. */
function anHour(game: Game): void {
  const hour = Math.floor(minuteOfDay(game.world.time) / 60);
  if (hour < 7 || hour >= 23) return;
  const me = game.player;
  const gym = game.world.places[me.location]?.tags.includes('gym') ? 3 : 1;
  const doing = me.activity ? (DIRTY_WORK[game.content.actions.get(me.activity.action)?.category ?? ''] ?? 1) : 1;
  const mud = isRainedOn(game, me.id) ? 2 : 1;
  const hours = Math.max(gym, doing) * mud;
  record(
    game,
    me.id,
    clothesOn(game, me.id).map((c) => {
      const u = upkeepOf(game, me.id, c);
      const lasts = LASTS * (garments(game)?.get(c.id)?.lasts ?? 1);
      return { ...c, dirt: tidy(u.dirt + hours), wear: tidy(Math.min(100, u.wear + (Math.sqrt(hours) * 100) / lasts)) };
    }),
  );
}

/** Blood, mud and a torn sleeve. */
function afterFight(game: Game, who: Id, lost: boolean): void {
  const at = game.world.characters[who];
  if (!at?.isPlayer) return;
  record(
    game,
    who,
    clothesOn(game, who).map((c) => {
      const u = upkeepOf(game, who, c);
      return { ...c, dirt: tidy(u.dirt + 24), wear: tidy(Math.min(100, u.wear + (lost ? 14 : 7))) };
    }),
  );
}

/** Change with `into`, leaving what is wet to dry, and feeling it if the dry things aren't. */
export function changeClothes(game: Game, who: Id, into: () => void): void {
  const before = clothesOn(game, who);
  const wet = isWet(game, who);
  into();
  const now = clothesOn(game, who);
  const same = (a: Clothing, b: Clothing) => a.id === b.id && a.serial === b.serial;
  if (wet) {
    const damp = game.world.time + DRY_HOURS * 60;
    record(
      game,
      who,
      before.filter((b) => !now.some((n) => same(b, n))).map((c) => ({ ...c, damp })),
    );
  }
  const left = Math.max(0, ...now.filter((n) => !before.some((b) => same(b, n))).map((c) => upkeepOf(game, who, c).damp - game.world.time));
  if (left > 0) {
    game.addCondition(who, 'rain-soaked', Math.min(2, left / 60));
    game.narrate('It is still damp, and cold against your skin.', 'warn');
  }
}

const washing = (game: Game, who: Id, owned: readonly Id[]) =>
  wardrobeOf(game, who, owned).filter((c) => {
    const u = upkeepOf(game, who, c);
    return u.dirt > 0 || isDamp(game, u);
  });
/** Get everything clean. `dryBy` is when the last of it is dry, if it isn't already. */
export function washAll(game: Game, who: Id, owned: readonly Id[], dryBy = 0): void {
  const on = clothesOn(game, who);
  record(
    game,
    who,
    washing(game, who, owned).map((c) => {
      const u = upkeepOf(game, who, c);
      const wearing = on.some((o) => o.id === c.id && o.serial === c.serial);
      return { ...c, dirt: 0, wear: tidy(Math.min(100, u.wear + (u.dirt > 0 ? WASH_WEAR : 0))), damp: wearing ? 0 : dryBy };
    }),
  );
}
export const anythingToWash = (game: Game, who: Id, owned: readonly Id[]): boolean => washing(game, who, owned).length > 0;

const keyOf = (c: Clothing) => `${c.id}#${c.serial ?? 0}`;
const damaged = (ctx: ActionCtx, owned: readonly Id[], from: number) =>
  wardrobeOf(ctx.game, ctx.actor.id, owned)
    .map((c) => ({ c, u: upkeepOf(ctx.game, ctx.actor.id, c) }))
    .filter(({ u }) => u.wear >= from);

export function registerUpkeep(api: ModApi, ownedIds: (game: Game, who: Id) => Id[]): void {
  api.event<{ who: Id; items: Change[] }>({ id: 'style.upkeep', noise: true, reduce: (world, d) => change(world, d.who, d.items) });
  api.system({ id: 'style.wear', each: 'player', every: 60, run: anHour });
  api.on('combat.fought', (ev, game) => {
    const { who, foe, winner } = ev.data as { who: Id; foe: Id; winner: 'you' | 'them' | null };
    afterFight(game, who, winner === 'them');
    afterFight(game, foe, winner === 'you');
  });
  const mine = (ctx: ActionCtx) => ownedIds(ctx.game, ctx.actor.id);
  const describe = (ctx: ActionCtx, u: Upkeep) => `It is ${upkeepWords(ctx.game, u) || 'a little worn'}.`;

  api.action({
    id: 'style.handwash',
    label: 'Wash your clothes by hand',
    category: 'Clothes',
    description: 'In the sink, for nothing. What you have on dries by the heater; the rest hangs up overnight.',
    visible: (ctx) => owns(ctx.place, ctx.actor.id) && anythingToWash(ctx.game, ctx.actor.id, mine(ctx)),
    available: (ctx) =>
      wardrobeOf(ctx.game, ctx.actor.id, mine(ctx)).some((c) => upkeepOf(ctx.game, ctx.actor.id, c).dirt >= WORN / 2) || 'Nothing needs it yet.',
    minutes: 75,
    perform(ctx) {
      const { game, actor } = ctx;
      // A line in the summer sun is quicker than a cold bathroom in winter.
      const hours = outdoorTemp(game.world) >= 18 ? 5 : outdoorTemp(game.world) >= 8 ? DRY_HOURS : 12;
      washAll(game, actor.id, mine(ctx), game.world.time + hours * 60);
      game.narrate(game.text('style.handwash'), 'info');
    },
  });
  api.text('style.handwash', [
    'Soap, cold knuckles and a sink of grey water. You hang everything where the air can get at it.',
    'You scrub, rinse and wring until your wrists ache. It all looks better already.',
    'The water goes the colour of the week you have had. You hang it all up to drip.',
  ]);

  api.action({
    id: 'style.mend',
    label: 'Mend your clothes',
    category: 'Clothes',
    visible: (ctx) => !ctx.place.tags.includes('outdoors') && damaged(ctx, mine(ctx), 15).length > 0,
    variants: (ctx) =>
      damaged(ctx, mine(ctx), 15).map(({ c, u }) => ({
        key: keyOf(c),
        label: `Mend ${label(ctx.game, c.id)}`,
        description: describe(ctx, u),
        data: { ...c } as never,
      })),
    available(ctx) {
      const kits = ctx.game.content.items.all().filter((i) => i.tags?.includes('tool:sewing'));
      return !kits.length || kits.some((i) => ctx.game.has(ctx.actor.id, i.id) > 0) || 'You need a sewing kit.';
    },
    minutes: 40,
    perform(ctx) {
      const { game, actor } = ctx;
      const c = ctx.variant!.data as unknown as Clothing;
      const making = game.content.stats.has('skill.making') ? game.stat(actor.id, 'skill.making') : 20;
      const u = upkeepOf(game, actor.id, c);
      record(game, actor.id, [{ ...c, wear: tidy(Math.max(5, u.wear - 20 - making * 0.3)) }]);
      if (game.content.stats.has('skill.making')) game.addStats(actor.id, { 'skill.making': 0.5 });
      game.narrate(game.text('style.mend'), 'good');
    },
  });
  api.text('style.mend', [
    'Small, even stitches, or close enough. It will hold.',
    'You turn the seam in and sew it down twice. Good for a while yet.',
    'A patch on the inside, where only you will know.',
  ]);

  const fee = (ctx: ActionCtx, c: Clothing, u: Upkeep) => Math.max(4, Math.round((price(ctx.game, c.id) * u.wear) / 250));
  api.action({
    id: 'style.repair',
    label: 'Have something mended',
    category: 'Clothes',
    visible: (ctx) => ctx.place.tags.includes('shop:clothes') && damaged(ctx, mine(ctx), 15).length > 0,
    variants: (ctx) =>
      damaged(ctx, mine(ctx), 15).map(({ c, u }) => ({
        key: keyOf(c),
        label: `Have ${label(ctx.game, c.id)} mended (${money(fee(ctx, c, u))})`,
        description: describe(ctx, u),
        data: { ...c } as never,
      })),
    available(ctx) {
      if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
      const c = ctx.variant!.data as unknown as Clothing;
      return ctx.game.stat(ctx.actor.id, MONEY) >= fee(ctx, c, upkeepOf(ctx.game, ctx.actor.id, c)) || "You can't afford it.";
    },
    minutes: 30,
    perform(ctx) {
      const { game, actor } = ctx;
      const c = ctx.variant!.data as unknown as Clothing;
      pay(game, actor.id, -fee(ctx, c, upkeepOf(game, actor.id, c)), { with: ctx.place.name, category: 'personal care', note: 'Mending' });
      record(game, actor.id, [{ ...c, wear: 5 }]);
      game.narrate(`They have ${label(game, c.id)} looking nearly new while you wait.`, 'good');
    },
  });
}

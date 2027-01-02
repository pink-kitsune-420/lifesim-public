// Glass and china shatter when dropped hard, drinks spill using `spill()`, and the broken pieces lie there until
// somebody sweeps them up (or a public place is tidied at night). Packs can register materials in `fragility` and tag
// or annotate items with `material` and `liquid`.

import { minuteOfDay, owns, type Game, type Id, type ItemDef, type ModApi, type World } from '@lifesim/engine';
import { snowOn, weatherOver } from './grounds';
import { say } from './lines';
import { liquidOf, spill } from './liquids';
import { physicsRulesOf } from './physics-rules';
import { currentRoomOf } from './rooms';
import type { SmallHome } from './small-things';
import { worldPositionOf, type GroundItem } from './street';

export const FRAGILITY_REGISTRY = 'fragility';

/** How easily a material breaks on impact. Registry `fragility`. Omit `breaksAt` for unbreakable materials. */
export interface FragilityDef {
  id: Id;
  label: string;
  /** Impact speed (m/s) that shatters it on a hard floor. Undefined = does not shatter. */
  breaksAt?: number;
  /** Default hex colour for scattered shards. */
  shardColor: string;
  /** Plain noun ("glass", "china", "pottery"). */
  noun: string;
}

export const FRAGILITY_DEFS: readonly FragilityDef[] = [
  { id: 'glass', label: 'Glass', breaksAt: 2.6, shardColor: '#cfe4ec', noun: 'glass' },
  { id: 'china', label: 'China', breaksAt: 3.1, shardColor: '#f1ede4', noun: 'china' },
  { id: 'pottery', label: 'Pottery', breaksAt: 3.4, shardColor: '#c07a55', noun: 'pottery' },
  { id: 'crystal', label: 'Crystal', breaksAt: 2.4, shardColor: '#dcecf8', noun: 'crystal' },
  { id: 'eggshell', label: 'Eggshell', breaksAt: 1.8, shardColor: '#e6c7a2', noun: 'eggs' },
  { id: 'wood', label: 'Wood', shardColor: '#b98a55', noun: 'wood' },
  { id: 'metal', label: 'Metal', shardColor: '#9aa3ad', noun: 'metal' },
  { id: 'plastic', label: 'Plastic', shardColor: '#c9cfd6', noun: 'plastic' },
  { id: 'cloth', label: 'Cloth', shardColor: '#c8b8a6', noun: 'cloth' },
  { id: 'paper', label: 'Paper', shardColor: '#f2ead8', noun: 'paper' },
  { id: 'stone', label: 'Stone', shardColor: '#8d8882', noun: 'stone' },
  { id: 'organic', label: 'Organic', shardColor: '#8a6b4f', noun: 'bits' },
];

const MATERIAL_ALIAS: Record<string, Id> = {
  ceramic: 'china',
  porcelain: 'china',
  terracotta: 'pottery',
  clay: 'pottery',
  earthenware: 'pottery',
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Sanitize a pack-provided fragility definition into safe bounds. */
export function cleanFragility(raw: Partial<FragilityDef> & { id: Id }): FragilityDef {
  const breaksAt =
    typeof raw.breaksAt === 'number' && Number.isFinite(raw.breaksAt) && raw.breaksAt > 0 ? Math.min(30, Math.max(0.5, raw.breaksAt)) : undefined;
  return {
    id: raw.id,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 60) : raw.id,
    ...(breaksAt === undefined ? {} : { breaksAt }),
    shardColor: typeof raw.shardColor === 'string' && HEX_COLOR.test(raw.shardColor) ? raw.shardColor : '#d9dde0',
    noun: typeof raw.noun === 'string' && raw.noun.trim() ? raw.noun.trim().slice(0, 40) : raw.id,
  };
}

export function fragilityOf(game: Game, id: Id): FragilityDef | undefined {
  const reg = game.content.customRegistry<FragilityDef>(FRAGILITY_REGISTRY);
  if (!reg) return undefined;
  return reg.get(id) ?? (MATERIAL_ALIAS[id] ? reg.get(MATERIAL_ALIAS[id]!) : undefined);
}

const NON_FRAGILE_RE =
  /\b(tin|can|carton|box|bag|sack|packet|paper|cardboard|plastic|steel|iron|copper|brass|metal|wood|wooden|thermos|canteen|flask|silicone|rubber|cloth|fabric|linen|pillow|cushion|book|towel|rope|laptop|phone|kettlebell|dumbbell|toolbox|umbrella|roller)\b/;
const CHINA_SMALL = new Set(['small.mug', 'small.plate', 'small.bowl', 'small.vase', 'small.ornament']);
const GLASS_SMALL = new Set(['small.glass', 'small.bottle', 'small.jar', 'small.lamp']);

/** What material an item is made of, for breaking. Explicit `item.material` or `material:<id>` tag wins. */
export function materialOfItem(game: Game, item: ItemDef | undefined): Id | null {
  if (!item) return null;
  if (item.material) {
    const m = item.material.toLowerCase();
    return MATERIAL_ALIAS[m] ?? m;
  }
  const matTag = item.tags.find((t) => t.startsWith('material:'));
  if (matTag) {
    const m = matTag.slice('material:'.length).toLowerCase();
    return MATERIAL_ALIAS[m] ?? m;
  }
  if (item.tags.includes('unbreakable')) return 'metal';
  if (item.tags.includes('fragile')) return 'glass';

  if (GLASS_SMALL.has(item.id)) return 'glass';
  if (CHINA_SMALL.has(item.id)) return 'china';

  const text = `${item.id} ${item.label}`.toLowerCase();
  const shape = item.shape ?? '';
  if (shape === 'eggs' || /\beggs?\b/.test(text)) return 'eggshell';
  if (shape === 'plant' || /\b(terracotta|earthenware|flowerpot|clay pot)\b/.test(text)) return 'pottery';
  // Keep metal/plastic/carton/paper containers out of glass/china inference.
  if (
    ['tin', 'carton', 'packet', 'sack', 'box', 'crate', 'bag', 'phone', 'laptop', 'toolbox', 'kettlebell', 'roller', 'umbrella', 'book'].includes(
      shape,
    )
  )
    return null;
  if (NON_FRAGILE_RE.test(text) && !/\b(glass|wine|beer|porcelain|ceramic|china|mug|teacup|vase)\b/.test(text)) return null;

  if (
    shape === 'mug' ||
    shape === 'plate' ||
    /\b(mug|cup|teacup|plate|bowl|saucer|vase|porcelain|ceramic|china|teapot|pitcher|jug|dish)\b/.test(text)
  ) {
    return 'china';
  }
  if (
    shape === 'tall-bottle' ||
    shape === 'jar' ||
    shape === 'lamp' ||
    /\b(glass|wine|beer|spirits|whisky|whiskey|vodka|gin|champagne|bottle|jar|mirror|lantern|bulb|vial|potion|elixir|crystal)\b/.test(text)
  ) {
    return 'glass';
  }
  void game;
  return null;
}

const DRY_NON_LIQUID_RE =
  /\b(book|novel|journal|cushion|pillow|linen|tool|lamp|vase|plate|bowl|ornament|box|packet|crate|basket|candle|cards|chips|chess|dumbbell|screen|keyboard|pastry|bread|loaf|cake|toast|salad|sandwich|apple|fruit|berry|cheese|egg|paper|metal|wood|glassware|empty)\b/;

/** Liquid inside an item, if any (id in the `liquids` registry). Explicit `item.liquid` or `liquid:<id>` tag wins. */
export function liquidOfItem(game: Game, item: ItemDef | undefined): Id | null {
  if (!item) return null;
  if (item.liquid) return liquidOf(game, item.liquid) ? item.liquid : 'water';
  const liqTag = item.tags.find((t) => t.startsWith('liquid:'));
  if (liqTag) {
    const id = liqTag.slice('liquid:'.length);
    return liquidOf(game, id) ? id : 'water';
  }
  if (item.id === 'small.mug') return 'coffee';
  if (item.id === 'small.glass') return 'water';
  if (item.id === 'small.bottle') return 'wine';

  const text = `${item.id} ${item.label}`.toLowerCase();
  if (DRY_NON_LIQUID_RE.test(text) && !item.tags.includes('drink')) return null;

  if (/coffee|espresso|latte|cappuccino|mocha|cocoa/.test(text)) return 'coffee';
  if (/\btea\b|matcha|chai/.test(text)) return liquidOf(game, 'tea') ? 'tea' : 'coffee';
  if (/wine|claret|merlot|sangria/.test(text)) return 'wine';
  if (/beer|ale|lager|cider|mead/.test(text)) return liquidOf(game, 'beer') ? 'beer' : 'water';
  if (/milk|cream/.test(text)) return liquidOf(game, 'milk') ? 'milk' : 'water';
  if (/juice|lemonade|smoothie|soda|punch/.test(text)) return liquidOf(game, 'juice') ? 'juice' : 'water';
  if (/olive.oil|cooking.oil|\boil\b/.test(text)) return 'oil';
  if (/sauce|soup|stew|gravy|ketchup|salsa|soy.sauce|vinegar|syrup|broth/.test(text)) return 'sauce';
  if (/paint|ink/.test(text)) return 'paint';
  if (item.tags.includes('drink') || /\b(water|drink|beverage|flask|bottle)\b/.test(text)) return 'water';
  return null;
}

/** Speed (m/s) at which a drink container spills on impact. */
export const SPILL_SPEED = 1.8;

export interface ImpactOutcome {
  shatters: boolean;
  spills: Id | null;
  material: Id | null;
  noun: string | null;
  shardColor: string | null;
}

/** Decide whether an impact at `speed` (m/s) shatters `item` and/or spills its liquid. */
export function evaluateImpact(
  game: Game,
  item: ItemDef | undefined,
  speed: number,
  opts: { soft?: boolean; alreadySpilled?: boolean } = {},
): ImpactOutcome {
  const { breaks } = physicsRulesOf(game);
  if (breaks === 'none' || !(speed > 0) || !Number.isFinite(speed)) {
    return { shatters: false, spills: null, material: null, noun: null, shardColor: null };
  }
  const matId = materialOfItem(game, item);
  const frag = matId ? fragilityOf(game, matId) : undefined;
  const threshold = frag?.breaksAt !== undefined ? frag.breaksAt * (opts.soft ? 1.45 : 1) : Infinity;
  const shatters = breaks === 'all' && speed >= threshold;
  const liq = opts.alreadySpilled ? null : liquidOfItem(game, item);
  const spills = liq && (shatters || speed >= SPILL_SPEED) ? liq : null;
  return {
    shatters,
    spills,
    material: matId,
    noun: frag?.noun ?? null,
    shardColor: frag?.shardColor ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------- saved shards

export interface ShardPatch {
  n: number;
  place: Id;
  room: string | null;
  x: number;
  z: number;
  y?: number;
  /** Spread radius in metres. */
  r: number;
  material: Id;
  color: string;
  accent?: string;
  label: string;
  /** World time it broke. */
  at: number;
}
interface ShardsState {
  next: number;
  list: ShardPatch[];
}

const MOST_SHARDS = 60;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const shardsStateOf = (world: World): ShardsState => (world.flags.shards as unknown as ShardsState | undefined) ?? { next: 1, list: [] };
export const shardsOf = (world: World): readonly ShardPatch[] => shardsStateOf(world).list;

/** Broken pieces in reach of the player: the whole room, or within 5 m outdoors. */
export function shardsHere(game: Game): ShardPatch[] {
  const pos = worldPositionOf(game.world);
  const room = pos?.room === null ? null : (currentRoomOf(game)?.id ?? null);
  return shardsOf(game.world).filter(
    (s) => s.room === room && (s.room === null ? !pos || Math.hypot(s.x - pos.x, s.z - pos.z) < 5 : s.place === game.player.location),
  );
}

// -------------------------------------------------------------------------------------------------- break / spill / sweep

export interface ShatterThingOpts {
  pileId?: string;
  itemId?: Id;
  smallHome?: SmallHome;
  place: Id;
  room: string | null;
  x: number;
  z: number;
  y?: number;
  material: Id;
  color?: string;
  accent?: string;
  label: string;
  liquid?: Id | null;
  speed?: number;
  quiet?: boolean;
}

export function shatterThing(game: Game, opts: ShatterThingOpts): void {
  const frag = fragilityOf(game, opts.material);
  const color = opts.color && HEX_COLOR.test(opts.color) ? opts.color : (frag?.shardColor ?? '#d9dde0');
  const accent = opts.accent && HEX_COLOR.test(opts.accent) ? opts.accent : undefined;
  const r = round2(Math.min(0.48, Math.max(0.22, 0.22 + ((opts.speed ?? 3) - 2) * 0.04)));
  const y = typeof opts.y === 'number' && Number.isFinite(opts.y) && opts.y > 0.01 ? round3(opts.y) : undefined;
  game.emit('world.thing.break', {
    ...(opts.pileId ? { pileId: opts.pileId } : {}),
    ...(opts.itemId ? { itemId: opts.itemId } : {}),
    ...(opts.smallHome ? { smallHome: opts.smallHome } : {}),
    place: opts.place,
    room: opts.room,
    x: round3(opts.x),
    z: round3(opts.z),
    ...(y === undefined ? {} : { y }),
    r,
    material: opts.material,
    color,
    ...(accent ? { accent } : {}),
    label: opts.label.slice(0, 60),
  });
  const liq = opts.liquid && liquidOf(game, opts.liquid) ? opts.liquid : null;
  if (liq) {
    spill(game, liq, { place: opts.place, room: opts.room }, [
      { x: opts.x, z: opts.z, r: 0.24, shape: 'pool' },
      { x: opts.x + 0.14, z: opts.z - 0.1, r: 0.16, shape: 'drops' },
    ]);
  }
  if (!opts.quiet) {
    const thing = opts.label.toLowerCase();
    const liquidLabel = liq ? (liquidOf(game, liq)?.label ?? liq) : '';
    const key = liq ? 'core-life.break.spill' : 'core-life.break';
    game.narrate(say(game, key, { thing, liquid: liquidLabel }, { who: game.player.id }), 'warn');
  }
}

export interface MarkSpilledOpts {
  pileId?: string;
  place: Id;
  room: string | null;
  x: number;
  z: number;
  liquid: Id;
  label?: string;
  quiet?: boolean;
}

export function markSpilled(game: Game, opts: MarkSpilledOpts): void {
  const def = liquidOf(game, opts.liquid);
  if (!def) return;
  spill(game, opts.liquid, { place: opts.place, room: opts.room }, [
    { x: opts.x, z: opts.z, r: 0.2, shape: 'pool' },
    { x: opts.x + 0.1, z: opts.z + 0.08, r: 0.13, shape: 'drops' },
  ]);
  if (opts.pileId) game.emit('world.ground.spilled', { id: opts.pileId });
  if (!opts.quiet) {
    const thing = opts.label?.toLowerCase() ?? 'container';
    game.narrate(say(game, 'core-life.spill', { thing, liquid: def.label }, { who: game.player.id }), 'info');
  }
}

export function sweepShards(game: Game, ids?: readonly number[]): number {
  const target = ids ? [...ids] : shardsHere(game).map((s) => s.n);
  if (!target.length) return 0;
  game.emit('world.shards.gone', { ids: target });
  return target.length;
}

function anHour(game: Game): void {
  const { list } = shardsStateOf(game.world);
  if (!list.length) return;
  const { time, places } = game.world;
  const night = Math.floor(minuteOfDay(time) / 60) === 5;
  const washed = weatherOver(game.world)?.id === 'rain' || snowOn(game.world);
  const gone = list.filter((s) => {
    const age = time - s.at;
    if (s.room === null) return age > 14 * 1440 || (washed && age >= 12 * 60);
    return night && age >= 60 && !places[s.place]?.owner;
  });
  if (gone.length) game.emit('world.shards.gone', { ids: gone.map((s) => s.n) });
}

type Ground = Record<string, GroundItem>;
type Boxes = Record<string, Record<Id, number>>;
type Gone = Record<Id, Record<string, Record<string, readonly string[]>>>;

interface BreakEventData {
  pileId?: string;
  itemId?: Id;
  smallHome?: SmallHome;
  place: Id;
  room: string | null;
  x: number;
  z: number;
  y?: number;
  r: number;
  material: Id;
  color: string;
  accent?: string;
  label: string;
}

export function registerBreakables(api: ModApi): void {
  const reg = api.defineRegistry<FragilityDef>(FRAGILITY_REGISTRY);
  for (const def of FRAGILITY_DEFS) reg.add(def);

  api.event<BreakEventData>({
    id: 'world.thing.break',
    noise: true,
    reduce(world, d) {
      if (d.pileId) {
        const ground: Ground = { ...((world.flags.groundItems as unknown as Ground | undefined) ?? {}) };
        const boxes: Boxes = { ...((world.flags.containers as unknown as Boxes | undefined) ?? {}) };
        const key = `ground:${d.pileId}`;
        const box = boxes[key];
        if (box) {
          const entries = Object.entries(box).filter(([, q]) => q > 0);
          const pick = (d.itemId && box[d.itemId]! > 0 ? d.itemId : entries[0]?.[0]) ?? null;
          if (pick && (box[pick]! > 1 || entries.length > 1)) {
            const nextBox = { ...box };
            if (nextBox[pick]! > 1) nextBox[pick] = nextBox[pick]! - 1;
            else delete nextBox[pick];
            boxes[key] = nextBox;
          } else {
            delete boxes[key];
            delete ground[d.pileId];
          }
          world.flags.containers = boxes as never;
          world.flags.groundItems = ground as never;
        } else if (Object.hasOwn(ground, d.pileId)) {
          delete ground[d.pileId];
          world.flags.groundItems = ground as never;
        }
      }
      if (d.smallHome) {
        const { place, room, piece, bit } = d.smallHome;
        if (
          typeof place === 'string' &&
          typeof room === 'string' &&
          typeof piece === 'string' &&
          typeof bit === 'string' &&
          ![place, room, piece, bit].includes('__proto__')
        ) {
          const gone: Gone = { ...((world.flags.smallGone as unknown as Gone | undefined) ?? {}) };
          const had = gone[place]?.[room]?.[piece] ?? [];
          if (!had.includes(bit)) {
            gone[place] = { ...gone[place], [room]: { ...gone[place]?.[room], [piece]: [...had, bit] } };
            world.flags.smallGone = gone as never;
          }
        }
      }
      const prev = shardsStateOf(world);
      const patch: ShardPatch = {
        n: prev.next,
        place: d.place,
        room: d.room,
        x: d.x,
        z: d.z,
        ...(d.y === undefined ? {} : { y: d.y }),
        r: d.r,
        material: d.material,
        color: d.color,
        ...(d.accent ? { accent: d.accent } : {}),
        label: d.label,
        at: world.time,
      };
      world.flags.shards = { next: prev.next + 1, list: [...prev.list, patch].slice(-MOST_SHARDS) } as never;
    },
  });

  api.event<{ id: string }>({
    id: 'world.ground.spilled',
    noise: true,
    reduce(world, d) {
      const ground = (world.flags.groundItems as unknown as Ground | undefined) ?? {};
      if (!Object.hasOwn(ground, d.id)) return;
      world.flags.groundItems = { ...ground, [d.id]: { ...ground[d.id]!, spilled: true } } as never;
    },
  });

  api.event<{ ids: number[] }>({
    id: 'world.shards.gone',
    noise: true,
    reduce(world, d) {
      const { next, list } = shardsStateOf(world);
      const gone = new Set(d.ids);
      const left = list.filter((s) => !gone.has(s.n));
      if (left.length) world.flags.shards = { next, list: left } as never;
      else delete world.flags.shards;
    },
  });

  api.system({ id: 'core-life.shards', every: 60, run: anHour });

  api.action({
    id: 'core-life.sweep-shards',
    label: 'Sweep up the broken pieces',
    category: 'Home',
    visible: (ctx) => !!ctx.actor.isPlayer && shardsHere(ctx.game).length > 0,
    minutes: (ctx) => Math.min(20, 3 + 2 * shardsHere(ctx.game).length),
    perform(ctx) {
      sweepShards(ctx.game);
      const mine = owns(ctx.place, ctx.actor.id);
      ctx.game.narrate(say(ctx.game, mine ? 'core-life.sweep.home' : 'core-life.sweep', {}, { who: ctx.actor.id }), 'info');
    },
  });

  api.text('core-life.break', [
    'The {thing} hits hard and shatters into pieces.',
    'A sharp crack — the {thing} breaks across the floor.',
    'The {thing} shatters on impact.',
  ]);
  api.text('core-life.break.spill', [
    'The {thing} shatters and {liquid} spreads across the floor.',
    'A sharp crack: the {thing} breaks, spilling {liquid} everywhere.',
    'The {thing} bursts apart in a puddle of {liquid}.',
  ]);
  api.text('core-life.spill', ['{liquid} spills out of the {thing}.', 'The {thing} lands hard and spills {liquid}.']);
  api.text('core-life.sweep', ['You sweep up the broken pieces carefully and bin them.', 'You gather every last shard out of the way.']);
  api.text('core-life.sweep.home', [
    'You fetch a dustpan and brush and sweep up the broken pieces.',
    'You clear every shard from the floor before anyone steps on it.',
  ]);
}

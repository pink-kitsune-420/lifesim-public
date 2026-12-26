// Scheduled inter-district trade caravans & delivery convoys across all 5 era families:
// Ox Caravan (medieval), Steam Freight Wagon (industrial), Delivery Box-Truck (modern),
// Ley-Barge Wagon (arcane), Cargo Hover-Skiff (scifi).
// Moves real supply-chain pallets into shortage-hit shops. Deterministic — NEVER touches `game.rng`.
import { dayOf, type Game, type Id, type LoreEntry, type World } from '@lifesim/engine';
import { MONEY, pay } from '@lifesim/mod-core-life';
import { inferIndustryEra, type IndustryEra } from './catalog';
import { computeShopFullness, facilitiesOf, shopStockStateOf } from './supply';

export const CARAVANS_STATE = 'caravans';

export interface CaravanTheme {
  label: string;
  body: string;
  trim: string;
  glow: string;
}

export const CARAVAN_THEMES: Readonly<Record<IndustryEra, CaravanTheme>> = {
  medieval: { label: 'Ox Caravan', body: '#78350f', trim: '#fef3c7', glow: '#fbbf24' },
  industrial: { label: 'Steam Freight Wagon', body: '#374151', trim: '#b91c1c', glow: '#fb923c' },
  modern: { label: 'Delivery Box-Truck', body: '#f8fafc', trim: '#0284c7', glow: '#fde047' },
  arcane: { label: 'Ley-Barge Wagon', body: '#312e81', trim: '#eab308', glow: '#67e8f9' },
  scifi: { label: 'Cargo Hover-Skiff', body: '#cbd5e1', trim: '#0ea5e9', glow: '#22d3ee' },
};

export interface TradeCaravan {
  id: Id;
  label: string;
  era: IndustryEra;
  fromDistrict: Id;
  toDistrict: Id;
  targetShopId: Id;
  cargo: Record<Id, number>;
  departAt: number;
  arriveAt: number;
  progress01: number;
  escortOffered: boolean;
  escortReward: number;
  escortedBy?: Id;
  status: 'en-route' | 'arrived' | 'docked';
}

export interface CaravansWorldState {
  caravans: Record<Id, TradeCaravan>;
  lastTickAt: number;
}

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export function caravansStateOf(world: World): CaravansWorldState {
  const raw = world.flags[CARAVANS_STATE] as unknown as Partial<CaravansWorldState> | undefined;
  if (!raw || typeof raw !== 'object' || !raw.caravans || typeof raw.caravans !== 'object') {
    return { caravans: {}, lastTickAt: -1 };
  }
  return { caravans: raw.caravans, lastTickAt: typeof raw.lastTickAt === 'number' ? raw.lastTickAt : -1 };
}

export function activeCaravansOf(world: World): TradeCaravan[] {
  return Object.values(caravansStateOf(world).caravans).sort((a, b) => a.id.localeCompare(b.id));
}

function saveCaravans(game: Game, state: CaravansWorldState): void {
  game.emit('industry.caravans', { state });
}

/** Dispatch and progress deterministic inter-district caravans, delivering real pallets to shortage shops. */
export function stepCaravans(game: Game): boolean {
  const cur = caravansStateOf(game.world);
  const t = game.world.time;
  const day = dayOf(t);
  const districts = Object.keys(game.world.districts).sort();
  if (!districts.length) return false;

  const caravans: Record<Id, TradeCaravan> = { ...cur.caravans };
  let changed = false;

  // Progress existing caravans & deliver cargo on arrival
  for (const [id, c] of Object.entries(caravans)) {
    if (c.status === 'en-route') {
      const span = Math.max(30, c.arriveAt - c.departAt);
      const p = Math.max(0, Math.min(1, Math.round(((t - c.departAt) / span) * 100) / 100));
      if (p >= 1) {
        const shop = shopStockStateOf(game.world, c.targetShopId);
        if (shop) {
          const items = { ...shop.items };
          const total = Object.values(c.cargo).reduce((s, n) => s + n, 0);
          for (const k of Object.keys(items)) items[k] = Math.min(shop.capacity, (items[k] ?? 0) + Math.max(1, Math.round(total / 2)));
          game.emit('industry.shop-stock', {
            placeId: c.targetShopId,
            shop: { ...shop, items, fullness: computeShopFullness(items, shop.capacity), shortageLevel: 0, lastRestockDay: day },
          });
        }
        caravans[id] = { ...c, progress01: 1, status: 'arrived' };
        changed = true;
      } else if (p !== c.progress01) {
        caravans[id] = { ...c, progress01: p };
        changed = true;
      }
    }
  }

  // Ensure an active scheduled caravan exists for today
  const liveCount = Object.values(caravans).filter((c) => c.status !== 'docked').length;
  if (liveCount < 1) {
    const shops = Object.values(game.world.places).filter(
      (p) => p.public && !p.hidden && p.tags.some((tg) => tg.startsWith('shop:') || tg === 'market'),
    );
    const sorted = shops.sort((a, b) => {
      const fa = shopStockStateOf(game.world, a.id)?.fullness ?? 1;
      const fb = shopStockStateOf(game.world, b.id)?.fullness ?? 1;
      return fa - fb || a.id.localeCompare(b.id);
    });
    const targetShop = sorted[0] ?? Object.values(game.world.places).find((p) => p.public && !p.hidden);
    if (targetShop) {
      const wh = facilitiesOf(game.world).find((f) => f.kind === 'warehouse') ?? facilitiesOf(game.world)[0];
      const fromDistrict = wh?.district ?? districts[0]!;
      const era = inferIndustryEra(game.world, fromDistrict);
      const id = `caravan:${day}:${targetShop.district}`;
      const reward = 35 + (stableHash(`${game.world.seed}|${id}`) % 25);
      caravans[id] = {
        id,
        label: CARAVAN_THEMES[era].label,
        era,
        fromDistrict,
        toDistrict: targetShop.district,
        targetShopId: targetShop.id,
        cargo: { 'packaged-goods': 4, 'supply-pallet': 2 },
        departAt: t,
        arriveAt: t + 180,
        progress01: 0,
        escortOffered: true,
        escortReward: reward,
        status: 'en-route',
      };
      changed = true;
    }
  }

  if (changed) saveCaravans(game, { caravans, lastTickAt: t });
  return changed;
}

/** Buy wholesale goods directly from a visiting caravan. */
export function tradeWithCaravan(game: Game, caravanId: Id, actorId: Id): { ok: boolean; reason?: string } {
  const c = caravansStateOf(game.world).caravans[caravanId];
  if (!c) return { ok: false, reason: 'Caravan not found.' };
  const cost = 18;
  if (game.stat(actorId, MONEY) < cost) return { ok: false, reason: `Need ${cost} to buy a wholesale supply bundle.` };
  pay(game, actorId, -cost, { with: c.label, category: 'shopping', note: 'Wholesale caravan trade' });
  if (game.content.items.has('packaged-goods')) game.give(actorId, 'packaged-goods', 2);
  game.narrate(`Traded with ${c.label} for a discounted wholesale supply bundle.`, 'good');
  return { ok: true };
}

/** Accept & complete a lawful escort contract protecting an inter-district trade caravan. */
export function escortCaravan(game: Game, caravanId: Id, actorId: Id): { ok: boolean; reward: number; reason?: string } {
  const cur = caravansStateOf(game.world);
  const c = cur.caravans[caravanId];
  if (!c || !c.escortOffered || c.escortedBy) return { ok: false, reward: 0, reason: 'No escort contract available on this caravan.' };
  pay(game, actorId, c.escortReward, { with: c.label, category: 'wages', note: `Escorted ${c.label}` });
  saveCaravans(game, {
    ...cur,
    caravans: { ...cur.caravans, [caravanId]: { ...c, escortedBy: actorId, escortOffered: false, status: 'docked' } },
  });
  const entry: LoreEntry = {
    id: `caravan-escort:${caravanId}`,
    title: `Escorted ${c.label}`,
    category: 'Economy',
    body: `Guided ${c.label} safely into ${c.toDistrict}, earning ${c.escortReward}.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  game.narrate(`Escorted ${c.label} safely to ${c.toDistrict} (+${c.escortReward}).`, 'good');
  return { ok: true, reward: c.escortReward };
}

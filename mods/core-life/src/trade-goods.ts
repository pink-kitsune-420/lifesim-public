// Selling what you grew, gathered or caught. A mod lists what it brings in the `trade-goods` registry, and which kinds
// of place buy it; the price comes from the item.
import { money, type ActionCtx, type Game, type Id, type ModApi, type Place } from '@lifesim/engine';
import { notifyShopTrade } from './index';
import { pay } from './ledger';

export interface TradeGoods {
  /** The item. */
  id: Id;
  /** Places with any of these tags buy it. */
  buyers: readonly string[];
}

/** What part of the shop price a grower gets. */
const SHARE = 0.6;
/** Things one place takes off someone's hands in a day. */
const A_DAY = 24;

interface SoldToday {
  day: number;
  n: Record<Id, number>;
}
const today = (game: Game) => Math.floor(game.world.time / 1440);
const soldAt = (game: Game, place: Id): number => {
  const sold = game.world.flags.goodsSold as unknown as SoldToday | undefined;
  return sold?.day === today(game) ? (sold.n[place] ?? 0) : 0;
};

/** What someone gets for one of these, or 0 where nobody would pay for it. */
export function goodsPrice(game: Game, item: Id): number {
  const price = game.content.items.get(item)?.price ?? 0;
  return price ? Math.max(0.1, Math.round(price * SHARE * 10) / 10) : 0;
}

/** What someone carries that this place buys. */
export function goodsFor(game: Game, who: Id, place: Place): { id: Id; label: string; have: number; each: number }[] {
  const all = game.content.customRegistry<TradeGoods>('trade-goods')?.all() ?? [];
  return all
    .filter((t) => t.buyers.some((b) => place.tags.includes(b)))
    .flatMap((t) => {
      const have = game.char(who).inventory[t.id] ?? 0;
      const each = goodsPrice(game, t.id);
      return have && each ? [{ id: t.id, label: game.content.items.require(t.id).label, have, each }] : [];
    });
}

export function registerTradeGoods(api: ModApi): void {
  api.defineRegistry<TradeGoods>('trade-goods');
  const picked = (ctx: ActionCtx) =>
    goodsFor(ctx.game, ctx.actor.id, ctx.place).filter((g) => ctx.variant?.key === 'all' || g.id === ctx.variant?.key);
  api.action({
    id: 'core-life.sell-goods',
    label: 'Sell what you brought',
    category: 'Shop',
    visible: (ctx) => !!ctx.actor.isPlayer && goodsFor(ctx.game, ctx.actor.id, ctx.place).length > 0,
    variants(ctx) {
      const goods = goodsFor(ctx.game, ctx.actor.id, ctx.place);
      const list = goods.map((g) => ({
        key: g.id,
        label: `Sell ${g.label.toLowerCase()}${g.have > 1 ? ` ×${g.have}` : ''} (${money(g.have * g.each)})`,
      }));
      return goods.length > 1 ? [{ key: 'all', label: `Sell everything (${money(goods.reduce((s, g) => s + g.have * g.each, 0))})` }, ...list] : list;
    },
    available(ctx) {
      if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
      return soldAt(ctx.game, ctx.place.id) >= A_DAY ? 'They have bought all they can use today.' : true;
    },
    minutes: 10,
    perform(ctx) {
      const { game, actor, place } = ctx;
      let room = A_DAY - soldAt(game, place.id);
      let [sum, n] = [0, 0];
      const names: string[] = [];
      for (const g of picked(ctx)) {
        const qty = Math.min(g.have, room);
        if (qty <= 0) continue;
        room -= qty;
        n += qty;
        sum += qty * g.each;
        names.push(g.label.toLowerCase());
        game.give(actor.id, g.id, -qty);
        notifyShopTrade(game, place.id, g.id, qty);
      }
      if (!n) return;
      const sold = game.world.flags.goodsSold as unknown as SoldToday | undefined;
      const before = sold?.day === today(game) ? sold.n : {};
      game.setFlag(undefined, 'goodsSold', { day: today(game), n: { ...before, [place.id]: (before[place.id] ?? 0) + n } } as never);
      pay(game, actor.id, Math.round(sum * 100) / 100, { with: place.name, category: 'wages', note: `Sold: ${names.join(', ')}` });
      game.narrate(`${money(sum)} for ${names.join(', ')}.${room <= 0 ? ' That is all they can use today.' : ''}`, 'good');
    },
  });
}

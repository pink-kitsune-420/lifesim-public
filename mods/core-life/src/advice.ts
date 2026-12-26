import { money, type ActionOption, type Found, type Game } from '@lifesim/engine';
import { carryLimit, outOfOrder, type TravelData } from './index';
import { waterStops } from './taps';
import { playerNeedTick } from './lives';

/** Inspect enabled choices. Browsing advice never performs an action or consumes random numbers. */
export function needRemedies(g: Game, stat: string, options = g.options()): Found[] {
  const available = options.filter((o) => o.enabled && o.listed);
  const missing = Math.max(0, (g.content.stats.get(stat)?.max ?? 100) - g.stat(g.player.id, stat));
  if (!missing) return [];
  const decay = (playerNeedTick(g, g.player)[stat] ?? 0) / 15;
  const multiplier = g.player.traits.reduce((scale, id) => scale * (g.content.traits.get(id)?.gains?.[stat] ?? 1), 1);
  const gain = (benefit: number, minutes: number) => Math.min(missing, benefit * multiplier + minutes * decay);
  const row = (option: ActionOption, note?: string): Found => ({
    leaf: { kind: 'leaf', option, label: option.label, note },
    trail: [option.category],
  });
  const direct = available
    .flatMap((option) => {
      const benefit = option.benefits?.[stat];
      if (!benefit) return [];
      const net = gain(benefit, option.minutes);
      const price = option.actionId === 'core-life.buy' ? (g.content.items.get(option.variant!.replace(/^cash:/, ''))?.price ?? 0) : 0;
      return net > 0 ? [{ option, gain: net, price }] : [];
    })
    .sort((a, b) => b.gain - a.gain || a.price - b.price || a.option.minutes - b.option.minutes);
  if (direct.length) return direct.map(({ option }) => row(option));
  if (stat === 'need.food' && g.stat(g.player.id, stat) <= 90) {
    const snacks = available
      .flatMap((option) => {
        if (option.actionId !== 'core-life.buy') return [];
        const item = g.content.items.get(option.variant!.replace(/^cash:/, ''));
        if (!item?.tags.includes('food') || !item.tags.includes('snack') || item.tags.includes('served')) return [];
        const net = gain(item.effects?.stats?.[stat] ?? 0, option.minutes + (item.minutes ?? 10));
        return net > 0 ? [{ option, net, price: item.price ?? 0 }] : [];
      })
      .sort((a, b) => b.net - a.net || a.price - b.price);
    if (snacks.length) return snacks.map(({ option }) => row(option, 'Buy now, then eat from your inventory.'));
  }
  const routes = available
    .filter((o) => o.actionId === 'core-life.travel')
    .map((option) => ({ option, trip: option.data as unknown as TravelData }))
    .filter(({ trip }) => !trip.closed)
    .sort((a, b) => a.trip.cost - b.trip.cost || a.option.minutes - b.option.minutes);
  const seen = new Set<string>();
  const results: Found[] = [];
  for (const { trip, option } of routes) {
    if (seen.has(trip.to)) continue;
    const p = g.place(trip.to);
    let purpose = '';
    if (p.id === g.player.homeId) {
      if (stat === 'need.energy' && p.tags.includes('bed')) purpose = 'rest at home';
      if (stat === 'need.hygiene' && p.tags.includes('shower') && !outOfOrder(g, p.id, 'shower') && !waterStops(g, 'core-life.shower', p.id))
        purpose = 'shower at home';
      if (
        stat === 'need.food' &&
        p.tags.includes('kitchen') &&
        !outOfOrder(g, p.id, 'kitchen') &&
        (g.has(g.player.id, 'groceries') > 0 ||
          Object.keys(g.player.inventory).some(
            (id) =>
              g.has(g.player.id, id) > 0 &&
              g.content.items.get(id)?.tags.includes('food') &&
              (g.content.items.get(id)?.effects?.stats?.[stat] ?? 0) > 0,
          ))
      )
        purpose = 'prepare food from your inventory';
    }
    if (!purpose && stat === 'need.fun' && p.tags.includes('park')) purpose = 'go for a walk';
    if (!purpose && stat === 'need.social' && g.presentAt(p.id, g.player.id).length) purpose = 'meet people currently there';
    if (!purpose && stat === 'need.food') {
      const card = g.stat(g.player.id, 'money') - trip.cost;
      const cash = g.content.stats.has('bank.cash') ? g.stat(g.player.id, 'bank.cash') : 0;
      const funds = p.tags.includes('cash-only') && g.content.stats.has('bank.cash') ? cash : Math.max(card, cash);
      const meal = g.content.items
        .all()
        .filter(
          (it) =>
            (it.effects?.stats?.[stat] ?? 0) > 0 &&
            (it.tags.includes('served') || it.tags.includes('snack')) &&
            it.price !== undefined &&
            it.price <= funds &&
            g.has(g.player.id, it.id) < carryLimit(it) &&
            it.tags.some((t) => t.startsWith('sold:') && p.tags.includes('shop:' + t.slice(5))),
        )
        .sort((a, b) => a.price! - b.price!)[0];
      if (meal) purpose = 'buy ' + meal.label.toLowerCase() + ' (' + money(meal.price!) + ')';
    }
    if (purpose) {
      seen.add(trip.to);
      results.push(row(option, 'Travel to ' + purpose + ' · fare ' + money(trip.cost)));
    }
  }
  return results;
}

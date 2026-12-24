// What people who are each played by somebody can do for one another. How they get on is their own business: nothing
// here decides what the other one thinks of it.
import { money, type ActionCtx, type ModApi } from '@lifesim/engine';
import { syncEncumbrance } from './carry';
import { isPerishableItem } from './food-health';
import { MONEY, pay } from './ledger';
import { droppable } from './street';

const AMOUNTS = [1, 5, 20, 50, 100, 500];

const bothPlayed = (ctx: ActionCtx) => !!ctx.actor.isPlayer && !!ctx.target?.isPlayer;

export function registerBetweenPlayers(api: ModApi): void {
  api.action({
    id: 'core-life.hand-over',
    label: (ctx) => `Give ${ctx.target!.name} something`,
    category: 'Items',
    target: 'character',
    players: true,
    visible: (ctx) => bothPlayed(ctx) && Object.keys(ctx.actor.inventory).some((id) => droppable(ctx.game, id)),
    variants: (ctx) =>
      Object.entries(ctx.actor.inventory)
        .filter(([id, n]) => n > 0 && droppable(ctx.game, id))
        .map(([id]) => ({ key: id, label: `Give ${ctx.target!.name} ${ctx.game.content.items.get(id)!.label.toLowerCase()}` })),
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const [me, them, item] = [ctx.actor, ctx.target!, ctx.variant!.key];
      const what = g.content.items.get(item)!.label.toLowerCase();
      // From hand to hand, as it is: old bread stays old.
      const hand = `ground:hand-${me.id}`;
      g.emit('storage.transfer', { who: me.id, from: 'person', to: hand, item, qty: 1 });
      g.narrate(`You give ${them.name} the ${what}.`, 'info');
      g.as(them.id, () => {
        g.emit('storage.transfer', { who: them.id, from: hand, to: 'person', item, qty: 1 });
        syncEncumbrance(g, them.id);
        g.narrate(`${me.name} gives you: ${what}.`, 'good');
      });
      if (isPerishableItem(item)) g.emit('food.freshness.set', { container: hand, item, freshness: null });
      syncEncumbrance(g, me.id);
    },
  });

  api.action({
    id: 'core-life.hand-money',
    label: (ctx) => `Give ${ctx.target!.name} money`,
    category: 'Items',
    target: 'character',
    players: true,
    visible: bothPlayed,
    variants: (ctx) => {
      const have = ctx.game.stat(ctx.actor.id, MONEY);
      // Always something to show, so that being broke is a reason rather than a riddle.
      return AMOUNTS.filter((n, i) => !i || n <= have).map((n) => ({ key: String(n), label: `Give ${ctx.target!.name} ${money(n)}` }));
    },
    available: (ctx) => ctx.game.stat(ctx.actor.id, MONEY) >= Number(ctx.variant!.key) || "You don't have that much on you.",
    minutes: 0,
    perform(ctx) {
      const g = ctx.game;
      const [me, them, amount] = [ctx.actor, ctx.target!, Number(ctx.variant!.key)];
      pay(g, me.id, -amount, { with: them.name, category: 'gifts and favours' });
      g.narrate(`You give ${them.name} ${money(amount)}.`, 'info');
      g.as(them.id, () => {
        pay(g, them.id, amount, { with: me.name, category: 'gifts and favours' });
        g.narrate(`${me.name} gives you ${money(amount)}.`, 'good');
      });
    },
  });
}

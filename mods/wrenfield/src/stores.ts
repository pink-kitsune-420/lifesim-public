// The common stores: what everyone on the Row eats out of. It goes down every day whether you look at it or not, the
// watch brings a little in, and the rest is up to whoever goes out.
import { money, SLOTS, type ActionCtx, type Game, type Id, type ItemDef, type ModApi, type Panel } from '@lifesim/engine';
import { MONEY, registerActionCategory } from '@lifesim/mod-core-life';
import { isDead, isLost } from '@lifesim/mod-combat';

/** Days' worth, for one person each. */
const START = 44;
const LOW = 16;
/** Every fourth day the watch goes round the near streets. */
const WATCH_DAYS = 4;
const WATCH_BRINGS = 14;
/** A day off the beds. */
const BEDS = 3;
const TRADE = 0.6;

export const storesOf = (game: Game): number => Number(game.world.flags.commonStores ?? START);
const setStores = (game: Game, n: number) => game.setFlag(undefined, 'commonStores', Math.max(0, Math.round(n)));
export const mouths = (game: Game): number =>
  Object.values(game.world.characters).filter((c) => !isLost(c) && !isDead(c) && (c.isPlayer || c.homeId?.startsWith('the-row'))).length;
export const daysLeft = (game: Game): number => Math.floor(storesOf(game) / Math.max(1, mouths(game) - BEDS - WATCH_BRINGS / WATCH_DAYS));

/** What it feeds: people for a day. */
export const feeds = (i: ItemDef): number => (i.tags.includes('groceries') ? 3 : i.tags.includes('ration') || i.tags.includes('produce') ? 1 : 0);
const wanted = (i: ItemDef): boolean =>
  feeds(i) > 0 || i.tags.some((t) => t.startsWith('scavenge:') || t.startsWith('material:') || t.startsWith('salvage:'));
export const worth = (i: ItemDef): number => Math.max(1, Math.floor((i.price ?? 1) * TRADE));

const carried = (ctx: ActionCtx): ItemDef[] =>
  Object.keys(ctx.actor.inventory)
    .filter((id) => ctx.actor.inventory[id]! > 0)
    .flatMap((id) => {
      const i = ctx.game.content.items.get(id);
      return i && wanted(i) ? [i] : [];
    })
    .sort((a, b) => feeds(b) - feeds(a) || a.label.localeCompare(b.label));

/** Another day gone. */
export function eat(game: Game): void {
  const day = Math.floor(game.world.time / 1440);
  const round = day > 0 && day % WATCH_DAYS === 0;
  const before = storesOf(game);
  setStores(game, before - mouths(game) + BEDS + (round ? WATCH_BRINGS : 0));
  const now = storesOf(game);
  if (now === 0) {
    game.narrate('The stores are bare. Tonight it is hot water with a bean in it, and nobody complains, which is worse.', 'bad');
    for (const c of Object.values(game.world.characters))
      if (!isLost(c) && !isDead(c) && (c.isPlayer || c.homeId?.startsWith('the-row'))) game.addStats(c.id, { 'need.food': -18, 'need.fun': -10 });
  } else if (now < LOW && before >= LOW)
    game.narrate('Priya has turned the ledger round so that people can’t read it from the counter. The stores are getting low.', 'warn');
}

export function registerStores(api: ModApi): void {
  registerActionCategory(api, { id: 'Stores', group: 'living', order: 115, description: 'What the Row lives on' });
  api.action({
    id: 'wrenfield.bring-in',
    label: 'Hand in',
    category: 'Stores',
    primary: true,
    description: 'It is weighed, written down and shared out. You get chits for it.',
    visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.includes('common-store') && carried(ctx).length > 0,
    variants: (ctx) =>
      carried(ctx).map((i) => ({ key: i.id, label: `Hand in: ${i.label}`, note: `${ctx.game.has(ctx.actor.id, i.id)} · ${money(worth(i))} each` })),
    available: (ctx) => ctx.game.isOpen(ctx.place) || 'Closed.',
    minutes: 5,
    perform(ctx) {
      const { game: g, actor } = ctx;
      const id = ctx.variant!.key as Id;
      const i = g.content.items.require(id);
      const n = g.has(actor.id, id);
      g.give(actor.id, id, -n);
      g.addStats(actor.id, { [MONEY]: worth(i) * n });
      if (feeds(i)) setStores(g, storesOf(g) + feeds(i) * n);
      g.narrate(
        feeds(i)
          ? `${i.label}, ${n}. It goes into the ledger and onto the shelf: ${feeds(i) * n} more ${feeds(i) * n === 1 ? 'dinner' : 'dinners'}.`
          : `${i.label}, ${n}. Somebody will be glad of ${n === 1 ? 'it' : 'them'}.`,
        'good',
      );
    },
  });
  api.panel({
    id: 'wrenfield.stores',
    slot: SLOTS.actionCategory,
    render(game, { viewer }) {
      if (!game.world.places[game.char(viewer).location]?.tags.includes('common-store')) return null;
      const n = storesOf(game);
      const blocks: Panel['blocks'] = [
        {
          type: 'text',
          text: n
            ? `Food for ${mouths(game)} people for about ${Math.max(1, daysLeft(game))} days, if nobody brings any more in.`
            : 'The shelves are bare.',
        },
      ];
      return { title: 'Stores', blocks };
    },
  });
  api.system({ id: 'wrenfield.supper', every: 1440, run: eat });
}

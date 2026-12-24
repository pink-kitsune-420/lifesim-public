import { groundPiles } from '@lifesim/mod-core-life';
import { money, SLOTS, type Game, type ActionOption, type ModApi, type PanelBlock } from '@lifesim/engine';

export const deckItem = 'activities.playing-cards';
export const boardItem = 'activities.board-set';
/** Cards and chips: does everything the plain deck does. */
export const pokerSetItem = 'activities.poker-set';
export const atHome = (g: Game) => g.player.location === g.player.homeId;
const counts = (need: string, item: string) => item === need || (need === deckItem && item === pokerSetItem);
/** Whether a set is at hand: carried, or standing on a table or the floor here. */
export function hasEquipment(g: Game, id: string): boolean {
  return (
    Object.entries(g.player.inventory).some(([item, n]) => n > 0 && counts(id, item)) ||
    groundPiles(g).some((p) => p.place === g.player.location && p.items.some((i) => counts(id, i.id)))
  );
}
/** The game something put down can be played with, if any. */
export const gameOfItem = (id: string): 'chess' | 'poker' | null => (id === boardItem ? 'chess' : counts(deckItem, id) ? 'poker' : null);
export function needsEquipment(g: Game, id: string) {
  return hasEquipment(g, id) || (id === deckItem ? 'You need a deck of playing cards.' : 'You need a chess and checkers set.');
}
export function registerEquipment(api: ModApi) {
  api.item({
    id: deckItem,
    label: 'Deck of playing cards',
    price: 4,
    tags: ['sold:groceries', 'table-game'],
    size: 'small',
    shape: 'cards',
    description: 'A reusable 52-card deck for solitaire and poker at home. Put it on a table to play there.',
  });
  api.item({
    id: pokerSetItem,
    label: 'Poker set',
    price: 28,
    tags: ['sold:groceries', 'table-game'],
    size: 'medium',
    shape: 'poker-set',
    description: 'Two decks, a dealer button and a tray of clay chips. Put it on any table and that is the poker table.',
  });
  api.item({
    id: boardItem,
    label: 'Chess and checkers set',
    price: 16,
    tags: ['sold:groceries', 'table-game'],
    size: 'medium',
    shape: 'board-game',
    description: 'A folding board with chess pieces and checkers. Put it on any table and sit down to play.',
  });
  const rows = (opts: ActionOption[]): PanelBlock => ({
    type: 'actions',
    actions: opts.map((o) => ({ key: o.key, label: o.label, enabled: o.enabled, reason: o.reason, minutes: o.minutes, timeNote: o.timeNote })),
  });
  const walk = (g: Game, to: string) => g.options(g.player.id, { action: 'core-life.travel' }).filter((o) => o.variant === 'walk:' + to);
  api.panel({
    id: 'activities.equipment-shop',
    slot: SLOTS.actionCategory,
    render(g, { viewer }) {
      if (viewer !== g.player.id || !g.place(g.player.location).tags.includes('shop:groceries')) return null;
      const items = [deckItem, pokerSetItem, boardItem];
      const buy = g
        .options(viewer, { action: 'core-life.buy' })
        .filter((o) => items.some((id) => !g.has(viewer, id) && (o.variant === id || o.variant === 'cash:' + id)));
      const owned = items.filter((id) => g.has(viewer, id));
      const blocks: PanelBlock[] = [];
      if (owned.length)
        blocks.push({ type: 'text', text: 'In your inventory: ' + owned.map((id) => g.content.items.get(id)!.label).join(', ') + '.' });
      blocks.push(rows([...buy, ...(g.player.homeId ? walk(g, g.player.homeId) : [])]));
      return { title: 'Game equipment', shortcutLabel: 'Game equipment…', blocks };
    },
  });
  api.panel({
    id: 'activities.home-table',
    slot: SLOTS.actionCategory,
    render(g, { viewer }) {
      if (viewer !== g.player.id) return null;
      const home = atHome(g);
      if (!home && !g.place(g.player.location).tags.includes('cafe')) return null;
      const blocks: PanelBlock[] = [];
      if (!home) blocks.push({ type: 'text', text: 'The café supplies the deck and boards.' });
      const missing = [deckItem, boardItem].filter((id) => !hasEquipment(g, id));
      if (home && missing.length) {
        const shop =
          Object.values(g.world.places).find((p) => p.tags.includes('shop:groceries') && p.district === g.place(g.player.location).district) ??
          Object.values(g.world.places).find((p) => p.tags.includes('shop:groceries'));
        if (shop) {
          blocks.push({
            type: 'text',
            text:
              shop.name +
              ' sells ' +
              missing
                .map((id) => {
                  const it = g.content.items.get(id)!;
                  return 'a ' + it.label.toLowerCase() + ' (' + money(it.price!) + ')';
                })
                .join(' and ') +
              '. Buy once and bring it home.',
          });
          blocks.push(rows(walk(g, shop.id)));
        }
      }
      return { title: 'Games', shortcutLabel: 'Play a game…', sceneLink: home ? undefined : 'Browse the game table', blocks };
    },
  });
}

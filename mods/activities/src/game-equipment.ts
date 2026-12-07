import { money, SLOTS, type Game, type ActionOption, type ModApi, type PanelBlock } from '@lifesim/engine';

export const deckItem = 'activities.playing-cards';
export const boardItem = 'activities.board-set';
export const atHome = (g: Game) => g.player.location === g.player.homeId;
export function needsEquipment(g: Game, id: string) {
  return g.has(g.player.id, id) > 0 || (id === deckItem ? 'You need a deck of playing cards.' : 'You need a chess and checkers set.');
}
export function registerEquipment(api: ModApi) {
  api.item({
    id: deckItem,
    label: 'Deck of playing cards',
    price: 4,
    tags: ['sold:groceries', 'table-game'],
    description: 'A reusable 52-card deck for solitaire and poker at home.',
  });
  api.item({
    id: boardItem,
    label: 'Chess and checkers set',
    price: 16,
    tags: ['sold:groceries', 'table-game'],
    description: 'A folding board with chess pieces and checkers for practice or company at home.',
  });
  const rows = (opts: ActionOption[]): PanelBlock => ({
    type: 'actions',
    actions: opts.map((o) => ({ key: o.key, label: o.label, enabled: o.enabled, reason: o.reason, minutes: o.minutes, timeNote: o.timeNote })),
  });
  const walk = (g: Game, to: string) => g.options(g.player.id, { action: 'core-life.travel' }).filter((o) => o.variant === 'walk:' + to);
  api.panel({
    id: 'activities.equipment-shop',
    slot: SLOTS.sceneActions,
    render(g, { viewer }) {
      if (viewer !== g.player.id || !g.place(g.player.location).tags.includes('shop:groceries')) return null;
      const items = [deckItem, boardItem];
      const buy = g
        .options(viewer, { action: 'core-life.buy' })
        .filter((o) => items.some((id) => !g.has(viewer, id) && (o.variant === id || o.variant === 'cash:' + id)));
      const owned = items.filter((id) => g.has(viewer, id));
      const blocks: PanelBlock[] = [];
      if (owned.length)
        blocks.push({ type: 'text', text: 'In your inventory: ' + owned.map((id) => g.content.items.get(id)!.label).join(', ') + '.' });
      blocks.push(rows([...buy, ...(g.player.homeId ? walk(g, g.player.homeId) : [])]));
      return { title: 'Game equipment', blocks };
    },
  });
  api.panel({
    id: 'activities.home-table',
    slot: SLOTS.sceneActions,
    render(g, { viewer }) {
      if (viewer !== g.player.id) return null;
      const home = atHome(g);
      if (!home && !g.place(g.player.location).tags.includes('cafe')) return null;
      const ids = [
        'activities.solitaire',
        'activities.practice-checkers',
        'activities.practice-chess',
        ...(home ? ['activities.home-draw', 'activities.home-holdem'] : []),
      ];
      const games = ids.flatMap((action) => g.options(viewer, { action }));
      const blocks: PanelBlock[] = [];
      if (!home) blocks.push({ type: 'text', text: 'The café supplies the deck and boards.' });
      const missing = [deckItem, boardItem].filter((id) => !g.has(viewer, id));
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
      blocks.push(rows(games));
      return { title: 'Table games', blocks };
    },
  });
}

// A starting point for a code mod. Copy this folder to mods/<your-mod>, rename the ids, and read docs/MODDING.md.
// It adds one action (feeding the ducks wherever there's a park), a stat to track it, and a line in the You column.
import { SLOTS, type ModDefinition } from '@lifesim/engine';
import { MONEY } from '@lifesim/mod-core-life';

const BREAD = 0.8;

export const myMod: ModDefinition = {
  id: 'my-mod',
  name: 'My mod',
  version: '0.1.0',
  description: 'Feed the ducks in any park.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    api.stat({ id: 'my-mod.ducks-fed', label: 'Ducks fed', kind: 'resource', min: 0, max: 100_000, initial: 0, hidden: true });

    api.action({
      id: 'my-mod.feed-ducks',
      label: 'Feed the ducks',
      category: 'Leisure',
      description: 'A bag of old bread and some very loud friends.',
      // Check place tags, never place ids: this works in any setting with a park.
      visible: (ctx) => ctx.place.tags.includes('park'),
      // Disabled options say why.
      available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) < BREAD ? "You can't afford a bag of bread." : true),
      minutes: 20,
      perform(ctx) {
        // Every change goes through the game (events), so saves and replays stay exact.
        ctx.game.addStats(ctx.actor.id, { [MONEY]: -BREAD, 'need.fun': 8, 'my-mod.ducks-fed': 1 });
        ctx.game.narrate(ctx.game.text('my-mod.ducks'), 'info');
      },
    });
    api.text('my-mod.ducks', ['The ducks arrive from nowhere. One of them is clearly in charge.', 'A swan takes the last piece. Nobody argues.']);

    api.panel({
      id: 'my-mod.ducks',
      slot: SLOTS.you,
      order: 99,
      render(game, ctx) {
        const n = game.stat(ctx.viewer, 'my-mod.ducks-fed');
        return n ? { title: 'Ducks', blocks: [{ type: 'text', text: `You've fed the ducks ${n} time${n === 1 ? '' : 's'}.` }] } : null;
      },
    });
  },
};

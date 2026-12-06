// Excuses (T-304): after a missed meeting you can tell the truth or lie. A lie is a fact that isn't true; they
// believe it unless they already know better, and it comes out if someone who saw you elsewhere tells them.

import { dayOf, MINUTES_PER_DAY, WEEKDAYS, type ActionCtx, type Game, type Id, type ModApi } from '@lifesim/engine';
import { addFact, learnFact } from './gossip';
import { AXES, noteTalk } from './index';
import { airPromises, allPromises, type Pledge } from './promises';

/** The latest meeting `by` missed with `to` in the last week that they haven't explained yet. */
function missed(game: Game, by: Id, to: Id): Pledge | undefined {
  const now = game.world.time;
  return allPromises(game)
    .filter(
      (p) => p.kind === 'meet' && p.by === by && p.to === to && p.status === 'broken' && !p.excuse && now - (p.settled ?? now) < 7 * MINUTES_PER_DAY,
    )
    .at(-1);
}

const name = (ctx: ActionCtx) => ctx.game.displayName(ctx.actor.id, ctx.target!.id);

export function registerBeliefs(api: ModApi): void {
  api.action({
    id: 'social.excuse',
    label: 'Explain',
    category: 'Social',
    target: 'character',
    visible: (ctx) => !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity && !!missed(ctx.game, ctx.actor.id, ctx.target.id),
    variants: (ctx) => [
      { key: 'forgot', label: `Admit to ${name(ctx)} that you forgot` },
      { key: 'ill', label: `Tell ${name(ctx)} you were ill` },
    ],
    minutes: 3,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const a = ctx.actor;
      const t = ctx.target!;
      const p = missed(g, a.id, t.id)!;
      const day = WEEKDAYS[dayOf(p.at!) % 7];
      const v = { ...g.vars(t.id), name: name(ctx) };
      g.emit('promise.excuse', { id: p.id, excuse: ctx.variant!.key as 'forgot' | 'ill' });
      airPromises(g, t.id, a.id);
      if (ctx.variant!.key === 'forgot') {
        g.relate(t.id, a.id, { [AXES.trust]: 2, [AXES.tension]: -4 });
        g.remember(t.id, [a.id], `${a.name} admitted ${g.vars(a.id).they} forgot to meet me on ${day}.`, { kind: 'excuse', salience: 3 });
        g.narrate(g.text('social.excuse.forgot', v), 'scene');
        return;
      }
      // The lie: a fact that isn't true, on the same topic as where they really were.
      const lie = addFact(
        g,
        {
          id: `lie:ill:${p.id}`,
          about: [a.id],
          text: `${a.name} was ill on ${day}.`,
          kind: 'personal',
          juicy: 1,
          true: false,
          topic: `whereabouts:${a.id}:${p.at}`,
          by: a.id,
        },
        [a.id],
        [a.id],
      );
      if (learnFact(g, lie, t.id, a.id, 'told')) {
        g.relate(t.id, a.id, { [AXES.trust]: 3, [AXES.tension]: -6 });
        g.remember(t.id, [a.id], `${a.name} said ${g.vars(a.id).they} were ill on ${day}; that's why ${g.vars(a.id).they} didn't come.`, {
          kind: 'excuse',
          salience: 4,
        });
        g.narrate(g.text('social.excuse.ill.believed', v), 'scene');
      } else {
        g.relate(t.id, a.id, { [AXES.trust]: -10, [AXES.tension]: 6 });
        g.remember(t.id, [a.id], `${a.name} claimed to have been ill on ${day}, but I know better.`, { kind: 'lie', salience: 6 });
        g.narrate(g.text('social.excuse.ill.doubted', v), 'warn');
      }
    },
  });
  api.text('social.excuse.forgot', [
    '"You forgot. Okay." {Name} sighs. "Thanks for being honest, at least."',
    '"Right. Well, it happens."',
    '{Name} shakes {their} head. "Next time, write it down."',
    '"Forgot." {Name} lets it go, mostly.',
    '"Well, at least you said so."',
  ]);
  api.text('social.excuse.ill.believed', [
    '"Oh no, are you better now?"',
    '{Name} softens. "You should have texted. Feeling better?"',
    '"You poor thing. Don\'t worry about it."',
    '"Ah, that explains it. Are you okay now?"',
    '{Name}\'s face softens. "Oh, I\'m sorry."',
  ]);
  api.text('social.excuse.ill.doubted', [
    '"Ill. Really." {Name} doesn\'t look convinced. "That\'s not what I heard."',
    '{Name} raises an eyebrow. "Funny how that works."',
    '"Mm. Ill." {Name} clearly doesn\'t believe a word.',
    '"Someone saw you out, you know."',
    '{Name} says nothing, which says plenty.',
  ]);
}

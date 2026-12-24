// A want, told face to face (T-1102): the first time someone with an open want is with you and knows you well enough
// to say it, it's a scene with them, and what you say back matters: offer to help (a promise you can keep or break),
// encourage them, tell them it's a long shot, or change the subject.

import { MINUTES_PER_DAY, type Game, type Id, type ModApi } from '@lifesim/engine';
import { activeStory, startStory, storyQueue, type StoryCtx, type StoryletDef } from '@lifesim/mod-story';
import { agendaOf, defsOf, wantText, type WantDef } from './agendas';
import { AXES } from './index';
import { watchingFrom } from './moments';
import { makePledge, openBetween, unsettled } from './promises';
import { diceFor } from './lines';

/** How well they must know you to say it. */
export const WANT_FAMILIARITY = 20;
const told = (w: WantDef) => `wantTold:${w.id}`;

/** Someone here who would tell the player their want now, if any. */
export function wantToTell(game: Game): { who: Id; want: WantDef } | null {
  const here = watchingFrom(game);
  if (!here) return null;
  const player = game.world.playerId;
  const act = game.player.activity;
  if (act && act.action !== 'core-life.wait' && act.until - game.world.time > 30) return null;
  for (const w of defsOf(game)) {
    const c = game.world.characters[w.who];
    if (!c || c.location !== here || c.activity || agendaOf(game, w.id)?.status !== 'open') continue;
    if (game.rel(w.who, player).flags[told(w)] !== undefined) continue;
    // A broken promise comes up first (they'll come over about it).
    if (unsettled(game, w.who, player).length) continue;
    if (!game.rel(player, w.who).flags.knowsName || game.axis(w.who, player, AXES.familiarity) < WANT_FAMILIARITY) continue;
    return { who: w.who, want: w };
  }
  return null;
}

const wantOf = (c: StoryCtx) => defsOf(c.game).find((w) => w.id === c.vars.wantId)!;
const feel = (c: StoryCtx, d: Partial<Record<'affection' | 'trust' | 'tension', number>>) =>
  c.game.relate(c.with!, c.actor.id, {
    [AXES.affection]: d.affection ?? 0,
    [AXES.trust]: d.trust ?? 0,
    [AXES.tension]: d.tension ?? 0,
  });

export const WANT_STORY: StoryletDef = {
  id: 'social.want',
  title: (c) => `${c.vars.Name} has something on ${c.vars.their} mind`,
  steps: {
    start: {
      text: (c) => c.game.text('social.want.open', c.vars),
      choices: [
        {
          id: 'help',
          label: (c) => `Offer to help ${c.vars.them}`,
          available: (c) =>
            wantOf(c).how.kind !== 'ask' ? false : openBetween(c.game, c.actor.id, c.with!, 'help') ? 'You already offered to help this week.' : true,
          choose: (c) => {
            makePledge(c.game, { kind: 'help', by: c.actor.id, to: c.with!, due: c.game.world.time + 3 * MINUTES_PER_DAY });
            feel(c, { affection: 3, trust: 4 });
            c.game.remember(c.with!, [c.actor.id], `${c.actor.name} offered to help me ${wantText(wantOf(c), 'my')}.`, { kind: 'plan', salience: 4 });
            return { text: c.game.text('social.want.help', c.vars), tone: 'good' };
          },
        },
        {
          id: 'encourage',
          label: (c) => `Tell ${c.vars.them} to go for it`,
          choose: (c) => {
            feel(c, { affection: 4 });
            c.game.remember(c.with!, [c.actor.id], `${c.actor.name} told me to go for it.`, { kind: 'chat', salience: 3 });
            return { text: c.game.text('social.want.encourage', c.vars), tone: 'good' };
          },
        },
        {
          id: 'doubt',
          label: 'Say it sounds like a long shot',
          choose: (c) => {
            feel(c, { affection: -4, tension: 4 });
            c.game.remember(c.with!, [c.actor.id], `${c.actor.name} thinks I can't ${wantText(wantOf(c), 'my')}.`, { kind: 'chat', salience: 4 });
            return { text: c.game.text('social.want.doubt', c.vars), tone: 'warn' };
          },
        },
        {
          id: 'change',
          label: 'Change the subject',
          fallback: true,
          choose: (c) => {
            feel(c, { affection: -1 });
            return { text: c.game.text('social.want.change', c.vars) };
          },
        },
      ],
    },
  },
};

export function registerWantScenes(api: ModApi): void {
  api.registry<StoryletDef>('storylets').add(WANT_STORY);
  api.system({
    id: 'social.want-scene',
    each: 'player',
    every: 60,
    run(game) {
      if (activeStory(game) || storyQueue(game).length) return;
      const found = wantToTell(game);
      if (!found || !diceFor(game, `want|${found.who}`).chance(0.5)) return;
      const { who, want } = found;
      game.setRelFlag(who, game.world.playerId, told(want), game.world.time);
      startStory(game, 'social.want', {
        with: who,
        vars: { wantId: want.id, want: wantText(want, 'my'), name: game.displayName(game.world.playerId, who) },
      });
    },
  });
  api.text('social.want.open', [
    '{Name} goes quiet, then says it: "Can I tell you something? I really want to {want}."',
    '"You know what I keep thinking about?" {Name} turns {their} cup round. "I want to {want}."',
    '{Name} sighs. "I haven\'t said this to many people. I want to {want}. I just don\'t know how."',
    '"Can I be honest?" {Name} lowers {their} voice. "I need to {want}. It\'s been on my mind for weeks."',
    '{Name} looks at you for a moment. "I\'m going to say it out loud: I want to {want}."',
  ]);
  api.text('social.want.help', [
    '"Really? You\'d do that?" {Name} looks at you like {they} might cry. "Thank you."',
    '{Name} grins. "I\'m holding you to that."',
    '"Okay. Okay! With help, maybe I can actually do it."',
    '{Name} lets out a breath. "I didn\'t want to ask. Thank you."',
    '"That means more than you know," {name} says quietly.',
  ]);
  api.text('social.want.encourage', [
    '"You think so?" {Name} sits up a bit straighter. "Maybe I will."',
    '{Name} laughs. "Okay. Okay, I needed someone to say that."',
    '"You\'re right. What\'s the worst that can happen?"',
    '{Name} smiles, embarrassed and pleased. "Thanks."',
    '"Go for it," you say, and {name} looks like {they} believe{s} it for a second.',
  ]);
  api.text('social.want.doubt', [
    '{Name}\'s face falls. "Right. Yeah. Probably."',
    '"Thanks for the vote of confidence," {name} says flatly.',
    '{Name} goes quiet and changes the subject {themself}.',
    '"Wow. Okay." {Name} looks away.',
    '"I know it is. I didn\'t need you to tell me."',
  ]);
  api.text('social.want.change', [
    '{Name} notices, and lets it go.',
    '"Anyway," {name} says. "Never mind."',
    '{Name} shrugs and talks about something else.',
    "The moment passes. {Name} doesn't bring it up again.",
    '{Name} smiles a little too brightly and moves on.',
  ]);
}

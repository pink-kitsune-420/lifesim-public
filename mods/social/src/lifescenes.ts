// Residents' lives as scenes (T-1603): a breakup, a falling-out, a new couple, a want come true (a new job, a move)
// or fallen through. When the player is there, or knows the person, it becomes a scene they can step into: comfort,
// congratulate, help carry boxes, take a side, or stay out of it. Each choice reaches the resident (how they feel
// about the player, and a memory of it). At most one a day, and not about the same person twice in a week.
//
// Setting-free: it reads bonds and agenda changes, never place or person ids.

import { MINUTES_PER_DAY, money, type Game, type Id, type Json, type ModApi } from '@lifesim/engine';
import { MONEY, addStatsPaying } from '@lifesim/mod-core-life';
import { startStory, storyQueue, type StoryChoice, type StoryCtx, type StoryletDef } from '@lifesim/mod-story';
import { defsOf, type WantDef } from './agendas';
import type { Bond } from './drift';
import { AXES } from './index';
import { watchingFrom } from './moments';

/** How well the player must know someone to hear their news as a scene. */
export const LIFE_SCENE_FAMILIARITY = 15;
/** Not about the same person again within this long. */
const SAME_PERSON = 7 * MINUTES_PER_DAY;
/** At most one a day. */
const GAP = MINUTES_PER_DAY;

interface LifeScenesState {
  last: number;
  who: Record<Id, number>;
}
const stateOf = (game: Game): LifeScenesState =>
  (game.world.flags.lifeScenes as unknown as LifeScenesState | undefined) ?? { last: -Infinity, who: {} };

export type LifeKind = 'breakup' | 'fell-out' | 'couple' | 'news' | 'move' | 'setback';

const P = (game: Game) => game.world.playerId;
const knows = (game: Game, who: Id) => !!game.rel(P(game), who).flags.knowsName;
const connected = (game: Game, who: Id) => knows(game, who) && game.axis(P(game), who, AXES.familiarity) >= LIFE_SCENE_FAMILIARITY;
/** A name as the player knows it: a first name, or how they look. */
const called = (game: Game, who: Id) => (knows(game, who) ? game.char(who).name.split(' ')[0]! : game.displayName(P(game), who));

/** Can `who` be the person a scene is with right now? */
function castable(game: Game, who: Id): boolean {
  const c = game.world.characters[who];
  if (!c || c.isPlayer || c.age < 18) return false;
  const st = stateOf(game);
  return game.world.time - (st.who[who] ?? -Infinity) >= SAME_PERSON;
}

/** Start a scene about `who`'s life, if the day allows another. */
export function lifeScene(game: Game, kind: LifeKind, who: Id, how: 'here' | 'news', vars: Record<string, string> = {}): boolean {
  const st = stateOf(game);
  if (game.world.time - st.last < GAP || !castable(game, who) || storyQueue(game).length >= 2) return false;
  game.emit('social.life-scene', { who, kind, how });
  const all: Record<string, string> = { ...vars, how, first: called(game, who) };
  // Capitalised forms for the start of a sentence ({First}, {Other}, {Fact}).
  for (const k of ['first', 'other', 'fact'])
    if (all[k]) all[k.charAt(0).toUpperCase() + k.slice(1)] = all[k].charAt(0).toUpperCase() + all[k].slice(1);
  return startStory(game, `social.life.${kind}`, { with: who, vars: all });
}

/** A bond between two residents: seen (both here) or heard about (the player knows one of them well enough). */
function onBond(game: Game, d: Bond): void {
  if (d.kind === 'met' || d.kind === 'friends') return;
  const { a, b } = d;
  if (a === P(game) || b === P(game)) return;
  // Romance stays between adults (the engine's guard); a scene about it needs both to be adults too.
  if (game.char(a).age < 18 || game.char(b).age < 18) return;
  const here = watchingFrom(game);
  const present = !!here && game.char(a).location === here && game.char(b).location === here;
  const closer = [a, b].sort((x, y) => game.axis(P(game), y, AXES.familiarity) - game.axis(P(game), x, AXES.familiarity));
  const who = closer.find((x) => connected(game, x)) ?? (present ? closer[0] : undefined);
  if (!who) return;
  const other = who === a ? b : a;
  // Seen here: as the player sees them. Heard as news: the friend telling it says the name.
  lifeScene(game, d.kind, who, present ? 'here' : 'news', { other: present ? called(game, other) : game.char(other).name.split(' ')[0]! });
}

/** A want resolved or fallen through: news from someone the player knows. */
function onAgenda(game: Game, d: { id: string; status: string; who: Id; home?: Id }): void {
  if (d.status !== 'done' && d.status !== 'failed') return;
  if (!connected(game, d.who)) return;
  const w = defsOf(game).find((x: WantDef) => x.id === d.id);
  const life = d.status === 'done' ? w?.life : w?.fail;
  if (!life?.fact) return;
  const fact = life.fact.replaceAll('{player}', 'you');
  const kind: LifeKind = d.status === 'failed' ? 'setback' : d.home ? 'move' : 'news';
  // The player helped make it happen: they hear it as thanks.
  lifeScene(game, kind, d.who, 'news', { fact, ...(life.fact.includes('{player}') ? { helped: 'yes' } : {}) });
}

// ---- consequences --------------------------------------------------------------------------------------------------

/** How they feel about the player changes, and they remember why. Not when nobody chose (the player wasn't there). */
function theyFeel(c: StoryCtx, d: Partial<Record<keyof typeof AXES, number>>, memory: string, salience = 5): void {
  if (c.timedOut) return;
  c.game.relate(c.with!, c.actor.id, Object.fromEntries(Object.entries(d).map(([k, v]) => [AXES[k as keyof typeof AXES], v])));
  c.game.remember(c.with!, [c.actor.id], memory, { kind: 'opinion', salience });
}
const me = (c: StoryCtx) => c.actor.name.split(' ')[0]!;
const iRemember = (c: StoryCtx, text: string, salience = 4) => c.game.remember(c.actor.id, [c.with!], text, { kind: 'life', salience });

/** A choice offered only in one telling (seen here, or heard as news), so each has a fixed time. */
const only = (how: 'here' | 'news', ch: StoryChoice): StoryChoice => ({
  ...ch,
  id: `${ch.id}.${how}`,
  available: (c) => c.vars.how === how && (ch.available?.(c) ?? true),
});
const canPay = (n: number) => (c: StoryCtx) => c.game.stat(c.actor.id, MONEY) >= n || `You can't spare ${money(n, { compact: true })}.`;

/** What a picture of each shows (T-1605): things and a setting, no people. */
const PICTURES: Record<LifeKind, string> = {
  breakup: 'an empty chair across a small café table, two cups, one untouched',
  'fell-out': 'a pushed-back chair and a spilled drink on a pub table',
  couple: 'two coats hanging together on one hook by a door',
  news: 'two glasses raised over a pub table, warm light',
  move: 'cardboard boxes stacked in an empty hallway, a roll of tape on top',
  setback: 'a rain-streaked window and a cold cup of tea on the sill',
};

const scene = (kind: LifeKind, title: (c: StoryCtx) => string, choices: StoryChoice[], tone: 'scene' | 'warn' | 'good' = 'scene'): StoryletDef => ({
  id: `social.life.${kind}`,
  title,
  picture: PICTURES[kind],
  steps: { start: { text: (c) => c.game.text(`social.life.${kind}.${c.vars.helped ? 'thanks' : c.vars.how}`, c.vars), tone, choices } },
});

export const LIFE_STORIES: StoryletDef[] = [
  scene(
    'breakup',
    (c) => (c.vars.how === 'here' ? 'A breakup, right here' : `${c.vars.first} and ${c.vars.other} are over`),
    [
      only('here', {
        id: 'comfort',
        label: (c) => `Check ${c.vars.first} is all right`,
        minutes: 20,
        choose(c) {
          theyFeel(c, { affection: 5, trust: 4, familiarity: 4 }, `${me(c)} checked I was all right after the breakup.`, 6);
          iRemember(c, `Sat with ${c.vars.first} after the breakup.`);
          return { text: c.game.text('social.life.breakup.comfort', c.vars), tone: 'good' };
        },
      }),
      only('news', {
        id: 'comfort',
        label: 'Go round with something sweet',
        minutes: 90,
        available: canPay(6),
        choose(c) {
          addStatsPaying(
            c.game,
            c.actor.id,
            { [MONEY]: -6, 'need.social': 15 },
            { with: 'A bakery', category: 'gifts and favours', note: 'Something sweet' },
          );
          theyFeel(c, { affection: 8, trust: 5, familiarity: 5 }, `${me(c)} came round with cake after the breakup. I needed that.`, 6);
          iRemember(c, `Took cake round to ${c.vars.first} after the breakup.`);
          return { text: c.game.text('social.life.breakup.visit', c.vars), tone: 'good' };
        },
      }),
      only('news', {
        id: 'message',
        label: 'Send a kind message',
        choose(c) {
          theyFeel(c, { affection: 3 }, `${me(c)} sent a kind message after the breakup.`, 4);
          return { text: `${c.vars.first} replies with a single heart, then "thank you".` };
        },
      }),
      {
        id: 'space',
        label: 'Give them space',
        fallback: true,
        choose(c) {
          iRemember(c, `${c.vars.first} and ${c.vars.other} broke up.`, 3);
          return { text: c.vars.how === 'here' ? 'You look at your hands until it is over.' : 'Some things are better left a day or two.' };
        },
      },
    ],
    'warn',
  ),
  scene(
    'fell-out',
    (c) => (c.vars.how === 'here' ? 'Raised voices' : `${c.vars.first} has fallen out with ${c.vars.other}`),
    [
      only('here', {
        id: 'step-in',
        label: 'Step in and calm things down',
        minutes: 10,
        choose(c) {
          theyFeel(c, { trust: 5, tension: -3, familiarity: 3 }, `${me(c)} calmed things down when ${c.vars.other} and I were at it.`, 5);
          return { text: c.game.text('social.life.fell-out.calm', c.vars), tone: 'good' };
        },
      }),
      only('news', {
        id: 'side',
        label: (c) => `Take ${c.vars.first}'s side`,
        choose(c) {
          theyFeel(c, { affection: 5, trust: 2 }, `${me(c)} took my side about ${c.vars.other}.`, 5);
          return { text: `"Thank you," ${c.vars.first} writes. "I knew I wasn't mad."` };
        },
      }),
      only('news', {
        id: 'neutral',
        label: 'Stay neutral, gently',
        choose(c) {
          theyFeel(c, { trust: 3, affection: -1 }, `${me(c)} wouldn't take sides about ${c.vars.other}. Fair, I suppose.`, 4);
          return { text: `${c.vars.first} goes quiet, then: "Yeah. Maybe."` };
        },
      }),
      {
        id: 'out',
        label: 'Stay out of it',
        fallback: true,
        choose(c) {
          iRemember(c, `${c.vars.first} and ${c.vars.other} fell out.`, 3);
          return { text: 'Not your argument. You leave it where it is.' };
        },
      },
    ],
    'warn',
  ),
  scene(
    'couple',
    (c) => `${c.vars.first} and ${c.vars.other}`,
    [
      {
        id: 'congratulate',
        label: 'Congratulate them',
        choose(c) {
          theyFeel(c, { affection: 4 }, `${me(c)} was happy for us.`, 4);
          return { text: `${c.vars.first} goes pink and grins.`, tone: 'good' };
        },
      },
      {
        id: 'tease',
        label: (c) => `Tease ${c.vars.first} about it`,
        choose(c) {
          c.game.addStats(c.actor.id, { 'need.fun': 8 });
          theyFeel(c, { familiarity: 4, affection: 1 }, `${me(c)} teased me about ${c.vars.other}. Cheek.`, 3);
          return { text: `"Oh, stop it," ${c.vars.first} says, not wanting you to stop at all.` };
        },
      },
      {
        id: 'nothing',
        label: 'Smile and say nothing',
        fallback: true,
        choose(c) {
          iRemember(c, `${c.vars.first} and ${c.vars.other} are together now.`, 3);
          return { text: 'Good for them.' };
        },
      },
    ],
    'good',
  ),
  scene(
    'news',
    (c) => `News from ${c.vars.first}`,
    [
      {
        id: 'drink',
        label: (c) => `Buy ${c.vars.first} a drink to celebrate (${money(8, { compact: true })})`,
        minutes: 60,
        available: canPay(8),
        choose(c) {
          addStatsPaying(
            c.game,
            c.actor.id,
            { [MONEY]: -8, 'need.social': 20, 'need.fun': 10 },
            { with: c.game.place(c.game.player.location).name, category: 'going out', note: 'A drink to celebrate' },
          );
          theyFeel(c, { affection: 6, familiarity: 6 }, `${me(c)} bought me a drink to celebrate.`, 6);
          iRemember(c, `Celebrated with ${c.vars.first}.`, 5);
          return { text: c.game.text('social.life.news.drink', c.vars), tone: 'good' };
        },
      },
      {
        id: 'message',
        label: 'Send congratulations',
        choose(c) {
          theyFeel(c, { affection: 3 }, `${me(c)} sent congratulations.`, 4);
          return { text: `${c.vars.first} sends back a row of exclamation marks.`, tone: 'good' };
        },
      },
      {
        id: 'leave',
        label: 'Leave it',
        fallback: true,
        choose: () => ({ text: 'Good news for someone. You get on with your day.' }),
      },
    ],
    'good',
  ),
  scene(
    'move',
    (c) => `${c.vars.first} is moving`,
    [
      {
        id: 'boxes',
        label: 'Help carry boxes',
        minutes: 120,
        choose(c) {
          c.game.addStats(c.actor.id, { 'need.energy': -15, 'need.social': 15 });
          theyFeel(c, { affection: 8, trust: 5, familiarity: 6 }, `${me(c)} helped me move. Two hours of boxes.`, 6);
          iRemember(c, `Helped ${c.vars.first} move.`, 5);
          return { text: c.game.text('social.life.move.boxes', c.vars), tone: 'good' };
        },
      },
      {
        id: 'luck',
        label: 'Wish them luck',
        fallback: true,
        choose(c) {
          theyFeel(c, { affection: 1 }, `${me(c)} wished me luck with the move.`, 3);
          return { text: `"Come and see the new place," ${c.vars.first} says.` };
        },
      },
    ],
    'good',
  ),
  scene(
    'setback',
    (c) => `It didn't work out for ${c.vars.first}`,
    [
      {
        id: 'coffee',
        label: () => `Commiserate over a coffee (${money(3, { compact: true })})`,
        minutes: 60,
        available: canPay(3),
        choose(c) {
          addStatsPaying(
            c.game,
            c.actor.id,
            { [MONEY]: -3, 'need.social': 15 },
            { with: c.game.place(c.game.player.location).name, category: 'going out', note: 'Coffee' },
          );
          theyFeel(c, { affection: 5, trust: 4, familiarity: 4 }, `${me(c)} took me for a coffee when it all fell through.`, 6);
          return { text: c.game.text('social.life.setback.coffee', c.vars), tone: 'good' };
        },
      },
      {
        id: 'word',
        label: 'Send a kind word',
        choose(c) {
          theyFeel(c, { affection: 2 }, `${me(c)} sent a kind word when it fell through.`, 3);
          return { text: `"Thanks," ${c.vars.first} writes. "Means a lot."` };
        },
      },
      {
        id: 'leave',
        label: 'Leave it',
        fallback: true,
        choose: () => ({ text: 'You let it be. There is nothing you could fix.' }),
      },
    ],
    'warn',
  ),
];

const TEXTS: Record<string, string[]> = {
  'social.life.breakup.here': [
    '{First} and {other} are at a table in the corner, talking low and fast. Then {first} says "We\'re done," loud enough for the room. {Other} walks out.',
    'It happens in front of everyone: {other} puts a key on the table, says something short, and leaves. {First} stares at the door.',
    'A quiet argument at the next table ends with {other} picking up a coat and going. {First} sits very still.',
    '{First} and {other} stop talking mid-sentence. {Other} stands, says "I can\'t do this any more," and goes. {First} doesn\'t follow.',
    "You hear the end of it from across the room: {other} saying sorry, {first} saying it's fine, neither meaning it. Then {other} leaves alone.",
  ],
  'social.life.breakup.news': [
    'A message from {first}: "{Other} and I split up. I\'m okay. Mostly."',
    "{First} calls, voice thick: it's over with {other}. You let {first} talk for as long as it takes.",
    'Word reaches you before {first} does: {first} and {other} have broken up.',
    '{First} sends a photo of an empty coat hook. "{Other} came for the last of their things. That\'s that, then."',
    'A late message from {first}: "Me and {other}. Finished. Don\'t ask me how I am yet."',
  ],
  'social.life.breakup.comfort': [
    'You sit down across from {first}. Nobody says much. After a while {first} laughs, wetly, at nothing.',
    '{First} talks and you listen. By the end of the coffee, the worst of it has passed.',
    "You don't say anything clever. You just stay. {First} seems glad of it.",
    'A napkin, a glass of water, and ten quiet minutes. {First} manages a smile on the way out.',
    '{First} tells you it was coming for a while. Saying it out loud seems to help.',
  ],
  'social.life.breakup.visit': [
    'Cake, a sad film, and a lot of talking. {First} hugs you at the door for a long time.',
    'You turn up with something sweet. {First} cries a bit, eats most of it, and ends up laughing.',
    "You bring biscuits and stay till late. {First} says it's the first time all week the flat hasn't felt empty.",
    'Sweets, a blanket, terrible television. {First} falls asleep on the sofa halfway through and you let them.',
    '{First} opens the door in pyjamas, sees the cake, and laughs for the first time in days.',
  ],
  'social.life.fell-out.here': [
    '{First} and {other} are arguing, voices rising. People are starting to look.',
    "Something {other} said has landed badly. {First} is on their feet, and it's getting louder.",
    'A row breaks out between {first} and {other}, the kind that has been coming for a while.',
    '{Other} says something under their breath. {First} hears it, and the whole place goes quiet.',
    'It starts as a joke between {first} and {other} and stops being one very quickly.',
  ],
  'social.life.fell-out.news': [
    '{First} messages you, furious: a falling-out with {other}, and {first} wants to tell you all about it.',
    "{First} needs to vent: {first} and {other} aren't speaking, and it has been eating at {first} all day.",
    "A long voice note from {first}, all about {other} and what was said. It's a proper falling-out.",
    "{First} rings you just to say {other}'s name in a tone of voice. Then the whole story comes out.",
    '"You will not believe what {other} said to me," {first} writes. Several long messages follow.',
  ],
  'social.life.fell-out.calm': [
    'A word, a hand on a shoulder, a joke at the right moment. The temperature drops.',
    'You get between them, gently. They stop, look at you, and laugh a little at themselves.',
    'You ask {first} something completely unrelated. It breaks the spell; everyone sits back down.',
    '"Right, both of you, a glass of water," you say. It works better than it should.',
    'You stand between them and talk about the weather until the shouting has nowhere left to go.',
  ],
  'social.life.couple.here': [
    '{First} and {other} arrive holding hands, and they are not hiding it any more.',
    "You catch {first} and {other} sharing a look, then a kiss on the cheek. So that's official, then.",
    '{First} introduces {other} to someone as "my partner" and goes slightly red saying it.',
    '{First} and {other} are sharing one dessert with two spoons. Nobody is fooled any more.',
    '{Other} waits for {first} by the door, and they leave arm in arm.',
  ],
  'social.life.couple.news': [
    'A message from {first}: "So... {other} and I are together. Properly."',
    '{First} tells you, beaming, that {first} and {other} are a couple now.',
    '{First} posts a photo with {other}: two faces squashed into one frame, both grinning.',
    '"Don\'t make a fuss," {first} writes, "but {other} and I are a thing." Then: "Okay, make a small fuss."',
    '{First} tells you shyly, all in one breath: {first} and {other} are together.',
  ],
  'social.life.news.news': [
    'A message from {first}: big news. {Fact}',
    "{First} can't wait to tell you. {Fact}",
    "Your phone lights up with {first}'s news: {fact}",
    '{First} rings, too excited to type: {fact}',
    'A message from {first} with far too many exclamation marks. {Fact}',
  ],
  'social.life.news.thanks': [
    '{First} wants you to be the first to know: {fact} "Couldn\'t have done it without you."',
    'A message from {first}, all capitals: IT WORKED. {Fact} "Thank you. Really."',
    '{First} rings you first, before anyone: {fact} "You were part of this, you know."',
    'A message from {first}: {fact} "I owe you a drink. Several."',
    '{First} catches you to say it in person: {fact} "Thank you for sticking with me."',
  ],
  'social.life.news.drink': [
    "One drink becomes two. {First} tells you the whole story, twice, and you don't mind.",
    'You raise a glass to {first}. The barman joins in without knowing why.',
    '{First} insists on a toast to everyone who helped. You drink to that.',
    "A quiet drink, a loud laugh. {First} can't stop smiling.",
    'You hear the whole thing from the beginning. {First} tells it well.',
  ],
  'social.life.move.news': [
    '{First} has news: {fact} "Moving day is today. I could use another pair of hands..."',
    'A message from {first}: {fact} "The van\'s here. Anyone with arms welcome."',
    '{First} sends a picture of a hallway full of boxes: {fact} "Help?"',
    '{First} rings: {fact} "I\'ve packed the kettle by mistake and I need moral support."',
    'A message from {first}: {fact} "Moving today. I\'ll pay in pizza."',
  ],
  'social.life.move.boxes': [
    'Boxes, stairs, a sofa that will not turn the corner. Then pizza on the floor of the new place.',
    'Two hours of carrying. {First} hands you the last box and a cold drink.',
    'You carry, {first} directs, and nothing breaks except one mug nobody liked.',
    'The new place smells of paint. You sit on boxes and drink tea from the only two cups you can find.',
    "Up, down, up, down. {First} names the new flat's every crack and loves all of them.",
  ],
  'social.life.setback.news': [
    '{First} tells you, flatly: {fact}',
    'A short message from {first}: {fact} "Oh well."',
    '{First} tells you over the phone, trying to sound fine: {fact}',
    '{First} sends one line: {fact} Then, after a while: "Bit gutted, honestly."',
    'You hear it from {first} at last: {fact}',
  ],
  'social.life.setback.coffee': [
    'Over coffee {first} talks it through and starts, by the end, to sound like {first} again.',
    "You don't fix anything. You listen. It helps more than either of you expected.",
    'You let {first} be annoyed about it for as long as it takes. Then you talk about something else entirely.',
    'Two coffees and a pastry later, {first} is making new plans.',
    '{First} says it out loud, all of it. By the bottom of the cup, it sounds smaller.',
  ],
};

export function registerLifeScenes(api: ModApi): void {
  const stories = api.registry<StoryletDef>('storylets');
  for (const s of LIFE_STORIES) stories.add(s);
  for (const [id, variants] of Object.entries(TEXTS)) api.text(id, variants);
  api.event<{ who: Id; kind: LifeKind; how: 'here' | 'news' }>({
    id: 'social.life-scene',
    reduce(world, d) {
      const st = (world.flags.lifeScenes as unknown as LifeScenesState | undefined) ?? { last: -Infinity, who: {} };
      world.flags.lifeScenes = { last: world.time, who: { ...st.who, [d.who]: world.time } } as unknown as Json;
    },
    describe: (d) => `A scene from ${d.who}'s life (${d.kind}).`,
  });
  api.on('social.bond', (ev, game) => onBond(game, ev.data as unknown as Bond));
  api.on('agenda.change', (ev, game) => onAgenda(game, ev.data as { id: string; status: string; who: Id; home?: Id }));
}

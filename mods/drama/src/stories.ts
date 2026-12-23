// Life events as storylets (T-1102): something happens (the part you can't avoid), then you choose what to do about
// it, and the choices lead to different places. The passive choice is the fallback: a player who walks away from the
// screen gets that one after a while.

import { hm, MINUTES_PER_DAY, money, type Game, type Json } from '@lifesim/engine';
import { MONEY, type OutOfOrder, pay, addStatsPaying } from '@lifesim/mod-core-life';
import { phoneCall } from '@lifesim/mod-phone';
import type { StoryCtx, StoryletDef } from '@lifesim/mod-story';

const me = (c: StoryCtx) => c.actor.id;
const atHome = (c: StoryCtx) => c.actor.location === c.actor.homeId;
const cash = (c: StoryCtx) => c.game.stat(me(c), MONEY);
const canPay = (n: number) => (c: StoryCtx) => cash(c) >= n || `You can't spare ${money(n, { compact: true })}.`;
const remember = (c: StoryCtx, text: string, salience = 4) => c.game.remember(me(c), [], text, { kind: 'life', salience });

/** Fix things at the player's home now (an emergency plumber). */
function repairHome(game: Game, tags: string[]): void {
  const home = game.player.homeId;
  const all = structuredClone((game.world.flags.outOfOrder as OutOfOrder | undefined) ?? {});
  if (!home || !all[home]) return;
  for (const t of tags) delete all[home][t];
  if (!Object.keys(all[home]).length) delete all[home];
  game.setFlag(undefined, 'outOfOrder', all as unknown as Json);
}

export const DRAMA_STORIES: StoryletDef[] = [
  {
    id: 'drama.windfall',
    title: 'Money out of nowhere',
    picture: 'an opened letter and a bank statement on a kitchen table',
    steps: {
      start: {
        text: (c) => c.game.text('drama.windfall', c.vars),
        tone: 'good',
        choices: [
          {
            id: 'treat',
            label: () => `Treat yourself (${money(25, { compact: true })})`,
            choose: (c) => {
              addStatsPaying(c.game, me(c), { [MONEY]: -25, 'need.fun': 15 }, { with: 'Shops', category: 'shopping', note: 'A treat' });
              remember(c, 'Got some money back and spent a little of it on myself.');
              return { text: 'You buy yourself something nice. You had forgotten how that feels.', tone: 'good' };
            },
          },
          {
            id: 'share',
            label: () => `Send some to family (${money(30, { compact: true })})`,
            choose: (c) => {
              addStatsPaying(
                c.game,
                me(c),
                { [MONEY]: -30, 'need.social': 10 },
                { with: 'Family', category: 'gifts and favours', note: 'Sent home' },
              );
              remember(c, 'Sent some unexpected money to family.');
              return { text: 'A message comes back within minutes, full of hearts. It was worth it.', tone: 'good' };
            },
          },
          {
            id: 'save',
            label: 'Put it all aside',
            fallback: true,
            choose: () => ({ text: 'You leave it where it is. The next rent feels a little less scary.' }),
          },
        ],
      },
    },
  },
  {
    id: 'drama.found-money',
    title: 'A forgotten note',
    picture: 'a crumpled banknote poking out of a coat pocket',
    steps: {
      start: {
        text: (c) => c.game.text('drama.found-money', { ...c.vars, amount: money(20, { compact: true }) }),
        tone: 'good',
        choices: [
          {
            id: 'takeaway',
            label: 'Spend it on a proper takeaway',
            minutes: 30,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.food': 35, 'need.fun': 6 });
              return { text: 'Too much food, eaten straight from the cartons. Worth every penny of someone else’s money.', tone: 'good' };
            },
          },
          {
            id: 'keep',
            label: 'Put it in your wallet',
            fallback: true,
            choose: (c) => {
              pay(c.game, me(c), 20, { with: 'Found money', category: 'windfall' });
              return { text: 'Twenty more than you thought you had. It goes in the wallet.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.old-friend',
    title: 'A call from home',
    picture: 'a phone on a sofa arm mid-call, a mug of tea beside it',
    steps: {
      start: {
        text: 'Your phone rings. An old friend from back home, out of the blue.',
        choices: [
          {
            id: 'answer',
            label: 'Answer and catch up',
            minutes: 60,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.social': 25, 'need.fun': 10 });
              phoneCall(c.game, { key: 'old-friend', name: 'An old friend' }, 'in', 'An hour of catching up.');
              remember(c, 'An old friend from back home called out of the blue. We talked for an hour.', 5);
              return { text: c.game.text('drama.old-friend'), tone: 'good' };
            },
          },
          {
            id: 'later',
            label: 'Let it ring; text them later',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.social': 3 });
              phoneCall(c.game, { key: 'old-friend', name: 'An old friend' }, 'in', 'Missed call.');
              remember(c, 'Missed a call from an old friend. Sent a text instead.', 3);
              return { text: 'You send a text instead: "Can’t talk now, soon!" A thumbs-up comes back. Maybe next time.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.festival',
    title: 'Music in the streets',
    picture: 'a street festival with bunting, food stalls and a brass band stand',
    steps: {
      start: {
        text: 'Music drifts over from a street festival a few streets away: a brass band, laughter, the smell of frying.',
        choices: [
          {
            id: 'go',
            label: () => `Go and join in (${money(10, { compact: true })})`,
            minutes: 90,
            available: canPay(10),
            choose: (c) => {
              addStatsPaying(
                c.game,
                me(c),
                { [MONEY]: -10, 'need.fun': 15, 'need.social': 10 },
                { with: c.game.place(c.game.player.location).name, category: 'going out' },
              );
              remember(c, 'Went to the street festival and stayed longer than I meant to.', 5);
              return { text: c.game.text('drama.festival'), tone: 'good' };
            },
          },
          {
            id: 'stay',
            label: 'Listen from the window',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': 3, 'need.energy': 5 });
              return { text: 'You open the window and listen for a while. The band is better from a distance.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.illness',
    title: 'Coming down with something',
    picture: 'a bedside table with tissues, a glass of water and a thermometer',
    steps: {
      start: {
        text: (c) => c.game.text('drama.illness'),
        tone: 'bad',
        choices: [
          {
            id: 'rest',
            label: 'Stay in bed with tea',
            minutes: 180,
            choose: (c) => {
              // Rest shortens it.
              c.game.addCondition(me(c), 'under-the-weather', 24);
              c.game.addStats(me(c), { 'need.energy': 20 });
              remember(c, 'Came down with something; rested and it passed quickly.', 4);
              return { text: 'Three hours under the duvet with tea and nothing to do. You feel a little more human.' };
            },
          },
          {
            id: 'push',
            label: 'Push through it',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': -5 });
              remember(c, 'Came down with something and felt rotten for two days.', 5);
              return { text: 'You take two paracetamol and get on with things. Your head disagrees.', tone: 'warn' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.burst-pipe',
    illustration: 'leak',
    title: 'A burst pipe',
    picture: 'water spreading across a bathroom floor from a burst pipe',
    steps: {
      start: {
        text: (c) => c.game.text(atHome(c) ? 'drama.burst-pipe' : 'drama.burst-pipe.away'),
        tone: 'bad',
        choices: [
          {
            id: 'emergency',
            label: () => `Call an emergency plumber (${money(80, { compact: true })})`,
            minutes: 90,
            available: canPay(80),
            choose: (c) => {
              pay(c.game, me(c), -80, { with: 'Emergency plumber', category: 'housing', note: 'Burst pipe' });
              repairHome(c.game, ['shower']);
              remember(c, 'A pipe burst at home; paid an emergency plumber to fix it the same day.', 5);
              return { text: 'A plumber in a hurry, a lot of tutting, a bill you try not to look at. The water runs clean again.' };
            },
          },
          {
            id: 'wait',
            label: 'Mop up and wait for the morning',
            minutes: 30,
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.hygiene': -5, 'need.fun': -5 });
              remember(c, 'A pipe burst at home; no shower until the plumber came.', 5);
              return { text: 'Every towel you own is on the floor. The plumber comes in the morning.', tone: 'warn' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.layoff',
    title: 'Let go',
    picture: 'an empty staff locker and a cardboard box of belongings',
    steps: {
      start: {
        text: 'Outside, the news is still sinking in. Now what?',
        tone: 'bad',
        choices: [
          {
            id: 'reference',
            label: 'Go back in and ask for a reference',
            minutes: 20,
            choose: (c) => {
              c.game.addStats(me(c), { 'skill.charisma': 2 });
              c.game.setFlag(me(c), 'reference', c.game.world.time);
              remember(c, 'Lost my job, but asked for a reference and got one.', 5);
              return { text: 'It takes nerve, but you ask. "Of course," they say, and seem to mean it.' };
            },
          },
          {
            id: 'pint',
            label: () => `Drown your sorrows (${money(10, { compact: true })})`,
            minutes: 90,
            available: canPay(10),
            choose: (c) => {
              addStatsPaying(
                c.game,
                me(c),
                { [MONEY]: -10, 'need.fun': 10, 'need.energy': -10 },
                { with: c.game.place(c.game.player.location).name, category: 'going out' },
              );
              remember(c, 'Lost my job and spent the evening drinking about it.', 5);
              return { text: 'A couple of drinks later it feels less like the end of the world. For now.' };
            },
          },
          {
            id: 'walk',
            label: 'Walk it off',
            minutes: 45,
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': 5, 'skill.fitness': 0.5 });
              remember(c, 'Lost my job. Walked for a long time afterwards.', 5);
              return { text: 'You walk until your legs ache and your head is clearer. Tomorrow, the job hunt.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.power-cut',
    title: 'Lights out',
    picture: 'a dark kitchen lit by a single candle',
    steps: {
      start: {
        text: (c) => c.game.text(atHome(c) ? 'drama.power-cut' : 'drama.power-cut.away'),
        tone: 'bad',
        choices: [
          {
            id: 'candles',
            label: 'Light candles and read',
            minutes: 120,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': 8, 'need.energy': 10 });
              remember(c, 'A power cut: a quiet evening by candlelight.', 4);
              return { text: 'Candlelight, a book, no screens. It is oddly lovely.', tone: 'good' };
            },
          },
          {
            id: 'out',
            label: () => `Go out until it’s back (${money(8, { compact: true })})`,
            minutes: 120,
            available: canPay(8),
            choose: (c) => {
              addStatsPaying(
                c.game,
                me(c),
                { [MONEY]: -8, 'need.fun': 10, 'need.social': 8 },
                { with: c.game.place(c.game.player.location).name, category: 'going out' },
              );
              remember(c, 'A power cut; spent the evening out instead.', 4);
              return { text: 'Half the street has the same idea. Somewhere with lights, a drink, people grumbling happily.' };
            },
          },
          {
            id: 'sit',
            label: 'Sit in the dark and wait',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': -5 });
              remember(c, 'A power cut left the street dark for an evening.', 4);
              return { text: 'You sit in the dark, refreshing a phone with ten per cent battery.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.bad-night',
    title: 'A bad night',
    picture: 'a rumpled bed and an alarm clock in grey dawn light',
    steps: {
      start: {
        text: (c) => c.game.text('drama.bad-night'),
        tone: 'bad',
        choices: [
          {
            id: 'lie-in',
            label: 'Sleep in for an hour',
            minutes: 60,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.energy': 15 });
              return { text: 'An hour more under the covers. It helps more than you expected.' };
            },
          },
          {
            id: 'coffee',
            label: 'Strong coffee and on with the day',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.energy': 6, 'need.fun': -3 });
              return { text: 'Coffee, black, twice. You are awake. Technically.' };
            },
          },
        ],
      },
    },
  },
  {
    id: 'drama.lost-wallet',
    title: 'The lost wallet',
    picture: 'an empty jacket pocket and a bank card on a counter',
    steps: {
      start: {
        text: (c) => c.game.text('drama.lost-wallet', { amount: money(40, { compact: true }) }),
        tone: 'bad',
        choices: [
          {
            id: 'report',
            label: 'Report it and retrace your steps',
            minutes: 60,
            choose: (c) => {
              // Sometimes someone honest found it.
              if (c.game.rng.chance(0.4)) {
                pay(c.game, me(c), 40, { with: 'Lost property', category: 'windfall', note: 'Wallet handed in' });
                remember(c, 'Lost my wallet; someone handed it in, money and all.', 5);
                return { text: 'At the third place you ask, someone has handed it in. Money and all. You could hug them.', tone: 'good' };
              }
              remember(c, `Lost my wallet, and ${money(40, { compact: true })} with it. Reported it; nothing yet.`, 5);
              return { text: 'An hour of asking around. Nothing. At least the cards are cancelled.' };
            },
          },
          {
            id: 'let-go',
            label: 'Cancel the cards and let it go',
            fallback: true,
            choose: (c) => {
              c.game.addStats(me(c), { 'need.fun': -5 });
              remember(c, `Lost my wallet, and ${money(40, { compact: true })} with it.`, 5);
              return { text: `Ten minutes on hold, three passwords, done. The ${money(40, { compact: true })} is gone.` };
            },
          },
        ],
      },
    },
  },
];

/** The morning after `now`, at 09:00. */
export const nextMorning = (now: number) => (Math.floor(now / MINUTES_PER_DAY) + 1) * MINUTES_PER_DAY + hm(9);

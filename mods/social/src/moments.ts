// Witnessed moments (T-901): residents' time together is narrated when the player is in the room. Each hour the
// player spends somewhere with residents gets one moment: an argument beats a good talk beats a small beat of what
// someone is doing. Friendships made and broken in front of the player are narrated too. Lines use their own dice,
// so watching never changes anyone's luck.

import { computeMood, doing, isResident } from '@lifesim/mod-core-life';
import type { Game, Id, ModApi } from '@lifesim/engine';
import { diceFor, firstKey, line, pairVars } from './lines';

/** The `tag` on a narrated moment (NarrateData.tag). */
export const MOMENT = 'moment';

/** The player can't see the room while asleep or on the way somewhere. */
const NOT_WATCHING = new Set(['core-life.sleep', 'core-life.travel']);

/** Where the player is watching from, if anywhere: not a hidden place, not asleep, not travelling. */
export function watchingFrom(game: Game, who = game.world.playerId): Id | null {
  const p = game.char(who);
  if (p.activity && NOT_WATCHING.has(p.activity.action)) return null;
  const place = game.world.places[p.location];
  return place && !place.hidden ? place.id : null;
}

export interface Witnessed {
  a: Id;
  b: Id;
  how: 'seen' | 'good' | 'bad';
}

/** The place tag that picks a moment's flavour ('cafe', 'bar'...), or 'any'. */
export function placeFlavour(game: Game, place: Id): string {
  const p = game.world.places[place];
  if (!p) return 'any';
  if (p.owner || p.tags.includes('home') || p.tags.includes('dorm')) return 'home';
  for (const t of ['cafe', 'bar', 'park', 'library', 'gym', 'office', 'warehouse']) if (p.tags.includes(t)) return t;
  if (p.tags.some((t) => t.startsWith('shop:'))) return 'shop';
  return 'any';
}

function say(game: Game, key: string, vars: Record<string, string>, who: Id[], kind: 'scene' | 'warn' = 'scene'): void {
  // About the first of them, here: their own lines, their mood, the hour and the place join the pool (T-1004).
  game.narrate(line(game, key, vars, who.join('|'), { who: who[0], at: game.player.location }), kind, game.player.location, { tag: MOMENT, who });
}

/** A small beat of what one resident is doing here. */
function beat(game: Game, who: Id, place: Id): void {
  const d = diceFor(game, `beat|${who}`);
  const v = game.vars(who);
  const vars = { ...v, Name: v.Name!, name: v.name! };
  const work = doing(game, game.char(who)) === 'working' ? 'work' : 'idle';
  const flavour = placeFlavour(game, place);
  const low = computeMood(game, who) < 40 && d.chance(0.5);
  const key = low ? 'moment.beat.low' : (firstKey(game, [`moment.beat.${flavour}.${work}`, `moment.beat.any.${work}`]) ?? 'moment.beat.any.idle');
  say(game, key, vars, [who]);
}

/**
 * The hour's moment at the player's place, from the residents' rows for that place (social.together). Called once
 * an hour by the drift system; does nothing if the player isn't watching or nobody is there.
 */
export function witness(game: Game, here: Witnessed[]): void {
  const place = watchingFrom(game);
  if (!place) return;
  const present = game.presentAt(place, game.world.playerId).filter((c) => isResident(c) && !c.activity);
  if (!present.length) return;
  const d = diceFor(game, 'witness');
  const bad = here.filter((r) => r.how === 'bad');
  const good = here.filter((r) => r.how === 'good');
  if (bad.length || good.length) {
    const r = bad.length ? d.pick(bad) : d.pick(good);
    const [a, b] = d.chance(0.5) ? [r.a, r.b] : [r.b, r.a];
    const rel = game.rel(a, b).flags;
    const working = [a, b].some((x) => doing(game, game.char(x)) === 'working');
    const key =
      r.how === 'bad'
        ? 'moment.talk.bad'
        : rel.partner
          ? 'moment.talk.couple'
          : rel.friends
            ? 'moment.talk.friends'
            : working
              ? 'moment.talk.work'
              : 'moment.talk.good';
    say(game, key, pairVars(game, a, b), [a, b], r.how === 'bad' ? 'warn' : 'scene');
    return;
  }
  const seen = here.filter((r) => r.how === 'seen');
  if (seen.length && d.chance(0.3)) {
    const r = d.pick(seen);
    say(game, 'moment.seen', pairVars(game, r.a, r.b), [r.a, r.b]);
    return;
  }
  beat(game, d.pick(present).id, place);
}

/** A bond made or broken in front of the player. */
export function witnessBond(game: Game, a: Id, b: Id, kind: string): void {
  for (const me of game.players()) {
    const place = watchingFrom(game, me);
    if (!place || game.char(a).location !== place || game.char(b).location !== place) continue;
    const key = `moment.bond.${kind}`;
    if (!firstKey(game, [key])) return;
    game.as(me, () => say(game, key, pairVars(game, a, b), [a, b], kind === 'fell-out' || kind === 'breakup' ? 'warn' : 'scene'));
  }
}

export function registerMoments(api: ModApi): void {
  api.text('moment.talk.good', [
    '{A} and {b} get talking. Whatever it is, {b} laughs.',
    '{A} says something to {b}; {b.they} {b.is} still smiling about it a minute later.',
    '{A} and {b} trade news in low voices, nodding along.',
    '{A} shows {b} something on {a.their} phone. They both lean in.',
    '{A} and {b} talk about nothing much, the easy way people do.',
    '{B} asks {a} a question and gets a long, animated answer.',
  ]);
  api.text('moment.talk.friends', [
    '{A} and {b} fall into talk like old friends, finishing each other’s sentences.',
    '{A} nudges {b} with an elbow; {b.they} nudge{b.s} back, grinning.',
    '{A} and {b} laugh at a joke only they understand.',
    '{B} saves {a} a seat without being asked.',
    '{A} and {b} catch up, talking over each other in the best way.',
  ]);
  api.text('moment.talk.couple', [
    '{A} and {b} sit close, talking quietly, in their own little world.',
    '{A} brushes something off {b}’s sleeve and keeps talking as if {a.they} hadn’t.',
    '{B} steals a bite of whatever {a} has. {A} pretends to mind.',
    '{A} and {b} share a look that says more than the conversation does.',
    '{A} says something to {b}, and {b.they} lean{b.s} on {a.them}, laughing.',
  ]);
  api.text('moment.talk.work', [
    '{A} chats with {b} between jobs, one eye on the work.',
    '{A} and {b} swap a few words while things are quiet.',
    '{B} catches {a} for a quick word; {a.they} answer{a.s} without stopping what {a.they} {a.is} doing.',
    '{A} and {b} talk shop for a minute, then get back to it.',
    '{A} tells {b} a story in pieces, between interruptions.',
  ]);
  api.text('moment.talk.bad', [
    '{A} and {b} are arguing in low, tight voices. {B} shakes {b.their} head.',
    '{A} says something sharp to {b}. The air goes cold for a moment.',
    '{B} turns away from {a} mid-sentence. Something has gone wrong between them.',
    '{A} and {b} have a quiet, bitter back-and-forth that everyone pretends not to hear.',
    '{A} rolls {a.their} eyes at {b}. {B} notices, and doesn’t let it go.',
    'Voices rise between {a} and {b}, then drop again. Neither looks happy.',
  ]);
  api.text('moment.seen', [
    '{A} and {b} nod at each other the way regulars do, without a word.',
    '{A} holds the door for {b}; they exchange a polite smile.',
    '{A} and {b} end up at the same spot and make room for each other.',
    '{B} glances at {a}, as if {b.they} {b.has} seen {a.them} here before.',
    '{A} and {b} both look up at the same noise, then go back to what they were doing.',
  ]);

  api.text('moment.bond.met', [
    '{A} and {b} finally introduce themselves. It turns out they have plenty to say.',
    '{A} offers {b} a hand: “We keep seeing each other. I’m {a}.”',
    '{A} and {b} get talking for the first time and don’t stop for a while.',
    'After weeks of nods, {a} and {b} swap names.',
    '{B} laughs at something {a} says, and just like that they’re acquaintances.',
  ]);
  api.text('moment.bond.friends', [
    'Watching {a} and {b} now, it’s plain they’ve become proper friends.',
    '{A} hugs {b} goodbye, a real one. Friends, then.',
    '{A} and {b} make plans for the weekend like it’s the obvious thing to do.',
    '{B} calls {a} “mate” without thinking. {A} beams.',
    '{A} and {b} have clearly become good friends.',
  ]);
  api.text('moment.bond.fell-out', [
    '{A} and {b} have it out, here and now. When it’s over, they’re not speaking.',
    '{B} walks away from {a} mid-argument. That looked final.',
    '{A} says something to {b} that can’t be unsaid. You watch a friendship crack.',
    '{A} and {b} end a row with a slammed silence.',
    '“Forget it,” {b} snaps at {a}, and means it.',
  ]);
  api.text('moment.bond.couple', [
    '{A} and {b} are holding hands. That’s new.',
    '{A} kisses {b} on the cheek, a little shyly. Everyone notices.',
    '{A} and {b} can’t stop smiling at each other. Something has started.',
    '{B} tucks {b.their} arm through {a}’s as they talk. A couple, it seems.',
    '{A} and {b} announce, to nobody in particular, that they’re seeing each other.',
  ]);
  api.text('moment.bond.breakup', [
    '{A} and {b} talk in a corner, too quietly to hear. Then {b} leaves, alone, eyes down.',
    'It ends in front of you: {a} and {b}, a few quiet words, and it’s over.',
    '{A} gives {b} back a key. Neither of them says anything.',
    '{B} says “I can’t do this any more” to {a}, and walks out.',
    '{A} and {b} break up, here, with everyone carefully looking elsewhere.',
  ]);

  // Beats: one person, what they're doing here. By place and by whether they're on the clock.
  const beats: Record<string, string[]> = {
    'cafe.work': [
      '{Name} steams milk with a hiss and calls out an order.',
      '{Name} wipes the counter in slow circles, humming.',
      '{Name} chalks a new special on the board, then rubs half of it out.',
      '{Name} juggles three cups and a plate without looking.',
      '{Name} restocks the pastries and steals a crumb.',
      '{Name} counts the change in the till twice, frowning.',
      '{Name} leans on the counter for a second, then straightens up as the door opens.',
      '{Name} carries a tray of clean cups through from the back.',
      '{Name} writes an order on a napkin because the pad has run out.',
      '{Name} tops up the sugar bowls, one table at a time.',
    ],
    'cafe.idle': [
      '{Name} cradles a cup in both hands by the window.',
      '{Name} reads the same page twice over a cooling coffee.',
      '{Name} stirs {their} coffee long after the sugar has gone.',
      '{Name} people-watches through the steamed-up glass.',
      '{Name} taps at a laptop, sighs, and orders another.',
      "{Name} reads the café's noticeboard, one card at a time.",
      '{Name} sits by the window, watching people go by.',
      "{Name} tears a sachet of sugar and doesn't use it.",
      '{Name} laughs at something on {their} phone and looks around to see if anyone noticed.',
    ],
    'bar.work': [
      '{Name} polishes a glass and holds it up to the light.',
      '{Name} pulls a pint with great care and slides it down the bar.',
      '{Name} rings the bell for no reason anyone can see. A cheer goes up anyway.',
      '{Name} leans on the bar to hear an order over the noise.',
      '{Name} changes a barrel, muttering, and comes back up red-faced.',
      '{Name} pulls a pint and lets it settle.',
      '{Name} collects empties, three glasses in each hand.',
      '{Name} changes a barrel in the cellar and comes back up red in the face.',
      '{Name} wipes the bar and puts the beer mats straight.',
    ],
    'bar.idle': [
      '{Name} laughs too loud at the dartboard.',
      '{Name} nurses a drink and watches the door.',
      '{Name} argues good-naturedly with the quiz machine.',
      '{Name} taps along to the music on the edge of the table.',
      '{Name} raises a glass to nobody in particular.',
      '{Name} studies the darts scores chalked on the board.',
      '{Name} nurses a drink and watches the door.',
      '{Name} tells a story with big gestures to nobody in particular.',
      '{Name} reads the specials board twice and orders what {they} always order{s}.',
    ],
    'park.idle': [
      '{Name} throws crumbs to a pigeon that wants more.',
      '{Name} stretches on a bench, face turned to whatever sky there is.',
      '{Name} walks a slow loop of the path, deep in thought.',
      '{Name} stops to watch a dog chase its own tail.',
      '{Name} sits on the grass and picks at it absent-mindedly.',
      '{Name} sits on a bench, face turned up to the sky.',
      "{Name} throws a stick for a dog that isn't {theirs}.",
      '{Name} walks a slow loop, hands in pockets.',
      '{Name} stops to read a plaque on a bench.',
    ],
    'library.idle': [
      '{Name} turns a page very quietly.',
      '{Name} makes notes in tiny handwriting.',
      '{Name} pulls a book off a high shelf and gets lost in it standing up.',
      '{Name} stifles a yawn behind a textbook.',
      '{Name} hunts through the stacks, running a finger along the spines.',
      '{Name} carries a tall pile of books to a table by the window.',
      '{Name} falls asleep over a book for a moment, then jerks awake.',
      '{Name} copies something out of a book by hand.',
      '{Name} whispers an apology to someone for a squeaky chair.',
    ],
    'library.work': [
      '{Name} stamps a pile of returns with grim efficiency.',
      '{Name} pushes a squeaky trolley between the shelves.',
      '{Name} shushes someone, then looks sorry about it.',
      '{Name} straightens a row of books that was already straight.',
      '{Name} answers a whispered question with a whispered answer.',
      '{Name} pushes a trolley of returns between the shelves.',
      '{Name} stamps due dates with quiet efficiency.',
      "{Name} straightens a row of books that didn't need it.",
      '{Name} helps someone find a book they swear is on the wrong shelf.',
    ],
    'gym.idle': [
      '{Name} grunts through one more rep.',
      '{Name} wipes down a machine and checks {their} phone.',
      '{Name} stretches, wincing, then stretches again.',
      '{Name} sets a punishing pace on the rowing machine.',
      '{Name} refills a water bottle and stares at the mirror.',
      '{Name} stretches on a mat, eyes closed.',
      '{Name} adds another plate to the bar, thinks about it, takes it off again.',
      '{Name} towels off and refills a water bottle.',
      '{Name} checks {their} form in the mirror.',
    ],
    'office.work': [
      '{Name} types fast, stops, deletes it all.',
      '{Name} takes a call and paces while talking.',
      '{Name} frowns at a spreadsheet as if it insulted {them}.',
      '{Name} refills a mug at the machine and sighs at the queue of emails.',
      '{Name} stands to stretch and sits straight back down.',
      '{Name} sighs at an email and types a careful reply.',
      '{Name} carries a coffee back to {their} desk without spilling it, just.',
      '{Name} stares at a spreadsheet as if it owes {them} money.',
      '{Name} takes a call, voice low.',
    ],
    'warehouse.work': [
      '{Name} waves a forklift through with a practised hand.',
      '{Name} checks a clipboard and shouts a number across the floor.',
      '{Name} heaves a box onto a stack and dusts off {their} hands.',
      '{Name} squints at a label, then at the shelf, then back.',
      '{Name} jokes with the driver while a lorry backs in.',
      '{Name} signs for a delivery and checks the boxes.',
      '{Name} drives a pallet truck down the aisle, beeping.',
      '{Name} stops for a quick drink of water and gets straight back to it.',
      '{Name} shouts a number across the floor.',
    ],
    'shop.work': [
      '{Name} faces up the shelves, one tin at a time.',
      '{Name} scans a basket of shopping without looking at the screen.',
      '{Name} chats with a customer about the weather, again.',
      '{Name} restocks the bread and rearranges the reduced stickers.',
      '{Name} counts change into an outstretched hand.',
      '{Name} faces up the shelves, label by label.',
      '{Name} chats with a customer about the price of eggs.',
      '{Name} counts out change into an outstretched hand.',
      '{Name} sticks price labels on a box of tins.',
    ],
    'shop.idle': [
      '{Name} weighs two near-identical things against each other.',
      '{Name} reads the back of a packet very closely.',
      '{Name} walks past the biscuits, comes back, takes the biscuits.',
      '{Name} queues with an armful of things and no basket.',
      '{Name} checks a list, then {their} pockets, then the list again.',
      '{Name} compares two jars and puts both back.',
      '{Name} reads the back of a packet, frowning.',
      '{Name} picks up a basket and immediately fills it.',
      '{Name} waits patiently in the queue.',
    ],
    'home.idle': [
      '{Name} puts the kettle on and leans against the counter.',
      '{Name} hums in the next room, off-key.',
      '{Name} flops on the sofa with a sigh.',
      '{Name} rummages in the fridge and closes it empty-handed.',
      '{Name} tidies one corner and gives up on the rest.',
      '{Name} waters a plant on the windowsill.',
      '{Name} reads on the sofa, feet tucked up.',
      '{Name} hums something tuneless in the kitchen.',
      '{Name} folds laundry in front of the telly.',
    ],
    'any.work': [
      '{Name} gets on with the job, quick and tidy.',
      '{Name} pauses work to stretch {their} back.',
      '{Name} checks the time and sighs.',
      '{Name} works through a list, ticking things off.',
      '{Name} whistles through a dull task.',
      '{Name} works steadily, head down.',
      '{Name} takes a quick break, then gets back to it.',
      '{Name} checks the time and keeps going.',
      '{Name} sorts something out with practised hands.',
    ],
    'any.idle': [
      '{Name} checks {their} phone and smiles at something.',
      '{Name} looks around as if waiting for someone.',
      '{Name} hums to {themself}.',
      '{Name} rubs {their} eyes and yawns.',
      '{Name} watches the world go by for a while.',
      '{Name} looks around as if waiting for someone.',
      '{Name} checks {their} phone and puts it away.',
      '{Name} stretches and yawns.',
      '{Name} stands for a minute, thinking.',
    ],
    low: [
      '{Name} stares at nothing, miles away.',
      '{Name} sighs and rubs {their} face with both hands.',
      '{Name} looks like {they} could do with a kind word.',
      '{Name} starts to say something to nobody, then doesn’t.',
      '{Name} sits very still, shoulders hunched.',
      '{Name} stares at nothing for a long moment.',
      '{Name} rubs {their} eyes, tired.',
      '{Name} sighs quietly to {themself}.',
      "{Name} doesn't seem to be in a talking mood.",
    ],
    'cafe.work.morning': [
      '{Name} works through the morning queue, one order after another.',
      '{Name} turns the sign to Open and switches on the grinder.',
    ],
    'cafe.work.afternoon': ['{Name} enjoys the afternoon lull, leaning on the counter.', '{Name} cleans the coffee machine during a quiet moment.'],
  };
  for (const [k, lines] of Object.entries(beats)) api.text(`moment.beat.${k}`, lines);
}

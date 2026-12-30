import { SLOTS, fmtClock, money, type Game, type ModApi, type World, type PanelBlock } from '@lifesim/engine';
import { cardProgress, rewardPlay } from './play-rewards';
import { atHome, deckItem, needsEquipment } from './game-equipment';
import { MONEY, mpTabletopPolicyOf, pay } from '@lifesim/mod-core-life';
import { playsBoldly } from './table-talk';
import { pokerAnswer, pokerVoice, pokerRecall, type PokerExchange } from './poker-conversation';
import {
  bet,
  maxWager,
  minWager,
  roundPot,
  bestHand,
  dealPoker,
  draw,
  handName,
  legalBets,
  pokerDeck,
  pokerNames,
  residentBet,
  residentDiscards,
  stack,
  stageNames,
  toCall,
  potOf,
  winningSeats,
  MAX_POKER_SEATS,
  STARTING_CHIPS,
  type Bet,
  type PokerHand,
  type PokerVariant,
} from './poker';

const flag = 'activities.poker';
type Seat = { kind: 'computer' } | { kind: 'player' } | { kind: 'resident'; who: string } | { kind: 'friend'; number: number };
type Table = {
  id: string;
  revision: number;
  variant: PokerVariant;
  seats: Seat[];
  hand?: PokerHand;
  lastPracticedRound?: PokerHand['stage'];
  // Missing on older hands whose time was already paid at the deal.
  lastTimedRound?: PokerHand['stage'] | null;
  paused?: boolean;
  cash?: boolean;
  net?: Record<string, number>;
  remark?: { resident: string; line: string };
  highlight?: string;
  highlightPriority?: number;
  lastHand?: string;

  selected: number[];
  history: string[];
  sequence: number;
  nextDealer: number;
  nextFriend: number;
  conversation: PokerExchange[];
  chatCount: number;
};
type Original = { id: string; revision: number; resident: string; hand: PokerHand; selected: number[]; history: string[] };
function tableOf(w: World): Table | undefined {
  const t = w.flags?.[flag] as Table | Original | undefined;
  if (!t) return;
  if ('seats' in t) return t;
  // Existing two-seat saves keep the exact deck, wagers, turn and selection.
  return {
    ...t,
    variant: t.hand.variant,
    seats: [{ kind: 'player' }, { kind: 'resident', who: t.resident }],
    sequence: t.revision,
    nextDealer: 1 - t.hand.dealer,
    nextFriend: 1,
    conversation: [],
    chatCount: 0,
  };
}
export const pokerResume = (w: World) => {
  const t = tableOf(w);
  return t ? 'Resume ' + pokerNames[t.variant] : null;
};
export function startPoker(g: Game, resident: string | null, variant: PokerVariant) {
  if (tableOf(g.world)) return;
  g.setFlag(undefined, flag, {
    id: 'poker-' + g.log.length,
    revision: 0,
    variant,
    seats: [{ kind: 'player' }, resident ? { kind: 'resident', who: resident } : { kind: 'computer' }],
    sequence: 0,
    nextDealer: 0,
    nextFriend: 1,
    selected: [],
    history: [],
    conversation: [],
    chatCount: 0,
  });
}
function seatName(g: Game, s: Seat, sharedDevice = false) {
  if (s.kind === 'resident') return g.displayName(g.player.id, s.who);
  if (s.kind === 'computer') return 'Computer';
  if (s.kind === 'friend') return 'Friend ' + s.number;
  return sharedDevice ? g.player.name : 'You';
}
const speakerId = (s: Seat) => (s.kind === 'friend' ? 'friend:' + s.number : 'player');
const automatic = (s: Seat) => s.kind === 'resident' || s.kind === 'computer';
const shared = (t: Table) => t.seats.some((s) => s.kind === 'friend');
function human(t: Table) {
  if (t.paused) return -1;
  if (!shared(t)) return 0;
  const h = t.hand;
  return h && !h.result && !automatic(t.seats[h.turn]!) ? h.turn : -1;
}
function eligible(g: Game, id: string) {
  const c = g.world.characters[id];
  return c && !c.isPlayer && c.location === g.player.location && !c.activity;
}
function holdTable(g: Game, t: Table, minutes: number) {
  for (const seat of t.seats) {
    if (seat.kind !== 'resident' || !eligible(g, seat.who)) continue;
    const old = g.char(seat.who).flags.appointment as { until: number; place: string } | undefined;
    if (!old || old.until <= g.world.time || (old.place === g.player.location && old.until < g.world.time + minutes + 1))
      g.setFlag(seat.who, 'appointment', { place: g.player.location, from: g.world.time, until: g.world.time + minutes + 1 });
  }
}
const buyIn = 5;
function walletAmounts(g: Game, t: Table, payout: boolean) {
  const amounts = new Map<string, number>();
  t.seats.forEach((s, i) => {
    const owner = s.kind === 'resident' ? s.who : g.player.id;
    const chips = payout ? stack(t.hand!, i) : -STARTING_CHIPS;
    amounts.set(owner, (amounts.get(owner) ?? 0) + chips);
  });
  return Array.from(amounts, ([owner, chips]) => ({ owner, amount: (chips * buyIn) / STARTING_CHIPS }));
}
function moveStakes(g: Game, t: Table, payout: boolean) {
  for (const { owner, amount } of walletAmounts(g, t, payout))
    pay(g, owner, amount, { with: 'Café poker', category: 'going out', note: payout ? 'Poker payout' : 'Poker buy-in' });
}
function scoreKey(s: Seat) {
  return s.kind === 'computer' ? 'computer' : s.kind === 'resident' ? 'resident:' + s.who : speakerId(s);
}
function rememberHand(g: Game, t: Table) {
  const h = t.hand!,
    winners = winningSeats(h);
  for (const [i, s] of t.seats.entries()) {
    if (s.kind !== 'resident') continue;
    const subject = !winners.length
      ? ''
      : winners.includes(i)
        ? 'I'
        : winners.includes(0)
          ? 'you'
          : winners.length > 1
            ? 'the other players'
            : seatName(g, t.seats[winners[0]!]!, true);
    const outcome = !h.result
      ? 'we left our ' + pokerNames[t.variant] + ' game during ' + stageNames[h.stage].toLowerCase()
      : subject + (winners.length > 1 ? ' split' : ' won') + ' the ' + potOf(h) + '-chip pot at ' + pokerNames[t.variant];
    const moment =
      t.highlight ||
      (!h.result
        ? 'there were ' + potOf(h) + ' chips in the pot when we stopped'
        : h.result.showdown
          ? 'we went all the way to showdown'
          : 'the hand ended with a fold');
    g.remember(s.who, [g.player.id], pokerVoice(g, s.who, 'recall', outcome), { kind: 'poker', salience: 3 });
    g.setRelFlag(s.who, g.player.id, 'activities.poker.recall', { id: t.id + '-hand-' + t.sequence, variant: t.variant, outcome, moment });
  }
}
function settle(g: Game, t: Table) {
  if (t.cash) moveStakes(g, t, true);
  t.lastHand = resultText(g, t);
  rememberHand(g, t);
  const net = (t.net ??= {});
  t.seats.forEach((s, i) => {
    const key = scoreKey(s);
    net[key] = (net[key] ?? 0) + stack(t.hand!, i) - STARTING_CHIPS;
  });
}
function options(g: Game, t: Table) {
  const choices: { key: string; label: string; data: string }[] = [];
  const add = (command: string, label: string) => choices.push({ key: command + '-' + t.id + '-' + t.revision, label, data: command });
  const h = t.hand;
  if (t.paused) add('resume', 'Resume hand');
  else if (!h) {
    if (t.seats.length < MAX_POKER_SEATS) {
      for (const c of Object.values(g.world.characters))
        if (eligible(g, c.id) && !t.seats.some((s) => s.kind === 'resident' && s.who === c.id))
          add('invite:' + c.id, g.displayName(g.player.id, c.id));
      if (atHome(g) && !t.cash && !t.seats.some((s) => s.kind === 'computer')) add('computer', 'Computer opponent');
      add('friend', 'Friend on this device');
    }
    t.seats.forEach((s, i) => {
      if (i) add('remove:' + i, 'Remove ' + seatName(g, s));
    });
    if (t.cash || mpTabletopPolicyOf(g.world).allowCashStakes) {
      add(t.cash ? 'fun' : 'cash', t.cash ? 'Play for fun' : 'Play for cash');
    }
    add('deal', t.cash ? 'Deal hand · ' + money(-walletAmounts(g, t, false)[0]!.amount) : 'Deal hand');
  } else if (h.result) {
    add('deal', t.cash ? 'Deal another hand · ' + money(-walletAmounts(g, t, false)[0]!.amount) : 'Deal another hand');
    add('seats', 'Table setup');
  } else if (automatic(t.seats[h.turn]!)) add('opponent', 'Opponent turn');
  else if (h.stage === 'draw') {
    h.hands[h.turn]!.forEach((_, i) => add('card' + i, 'Select card ' + (i + 1)));
    add('draw', t.selected.length ? 'Draw ' + t.selected.length + (t.selected.length === 1 ? ' card' : ' cards') : 'Stand pat');
    if (t.selected.length) add('clear', 'Clear selection');
  } else
    for (const action of legalBets(h)) {
      if (action === 'raise' && h.minRaise !== undefined) {
        const min = minWager(h),
          max = maxWager(h);
        for (let n = min; n < max; n++) add(n === min ? 'raise' : 'wager:' + n, (Math.max(...h.street) ? 'Raise to ' : 'Bet ') + n);
        add('allin', 'All in · ' + (STARTING_CHIPS - h.paid[h.turn]!));
        continue;
      }
      const label =
        action === 'raise'
          ? (Math.max(...h.street) ? 'Raise to ' : 'Bet ') + minWager(h)
          : action === 'call'
            ? 'Call ' + toCall(h) + (toCall(h) === STARTING_CHIPS - h.paid[h.turn]! ? ' · all in' : '')
            : action === 'check'
              ? 'Check'
              : 'Fold';
      add(action, label);
    }
  if (h && !h.result && !t.paused && !shared(t)) {
    for (const s of t.seats) {
      if (s.kind === 'resident' && !g.rel(g.player.id, s.who).flags.knowsName) {
        add('introduce:' + s.who, 'Introduce yourself to ' + seatName(g, s));
      }
    }
  }
  if (h && !h.result && !t.paused) add('pause', 'Pause hand');
  add('leave', t.cash && h && !h.result ? 'Finish hand & cash out' : 'Leave table');
  return choices;
}
const turnCommands = new Set(['opponent', 'draw', 'check', 'call', 'raise', 'fold', 'allin']);
function roundMinutes(t: Table, command: unknown) {
  return t.hand &&
    t.lastTimedRound !== undefined &&
    t.lastTimedRound !== t.hand.stage &&
    (turnCommands.has(String(command)) || String(command).startsWith('wager:'))
    ? 1
    : 0;
}
function takeTurn(g: Game, t: Table, command: string) {
  const h = t.hand!,
    seat = t.seats[h.turn]!,
    cards = h.hands[h.turn]!,
    who = seatName(g, seat, shared(t));
  const stage = h.stage;
  let allIn = false;
  let fact = '';
  let raisedTo: number | undefined;
  if (h.stage === 'draw') {
    const indices = automatic(seat) ? residentDiscards(cards) : t.selected;
    draw(h, indices);
    t.history.push(who + (indices.length ? ' drew ' + indices.length + (indices.length === 1 ? ' card.' : ' cards.') : ' stood pat.'));
  } else {
    const sized = command.startsWith('wager:') || command === 'allin';
    const a = automatic(seat)
      ? residentBet(cards, h.board, legalBets(h), seat.kind === 'resident' && playsBoldly(g.char(seat.who).traits), g.rng.next())
      : sized
        ? 'raise'
        : (command as Bet);
    const target = command === 'allin' ? maxWager(h) : command.startsWith('wager:') ? Number(command.slice(6)) : minWager(h);
    const amount = a === 'call' ? toCall(h) : target;
    allIn = (a === 'raise' && target === maxWager(h)) || (a === 'call' && amount === STARTING_CHIPS - h.paid[h.turn]!);
    t.history.push(
      who +
        ' ' +
        (a === 'fold' ? 'folded' : a === 'check' ? 'checked' : a === 'call' ? 'called ' + amount : h.bets ? 'raised to ' + amount : 'bet ' + amount) +
        (allIn ? ' (all in).' : '.'),
    );
    if (allIn) fact = 'the whole stack went in during ' + stageNames[stage].toLowerCase();
    else if (a === 'raise' && (sized || target >= 10)) {
      raisedTo = target;
      fact = 'the wager went up to ' + target + ' chips during ' + stageNames[stage].toLowerCase();
    }
    bet(h, a, a === 'raise' ? target : undefined);
  }
  const residents = t.seats.filter((s) => s.kind === 'resident');
  const priority = allIn ? 3 : fact ? 2 : 1;
  if (!fact && h.result) fact = h.result.showdown ? 'that hand went all the way to showdown' : 'the last fold settled it';
  if (!fact && h.stage !== stage)
    fact =
      h.stage === 'draw'
        ? 'this is our chance to trade cards'
        : h.stage === 'final'
          ? 'there’s one last betting round'
          : 'there are ' + h.board.length + ' community cards out now';
  if (fact && (t.highlightPriority ?? 0) < priority) {
    t.highlight = fact;
    t.highlightPriority = priority;
    for (const s of residents) g.remember(s.who, [g.player.id], pokerVoice(g, s.who, 'fact', fact), { kind: 'poker.play', salience: 2 });
  }
  if (fact && residents.length) {
    const resident = residents[(t.sequence + h.dealer) % residents.length]!;
    const banter = allIn
      ? 'all in—bold move'
      : raisedTo
        ? 'raising to ' + raisedTo + ' keeps things interesting'
        : h.result?.showdown
          ? 'cards up, let’s see who took it'
          : h.result
            ? 'taking the pot without a fight'
            : h.stage === 'draw'
              ? 'time to trade cards, or stand pat if you like them'
              : h.stage === 'final'
                ? 'last round of bets'
                : h.board.length === 3
                  ? 'three on the flop—let’s see what lands'
                  : h.board.length === 4
                    ? 'turn card’s out—getting interesting'
                    : h.board.length === 5
                      ? 'river card—last chance to make a move'
                      : fact;
    t.remark = {
      resident: resident.who,
      line: pokerVoice(g, resident.who, allIn ? 'allin' : raisedTo ? 'bet' : h.result?.showdown ? 'showdown' : 'fact', banter, raisedTo),
    };
  }
  t.selected = [];
  t.sequence++;
}
// On a cash exit local seats never commit additional chips. Finish and settle once
// so disconnecting or leaving a losing hand cannot unwind an accepted wager.
function finishCashHand(g: Game, t: Table) {
  const h = t.hand!;
  t.selected = [];
  while (!h.result) {
    const command = automatic(t.seats[h.turn]!) ? 'opponent' : h.stage === 'draw' ? 'draw' : toCall(h) ? 'fold' : 'check';
    if (roundMinutes(t, command)) {
      holdTable(g, t, 1);
      g.advance(1);
    }
    if (t.lastTimedRound !== undefined) t.lastTimedRound = h.stage;
    takeTurn(g, t, command);
  }
  settle(g, t);
}
function potRounds(h: PokerHand) {
  const rows = (h.rounds ?? []).map((r) => ({ label: stageNames[r.stage], amount: r.total }));
  const current = h.result && h.rounds ? 0 : roundPot(h);
  const earlier = potOf(h) - current - rows.reduce((n, r) => n + r.amount, 0);
  if (earlier > 0) rows.unshift({ label: 'Earlier rounds', amount: earlier });
  if (!h.result || current) rows.push({ label: stageNames[h.stage], amount: current });
  return rows;
}
const RANK_LABELS: Record<string, string> = {
  A: 'Ace',
  K: 'King',
  Q: 'Queen',
  J: 'Jack',
  T: '10',
};
const RANK_PLURAL: Record<string, string> = {
  A: 'Aces',
  K: 'Kings',
  Q: 'Queens',
  J: 'Jacks',
  T: 'Tens',
  '9': 'Nines',
  '8': 'Eights',
  '7': 'Sevens',
  '6': 'Sixes',
  '5': 'Fives',
  '4': 'Fours',
  '3': 'Threes',
  '2': 'Twos',
};
const RANK_ORDER = '23456789TJQKA';

function describeLiveHand(cards: string[], board: string[]): string {
  const all = [...board, ...cards];
  if (all.length >= 5) {
    const score = bestHand(all);
    const cat = handName(score);
    const top = Math.floor((score % 15 ** 5) / 15 ** 4);
    const r = RANK_ORDER[top - 2] ?? '';
    if (cat === 'One pair' && r) return `Pair of ${RANK_PLURAL[r] ?? r + 's'}`;
    if (cat === 'Three of a kind' && r) return `Three ${RANK_PLURAL[r] ?? r + 's'}`;
    if (cat === 'Four of a kind' && r) return `Four ${RANK_PLURAL[r] ?? r + 's'}`;
    if (cat === 'High card' && r) return `High card ${RANK_LABELS[r] ?? r}`;
    return cat;
  }
  if (cards.length === 2) {
    const [a, b] = cards.map((c) => c[0]!).sort((x, y) => RANK_ORDER.indexOf(y) - RANK_ORDER.indexOf(x));
    if (a === b) return `Pocket ${RANK_PLURAL[a!] ?? a + 's'}`;
    const suited = cards[0]![1] === cards[1]![1];
    return `${RANK_LABELS[a!] ?? a}–${RANK_LABELS[b!] ?? b}${suited ? ' suited' : ''}`;
  }
  return '';
}

function pokerSuggestions(t: Table, h: PokerHand): { label: string; message: string }[] {
  const list: { label: string; message: string }[] = [];
  if (h.result) {
    list.push({ label: 'Good hand', message: 'Nice hand, well played.' });
  } else if (t.highlight) {
    list.push({ label: 'Talk about this hand', message: 'What stood out this hand?' });
  } else {
    list.push({ label: 'Are you bluffing?', message: 'Are you bluffing over there?' });
  }
  list.push({ label: 'How’s your day?', message: 'How has your day been going?' });
  list.push({ label: 'Check the pot', message: 'How many chips are in the pot?' });
  return list;
}

function resultText(g: Game, t: Table) {
  const h = t.hand!,
    winners = winningSeats(h);
  const names = winners.map((i) => seatName(g, t.seats[i]!, shared(t))).join(' and ');
  const rank = h.result?.showdown ? handName(bestHand([...h.board, ...h.hands[winners[0]!]!])).toLowerCase() : '';
  return winners.length > 1
    ? 'Split pot · ' + names + ' · ' + rank + '.'
    : names + (names === 'You' ? ' win' : ' wins') + ' the ' + potOf(h) + '-chip pot' + (rank ? ' with ' + rank + '.' : ' by a fold.');
}
function update(g: Game, t: Table) {
  g.setFlag(undefined, flag, t);
}
export function registerPoker(api: ModApi) {
  for (const variant of ['draw', 'holdem'] as const)
    api.action({
      id: 'activities.home-' + variant,
      menuGroup: 'Cards',
      label: pokerNames[variant],
      category: 'Games',
      minutes: 0,
      timeNote: '1 min per round',
      visible: (c) => !!c.actor.isPlayer && atHome(c.game),
      available: (c) => needsEquipment(c.game, deckItem),
      perform: (c) => startPoker(c.game, null, variant),
    });
  api.action({
    id: 'activities.poker',
    category: 'Games',
    label: (c) => c.variant!.label!,
    listed: false,
    visible: (c) => !!c.actor.isPlayer && !!tableOf(c.world),
    variants: (c) => options(c.game, tableOf(c.world)!),
    minutes: (c) => roundMinutes(tableOf(c.world)!, c.variant?.data),
    available(c) {
      if (c.variant?.data === 'cash') {
        if (tableOf(c.world)!.seats.some((s) => s.kind === 'computer')) return 'Remove the computer seat to play for cash.';
        return c.game.content.events.has('money.move') || 'Cash is unavailable in this world.';
      }
      if (c.variant?.data !== 'deal') return true;
      const t = tableOf(c.world)!;
      if (t.seats.length < 2) return 'Add at least one other player.';
      if (t.cash)
        for (const { owner, amount } of walletAmounts(c.game, t, false)) {
          if (!c.game.content.events.has('money.move') || c.game.stat(owner, MONEY) < -amount)
            return (owner === c.actor.id ? 'You need ' : c.game.displayName(c.actor.id, owner) + ' needs ') + money(-amount) + ' to buy in.';
        }
      if (atHome(c.game)) {
        const gear = needsEquipment(c.game, deckItem);
        if (gear !== true) return gear;
      } else if (!c.game.isOpen(c.place)) return 'The café is closed.';
      return t.seats.every((s) => s.kind !== 'resident' || eligible(c.game, s.who)) || 'Change seats to remove residents who have left.';
    },
    start(c) {
      const t = tableOf(c.world)!;
      const minutes = roundMinutes(t, c.variant?.data);
      if (minutes) holdTable(c.game, t, minutes);
    },
    perform(c) {
      const g = c.game,
        command = c.variant!.data as string;
      const t = structuredClone(tableOf(g.world)!);
      if (command === 'leave') {
        if (t.hand && !t.hand.result) {
          if (t.cash) finishCashHand(g, t);
          else if (t.history.length) rememberHand(g, t);
        }
        g.setFlag(undefined, flag, null);
        return;
      }
      if (command === 'deal') {
        delete t.remark;
        delete t.highlight;
        delete t.highlightPriority;
        const returning = t.seats.find((s) => s.kind === 'resident' && pokerRecall(g, s.who, g.player.id));
        if (returning?.kind === 'resident')
          t.remark = { resident: returning.who, line: pokerVoice(g, returning.who, 'recall', pokerRecall(g, returning.who, g.player.id)!.moment) };
        if (t.cash) moveStakes(g, t, false);
        const dealer = t.nextDealer % t.seats.length;
        t.hand = dealPoker(t.variant, g.rng.shuffle(pokerDeck), dealer, t.seats.length);
        t.lastTimedRound = null;
        delete t.lastPracticedRound;
        t.nextDealer = (dealer + 1) % t.seats.length;
        t.selected = [];
        t.history = [];
        t.sequence++;
      } else if (command === 'pause' || command === 'resume') {
        t.paused = command === 'pause';
        t.sequence++;
      } else if (command === 'cash' || command === 'fun') {
        if (command === 'cash' && !mpTabletopPolicyOf(g.world).allowCashStakes) return;
        t.cash = command === 'cash';
        t.net = {};
        delete t.lastHand;
      } else if (command === 'seats') {
        delete t.hand;
        delete t.remark;
      } else if (command === 'computer') t.seats.push({ kind: 'computer' });
      else if (command === 'friend') t.seats.push({ kind: 'friend', number: t.nextFriend++ });
      else if (command.startsWith('invite:')) t.seats.push({ kind: 'resident', who: command.slice(7) });
      else if (command.startsWith('remove:')) {
        const i = Number(command.slice(7));
        t.seats.splice(i, 1);
        if (t.nextDealer > i) t.nextDealer--;
      } else if (command.startsWith('introduce:')) {
        const who = command.slice(10);
        if (g.world.characters[who]) {
          g.setRelFlag(g.player.id, who, 'knowsName', true);
          g.setRelFlag(who, g.player.id, 'knowsName', true);
          const myName = g.player.name;
          const theirName = g.char(who).name;
          t.conversation = [
            ...t.conversation.slice(-23),
            {
              id: ++t.chatCount,
              speaker: 'player',
              resident: who,
              said: `I’m ${myName}, by the way.`,
              answer: `Nice to meet you, ${myName}—I’m ${theirName}. Good luck with this hand.`,
              delivered: true,
            },
          ];
          g.remember(who, [g.player.id], `${myName} introduced themselves over a game of ${pokerNames[t.variant]}.`, {
            kind: 'poker.chat',
            salience: 3,
          });
        }
      } else if (command === 'clear') t.selected = [];
      else if (command.startsWith('card')) {
        const i = Number(command.slice(4));
        t.selected = t.selected.includes(i) ? t.selected.filter((n) => n !== i) : [...t.selected, i];
      } else {
        const h = t.hand!;
        const stage = h.stage;
        const practicing = t.seats[h.turn]!.kind === 'player' && command !== 'fold' && t.lastPracticedRound !== stage;
        if (t.lastTimedRound !== undefined) t.lastTimedRound = stage;
        takeTurn(g, t, command);
        if (practicing) {
          rewardPlay(g, { fun: 0.75, intelligence: 0.04, practice: { skill: 'skill.poker', points: 0.24 } });
          t.lastPracticedRound = stage;
        }
        if (t.hand!.result) settle(g, t);
      }
      t.revision++;
      update(g, t);
    },
  });
  api.action({
    id: 'activities.poker-chat',
    label: 'Talk at the poker table',
    category: 'Games',
    listed: false,
    minutes: 0,
    input: { label: 'Message', maxLength: 200 },
    visible: (c) => !!c.actor.isPlayer && !!tableOf(c.world)?.hand,
    variants(c) {
      const t = tableOf(c.world)!,
        i = human(t);
      if (i < 0) return [];
      return t.seats.flatMap((s) =>
        s.kind === 'resident' ? [{ key: [t.id, speakerId(t.seats[i]!), s.who, t.chatCount].join(':'), label: seatName(c.game, s), data: s.who }] : [],
      );
    },
    available: (c) => !tableOf(c.world)!.conversation.some((x) => !x.delivered) || 'Waiting for a reply.',
    perform(c) {
      const t = structuredClone(tableOf(c.world)!),
        h = t.hand!,
        i = human(t),
        who = c.variant!.data as string,
        speaker = speakerId(t.seats[i]!);
      const answer = pokerAnswer(
        c.game,
        who,
        c.input!,
        {
          variant: t.variant,
          moment: t.highlight,
          pot: potOf(h),
          price: Math.max(...h.street) - h.street[i]!,
          drawing: h.stage === 'draw',
          lastAction: t.history.at(-1),
        },
        t.conversation.filter((x) => x.speaker === speaker),
        speaker === 'player',
      );
      t.conversation = [...t.conversation.slice(-23), { id: ++t.chatCount, speaker, resident: who, said: c.input!, answer, delivered: false }];
      update(c.game, t);
    },
  });
  api.action({
    id: 'activities.poker-reply',
    label: 'Table reply',
    category: 'Games',
    listed: false,
    minutes: 0,
    visible(c) {
      const t = tableOf(c.world);
      return !!c.actor.isPlayer && !t?.paused && !!t?.conversation.some((x) => !x.delivered);
    },
    variants(c) {
      const t = tableOf(c.world)!;
      return [{ key: t.id + '-' + t.chatCount, label: 'Table reply' }];
    },
    perform(c) {
      const t = structuredClone(tableOf(c.world)!);
      const pending = t.conversation.find((x) => !x.delivered);
      if (pending) {
        pending.delivered = true;
        if (pending.speaker === 'player')
          c.game.remember(pending.resident, [c.actor.id], c.game.player.name + ' said to me at the poker table, “' + pending.said + '”', {
            kind: 'poker.chat',
            salience: 2,
          });
      }
      update(c.game, t);
    },
  });
  api.gate({
    id: 'activities.at-poker',
    check: (c, o) =>
      !c.actor.isPlayer ||
      !tableOf(c.world) ||
      ['activities.poker', 'activities.poker-chat', 'activities.poker-reply'].includes(o.actionId) ||
      'Leave the card table to return to your day.',
  });
  api.panel({
    id: 'activities.poker-table',
    slot: SLOTS.dialog,
    open: (g) => !!tableOf(g.world),
    render(g, { viewer }) {
      const t = tableOf(g.world);
      if (!t || viewer !== g.player.id) return null;
      const h = t.hand,
        i = human(t),
        seat = t.seats[i],
        sharedDevice = shared(t);
      const opts = g.options(viewer, { action: 'activities.poker' });
      const key = (command: string) => opts.find((o) => o.data === command && o.enabled)?.key;
      const chatOptions = h && seat ? g.options(viewer, { action: 'activities.poker-chat' }) : [];
      const current = h ? t.seats[h.turn] : undefined;
      const status = !h
        ? 'Choose two to four seats.'
        : h.result
          ? resultText(g, t)
          : current && automatic(current)
            ? seatName(g, current) + ' is thinking…'
            : h.stage === 'draw'
              ? 'Choose cards to replace, or stand pat.'
              : toCall(h)
                ? 'Call ' + toCall(h) + ' more to stay in.'
                : 'You can check for free.';
      const wagers =
        h?.minRaise !== undefined
          ? opts
              .filter((o) => o.data === 'raise' || o.data === 'allin' || String(o.data).startsWith('wager:'))
              .map((o) => ({
                amount: o.data === 'allin' ? maxWager(h) : o.data === 'raise' ? minWager(h) : Number(String(o.data).slice(6)),
                key: o.key,
              }))
          : [];
      const localSeats = t.seats.filter((s) => s.kind !== 'resident').length;
      const refund = h?.rounds?.find((r) => r.refund)?.refund;
      const table: PanelBlock = {
        type: 'pokerTable',
        cash: !!t.cash,
        funding: t.cash
          ? 'Cash · ' +
            money(buyIn) +
            ' per seat per hand. ' +
            (localSeats > 1
              ? 'Your wallet funds all ' + localSeats + ' local seats (' + money(localSeats * buyIn) + ').'
              : 'Each player uses their own in-game wallet.')
          : 'For fun · 50 free chips per seat per hand.',
        wagers,
        rounds: h ? potRounds(h) : [],
        refund: refund ? 'Uncalled chips returned: ' + refund.chips + ' to ' + seatName(g, t.seats[refund.seat]!, sharedDevice) + '.' : undefined,
        remark: t.remark && !t.paused ? { who: t.remark.resident, name: g.displayName(viewer, t.remark.resident), line: t.remark.line } : undefined,
        previous: h?.result ? undefined : t.lastHand,
        clock: fmtClock(g.world.time),
        setup: !h,
        finished: !!h?.result,
        stage: h ? (h.result ? 'Hand complete' : stageNames[h.stage]) : 'Choose seats',
        pot: h ? potOf(h) : 0,
        handRank: h && i >= 0 && !h.folded?.includes(i) && h.hands[i]?.length ? describeLiveHand(h.hands[i]!, h.board) : undefined,
        winners: h?.result ? winningSeats(h) : undefined,
        seats: t.seats.map((s, n) => ({
          who: s.kind === 'resident' ? s.who : undefined,
          name: seatName(g, s, sharedDevice),
          chips: h ? stack(h, n) : STARTING_CHIPS,
          committed: h && !h.result ? h.street[n]! : 0,
          net: t.net?.[scoreKey(s)] ?? 0,
          dealer: h?.dealer === n,
          folded: !!h?.folded?.includes(n),
          active: !!h && !h.result && h.turn === n,
          count: h?.hands[n]?.length ?? 0,
          revealed: h?.result?.showdown && !h.folded?.includes(n) ? h.hands[n] : undefined,
          removeKey: key('remove:' + n),
        })),
        viewer: i,
        sharedDevice,
        privacyToken: t.id + '-' + t.sequence,
        hand: h && i >= 0 ? h.hands[i]!.map((card, n) => ({ card, key: key('card' + n), selected: t.selected.includes(n) })) : [],
        sharedBoard: t.variant === 'holdem',
        community: h?.board ?? [],
        status: t.paused ? 'Hand paused.' : status,
        history: t.history,
        opponentKey: key('opponent'),
        replyKey: t.conversation.some((x) => !x.delivered)
          ? g.options(viewer, { action: 'activities.poker-reply' }).find((o) => o.enabled)?.key
          : undefined,
        actions: opts
          .filter(
            (o) =>
              !['opponent', 'friend', 'computer'].includes(String(o.data)) &&
              !(wagers.length && o.data === 'raise') &&
              !/^(card|invite:|remove:|wager:|introduce:)/.test(String(o.data)),
          )
          .map((o) => ({ command: String(o.data), label: o.label, key: o.key, enabled: o.enabled, reason: o.reason })),
        invites: opts
          .filter((o) => o.data === 'friend' || o.data === 'computer' || String(o.data).startsWith('invite:'))
          .map((o) => ({ label: o.label, key: o.key })),
        contacts: chatOptions.map((o) => {
          const who = String(o.data);
          return { who, name: o.label, key: o.enabled ? o.key : undefined, introduceKey: key('introduce:' + who) };
        }),
        suggestions: h && chatOptions.length ? pokerSuggestions(t, h) : undefined,
        conversation: seat
          ? t.conversation
              .filter((x) => x.speaker === speakerId(seat))
              .map((x) => ({
                id: x.id,
                who: x.resident,
                name: g.displayName(viewer, x.resident),
                said: x.said,
                reply: x.delivered ? x.answer : undefined,
              }))
          : [],
      };
      const help =
        (t.variant === 'draw'
          ? 'Exchange up to five cards once, between betting rounds.'
          : 'Use any five of your two private cards and the five community cards.') +
        (h && h.minRaise === undefined
          ? ' This saved hand uses fixed-limit bets.'
          : ` Each hand starts with equal 50-chip stacks. Blinds are 1 and 2. Choose a raise total or go all in. An unmatched wager returns to its owner. In cash play, 10 chips equal ${money(1, { compact: true })}. Finishing early checks or folds your local seats and pays out the hand.`) +
        ' Play proceeds clockwise. With two seats the dealer posts the small blind. With three or more the two seats after the dealer post blinds. Tied winners split the pot; extra chips go clockwise from the dealer’s left.';
      return {
        title: pokerNames[t.variant] + (t.seats.length === 2 ? ' with ' + seatName(g, t.seats[1]!) : ' table'),
        blocks: [
          table,
          {
            type: 'boardGuide',
            progress: cardProgress(g),
            text: help + ' Checking, calling, betting or taking your draw earns Fun, Cards skill and a little Intelligence once per round.',
          },
        ],
      };
    },
  });
}

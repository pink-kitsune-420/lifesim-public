export const pokerNames = { draw: 'Five-card draw', holdem: 'Texas Hold’em' } as const;
export type PokerVariant = keyof typeof pokerNames;
export const MAX_POKER_SEATS = 4;
export type Bet = 'check' | 'call' | 'raise' | 'fold';
type Stage = 'opening' | 'draw' | 'final' | 'flop' | 'turn' | 'river';
export const stageNames: Record<Stage, string> = {
  opening: 'Opening bets',
  draw: 'Card exchange',
  final: 'Final bets',
  flop: 'Flop',
  turn: 'Turn',
  river: 'River',
};
export const STARTING_CHIPS = 50;
const ranks = '23456789TJQKA';
export const pokerDeck = [...'cdhs'].flatMap((suit) => [...ranks].map((rank) => rank + suit));
const rankOf = (card: string) => ranks.indexOf(card[0]!) + 2;
const categories = ['High card', 'One pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
const categoryUnit = 15 ** 5;
export const handName = (score: number) => categories[Math.floor(score / categoryUnit)]!;

function groups(cards: string[]) {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  return [...counts].sort(([a, n], [b, m]) => m - n || b - a);
}

function five(cards: string[]) {
  const byCount = groups(cards);
  const order = byCount.map(([rank]) => rank);
  const n = byCount[0]![1],
    second = byCount[1]![1];
  const flush = cards.every((c) => c[1] === cards[0]![1]);
  const straight = order.length === 5 && (order[0]! - order[4]! === 4 ? order[0] : order.join(',') === '14,5,4,3,2' ? 5 : 0);
  let category = 0;
  if (straight && flush) category = 8;
  else if (n === 4) category = 7;
  else if (n === 3 && second === 2) category = 6;
  else if (flush) category = 5;
  else if (straight) category = 4;
  else if (n === 3) category = 3;
  else if (n === 2) category = second === 2 ? 2 : 1;
  const kickers = straight ? [straight] : order;
  return kickers.reduce((s, rank, index) => s + rank * 15 ** (4 - index), category * categoryUnit);
}

/** Highest five-card combination; either, both, or neither hole card can play. */
export function bestHand(cards: string[]): number {
  if (cards.length < 5 || cards.length > 7) throw Error('A showdown needs five to seven cards.');
  let best = 0;
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) best = Math.max(best, five([cards[a]!, cards[b]!, cards[c]!, cards[d]!, cards[e]!]));
  return best;
}
export type PokerHand = {
  variant: PokerVariant;
  dealer: number;
  turn: number;
  stage: Stage;
  hands: string[][];
  folded?: number[];
  deck: string[];
  board: string[];
  paid: number[];
  street: number[];
  bets: number;
  pending: number;
  // Older saved hands finish with their original fixed-limit rules.
  minRaise?: number;
  rounds?: { stage: Stage; total: number; refund?: { seat: number; chips: number } }[];
  result?: { winner: number | 'tie'; split?: number[]; showdown: boolean };
};
/** Clockwise from the dealer's left, including only players still in the hand. */
function liveSeats(h: PokerHand) {
  return h.hands.map((_, i) => (h.dealer + i + 1) % h.hands.length).filter((i) => !h.folded?.includes(i));
}
function nextSeat(h: PokerHand, seat: number) {
  do {
    seat = (seat + 1) % h.hands.length;
  } while (h.folded?.includes(seat));
  return seat;
}
export const potOf = (h: PokerHand) => h.paid.reduce((sum, n) => sum + n, 0);
export function dealPoker(variant: PokerVariant, shuffled: string[], dealer: number, seats = 2): PokerHand {
  if (!Number.isInteger(seats) || seats < 2 || seats > MAX_POKER_SEATS || !Number.isInteger(dealer) || dealer < 0 || dealer >= seats)
    throw Error('Invalid seats.');
  const deck = [...shuffled],
    hands = Array.from({ length: seats }, () => [] as string[]);
  for (let card = 0; card < (variant === 'draw' ? 5 : 2); card++) {
    for (let offset = 1; offset <= seats; offset++) hands[(dealer + offset) % seats]!.push(deck.pop()!);
  }
  const small = seats === 2 ? dealer : (dealer + 1) % seats,
    big = (small + 1) % seats;
  const blinds = Array<number>(seats).fill(0);
  blinds[small] = 1;
  blinds[big] = 2;
  return {
    variant,
    dealer,
    turn: (big + 1) % seats,
    stage: 'opening',
    hands,
    deck,
    board: [],
    paid: [...blinds],
    street: blinds,
    bets: 1,
    pending: seats,
    minRaise: 2,
    rounds: [],
  };
}
export const toCall = (h: PokerHand) => Math.max(...h.street) - h.street[h.turn]!;
export const betSize = (h: PokerHand) => h.minRaise ?? (['turn', 'river', 'final'].includes(h.stage) ? 4 : 2);
export const roundPot = (h: PokerHand) => h.street.reduce((total, amount) => total + amount, 0);
export const maxWager = (h: PokerHand) => h.street[h.turn]! + STARTING_CHIPS - h.paid[h.turn]!;
export const minWager = (h: PokerHand) => Math.min(maxWager(h), Math.max(...h.street) + betSize(h));
export function legalBets(h: PokerHand): Bet[] {
  if (h.result || h.stage === 'draw') return [];
  const price = toCall(h);
  const options: Bet[] = [price ? 'call' : 'check'];
  if (h.minRaise === undefined ? h.bets < 4 : maxWager(h) > Math.max(...h.street)) options.push('raise');
  if (price) options.push('fold');
  return options;
}

function closeRound(h: PokerHand) {
  if (!h.rounds) return;
  // A wager nobody matched goes back to its seat before the pot is awarded.
  const [largest, next] = [...h.street].sort((a, b) => b - a);
  const excess = largest! - next!;
  const seat = h.street.indexOf(largest!);
  if (excess) {
    h.paid[seat] = h.paid[seat]! - excess;
    h.street[seat] = next!;
  }
  h.rounds.push({ stage: h.stage, total: roundPot(h), ...(excess ? { refund: { seat, chips: excess } } : {}) });
}
function advance(h: PokerHand) {
  closeRound(h);
  if (h.minRaise !== undefined) h.minRaise = 2;
  const active = liveSeats(h);
  h.turn = active[0]!;
  h.pending = active.length;
  h.street = h.hands.map(() => 0);
  h.bets = 0;
  if (h.stage === 'river' || h.stage === 'final') {
    const scores = active.map((i) => bestHand([...h.hands[i]!, ...h.board]));
    const best = Math.max(...scores),
      winners = active.filter((_, i) => scores[i] === best);
    h.result = {
      winner: winners.length === 1 ? winners[0]! : 'tie',
      ...(winners.length > 1 && h.hands.length > 2 ? { split: winners } : {}),
      showdown: true,
    };
    return;
  }
  if (h.variant === 'draw') {
    h.stage = h.stage === 'opening' ? 'draw' : 'final';
    if (h.stage === 'final' && active.every((i) => h.paid[i] === STARTING_CHIPS)) advance(h);
    return;
  }
  h.stage = h.stage === 'opening' ? 'flop' : h.stage === 'flop' ? 'turn' : 'river';
  h.deck.pop(); // Burn one before each community deal.
  for (let i = 0; i < (h.stage === 'flop' ? 3 : 1); i++) h.board.push(h.deck.pop()!);
  if (active.every((i) => h.paid[i] === STARTING_CHIPS)) advance(h);
}

export function bet(h: PokerHand, action: Bet, target?: number) {
  if (!legalBets(h).includes(action)) throw Error('That bet is unavailable.');
  const high = Math.max(...h.street);
  const wager = target ?? minWager(h);
  if (
    action === 'raise' &&
    (!Number.isInteger(wager) || wager < minWager(h) || wager > maxWager(h) || (h.minRaise === undefined && wager !== minWager(h)))
  )
    throw Error('Invalid wager.');
  if (action === 'fold') {
    (h.folded ??= []).push(h.turn);
    const active = liveSeats(h);
    if (active.length === 1) {
      closeRound(h);
      h.result = { winner: active[0]!, showdown: false };
      return;
    }
  }
  const amount = action === 'raise' ? wager - h.street[h.turn]! : toCall(h);
  if (action !== 'fold') {
    h.street[h.turn] = h.street[h.turn]! + amount;
    h.paid[h.turn] = h.paid[h.turn]! + amount;
  }
  if (action === 'raise') {
    if (h.minRaise !== undefined) h.minRaise = Math.max(h.minRaise, wager - high);
    h.bets++;
    h.pending = liveSeats(h).length - 1;
  } else h.pending--;
  h.turn = nextSeat(h, h.turn);
  if (!h.pending) advance(h);
}
export function draw(h: PokerHand, indices: number[]) {
  if (h.result || h.stage !== 'draw' || new Set(indices).size !== indices.length || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= 5))
    throw Error('Choose cards from this hand.');
  for (const i of indices) h.hands[h.turn]![i] = h.deck.pop()!;
  h.turn = nextSeat(h, h.turn);
  if (!--h.pending) advance(h);
}
export function winningSeats(h: PokerHand) {
  if (!h.result) return [];
  return h.result.winner === 'tie' ? (h.result.split ?? liveSeats(h)) : [h.result.winner];
}
export function stack(h: PokerHand, seat: number) {
  const pot = potOf(h),
    winners = winningSeats(h),
    index = winners.indexOf(seat);
  const award = index < 0 ? 0 : Math.floor(pot / winners.length) + Number(index < pot % winners.length);
  return STARTING_CHIPS - h.paid[seat]! + award;
}

// These functions receive only the resident’s own cards and public table information.
export function residentDiscards(hand: string[]): number[] {
  if (Math.floor(bestHand(hand) / categoryUnit) >= 4) return [];
  const repeated = groups(hand)
    .filter(([, count]) => count > 1)
    .map(([rank]) => rank);
  const keep = repeated.length ? repeated : [Math.max(...hand.map(rankOf))];
  return hand.flatMap((card, i) => (keep.includes(rankOf(card)) ? [] : [i]));
}
export function residentBet(hand: string[], board: string[], choices: Bet[], bold: boolean, roll: number): Bet {
  const visible = [...hand, ...board];
  const strength = visible.length >= 5 ? Math.floor(bestHand(visible) / categoryUnit) : Number(rankOf(hand[0]!) === rankOf(hand[1]!));
  const high = Math.max(...hand.map(rankOf));
  if (choices.includes('raise') && roll < Math.min(0.85, 0.06 + (bold ? 0.14 : 0) + strength * 0.18 + (high >= 13 ? 0.09 : 0))) return 'raise';
  if (choices.includes('fold') && !strength && high < 13 && roll > (bold ? 0.94 : 0.82)) return 'fold';
  return choices.includes('check') ? 'check' : 'call';
}

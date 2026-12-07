import { Game, SLOTS, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { expect, it } from 'vitest';
import { pokerVoice } from '../src/poker-conversation';
import { voices } from '@lifesim/mod-core-life';
import { bestHand, handName, dealPoker, bet, draw, legalBets, stack, type PokerVariant } from '../src/poker';

it('compares the best five cards, including wheel straights, board ties, and kickers', () => {
  const rank = (s: string) => bestHand(s.split(' '));
  expect(handName(rank('As 2d 3h 4c 5s'))).toBe('Straight');
  expect(rank('As 2d 3h 4c 5s')).toBeLessThan(rank('2c 3d 4s 5c 6h'));
  expect(rank('As Ks Qs Js Ts 2d 3c')).toBe(rank('As Ks Qs Js Ts Ah Ad'));
  expect(rank('Ah Ad 8c 7c 5c')).toBeLessThan(rank('Ac As 8d 7h 6c'));
  expect(handName(rank('Ah Ad Ac Ks Kc Kh 2s'))).toBe('Full house');
});

const deck = [...'cdhs'].flatMap((s) => [...'23456789TJQKA'].map((r) => r + s));
it.each(['draw', 'holdem'] as PokerVariant[])('finishes a %s hand with blinds, one decision per seat and conserved chips', (variant) => {
  const h = dealPoker(variant, deck, 0);
  expect(h.turn).toBe(0);
  expect(h.paid).toEqual([1, 2]);
  bet(h, 'call');
  expect(h.stage).toBe('opening');
  bet(h, 'check');
  expect(h.turn).toBe(1);
  if (variant === 'draw') {
    expect(h.stage).toBe('draw');
    const original = h.hands[1].slice();
    draw(h, [0, 1]);
    expect(h.hands[1].slice(2)).toEqual(original.slice(2));
    draw(h, []);
  } else {
    expect(h.board).toHaveLength(3);
  }
  while (!h.result) bet(h, 'check');
  expect(h.paid[0]).toBe(h.paid[1]);
  expect(h.board).toHaveLength(variant === 'holdem' ? 5 : 0);
  expect(h.result?.showdown).toBe(true);
});

it('caps each fixed-limit round and settles a board tie without creating chips', () => {
  const h = dealPoker('holdem', deck, 1);
  delete h.minRaise;
  delete h.rounds;
  while (!h.result) {
    while (legalBets(h).includes('raise')) bet(h, 'raise');
    expect(legalBets(h)).toEqual(['call', 'fold']);
    if (h.stage === 'river') h.board = ['As', 'Ks', 'Qs', 'Js', 'Ts'];
    bet(h, 'call');
  }
  expect(h.paid).toEqual([48, 48]);
  expect(h.result).toEqual({ winner: 'tie', showdown: true });
  expect([stack(h, 0), stack(h, 1)]).toEqual([50, 50]);
});

it('pays a fold to the other seat without revealing either hand', () => {
  const h = dealPoker('draw', deck, 0);
  bet(h, 'fold');
  expect(h.result).toEqual({ winner: 1, showdown: false });
  expect([stack(h, 0), stack(h, 1)]).toEqual([49, 51]);
  expect(() => bet(h, 'check')).toThrow();
});

it.each(['draw', 'holdem'] as const)('saves a %s table, rejects a stale click and leaves the wallet alone', (variant) => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const before = g.world.time,
    money = g.stat('player', 'money');
  expect(g.perform('scene.poker-' + variant + '|mara|').ok).toBe(true);
  const run = (command: string) => {
    const o = g.options('player', { action: 'activities.poker' }).find((o) => o.enabled && o.data === command)!;
    expect(g.perform(o.key).ok).toBe(true);
    expect(g.perform(o.key).ok).toBe(false);
  };
  run('deal');
  run('fold');
  run('deal');
  const saved = g.save(),
    loaded = Game.load(content, saved).game;
  expect(loaded.panels(SLOTS.dialog, { viewer: 'player' })).toEqual(g.panels(SLOTS.dialog, { viewer: 'player' }));
  run('leave');
  expect([g.world.time, g.stat('player', 'money')]).toEqual([before + 1, money]);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('rotates four seats, skips a folded hand, and awards a three-way split with an odd chip', () => {
  const h = dealPoker('holdem', deck, 0, 4);
  expect(h.street).toEqual([0, 1, 2, 0]);
  expect(h.turn).toBe(3);
  bet(h, 'call');
  bet(h, 'call');
  bet(h, 'fold');
  bet(h, 'check');
  expect(h.turn).toBe(2);
  while (h.stage !== 'river') bet(h, 'check');
  h.board = ['As', 'Ks', 'Qs', 'Js', 'Ts'];
  while (!h.result) bet(h, 'check');
  expect([0, 1, 2, 3].map((i) => stack(h, i))).toEqual([50, 49, 51, 50]);
});

it('reopens betting after the big blind raises and lets every seat draw five once', () => {
  const h = dealPoker('draw', deck, 0, 4);
  for (let i = 0; i < 3; i++) bet(h, 'call');
  expect(h.turn).toBe(2);
  bet(h, 'raise');
  for (const seat of [3, 0, 1]) {
    expect(h.turn).toBe(seat);
    bet(h, 'call');
  }
  expect(h.street).toEqual([0, 0, 0, 0]);
  const cards = h.hands.flat();
  for (const seat of [1, 2, 3, 0]) {
    expect(h.turn).toBe(seat);
    draw(h, [0, 1, 2, 3, 4]);
  }
  expect(new Set([...cards, ...h.hands.flat()]).size).toBe(40);
  expect(h.stage).toBe('final');
  while (!h.result) bet(h, 'check');
  expect(h.hands.reduce((chips, _, i) => chips + stack(h, i), 0)).toBe(200);
});

it('continues an original two-seat save from its existing draw selection', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const h = dealPoker('draw', deck, 1);
  delete h.minRaise;
  delete h.rounds;
  bet(h, 'call');
  bet(h, 'check');
  g.setFlag(undefined, 'activities.poker', {
    id: 'poker-old',
    revision: 3,
    resident: 'mara',
    hand: h,
    history: ['Opening round complete.'],
    selected: [1],
  });
  const loaded = Game.load(content, g.save()).game;
  const choice = loaded.options('player', { action: 'activities.poker' }).find((o) => o.label === 'Draw 1 card')!;
  const beforeDraw = loaded.world.time;
  expect(loaded.perform(choice.key).ok).toBe(true);
  expect(loaded.world.time).toBe(beforeDraw);
  const table = loaded.world.flags!['activities.poker'] as { seats: unknown[]; hand: typeof h };
  expect(table.seats).toHaveLength(2);
  expect(table.hand.turn).toBe(1);
  expect(table.hand.hands[0]![1]).not.toBe(h.hands[0]![1]);
  expect(table.hand.hands[1]).toEqual(h.hands[1]);
});

it('charges each round once across seats, raises, and a saved mid-round hand', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const start = g.world.time;
  const options = () => g.options('player', { action: 'activities.poker' });
  const play = (command: string) => {
    const o = options().find((o) => o.enabled && o.data === command);
    expect(o, command).toBeDefined();
    expect(g.perform(o!.key).ok).toBe(true);
  };
  expect(g.perform('scene.poker-draw|mara|').ok).toBe(true);
  for (const command of ['remove:1', 'friend', 'friend', 'friend', 'deal']) play(command);
  expect(g.world.time).toBe(start);
  play('raise');
  expect(g.world.time).toBe(start + 1);
  const stale = options().find((o) => o.data === 'call')!.key;
  play('pause');
  expect(
    options()
      .filter((o) => o.enabled)
      .map((o) => o.data),
  ).toEqual(['resume', 'leave']);
  expect(g.perform(stale).ok).toBe(false);
  g = Game.load(content, g.save()).game;
  for (const command of ['resume', 'call', 'call', 'raise', 'call', 'call', 'call', 'card0', 'clear']) play(command);
  expect(g.world.time).toBe(start + 1);
  for (let i = 0; i < 4; i++) play('draw');
  expect(g.world.time).toBe(start + 2);
  for (let i = 0; i < 4; i++) play('check');
  expect(g.world.time).toBe(start + 3);
  play('deal');
  play('fold');
  play('fold');
  play('fold');
  expect(g.world.time).toBe(start + 4);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it.each(['draw', 'holdem'] as const)('accepts sized bets, returns unmatched chips and runs out a matched %s all-in', (variant) => {
  const h = dealPoker(variant, deck, 0, 3);
  expect(() => bet(h, 'raise', 3)).toThrow();
  expect(() => bet(h, 'raise', 51)).toThrow();
  bet(h, 'raise', 11);
  expect(() => bet(h, 'raise', 19)).toThrow();
  bet(h, 'raise', 50);
  bet(h, 'fold');
  bet(h, 'call');
  if (variant === 'draw') {
    expect(h.stage).toBe('draw');
    draw(h, [0]);
    draw(h, [1, 2]);
  } else expect(h.board).toHaveLength(5);
  expect(h.result?.showdown).toBe(true);
  expect(h.rounds?.[0]).toEqual({ stage: 'opening', total: 102 });
  expect(h.rounds?.reduce((p, r) => p + r.total, 0)).toBe(102);
  expect([0, 1, 2].reduce((p, i) => p + stack(h, i), 0)).toBe(150);
  const f = dealPoker(variant, deck, 0);
  bet(f, 'raise', 50);
  bet(f, 'fold');
  expect(f.paid).toEqual([2, 2]);
  expect(stack(f, 0)).toBe(52);
});

it('funds in-game cash seats, remembers public action in each resident’s voice, and pays a saved hand only once', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const wallets = () => ['player', 'mara', 'jonas'].map((id) => g.stat(id, 'money'));
  const before = wallets();
  const play = (cmd: string) => {
    const option = g.options('player', { action: 'activities.poker' }).find((o) => o.data === cmd)!;
    expect(option?.enabled, cmd).toBe(true);
    expect(g.perform(option.key).ok).toBe(true);
    return option.key;
  };
  expect(g.perform('scene.poker-holdem|mara|').ok).toBe(true);
  for (const cmd of ['invite:jonas', 'friend', 'cash', 'deal']) play(cmd);
  expect(wallets()).toEqual(before.map((n, i) => n - (i === 0 ? 10 : 5)));
  play('wager:12');
  for (const who of ['mara', 'jonas']) expect(g.memoriesOf(who, 'player').at(-1)?.text).toContain('12 chips');
  const voices = ['mara', 'jonas'].map((who) => g.memoriesOf(who, 'player').at(-1)?.text);
  expect(voices[0]).not.toBe(voices[1]);
  const chat = g.options('player', { action: 'activities.poker-chat' }).find((o) => o.data === 'jonas')!;
  expect(g.perform(chat.key, undefined, { input: 'How big is the pot?' }).ok).toBe(true);
  expect(g.perform(g.options('player', { action: 'activities.poker-reply' })[0]!.key).ok).toBe(true);
  expect(g.memoriesOf('jonas', 'player').at(-1)?.kind).toBe('poker.chat');
  expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'poker.chat')).toBe(false);
  play('allin');
  g = Game.load(content, g.save()).game;
  const exit = play('leave');
  expect(g.perform(exit).ok).toBe(false);
  expect(wallets().reduce((a, b) => a + b, 0)).toBeCloseTo(
    before.reduce((a, b) => a + b, 0),
    8,
  );
  for (const who of ['mara', 'jonas']) {
    expect(g.memoriesOf(who, 'player').filter((m) => m.kind === 'poker')).toHaveLength(1);
    const recall = g.rel(who, 'player').flags['activities.poker.recall'] as { moment: string; outcome: string };
    expect(recall.moment).toContain('whole stack');
    expect(recall.outcome).toMatch(/chip pot at Texas Hold’em/);
    expect(g.perform('talk.start|' + who + '|').ok).toBe(true);
    expect(JSON.stringify(g.panels(SLOTS.dialog, { viewer: 'player' }))).toContain('chip pot at Texas Hold’em');
    expect(g.perform('talk.leave|' + who + '|').ok).toBe(true);
  }
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('rejects an unaffordable cash deal without debiting anyone and still allows free play', () => {
  const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.cafe-visit', {
    seed: 7,
    player: { name: 'Alex', age: 24, pronouns: 'they' },
  });
  g.setStats('player', { money: 4 });
  expect(g.perform('scene.poker-draw|mara|').ok).toBe(true);
  const option = (cmd: string) => g.options('player', { action: 'activities.poker' }).find((o) => o.data === cmd)!;
  expect(g.perform(option('cash').key).ok).toBe(true);
  expect(option('deal').reason).toContain('€5');
  expect(g.perform(option('deal').key).ok).toBe(false);
  expect(g.perform(option('fun').key).ok).toBe(true);
  expect(g.perform(option('deal').key).ok).toBe(true);
  expect(g.stat('player', 'money')).toBe(4);
});

it('gives every Linden City resident their own reaction to a wager and their own way of recalling it', () => {
  const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.cafe-visit', {
    seed: 7,
    player: { name: 'Alex', age: 24, pronouns: 'they' },
  });
  const residents = voices(g)!.all();
  expect(residents.length).toBeGreaterThanOrEqual(12);
  for (const topic of ['bet', 'allin', 'showdown', 'read', 'recall'] as const) {
    const spoken = residents.map((s) => pokerVoice(g, s.id, topic, 'the wager went up to 12 chips', 12));
    expect(new Set(spoken).size).toBe(residents.length);
    expect(spoken.join(' ')).not.toMatch(/[{}]/);
  }
});

it.each(['holdem', 'draw'] as const)('trains Cards once per personally played %s round even after a save', (variant) => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  expect(g.perform('scene.poker-' + variant + '|mara|').ok).toBe(true);
  const play = (cmd: string) => {
    const o = g.options('player', { action: 'activities.poker' }).find((o) => o.enabled && o.data === cmd);
    expect(o, cmd).toBeDefined();
    expect(g.perform(o!.key).ok).toBe(true);
  };
  play('friend');
  play('remove:1');
  if (variant === 'holdem') play('cash');
  play('deal');
  const skill = () => g.stat('player', 'skill.cards');
  const intelligence = g.stat('player', 'attribute.intelligence');
  expect(skill()).toBe(0);
  play('call');
  play('raise');
  play('pause');
  play('resume');
  g = Game.load(content, g.save()).game;
  play('call');
  expect(skill()).toBe(0.12);
  const action = variant === 'holdem' ? 'check' : 'draw';
  play(action); // second seat
  expect(skill()).toBe(0.12);
  play(action);
  expect(skill()).toBe(0.24);
  play('leave');
  expect(skill()).toBe(0.24);
  expect(g.stat('player', 'attribute.intelligence')).toBeCloseTo(intelligence + 0.08);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

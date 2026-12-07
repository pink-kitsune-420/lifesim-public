import { expect, it } from 'vitest';
import { Game, SLOTS, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { dealSolitaire, moveSolitaire, solitaireMoves, type Layout } from '../src/solitaire';
import { pokerDeck } from '../src/poker';
import { deckItem, boardItem } from '../src/game-equipment';

it('deals all 52 cards and flips a newly exposed card after moving a legal run', () => {
  const b = dealSolitaire(pokerDeck);
  expect(b.stock).toHaveLength(24);
  expect(b.columns.map((p) => p.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(new Set([...b.stock, ...b.columns.flat()]).size).toBe(52);
  const position: Layout = {
    stock: [],
    waste: ['Ac'],
    foundations: [[], [], [], []],
    hidden: [1, 0, 0, 0, 0, 0, 0],
    columns: [['9s', 'Qh', 'Jc'], ['Ks'], [], [], [], [], []],
  };
  expect(solitaireMoves(position)).toContainEqual({ from: 't0.1', to: 't1' });
  expect(() => moveSolitaire(position, 't0.0', 't2')).toThrow();
  expect(() => moveSolitaire(position, 'w', 'f1')).toThrow();
  moveSolitaire(position, 't0.1', 't1');
  expect(position.hidden[0]).toBe(0);
  expect(position.columns[1]).toEqual(['Ks', 'Qh', 'Jc']);
  moveSolitaire(position, 'w', 'f0');
  expect(position.foundations[0]).toEqual(['Ac']);
  moveSolitaire(position, 't1.0', 't2');
  expect(position.columns[2]).toHaveLength(3);
});

it('buys reusable equipment, resumes the same deck, and permits solo play after returning home', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const opt = (action: string, variant?: string) => g.options('player', { action }).find((o) => variant === undefined || o.variant === variant)!;
  const run = (action: string, variant?: string) => {
    const o = opt(action, variant);
    expect(g.perform(o.key).ok, o.label).toBe(true);
  };
  const play = (cmd: string) => {
    const o = g.options('player', { action: 'activities.solitaire-play' }).find((o) => o.data === cmd)!;
    expect(g.perform(o.key).ok).toBe(true);
    expect(g.perform(o.key).ok).toBe(false);
  };
  const table = () =>
    g
      .panels(SLOTS.dialog, { viewer: 'player' })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'solitaire')!;
  expect(opt('activities.practice-chess').enabled).toBe(true);
  run('core-life.travel', 'walk:' + g.player.homeId);
  for (const action of ['activities.solitaire', 'activities.practice-chess', 'activities.practice-checkers', 'activities.home-holdem'])
    expect(g.perform(opt(action).key).ok).toBe(false);
  run('core-life.travel', 'walk:riverside.market');
  const wallet = g.stat('player', 'money');
  run('core-life.buy', deckItem);
  run('core-life.buy', boardItem);
  expect(g.stat('player', 'money')).toBeCloseTo(wallet - 20);
  run('core-life.travel', 'walk:' + g.player.homeId);
  run('activities.solitaire');
  const first = table(),
    start = g.world.time;
  play('stock');
  const drawn = table().waste;
  play('undo');
  expect(table().stock).toBe(first.stock);
  play('stock');
  expect(table().waste).toBe(drawn);
  for (let i = 0; i < 23; i++) play('stock');
  expect(table().stock).toBe(0);
  play('stock');
  expect(table().stock).toBe(24);
  play('stock');
  expect(table().waste).toBe(drawn);
  expect(g.world.time - start).toBe(5);
  play('close');
  const t = g.world.time;
  g = Game.load(content, g.save()).game;
  run('activities.solitaire');
  expect(g.world.time).toBe(t);
  expect(table().waste).toBe(drawn);
  expect(table().stock).toBe(23);
  play('close');
  expect(opt('activities.practice-checkers').enabled).toBe(true);
  run('activities.home-holdem');
  const poker = (cmd: string) => g.options('player', { action: 'activities.poker' }).find((o) => o.data === cmd)!;
  expect(poker('cash').enabled).toBe(false);
  expect(g.perform(poker('deal').key).ok).toBe(true);
  expect(g.perform(poker('call').key).ok).toBe(true);
  expect(g.perform(poker('opponent').key).ok).toBe(true);
  expect(g.perform(poker('leave').key).ok).toBe(true);
  expect(g.has('player', deckItem)).toBe(1);
  expect(g.has('player', boardItem)).toBe(1);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('recognizes a winning last card and restores it on undo', () => {
  const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.cafe-visit', {
    seed: 7,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
  });
  const foundations = [...'cdhs'].map((s) => [...'A23456789TJQK'].map((r) => r + s));
  const king = foundations[3]!.pop()!;
  const board: Layout = { foundations, stock: [], waste: [king], columns: Array.from({ length: 7 }, () => []), hidden: Array(7).fill(0) };
  g.setFlag(undefined, 'activities.solitaire', { id: 'last', open: true, board, revision: 3, plays: 9 });
  const act = (cmd: string) => g.options('player', { action: 'activities.solitaire-play' }).find((o) => o.data === cmd)!;
  expect(g.perform(act('w>f3').key).ok).toBe(true);
  expect(
    g
      .panels(SLOTS.dialog, { viewer: 'player' })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'solitaire'),
  ).toMatchObject({ won: true, moves: [], waste: undefined });
  expect(g.perform(act('undo').key).ok).toBe(true);
  expect(
    g
      .panels(SLOTS.dialog, { viewer: 'player' })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'solitaire'),
  ).toMatchObject({ won: false, waste: 'Ks' });
});

it('finishes only a fully clearable deal, counts the cards played and preserves grouped undo and redo in saves', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 15, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  const foundations = [...'cdhs'].map((s) => [...'A23456789TJ'].map((r) => r + s));
  const board: Layout = {
    foundations,
    stock: [],
    waste: ['Kc', 'Qc'],
    columns: [['Kd', 'Qd'], ['Kh', 'Qh'], ['Ks', 'Qs'], [], [], [], []],
    hidden: Array(7).fill(0),
  };
  const set = (b: Layout) => g.setFlag(undefined, 'activities.solitaire', { id: 'finish', open: true, board: b, revision: 0, plays: 2 });
  const opts = () => g.options('player', { action: 'activities.solitaire-play' });
  const cmd = (id: string) => opts().find((o) => o.data === id);
  const state = () => (g.world.flags['activities.solitaire'] as { board: Layout }).board;
  const play = (id: string) => expect(g.perform(cmd(id)!.key).ok).toBe(true);
  set({ ...board, waste: ['Qc', 'Kc'] });
  expect(cmd('finish')).toBeUndefined();
  set({ ...board, hidden: [1, 0, 0, 0, 0, 0, 0] });
  expect(cmd('finish')).toBeUndefined();
  set(board);
  g.setStats('player', { 'attribute.intelligence': 99.99 });
  const t = g.world.time;
  play('finish');
  expect(g.stat('player', 'skill.cards')).toBe(0.24);
  expect(g.stat('player', 'attribute.intelligence')).toBe(100);
  expect(state().foundations.every((p) => p.length === 13)).toBe(true);
  expect(g.world.time - t).toBe(2);
  play('undo');
  expect(state()).toEqual(board);
  g = Game.load(content, g.save()).game;
  play('redo');
  expect(g.stat('player', 'skill.cards')).toBe(0.24);
  expect(state().foundations.every((p) => p.length === 13)).toBe(true);
  expect(g.world.time - t).toBe(2);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('can undo an older save, redo over its checkpoint, and branch after multiple undos', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.cafe-visit', { seed: 17, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  const previous = dealSolitaire(pokerDeck);
  const board = structuredClone(previous);
  board.waste.push(board.stock.pop()!);
  g.setFlag(undefined, 'activities.solitaire', { id: 'old', revision: 4, plays: 1, open: true, previous, board });
  const cmd = (id: string) => g.options('player', { action: 'activities.solitaire-play' }).find((o) => o.data === id);
  const play = (id: string) => expect(g.perform(cmd(id)!.key).ok).toBe(true);
  const state = () => (g.world.flags['activities.solitaire'] as { board: Layout }).board;
  play('stock');
  play('undo');
  expect(state()).toEqual(board);
  play('undo');
  expect(state()).toEqual(previous);
  expect(cmd('undo')).toBeUndefined();
  play('redo');
  expect(state()).toEqual(board);
  play('redo');
  expect(state().waste.length).toBe(2);
  play('undo');
  play('undo');
  play('stock');
  expect(state()).toEqual(board);
  expect(cmd('redo')).toBeUndefined();
  play('undo');
  expect(state()).toEqual(previous);
});

it('credits Solitaire progress once per deal across undo, replaying moves, restart and reload', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const board: Layout = {
    stock: ['5c'],
    waste: ['Ac'],
    foundations: [[], [], [], []],
    columns: [['9s', 'Qh', 'Jc'], ['Ks'], [], [], [], [], []],
    hidden: [1, 0, 0, 0, 0, 0, 0],
  };
  g.setFlag(undefined, 'activities.solitaire', { id: 'practice', revision: 0, plays: 0, open: true, board });
  const play = (cmd: string) => {
    const o = g.options('player', { action: 'activities.solitaire-play' }).find((o) => o.data === cmd)!;
    expect(g.perform(o.key).ok, cmd).toBe(true);
    expect(g.perform(o.key).ok).toBe(false);
  };
  const fun = g.stat('player', 'need.fun'),
    intelligence = g.stat('player', 'attribute.intelligence');
  play('stock');
  play('undo');
  play('stock');
  play('undo');
  expect(g.stat('player', 'need.fun')).toBeCloseTo(fun + 0.1);
  expect(g.stat('player', 'skill.cards')).toBe(0);
  play('w>f0');
  play('t0.1>t1');
  expect(g.stat('player', 'skill.cards')).toBe(0.06);
  expect(g.stat('player', 'need.fun')).toBeCloseTo(fun + 0.6);
  play('undo');
  play('redo');
  play('restart');
  g = Game.load(content, g.save()).game;
  play('w>f0');
  play('t0.1>t1');
  expect(g.stat('player', 'skill.cards')).toBe(0.06);
  expect(g.stat('player', 'attribute.intelligence')).toBeCloseTo(intelligence + 0.02);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

it('borrows the café deck for free during opening hours and can put it away after closing', () => {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const g = Game.create(content, 'city.cafe-visit', { seed: 7, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  const start = () => g.options('player', { action: 'activities.solitaire' })[0]!;
  const cash = g.stat('player', 'money');
  expect(g.has('player', deckItem)).toBe(0);
  expect(g.perform(start().key).ok).toBe(true);
  const turn = (cmd: string) => g.options('player', { action: 'activities.solitaire-play' }).find((o) => o.data === cmd)!;
  expect(g.perform(turn('stock').key).ok).toBe(true);
  expect(g.perform(turn('close').key).ok).toBe(true);
  expect(start()).toMatchObject({ enabled: true, minutes: 0 });
  expect(g.perform(start().key).ok).toBe(true);
  expect(g.stat('player', 'money')).toBe(cash);
  expect(g.has('player', deckItem)).toBe(0);
  g.advance(19 * 60 - (g.world.time % 1440));
  expect(g.perform(turn('close').key).ok).toBe(true);
  expect(start()).toMatchObject({ enabled: false, reason: 'The café is closed.' });
  expect(g.perform(start().key).ok).toBe(false);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

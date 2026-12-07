import { expect, it } from 'vitest';
import { Game, loadMods, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { matchOf, chessRules, checkersRules, startBoard, setMatchSeats, recordTableSpeech } from '../src';

function start() {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  return Game.create(content, 'city.cafe-visit', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
}
it.each([checkersRules, chessRules])('pending table conversation survives a turn and a reload in $title', (rules) => {
  const g = start();
  startBoard(g, 'mara', rules);
  const say = g.options('player', { action: 'activities.table-chat' })[0]!.key;
  const before = g.world.time;
  expect(g.perform(say, undefined, { input: '   ' }).ok).toBe(false);
  expect(g.perform(say, undefined, { input: 'Any advice?' }).ok).toBe(true);
  expect(g.perform(say, undefined, { input: 'Another question' }).ok).toBe(false);
  const line = g
    .panels(SLOTS.dialog, { viewer: 'player' })
    .flatMap((p) => p.blocks)
    .find((b) => b.type === 'boardChat')!.speech!;
  expect(line.beat?.fact).toMatch(/you could play [a-h][1-8] to [a-h][1-8]/);
  const move = g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith('move-'))!;
  expect(g.perform(move.key).ok).toBe(true);
  const restored = Game.load(g.content, g.save()).game;
  expect(recordTableSpeech(restored, line.beat!.key, line.lines[0]!.text)).toBe(true);
  expect(recordTableSpeech(restored, line.beat!.key, 'late')).toBe(false);
  const m = matchOf(restored)!;
  expect(m.chat?.[0]).toMatchObject({ said: 'Any advice?', reply: line.lines[0]!.text, ply: 0 });
  expect(restored.world.time).toBe(before + (rules === chessRules ? 2 : 1));
  expect(Game.replay(restored.content, restored.log).world).toEqual(restored.world);
  setMatchSeats(restored, null);
  expect(restored.options('player', { action: 'activities.table-chat' })).toHaveLength(0);
  expect(matchOf(restored)?.chat).toBeUndefined();
});
it.each(['quick', 'forfeit', 'finish'] as const)('commits the %s route just once', (route) => {
  let g = start();
  const t = g.world.time,
    cash = g.stat('player', 'money');
  let rounds = 0;
  const run = (key: string) => expect(g.perform(key).ok, key).toBe(true);
  run('social.cafe-break|mara|');
  run('story.choose||leave');
  expect(g.world.time).toBe(t);
  run('social.cafe-break|mara|');
  run('story.choose||' + (route === 'quick' ? 'game' : 'play-board'));
  if (route === 'quick') {
    expect(g.world.flags.story).toMatchObject({ step: 'board' });
    expect(g.stat('player', 'skill.checkers')).toBe(0.25);
    expect(g.perform('story.choose||game').ok).toBe(false);
  } else {
    const options = () => g.options('player', { action: 'activities.checkers' });
    const previous = g.save();
    g = Game.load(g.content, previous).game;
    expect(matchOf(g)?.resident).toBe('mara');
    let n = 0;
    while (matchOf(g) && !matchOf(g)?.outcome && n++ < 800) {
      const prefix = route === 'forfeit' ? 'forfeit-' : matchOf(g)!.position.turn === 'black' ? 'reply-' : 'move-';
      const key = options().find((o) => o.variant?.startsWith(prefix))!.key;
      if (prefix === 'move-' && matchOf(g)!.position.continuation === null) rounds++;
      run(key);
      expect(g.perform(key).ok).toBe(false);
    }
    if (route === 'finish') expect(matchOf(g)?.outcome).toBeTruthy();
    const count = g.memoriesOf('mara', 'player').filter((m) => m.kind === 'checkers').length;
    expect(count).toBe(1);
    if (route === 'finish') run(options()[0]!.key);
    expect(matchOf(g)).toBeUndefined();
  }
  expect([g.world.time, g.stat('player', 'money')]).toEqual([t + (route === 'quick' ? 5 : 2 + rounds), cash]);
  expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  const without = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((m) => m !== 'activities'),
  ).content;
  expect(Game.replay(without, g.log).world).toEqual(g.world);
});
it.each(['checkers', 'chess'])('resident table talk follows board skill and intelligence and stays with the resident in %s', (definition) => {
  const g = start();
  const rules = definition === 'chess' ? chessRules : checkersRules;
  startBoard(g, 'mara', rules);
  const text = () =>
    g
      .panels(SLOTS.dialog, { viewer: g.player.id })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'boardChat')?.speech;
  const before = g.log.length;
  expect(text()).toBeDefined();
  expect(g.log.length).toBe(before);
  const skill = rules === chessRules ? 'skill.chess' : 'skill.checkers';
  g.emit('stats.set', { who: 'mara', values: { [skill]: 5, 'attribute.intelligence': 35 } });
  const beginner = text();
  g.emit('stats.set', { who: 'mara', values: { [skill]: 85 } });
  const seasoned = text();
  expect(seasoned).not.toEqual(beginner);
  g.emit('stats.set', { who: 'mara', values: { 'attribute.intelligence': 85 } });
  expect(text()).not.toEqual(seasoned);
  expect(text()).toBeDefined();
  const move = g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith('move-'))!;
  expect(g.perform(move.key).ok).toBe(true);
  expect(text()).toBeUndefined();
  const reply = g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith('reply-'))!;
  expect(g.perform(reply.key).ok).toBe(true);
  expect(g.perform(reply.key).ok).toBe(false);
  const ask = g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith('ask-'))!;
  const position = matchOf(g)!.position,
    time = g.world.time;
  expect(g.perform(ask.key).ok).toBe(true);
  expect(g.perform(ask.key).ok).toBe(false);
  expect(matchOf(g)!.position).toEqual(position);
  expect(g.world.time).toBe(time);
  expect(matchOf(g)?.chat?.at(-1)).toMatchObject({ said: 'Why that move?', topic: 'move' });
  expect(text()).toMatchObject({ beat: { event: 'conversation' }, lines: [{ speaker: g.displayName('player', 'mara') }] });
  const asked = matchOf(g)!.chat!.at(-1)!;
  expect(asked.written.toLowerCase()).toMatch(new RegExp('^' + asked.fact.toLowerCase() + '[.!?]'));
  const restored = Game.load(g.content, g.save()).game;
  expect(restored.panels(SLOTS.dialog, { viewer: 'player' })).toEqual(g.panels(SLOTS.dialog, { viewer: 'player' }));
  expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  setMatchSeats(g, null);
  expect(text()).toBeUndefined();
});

it('quotes both the quick game and the playable board from the café picker', () => {
  const g = start();
  const choices = g
    .panels(SLOTS.activities, { viewer: 'player' })
    .flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])));
  const checkers = choices.find((o) => o.soloAction === 'activities.practice-checkers');
  const practice = g.options().find((o) => o.actionId === 'activities.practice-checkers')!;
  expect(checkers?.timeLabel).toBe(`5 min quick · board ${practice.minutes} min ${practice.timeNote}`);
});

it.each([checkersRules, chessRules])('an actual game with a stranger is remembered before names are learned in $title', (rules) => {
  const g = start();
  const picker = (game: Game) =>
    game
      .panels(SLOTS.activities, { viewer: 'player' })
      .flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])))
      .find((a) => a.pickerTitle === 'Who’s up for coffee?')!
      .companions.find((p) => p.who === 'mara')!;
  const choose = (game: Game, prefix: string) => {
    const key = game.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith(prefix))!.key;
    expect(game.perform(key).ok).toBe(true);
  };
  expect(picker(g)).toMatchObject({ heading: 'The barista', detail: 'Paint on her fingers' });
  startBoard(g, 'mara', rules);
  choose(g, 'forfeit-');
  expect(picker(g).history).toBeUndefined();
  startBoard(g, 'mara', rules);
  choose(g, 'move-');
  choose(g, 'reply-');
  choose(g, 'forfeit-');
  const restored = Game.load(g.content, g.save()).game;
  expect(picker(restored)).toMatchObject({ heading: 'The barista', history: 'Played ' + rules.title.toLowerCase() + ' together at Bean & Bloom.' });
  startBoard(restored, 'mara', rules);
  expect(matchOf(restored)?.chat?.at(-1)?.reply).toContain('I’m Mara');
  expect(restored.rel('player', 'mara').flags.knowsName).toBe(true);
  expect(restored.rel('mara', 'player').flags.knowsName).toBeFalsy();
  choose(restored, 'forfeit-');
  expect(picker(restored)).toMatchObject({ heading: 'Mara', detail: 'Barista · paint on her fingers' });
  expect(Game.replay(restored.content, restored.log).world).toEqual(restored.world);
});

it.each(['introduce', 'ask'])('can %s at a chess table without changing a piece, a turn, or charging twice', (method) => {
  const g = start();
  startBoard(g, 'mara', chessRules);
  const board = structuredClone(matchOf(g)!.position);
  const t = g.world.time;
  const key =
    method === 'introduce'
      ? g.options('player', { action: 'activities.checkers' }).find((o) => o.variant?.startsWith('introduce-'))!.key
      : g.options('player', { action: 'activities.table-chat' })[0]!.key;
  expect(g.perform(key, undefined, { input: 'What’s your name?' }).ok).toBe(true);
  if (method === 'introduce') expect(g.perform(key).ok).toBe(false);
  expect(g.world.time).toBe(t);
  expect(matchOf(g)?.position).toEqual(board);
  expect(matchOf(g)?.chat?.at(-1)?.reply).toContain('Mara');
  expect(!!g.rel('mara', 'player').flags.knowsName).toBe(method === 'introduce');
  expect(g.displayName('player', 'mara')).toBe('Mara Kovač');
  expect(g.rel('player', 'jonas').flags.knowsName).toBeFalsy();
  expect(Game.replay(g.content, g.log).world).toEqual(g.world);
});

it('carries a delivered remark from an older board into the conversation alongside newer replies', () => {
  const g = start();
  startBoard(g, 'mara', checkersRules);
  const m = matchOf(g)!;
  const opening = { key: [m.id, m.resident, 0, 'playing', 'watch'].join('|'), text: 'You go first.', ply: 0 };
  g.setFlag(undefined, 'activities.match', { ...m, spoken: opening });
  const restored = Game.load(g.content, g.save()).game;
  const chat = () =>
    restored
      .panels(SLOTS.dialog, { viewer: 'player' })
      .flatMap((p) => p.blocks)
      .find((b) => b.type === 'boardChat')!;
  expect(chat().exchanges).toHaveLength(1);
  expect(chat().speech?.beat?.ready).toBe(true);
  expect(restored.perform(chat().introduceKey!).ok).toBe(true);
  expect(chat().exchanges.map((x) => x.reply)).toEqual(['You go first.', 'Nice to meet you. I’m Mara Kovač.']);
  expect(Game.replay(restored.content, restored.log).world).toEqual(restored.world);
});

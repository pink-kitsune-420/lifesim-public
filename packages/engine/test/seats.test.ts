import { describe, expect, it } from 'vitest';
import { fingerprint, Game, isAway, loadMods, playerIds, Replica, WorldHost, type Batch, type GameEvent, type ModDefinition } from '../src';

const mod: ModDefinition = {
  id: 'toy',
  name: 'Toy',
  version: '1.0.0',
  setup(api) {
    api.stat({ id: 'hunger', label: 'Hunger', kind: 'need', min: 0, max: 100, initial: 50 });
    api.stat({ id: 'coins', label: 'Coins', kind: 'resource', min: 0, initial: 10 });
    api.item({ id: 'apple', label: 'Apple', price: 1, tags: [] });
    api.personal('diary');
    api.system({ id: 'toy.hunger', each: 'player', run: (g) => g.addStats(g.player.id, { hunger: 1 }) });
    api.system({ id: 'toy.rain', run: (g) => g.setFlag(undefined, 'rained', Number(g.world.flags.rained ?? 0) + 1) });
    // Something that sets off something else.
    api.on('item.add', (ev, g) => {
      if (ev.data.who === g.player.id) g.addStats(ev.data.who, { coins: -1 });
    });
    const base = { category: 'Toy', visible: () => true } as const;
    api.action({
      ...base,
      id: 'toy.write',
      label: 'Write',
      minutes: 2,
      perform: ({ game }) => game.setFlag(undefined, 'diary', `${game.player.name} was here`),
    });
    api.action({
      ...base,
      id: 'toy.nap',
      label: 'Nap',
      minutes: 30,
      tick: ({ game, actor }, m) => game.addStats(actor.id, { hunger: -m / 10 }),
      perform: ({ game }) => game.narrate('You wake up.'),
    });
    api.action({ ...base, id: 'toy.wave', label: 'Wave', minutes: 0, target: 'character', perform: ({ game }) => game.narrate('You wave.') });
    api.action({
      ...base,
      id: 'toy.hug',
      label: 'Hug',
      minutes: 0,
      target: 'character',
      players: true,
      perform: ({ game }) => game.narrate('You hug.'),
    });
    api.scenario({
      id: 'toy.start',
      label: 'Start',
      description: '',
      setup({ game, player }) {
        game.emit('district.add', { district: { id: 'd', name: 'D' } });
        game.emit('place.add', { place: { id: 'home', name: 'Home', district: 'd', tags: ['home'] } });
        const person = (id: string, name: string, isPlayer = false) => ({
          id, name, descriptor: name, pronouns: player.pronouns, age: 30, ...(isPlayer ? { isPlayer: true } : {}), lod: 'full' as const, location: 'home', homeId: 'home',
          stats: {}, inventory: { apple: 1 }, conditions: {}, traits: [], flags: {},
        }); // prettier-ignore
        game.emit('character.add', { character: person('player', player.name, true) });
        game.emit('player.set', { id: 'player' });
        game.emit('character.add', { character: person('mara', 'Mara') });
        game.relate('player', 'mara', { liking: 5 });
        game.relate('mara', 'player', { liking: 3 });
        game.setFlag(undefined, 'diary', `${player.name} moved in`);
        game.remember('player', ['mara'], 'Met Mara.');
      },
    });
  },
};
const { content } = loadMods([mod], ['toy']);
const start = () => Game.create(content, 'toy.start', { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
const two = () => {
  const g = start();
  const ada = g.welcome({ name: 'Ada', pronouns: 'they', age: 31 });
  return { g, ada };
};

describe('several players in one world', () => {
  it('changes nothing for a life played alone', () => {
    const g = start();
    g.advance(60);
    expect(g.players()).toEqual(['player']);
    g.each((who) => g.addStats(who, { coins: 1 }));
    g.sit('player');
    expect(g.world.seats).toBeUndefined();
    expect(g.log.some((e) => e.type.startsWith('seat.'))).toBe(false);
    expect(g.log.every((e) => !e.seat && g.mine(e))).toBe(true);
  });

  it('gives someone new the start a life has here, and leaves the others alone', () => {
    const g = start();
    g.advance(600);
    const before = structuredClone(g.world);
    const ada = g.welcome({ name: 'Ada', pronouns: 'they', age: 31 });
    expect(ada).toBe('player-2');
    expect(g.char(ada)).toMatchObject({ name: 'Ada', isPlayer: true, location: 'home', inventory: { apple: 1 } });
    expect(g.axis(ada, 'mara', 'liking')).toBe(5);
    expect(g.axis('mara', ada, 'liking')).toBe(3);
    expect(g.memoriesOf(ada)).toMatchObject([{ about: ['mara'], t: g.world.time }]);
    const { [ada]: _, ...others } = g.world.characters;
    expect(others).toEqual(before.characters);
    expect(g.world.flags).toEqual(before.flags);
    expect(playerIds(g.world)).toEqual(['player', ada]);
    expect(g.welcome({ name: 'Bo', pronouns: 'he', age: 40 })).toBe('player-3');
  });

  it('keeps what is their own apart and shares the rest', () => {
    const { g, ada } = two();
    expect(g.world.flags.diary).toBe('Wren moved in');
    g.as(ada, () => {
      expect(g.player.name).toBe('Ada');
      expect(g.world.flags.diary).toBe('Ada moved in');
      g.hold(() => g.perform('toy.write||', ada)).result;
      g.setFlag(undefined, 'gate', 'open');
    });
    expect(g.player.name).toBe('Wren');
    expect(g.world.flags).toMatchObject({ diary: 'Wren moved in', gate: 'open' });
    g.sit(ada);
    expect(g.world.flags).toMatchObject({ diary: 'Ada was here', gate: 'open' });
  });

  it('lets time pass once for the world and once for each of them, but not for who is away', () => {
    const { g, ada } = two();
    g.advance(60);
    expect(g.world.flags.rained).toBe(4);
    expect([g.stat('player', 'hunger'), g.stat(ada, 'hunger')]).toEqual([54, 54]);
    g.emit('seat.away', { who: ada, away: true });
    g.advance(60);
    expect(isAway(g.world, ada)).toBe(true);
    expect([g.stat('player', 'hunger'), g.stat(ada, 'hunger')]).toEqual([58, 54]);
    expect(g.presentAt('home').map((c) => c.id)).toEqual(['player', 'mara']);
    g.emit('seat.away', { who: ada, away: false });
    expect(g.world.away).toBeUndefined();
  });

  it('offers other players only what is meant for them', () => {
    const { g, ada } = two();
    const at = (id: string) => g.options().filter((o) => o.actionId === id).map((o) => o.target); // prettier-ignore
    expect(at('toy.wave')).toEqual(['mara']);
    expect(at('toy.hug')).toEqual(['mara', ada]);
  });

  it('acts without moving the clock, or beside it', () => {
    const { g, ada } = two();
    const t = g.world.time;
    expect(g.hold(() => g.perform('toy.nap||', 'player')).result).toMatchObject({ ok: true, minutes: 30 });
    expect(g.world.time).toBe(t);
    expect(g.stat('player', 'hunger')).toBe(47);
    g.sit(ada);
    const nap = g.begin('toy.nap||', ada);
    if (!('finish' in nap)) throw new Error(nap.reason);
    expect(g.hold(() => g.perform('toy.write||', ada)).result.ok).toBe(false);
    expect(g.as('player', () => g.hold(() => g.perform('toy.write||', 'player')).result).ok).toBe(true);
    g.advance(30, (m) => nap.tick(m));
    nap.finish();
    expect(g.log.filter((e) => e.type === 'narrate').map((e) => e.seat)).toEqual(['player', ada]);
  });

  it('replays, saves, loads and folds like any other world', () => {
    const { g, ada } = two();
    for (let i = 0; i < 400; i++) {
      g.sit(i % 2 ? ada : 'player');
      g.hold(() => g.perform('toy.write||', g.player.id)).result;
      g.advance(15);
    }
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    const back = Game.load(content, g.save()).game;
    expect(back.world).toEqual(g.world);
    expect(g.compact({ keepMinutes: 300, minFold: 10 })).not.toBeNull();
    expect(g.runtimeProblems).toEqual([]);
  });
});

describe('a copy of a world run elsewhere', () => {
  /** The real world, and what it has to tell. */
  const real = () => {
    const { g, ada } = two();
    const out: GameEvent[] = [];
    g.onEvent((e) => out.push(structuredClone(e)));
    const batch = (done?: Batch['done']): Batch => ({ events: out.splice(0), done });
    return { g, ada, batch };
  };
  const seen = (g: Game, who: string) => {
    const w = structuredClone(g.world);
    const other = new Game(content, w, g.rng);
    other.sit(who);
    return other.world;
  };

  it('follows along from its own seat, whoever is being played', () => {
    const { g, ada, batch } = real();
    const copies = [new Replica(content, g.save(), 'player'), new Replica(content, g.save(), ada)];
    for (let i = 0; i < 40; i++) {
      g.sit(i % 3 ? ada : 'player');
      g.hold(() => g.perform(i % 2 ? 'toy.write||' : 'toy.nap||', g.player.id)).result;
      g.advance(15);
      const b = batch();
      for (const c of copies) c.receive(structuredClone(b));
    }
    expect(copies[0]!.game.player.name).toBe('Wren');
    expect(copies[1]!.game.player.name).toBe('Ada');
    expect(copies[0]!.game.world).toEqual(seen(g, 'player'));
    expect(copies[1]!.game.world).toEqual(seen(g, ada));
    expect(copies[1]!.game.log).toEqual(g.log);
  });

  it('shows its own changes at once, sends only what caused them, and agrees in the end', () => {
    const { g, ada, batch } = real();
    const copy = new Replica(content, g.save(), ada);
    const { world } = copy.game;
    const { change } = copy.change((c) => c.give(ada, 'apple', 2));
    expect(change).toEqual({ n: 1, events: [{ type: 'item.add', data: { who: ada, item: 'apple', qty: 2 } }] });
    expect([copy.game.has(ada, 'apple'), copy.game.stat(ada, 'coins'), copy.unanswered]).toEqual([3, 9, 1]);
    // Meanwhile, elsewhere.
    g.give('player', 'apple', 5);
    copy.receive(batch());
    expect([copy.game.has(ada, 'apple'), copy.game.has('player', 'apple'), copy.unanswered]).toEqual([3, 6, 1]);
    const second = copy.change((c) => c.setFlag(undefined, 'diary', 'Two apples!')).change!;
    g.sit(ada);
    for (const e of change!.events) g.emit(e.type, e.data);
    copy.receive(batch({ who: ada, n: 1 }));
    expect([copy.game.stat(ada, 'coins'), copy.game.world.flags.diary, copy.unanswered]).toEqual([9, 'Two apples!', 1]);
    for (const e of second.events) g.emit(e.type, e.data);
    copy.receive(batch({ who: ada, n: 2 }));
    expect(copy.unanswered).toBe(0);
    expect(copy.game.world).toEqual(seen(g, ada));
    expect(copy.game.world).toBe(world);
    expect(copy.game.log).toEqual(g.log);
  });

  it('takes back what the real world refused', () => {
    const { g, ada, batch } = real();
    const copy = new Replica(content, g.save(), ada);
    copy.change((c) => c.addStats(ada, { coins: 500 }));
    copy.change((c) => c.setFlag(undefined, 'diary', 'Kept'));
    g.sit(ada);
    copy.receive(batch({ who: ada, n: 1 }));
    expect([copy.game.stat(ada, 'coins'), copy.game.world.flags.diary]).toEqual([10, 'Kept']);
    expect(copy.change(() => 7)).toEqual({ result: 7, change: null });
  });
});

describe('noticing that a copy is wrong', () => {
  it('goes by what is in the world, not by the order it is kept in', () => {
    expect(fingerprint({ a: 1, b: [1, { c: 'x' }], gone: undefined })).toBe(fingerprint({ b: [1, { c: 'x' }], a: 1 }));
    expect(fingerprint({ a: 1, b: 2 })).not.toBe(fingerprint({ a: 2, b: 1 }));
    expect(fingerprint([1, 2])).not.toBe(fingerprint([2, 1]));
    expect(fingerprint({ a: {} })).not.toBe(fingerprint({ a: [] }));
  });

  it('says so with the first thing it hears', () => {
    const host = WorldHost.begin(content, 'toy.start', { name: 'Wren', pronouns: 'she', age: 27 }, { seed: 3 });
    host.enter('player');
    host.take();
    const [good, bad] = [new Replica(content, host.game.save(), 'player'), new Replica(content, host.game.save(), 'player')];
    bad.game.world.characters.player!.stats.coins = 999;
    host.advance(5);
    const batches = host.take();
    for (const b of batches) good.receive(structuredClone(b));
    expect(() => batches.forEach((b) => bad.receive(b))).toThrow(/not the same/);
  });
});

describe('a world run for several players', () => {
  const wren = { name: 'Wren', pronouns: 'she', age: 27 } as const;
  const ada = { name: 'Ada', pronouns: 'they', age: 31 } as const;
  /** Two people playing, each with their own copy. */
  const table = () => {
    const host = WorldHost.begin(content, 'toy.start', wren, { seed: 3 });
    const a = 'player';
    const b = host.join(ada);
    for (const id of [a, b]) host.enter(id);
    host.take();
    const copies = { [a]: new Replica(content, host.game.save(), a), [b]: new Replica(content, host.game.save(), b) };
    const tell = () => host.take().forEach((batch) => Object.values(copies).forEach((c) => c.receive(structuredClone(batch))));
    return { host, a, b, copies, tell };
  };

  it('does the short things at once and the long ones as time passes', () => {
    const { host, a, b } = table();
    const t = host.game.world.time;
    expect(host.act(b, { key: 'toy.write||' })).toEqual({ ok: true });
    expect(host.act(a, { key: 'toy.nap||' })).toEqual({ ok: true, until: t + 30 });
    expect(host.act(a, { key: 'toy.write||' }).ok).toBe(false);
    expect([host.waiting, host.game.world.time]).toEqual([false, t]);
    host.advance(20);
    expect(host.game.char(a).activity?.label).toBe('Nap');
    expect(host.act(b, { key: 'toy.nap||' }).ok).toBe(true);
    expect(host.waiting).toBe(true);
    host.advance(10);
    expect([host.game.char(a).activity, host.game.char(b).activity?.label]).toEqual([undefined, 'Nap']);
    host.stop(b);
    expect(host.game.log.flatMap((e) => (e.type === 'narrate' ? [e.seat] : []))).toEqual([a, b]);
    expect(host.act(b, { key: 'nothing' }).ok).toBe(false);
  });

  it('takes what a player did in their own copy, and keeps them busy for as long as it took', () => {
    const { host, b, copies, tell } = table();
    const mine = copies[b]!;
    const { change } = mine.change((g) => {
      g.give(b, 'apple', 1);
      g.advance(40);
    });
    expect(change!.minutes).toBe(40);
    expect(host.change(b, change!)).toBe(true);
    tell();
    expect([mine.unanswered, mine.game.has(b, 'apple'), mine.game.stat(b, 'coins')]).toEqual([0, 2, 9]);
    expect(mine.game.char(b).activity?.until).toBe(host.game.world.time + 40);
    host.advance(45);
    tell();
    expect(mine.game.char(b).activity).toBeUndefined();
  });

  it('refuses what is not theirs to do', () => {
    const { host, a, b, copies, tell } = table();
    const mine = copies[b]!;
    for (const [type, data] of [
      ['stats.add', { who: a, deltas: { coins: -5 } }],
      ['seat.take', { who: a }],
      ['time.advance', { to: 99999 }],
      ['world.checkpoint', { world: {}, reason: '' }],
      ['character.add', { character: structuredClone(host.game.char(a)) }],
      ['option.set', { id: 'x', value: 1 }],
      ['no.such.thing', {}],
    ] as const) {
      const before = structuredClone(host.game.world);
      expect(host.change(b, { n: 1, events: [{ type, data }] }), type).toBe(false);
      expect(host.game.world).toEqual(before);
    }
    const refused: string[] = [];
    mine.onRefused = (types) => refused.push(...types);
    const { change } = mine.change((g) => g.addStats(a, { coins: 50 }));
    expect(host.change(b, change!)).toBe(false);
    tell();
    expect(mine.game.stat(a, 'coins')).toBe(10);
    expect(refused).toEqual(['stats.add']);
  });

  it('stands still with nobody there, and picks up where it was', () => {
    const { host, a, b } = table();
    host.act(a, { key: 'toy.nap||' });
    host.leave(a);
    expect(host.game.char(a).activity).toBeUndefined();
    host.advance(60);
    expect([host.game.stat(a, 'hunger'), host.game.stat(b, 'hunger')]).toEqual([50, 54]);
    host.leave(b);
    const t = host.game.world.time;
    host.advance(600);
    expect(host.game.world.time).toBe(t);
    const again = WorldHost.load(content, host.game.save());
    expect(again.isHere(a)).toBe(false);
    again.enter(a);
    again.advance(15);
    expect(again.game.world.time).toBe(t + 15);
    expect([again.game.stat(a, 'hunger'), again.game.stat(b, 'hunger')]).toEqual([51, 54]);
  });
});

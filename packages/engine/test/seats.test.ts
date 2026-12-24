import { describe, expect, it } from 'vitest';
import { Game, isAway, loadMods, playerIds, Replica, type Batch, type GameEvent, type ModDefinition } from '../src';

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
    expect(g.log.some((e) => e.type === 'narrate' && 'to' in e.data)).toBe(false);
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
      g.perform('toy.write||', ada, { still: true });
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
    expect(g.perform('toy.nap||', 'player', { still: true })).toMatchObject({ ok: true, minutes: 30 });
    expect(g.world.time).toBe(t);
    expect(g.stat('player', 'hunger')).toBe(47);
    g.sit(ada);
    const nap = g.begin('toy.nap||', ada);
    if (!('finish' in nap)) throw new Error(nap.reason);
    expect(g.perform('toy.write||', ada, { still: true }).ok).toBe(false);
    expect(g.as('player', () => g.perform('toy.write||', 'player', { still: true })).ok).toBe(true);
    g.advance(30, (m) => nap.tick(m));
    nap.finish();
    expect(g.log.filter((e) => e.type === 'narrate').map((e) => e.data.to)).toEqual(['player', ada]);
  });

  it('replays, saves, loads and folds like any other world', () => {
    const { g, ada } = two();
    for (let i = 0; i < 400; i++) {
      g.sit(i % 2 ? ada : 'player');
      g.perform('toy.write||', g.player.id, { still: true });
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
      g.perform(i % 2 ? 'toy.write||' : 'toy.nap||', g.player.id, { still: true });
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

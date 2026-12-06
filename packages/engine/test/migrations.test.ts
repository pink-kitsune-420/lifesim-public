import { describe, expect, it } from 'vitest';
import { compareVersions, Game, loadMods, type ModDefinition, type SaveFile } from '../src';

// A mod whose saved data changed shape twice: 1.0 kept `flags.pts` (a number), 1.1 renamed it to `flags.points`,
// 2.0 turned it into `flags.score = { points }`.
const v = (version: string, setupFlag: (g: Game) => void): ModDefinition => ({
  id: 'score',
  name: 'Score',
  version,
  migrations: [
    {
      to: '2.0.0',
      describe: 'points became score.points',
      run(world) {
        const p = world.characters.p!;
        p.flags.score = { points: (p.flags.points as number) ?? 0 };
        delete p.flags.points;
      },
    },
    {
      to: '1.1.0',
      describe: 'pts renamed to points',
      run(world) {
        const p = world.characters.p!;
        p.flags.points = p.flags.pts ?? 0;
        delete p.flags.pts;
      },
    },
  ],
  setup(api) {
    api.event<{ n: number }>({
      id: 'score.add',
      reduce(world, d) {
        const f = world.characters.p!.flags;
        if (version === '1.0.0') f.pts = ((f.pts as number) ?? 0) + d.n;
        else f.score = { points: ((f.score as { points: number } | undefined)?.points ?? 0) + d.n };
      },
    });
    api.scenario({
      id: 'score.start',
      label: 'S',
      description: '',
      setup({ game }) {
        game.emit('place.add', { place: { id: 'r', name: 'R', district: 'd', kind: 'r', tags: [], public: true, description: '' } });
        game.emit('character.add', {
          character: {
            id: 'p',
            name: 'P',
            descriptor: 'p',
            pronouns: 'they',
            age: 30,
            isPlayer: true,
            lod: 'full',
            location: 'r',
            stats: {},
            inventory: {},
            conditions: {},
            traits: [],
            flags: {},
          },
        });
        game.emit('player.set', { id: 'p' });
        setupFlag(game);
      },
    });
  },
});

const oldSave = (): SaveFile => {
  const g = Game.create(loadMods([v('1.0.0', () => {})], ['score']).content, 'score.start', {
    seed: 1,
    player: { name: 'P', pronouns: 'they', age: 30 },
  });
  g.emit('score.add', { n: 5 });
  g.emit('score.add', { n: 2 });
  expect(g.world.characters.p!.flags.pts).toBe(7);
  return JSON.parse(JSON.stringify(g.save()));
};

describe('save migrations', () => {
  it('compares versions', () => {
    expect(compareVersions('0.1.0', '0.2.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
  });

  it('runs every step between the saved and installed version, in order, with no warnings', () => {
    const content = loadMods([v('2.0.0', () => {})], ['score']).content;
    const { game, warnings, migrated } = Game.load(content, oldSave());
    expect(warnings).toEqual([]);
    expect(migrated).toEqual(['Score 1.0.0 → 1.1.0: pts renamed to points', 'Score 1.1.0 → 2.0.0: points became score.points']);
    expect(game.world.characters.p!.flags).toEqual({ score: { points: 7 } });
    expect(game.world.mods).toEqual([{ id: 'score', version: '2.0.0' }]);
    // New events use the new shape, and the log still replays to the same world.
    game.emit('score.add', { n: 1 });
    expect(game.world.characters.p!.flags).toEqual({ score: { points: 8 } });
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    // And it saves and loads again with nothing left to migrate.
    const again = Game.load(content, JSON.parse(JSON.stringify(game.save())));
    expect(again.migrated).toEqual([]);
    expect(again.game.world).toEqual(game.world);
  });

  it('skips steps that are already behind the save', () => {
    const save = oldSave();
    const mid = Game.load(loadMods([v('1.1.0', () => {})], ['score']).content, save);
    expect(mid.migrated).toHaveLength(1);
    const { migrated } = Game.load(loadMods([v('2.0.0', () => {})], ['score']).content, JSON.parse(JSON.stringify(mid.game.save())));
    expect(migrated).toEqual(['Score 1.1.0 → 2.0.0: points became score.points']);
  });

  it('a migration that throws stops the load with a clear error and leaves the save untouched', () => {
    const broken = v('2.0.0', () => {});
    broken.migrations = [
      {
        to: '2.0.0',
        describe: 'boom',
        run() {
          throw new Error('bad data');
        },
      },
    ];
    const save = oldSave();
    const copy = JSON.stringify(save);
    expect(() => Game.load(loadMods([broken], ['score']).content, save)).toThrow(/Score.*2\.0\.0.*bad data/);
    expect(JSON.stringify(save)).toBe(copy);
  });

  it('warns when the save is newer than the installed mod', () => {
    const save = oldSave();
    save.mods[0]!.version = '3.0.0';
    save.world.mods[0]!.version = '3.0.0';
    const { warnings, migrated } = Game.load(loadMods([v('2.0.0', () => {})], ['score']).content, save);
    expect(migrated).toEqual([]);
    expect(warnings[0]).toMatch(/newer/);
  });
});

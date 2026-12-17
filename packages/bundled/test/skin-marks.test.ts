import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, characterRigPaletteOf, setPlayerVisualLook } from '../src';
import { visibleMarks, type SkinLook, encodeMark, decodeMark, healing, markKinds, surfaceResponse, type SkinMark } from '../src/skin-marks';

const mark: SkinMark = { kind: 'laceration', point: [-0.11, 1.31, 0.09], normal: [0, 0, 1], color: '#df9783', size: 41, angle: 62, days: 0 };
describe('skin mark storage and healing', () => {
  it('fits visualLook fields, rejects malformed marks and separates permanent from healing marks', () => {
    for (const kind of markKinds) {
      const fresh = { ...mark, kind };
      const old = { ...fresh, days: 365 };
      expect(decodeMark(encodeMark(fresh))).toEqual(fresh);
      expect(encodeMark({ ...old, point: [-3.25, -2.41, -3.31], normal: [-0.6, 0, -0.8], size: 120, angle: 359 }).length).toBeLessThanOrEqual(48);
      if (kind === 'tattoo' || kind === 'scar') expect(healing(old)).toEqual(healing(fresh));
      else {
        expect(healing(old).redness).toBe(0);
        expect(healing(old).opening).toBe(kind === 'piercing' ? 1 : 0);
        expect(healing(fresh).opening).toBe(1);
      }
    }
    expect(healing({ ...mark, days: 14 }).opening).toBeGreaterThan(healing({ ...mark, kind: 'cut', days: 14 }).opening);
    for (const value of [
      null,
      'bad',
      encodeMark({ ...mark, normal: [0, 0, 0] }),
      encodeMark({ ...mark, days: -1 }),
      encodeMark({ ...mark, size: 0 }),
    ])
      expect(decodeMark(value)).toBeUndefined();
  });
  it('uses the resolved surface response and keeps permanent designs independent of time', () => {
    for (const medium of ['silicone', 'satin-polymer', 'ceramic', 'carbon', 'synth-metal', 'titanium', 'steel', 'bronze', 'gold']) {
      const finish = surfaceResponse(medium);
      expect(healing({ ...mark, days: 360 }, finish)).toEqual({ opening: 1, redness: 0, pigment: 1 });
    }
    const gel = surfaceResponse('translucent-gel');
    expect(healing({ ...mark, days: 14 }, gel).pigment).toBe(0);
    expect(healing({ ...mark, kind: 'piercing', days: 14 }, gel).opening).toBe(1);
    for (const kind of ['tattoo', 'scar'] as const) {
      for (const medium of ['skin', 'silicone', 'translucent-gel', 'steel']) {
        expect(healing({ ...mark, kind, days: 365 }, surfaceResponse(medium))).toEqual(healing({ ...mark, kind }));
      }
    }
    const at = (days: number) => healing({ ...mark, days });
    expect(at(1.5).redness).toBeGreaterThan(at(0).redness);
    expect(at(35).opening).toBe(0);
    expect(at(35).redness).toBeGreaterThan(at(180).redness);
    expect(at(35).pigment).toBeGreaterThan(at(360).pigment);
    expect(at(360).pigment).toBeGreaterThan(0);
  });

  it('keeps elapsed time through edits and restarts it when a piercing is retired or age changes', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const g = Game.create(content, 'city.new-in-town', { seed: 611, player: { name: 'Lee', age: 34, pronouns: 'they' } });
    const piercing: SkinMark = { ...mark, kind: 'piercing' };
    const apply = (m: SkinMark) => setPlayerVisualLook(g, { skinMark1: encodeMark(m) });
    const age = () => characterRigPaletteOf(g).skinMarks?.[0]?.days;
    g.advance(20);
    apply(piercing);
    g.advance(90);
    apply({ ...piercing, point: [0.2, 1.25, 0.08], angle: 95, size: 14, color: '#192844' });
    expect(age()).toBe(90 / 1440);
    const retired: SkinMark = { ...piercing, kind: 'puncture' };
    apply(retired);
    expect(age()).toBe(0);
    g.advance(120);
    expect(age()).toBe(120 / 1440);
    apply({ ...retired, days: 10 });
    expect(age()).toBe(10);
    g.advance(60);
    expect(age()).toBe(10 + 60 / 1440);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(characterRigPaletteOf(Game.load(content, g.save()).game).skinMarks).toEqual(characterRigPaletteOf(g).skinMarks);
  });

  it('advances marks independently in game minutes and preserves appearance through replay', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const g = Game.create(content, 'city.new-in-town', { seed: 609, player: { name: 'Lee', age: 34, pronouns: 'they' } });
    const first = { skinMark1: encodeMark(mark) };
    g.advance(10);
    setPlayerVisualLook(g, first);
    g.advance(60);
    const second = { ...first, skinMark2: encodeMark({ ...mark, kind: 'puncture' }) };
    setPlayerVisualLook(g, second);
    expect(characterRigPaletteOf(g).skinMarks?.map((m) => m.days)).toEqual([60 / 1440, 0]);
    g.advance(10);
    setPlayerVisualLook(g, { ...second, skinMark1: '' });
    expect(characterRigPaletteOf(g).skinMarks?.map((m) => m.days)).toEqual([10 / 1440]);
    const replay = Game.replay(content, g.log);
    expect(replay.world).toEqual(g.world);
    expect(characterRigPaletteOf(Game.load(content, g.save()).game).skinMarks).toEqual(characterRigPaletteOf(g).skinMarks);
  });
});

describe('retired piercings', () => {
  const channel: SkinMark = { ...mark, kind: 'puncture', size: 9, maintainedDays: 180 };
  it('preserves anchored and fallback marks and their wear in the existing slot', () => {
    for (const maintainedDays of [0, 1, 55, 180, 730])
      for (const anchor of [
        undefined,
        ...(['head', 'torso', 'plate'] as const).map((part) => ({ part, face: 65535, b: 511 / 1023, c: 512 / 1023 })),
      ]) {
        const m: SkinMark = {
          ...channel,
          point: [-4, -4, -4],
          normal: [-0.58, -0.58, -0.58],
          angle: 359,
          size: 120,
          days: 730,
          maintainedDays,
          ...(anchor ? { anchor } : {}),
        };
        expect(encodeMark(m).length).toBeLessThanOrEqual(48);
        expect(decodeMark(encodeMark(m))).toEqual(m);
      }
    expect(decodeMark(encodeMark({ ...channel, maintainedDays: 9999 }))?.maintainedDays).toBe(730);
    for (const tag of ['ub', '-1', 'z0', 'aaa', '0a']) expect(decodeMark(encodeMark(channel).replace(/^[^.]+/, tag))).toBeUndefined();
    expect(encodeMark({ ...channel, kind: 'scar' })).toEqual(encodeMark({ ...channel, kind: 'scar', maintainedDays: undefined }));
  });
  it('continues the redness clock and contracts monotonically without changing ordinary punctures', () => {
    for (const maintainedDays of [0, 1, 5, 41, 180]) {
      const m = { ...channel, maintainedDays };
      expect(healing(m).redness).toEqual(healing({ ...m, kind: 'piercing', days: maintainedDays }).redness);
      let last = 1;
      for (let days = 0; days <= 180; days++) {
        const f = healing({ ...m, days });
        expect(f.opening).toBeLessThanOrEqual(last);
        expect(f.opening).toBeGreaterThanOrEqual(0);
        last = f.opening;
      }
    }
    const aged = { ...channel, days: 365 };
    expect(healing(aged).redness).toBe(0);
    expect(healing(aged).opening).toBeGreaterThan(0);
    expect(healing({ ...aged, size: 3 }).opening).toBe(0);
    expect(healing({ ...aged, maintainedDays: undefined }).opening).toBe(0);
    expect(healing(aged, 'gel').opening).toBe(0);
    for (const finish of ['rigid', 'polymer'] as const) expect(healing(aged, finish).opening).toBe(1);
  });
  it('starts the removal clock separately and retains wear after replay and load', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const g = Game.create(content, 'city.new-in-town', { seed: 216, player: { name: 'Rae', age: 28, pronouns: 'they' } });
    const apply = (m: SkinMark) => setPlayerVisualLook(g, { skinMark1: encodeMark(m) });
    apply({ ...channel, kind: 'piercing', days: 180 });
    g.advance(61);
    apply(channel);
    g.advance(53);
    apply({ ...channel, angle: 49 });
    const expected = { ...channel, angle: 49, days: 53 / 1440 };
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    for (const world of [g, Game.load(content, g.save()).game]) expect(characterRigPaletteOf(world).skinMarks?.[0]).toEqual(expected);
  });
});

it('preserves generated hosts, full wear history and per-slot timing across save and replay', () => {
  const entry: SkinMark = {
    ...mark,
    kind: 'puncture',
    maintainedDays: 730,
    days: 730,
    angle: 359,
    size: 120,
    point: [4, 4, 4],
    anchor: { part: 'extension', host: 1295, face: 65535, b: 512 / 1023, c: 511 / 1023 },
  };
  const code = encodeMark(entry);
  expect(code.length).toBeLessThanOrEqual(48);
  expect(decodeMark(code)).toEqual(entry);
  expect(decodeMark(code.replace('^zz', '^00'))).toBeUndefined();
  expect(decodeMark(code.replace('^zz', '^??'))).toBeUndefined();
  const { content } = loadMods(
    BUNDLED_MODS,
    DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
  );
  const game = Game.create(content, 'city.new-in-town', { seed: 608, player: { name: 'Lee', age: 34, pronouns: 'they' } });
  const saved: SkinMark = { ...mark, anchor: { part: 'extension', host: 11, face: 381, b: 0.2, c: 0.3 } };
  setPlayerVisualLook(game, { speciesModel: 'fox', skinMark1: encodeMark(saved) });
  game.advance(60);
  setPlayerVisualLook(game, { speciesModel: 'fox', skinMark1: encodeMark({ ...saved, angle: 15 }), skinMark2: code });
  const marks = characterRigPaletteOf(game).skinMarks!;
  expect(marks[0]).toMatchObject({ days: 60 / 1440, angle: 15, anchor: { part: 'extension', host: 11 } });
  expect(marks[1]).toEqual(entry);
  expect(characterRigPaletteOf(Game.load(content, game.save()).game).skinMarks).toEqual(marks);
  const replay = Game.replay(content, game.log);
  expect(replay.unknown).toEqual([]);
  expect(replay.world).toEqual(game.world);
  const flags = replay.world.characters[game.player.id]!.flags;
  expect(visibleMarks(flags.visualLook as SkinLook, replay.world.time, flags.skinMarkStarts)).toEqual(marks);
});

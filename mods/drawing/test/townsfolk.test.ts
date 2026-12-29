import { describe, expect, it } from 'vitest';
import { Game, loadMods, Rng } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { setWorldPosition } from '@lifesim/mod-core-life';
import {
  drawingNow,
  drawingsNear,
  drawingsOf,
  drawMotif,
  fitWork,
  MOTIFS,
  SOMEBODY,
  TOOLS,
  TOWN,
  townDraws,
  unpackStrokes,
  WHERE,
  WORDS,
  type MotifDef,
  type WallWords,
} from '../src/index';

const make = (setting: string, options: Record<string, string | boolean> = {}, seed = 5) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  return Game.create(content, sc.id, { seed, player: { name: 'Alex', pronouns: 'they', age: 25 }, options });
};
const DAY = 1440;
const one = (game: Game, by: string, place: string, more: object = {}) => {
  const { strokes } = drawMotif(MOTIFS[0]!, Rng.fromSeed(1), TOOLS[0]!.colors, TOOLS[0]!.widths);
  const at = game.world.time;
  game.emit('drawing.town', { by, tool: 'chalk', place, w: 0.8, h: 0.75, strokes, what: 'a heart', at, until: at + 40, ...more });
  return drawingsOf(game.world).at(-1)!;
};
/** Steps outside with it an arm's length away. */
const found = (game: Game, n: number) => {
  setWorldPosition(game, { place: game.player.location, room: null, x: 10, z: 10, yaw: 0 });
  game.emit('drawing.found', { n, x: 10.5, y: 0.9, z: 9.5, face: 'z', w: 0.8, h: 0.75 });
};

describe('what people draw', () => {
  it('fits on a wall whatever it is drawn with, and is the same for the same dice', () => {
    const words = WORDS.flatMap((w) => w.lines);
    for (const m of MOTIFS)
      for (const t of TOOLS)
        for (const w of m.kind === 'note' || m.kind === 'tag' ? words : ['']) {
          const draw = () => drawMotif(m, Rng.fromSeed(9), t.colors, t.widths, w);
          const d = draw();
          expect(draw()).toEqual(d);
          expect(fitWork({ by: 'x', tool: t.id, x: 0, y: 0.6, z: 0, face: 'z', ...d }), `${m.id} ${t.id} ${w}`).not.toBeNull();
          for (const s of unpackStrokes(d.strokes)) expect(t.colors.includes(s.color) && t.widths.includes(s.width)).toBe(true);
        }
  });
  it('can say every word there is', () => {
    const { content } = make('city');
    for (const w of content.customRegistry<WallWords>('wall-words')!.all()) for (const l of w.lines) expect(l).toMatch(/^[A-Za-z0-9 .!?’,&:+-]+$/);
    const note = content.customRegistry<MotifDef>('drawing-motifs')!.get('note')!;
    // Something in the row the letters are in, above where the line under them goes.
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.!?’,&:+-')
      expect(
        unpackStrokes(drawMotif(note, Rng.fromSeed(2), [5], [1], c).strokes).some((k) => k.points.every((p) => p[1] < 0.75)),
        c,
      ).toBe(true);
  });
});

describe('a town that draws', () => {
  it('has some already when you come to it, and fitting ones', () => {
    for (const setting of ['city', 'aldermere', 'sunreach', 'wrenfield', 'farlight']) {
      const game = make(setting);
      game.advance(60);
      const all = drawingsOf(game.world);
      expect(all.length, setting).toBeGreaterThan(0);
      expect(all.every((d) => d.town && d.at < game.world.time)).toBe(true);
      if (setting === 'aldermere')
        expect(all.filter((d) => d.tool === 'spray' || d.tool === 'light' || /rocket|planet|Call/.test(d.what!))).toEqual([]);
    }
  });
  it('goes on drawing, by whoever is about, and stays within bounds', () => {
    const game = make('city');
    const seen = new Map<number, { by: string; there: boolean }>();
    for (let i = 0; i < 12 * 48; i++) {
      game.advance(30);
      for (const d of drawingsOf(game.world))
        if (!seen.has(d.n)) seen.set(d.n, { by: d.by, there: d.until! <= game.world.time || game.char(d.by).location === d.place });
      expect(drawingsOf(game.world).length).toBeLessThanOrEqual(40);
    }
    const later = [...seen].filter(([n]) => n > 14).map(([, v]) => v);
    expect(later.length).toBeGreaterThan(5);
    expect(later.every((v) => v.there)).toBe(true);
    expect(later.some((v) => v.by === SOMEBODY)).toBe(true);
    expect(later.some((v) => v.by !== SOMEBODY)).toBe(true);
    expect([...seen.values()].some((v) => v.by.startsWith('patrol.'))).toBe(false);
  });
  it('draws nothing when told not to, and never rolls the game’s own dice', () => {
    for (const off of [{ [TOWN]: false }, { [WHERE]: 'nobody' }] as Record<string, string | boolean>[]) {
      const game = make('city', off);
      game.advance(DAY * 2);
      expect(drawingsOf(game.world)).toEqual([]);
    }
    const own = make('city', { [WHERE]: 'own' });
    own.advance(DAY);
    expect(drawingsOf(own.world).every((d) => d.sign)).toBe(true);
    const game = make('city');
    const before = JSON.stringify(game.rng);
    townDraws(game);
    townDraws(game);
    expect(JSON.stringify(game.rng)).toBe(before);
  });
  it('is the same again from a save', () => {
    const game = make('city');
    game.advance(DAY);
    const again = Game.load(game.content, JSON.parse(JSON.stringify(game.save()))).game;
    for (const g of [game, again]) g.advance(DAY * 2);
    expect(drawingsOf(again.world)).toEqual(drawingsOf(game.world));
  });
  it('leaves alone what is closed, and a sign somebody who plays has painted', () => {
    const game = make('city', { [TOWN]: false });
    game.emit('drawing.closed', { place: 'oldtown.pub', closed: true });
    one(game, 'tom', 'oldtown.pub');
    expect(drawingsOf(game.world)).toEqual([]);
    for (const bad of [{ by: game.player.id }, { strokes: 'x' }, { until: game.world.time + 9999 }, { at: game.world.time + 5 }, { place: 'nowhere' }, { what: 3 }]) one(game, 'tom', 'oldtown.cafe', bad); // prettier-ignore
    expect(drawingsOf(game.world)).toEqual([]);
  });
});

describe('coming across one', () => {
  it('has a place on the wall from then on, and only once', () => {
    const game = make('city', { [TOWN]: false });
    const { n } = one(game, SOMEBODY, 'oldtown.cafe');
    game.emit('drawing.found', { n, x: Number.NaN, y: 0, z: 0, face: 'z', w: 1, h: 1 });
    expect(drawingsOf(game.world)[0]!.found).toBeUndefined();
    found(game, n);
    game.emit('drawing.found', { n, x: 99, y: 0.9, z: 9.5, face: 'x', w: 0.8, h: 0.75 });
    expect(drawingsOf(game.world)[0]).toMatchObject({ found: true, x: 10.5, face: 'z', what: 'a heart' });
  });
  it('can be scrubbed off, which whoever is still at it minds', () => {
    const game = make('city', { [TOWN]: false });
    const { n } = one(game, 'mara', 'oldtown.cafe');
    const key = `drawing.clean||${n}`;
    setWorldPosition(game, { place: game.player.location, room: null, x: 10, z: 10, yaw: 0 });
    // Nobody has seen where it is yet.
    expect(drawingsNear(game, game.player.id)).toEqual([]);
    found(game, n);
    expect(drawingNow(game.world, 'mara')?.n).toBe(n);
    game.relate('mara', game.player.id, { 'rel.affection': 20 });
    const liked = game.axis('mara', game.player.id, 'rel.affection');
    expect(game.perform(key).ok).toBe(true);
    expect(drawingsOf(game.world)).toEqual([]);
    expect(game.axis('mara', game.player.id, 'rel.affection')).toBeLessThan(liked);
  });
  it('can be praised, once', () => {
    const game = make('city', { [TOWN]: false });
    const { n } = one(game, 'mara', 'oldtown.cafe');
    found(game, n);
    const key = `drawing.praise||${n}`;
    const liked = game.axis('mara', game.player.id, 'rel.affection');
    expect(game.perform(key).ok).toBe(true);
    expect(game.axis('mara', game.player.id, 'rel.affection')).toBeGreaterThan(liked);
    expect(game.perform(key).ok).toBe(false);
  });
});

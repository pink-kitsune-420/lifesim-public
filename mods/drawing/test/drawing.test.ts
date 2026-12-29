import { describe, expect, it } from 'vitest';
import { Game, loadMods, WorldHost, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { chargeOf } from '@lifesim/mod-combat';
import { ofThisAge, setWorldPosition } from '@lifesim/mod-core-life';
import { areasAt, setLaw } from '@lifesim/mod-governments';
import {
  answerFor, COLORS, DRAW, drawingsOf, drawKey, fitWork, hiddenFrom, ITEMS, metresOf, MOST, MOST_POINTS, packStrokes, pointsIn, readyWork, SCRUBBER,
  strokesFit, thinOut, TOOLS, TOWN, TROUBLE, unpackStrokes, WHERE, whyNot, WIDTHS, type Drawing, type PenStroke, type Work,
} from '../src/index'; // prettier-ignore

const make = (setting: string, seed = 5, town = false) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  return Game.create(content, sc.id, { seed, player: { name: 'Alex', pronouns: 'they', age: 25 }, options: { [TOWN]: town } });
};
const LINE: PenStroke = { color: 5, width: 2, points: [[0.1, 0.1], [0.5, 0.9], [0.9, 0.1]] }; // prettier-ignore
const strokes = packStrokes([LINE]);
const work = (over: Partial<Work> = {}): Work => ({ by: 'x', tool: 'spray', x: 10, y: 0.4, z: 20, face: 'z', w: 2.6, h: 1.9, strokes, ...over });
const stand = (g: Game, x = 10, z = 21) => setWorldPosition(g, { place: g.player.location, room: null, x, z, yaw: 0 });
const put = (g: Game, over: Partial<Work> = {}) => g.emit('drawing.made', work({ by: g.player.id, ...over }));
const draw = async (g: Game, over: Partial<Work> = {}) => {
  const w = work({ ...over });
  readyWork(w);
  return g.performAsync(drawKey(w));
};
const other = (g: Game): Id => Object.values(g.world.places).find((p) => p.public && !p.hidden && p.owner !== g.player.id && areasAt(g, p.id).some((a) => !a.silent))!.id; // prettier-ignore

describe('strokes', () => {
  it('come out of the text as they went in', () => {
    const [back] = unpackStrokes(packStrokes([LINE]));
    expect(back!.color).toBe(5);
    expect(back!.width).toBe(2);
    back!.points.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(LINE.points[i]![0], 3);
      expect(y).toBeCloseTo(LINE.points[i]![1], 3);
    });
    expect(pointsIn(packStrokes([LINE, LINE]))).toBe(6);
    expect(metresOf(strokes, 1, 1)).toBeCloseTo(0.05 + 2 * Math.hypot(0.4, 0.8), 2);
  });
  it('drop the points nobody would miss, and keep the corners', () => {
    const many = Array.from({ length: 201 }, (_, i) => [i / 200, Math.abs(i - 100) / 100] as const);
    expect(thinOut(many)).toEqual([many[0], many[100], many[200]]);
    expect(thinOut([[0.3, 0.3]])).toHaveLength(1);
  });
  it('are refused when they are anything else, or too much', () => {
    for (const bad of [undefined, '', 5, 'A', 'AAA', '.', `${strokes}.`, '<script>', `_${strokes.slice(1)}`, `A9${strokes.slice(2)}`]) expect(strokesFit(bad), String(bad)).toBe(false);
    const long = (n: number) => packStrokes([{ ...LINE, points: Array.from({ length: n }, (_, i) => [i / n, 0.5] as const) }]);
    expect(strokesFit(long(MOST_POINTS))).toBe(true);
    expect(strokesFit(long(MOST_POINTS + 1))).toBe(false);
  });
}); // prettier-ignore

describe('what there is to draw with', () => {
  it('has a thing to buy, colours and widths that exist', () => {
    for (const t of TOOLS) {
      expect(
        ITEMS.some((i) => i.id === t.item),
        t.id,
      ).toBe(true);
      for (const c of t.colors) expect(COLORS[c], t.id).toMatch(/^#/);
      for (const k of t.widths) expect(WIDTHS[k], t.id).toBeGreaterThan(0);
    }
  });
  it('fits how far the world has got', () => {
    const sold = (setting: string) => {
      const g = make(setting);
      return ITEMS.filter((i) => ofThisAge(g, i)).map((i) => i.id);
    };
    expect(sold('city')).toContain('spray-paint');
    expect(sold('city')).not.toContain('charcoal-ochre');
    expect(sold('city')).not.toContain('light-pen');
    expect(sold('aldermere')).toEqual(expect.arrayContaining(['charcoal-ochre', 'drawing-chalk', 'paint-box', SCRUBBER]));
    expect(sold('aldermere')).not.toContain('spray-paint');
    expect(sold('farlight')).toContain('light-pen');
  });
});

describe('a drawing', () => {
  it('goes up where it was made, uses up what it was made with, and survives a save and a replay', async () => {
    const g = make('city');
    g.give(g.player.id, 'spray-paint', 1);
    stand(g);
    expect((await draw(g)).ok).toBe(true);
    const [d] = drawingsOf(g.world);
    expect(d).toMatchObject({ by: g.player.id, tool: 'spray', x: 10, z: 20, face: 'z', strokes });
    expect(g.char(g.player.id).flags.drawnWith).toMatchObject({ 'spray-paint': expect.any(Number) });
    expect(drawingsOf(Game.load(g.content, JSON.parse(JSON.stringify(g.save()))).game.world)).toEqual(drawingsOf(g.world));
  });
  it('is not made without the tool, from too far away, or from nothing', async () => {
    const g = make('city');
    stand(g);
    expect((await draw(g)).ok).toBe(false);
    g.give(g.player.id, 'spray-paint', 1);
    stand(g, 60, 60);
    await draw(g);
    expect(drawingsOf(g.world)).toHaveLength(0);
    stand(g);
    readyWork(null);
    g.perform(`${DRAW}||quick`);
    expect(drawingsOf(g.world)).toHaveLength(0);
  });
  it('makes room for new ones, but signs stay', () => {
    const g = make('city');
    const home = g.player.homeId!;
    put(g, { place: home, sign: true, w: 5.6, h: 0.6 });
    for (let i = 0; i < MOST + 10; i++) put(g, { x: i });
    expect(drawingsOf(g.world)).toHaveLength(MOST);
    expect(drawingsOf(g.world)[0]!.sign).toBe(true);
    // A place has one sign: the new one takes the place of the old.
    put(g, { place: home, sign: true, w: 5.6, h: 0.6 });
    expect(drawingsOf(g.world).filter((d) => d.sign)).toHaveLength(1);
  });
  it('is checked for everything that another computer could send', () => {
    expect(fitWork(work())).not.toBeNull();
    for (const bad of [
      null,
      'x',
      work({ x: NaN }),
      work({ w: 400 }),
      work({ h: 0 }),
      work({ y: 40 }),
      work({ face: 'up' as never }),
      work({ strokes: 'no' }),
      work({ place: 5 as never }),
    ])
      // prettier-ignore
      expect(fitWork(bad), JSON.stringify(bad)).toBeNull();
    expect(fitWork({ ...work(), extra: 'x'.repeat(9999) })).not.toHaveProperty('extra');
  });
});

describe('where one may draw', () => {
  it('is anywhere, unless the world or the owner says otherwise', () => {
    const g = make('city');
    const [me, home, theirs] = [g.player.id, g.player.homeId!, other(g)];
    expect(whyNot(g.world, me, theirs)).toBeNull();
    expect(whyNot(g.world, me, undefined)).toBeNull();
    expect(whyNot(g.world, me, theirs, true)).toMatch(/somebody else/);
    expect(whyNot(g.world, me, home, true)).toBeNull();
    g.setOption(WHERE, 'own');
    expect(whyNot(g.world, me, theirs)).toMatch(/yours/);
    expect(whyNot(g.world, me, undefined)).toMatch(/yours/);
    expect(whyNot(g.world, me, home)).toBeNull();
    g.setOption(WHERE, 'nobody');
    expect(whyNot(g.world, me, home)).toMatch(/switched off/);
    put(g);
    expect(drawingsOf(g.world), 'not even by sending it').toHaveLength(0);
  });
  it('is for each owner to say, and nobody can say it for them', () => {
    const { content } = make('city');
    const host = WorldHost.begin(content, content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!.id, { name: 'Ann', pronouns: 'she', age: 30 }, { seed: 4 }); // prettier-ignore
    const a = host.game.world.playerId;
    host.enter(a);
    const b = host.join({ name: 'Bo', pronouns: 'they', age: 31 });
    host.enter(b);
    const home = host.game.char(a).homeId!;
    // They share a flat; here it is only hers.
    delete host.game.world.places[home]!.sharers;
    const send = (who: Id, type: string, data: unknown) => host.change(who, { n: 1, minutes: 0, events: [{ type, data }] } as never);
    send(b, 'drawing.closed', { who: b, place: home, closed: true });
    expect(whyNot(host.game.world, b, home)).toBeNull();
    send(a, 'drawing.closed', { who: a, place: home, closed: true });
    expect(whyNot(host.game.world, b, home)).toMatch(/owner/);
    expect(whyNot(host.game.world, a, home)).toBeNull();
    send(b, 'drawing.made', work({ by: b, place: home }));
    expect(drawingsOf(host.game.world)).toHaveLength(0);
    expect(send(b, 'drawing.made', work({ by: a })), 'in somebody else’s name').toBe(false);
    send(b, 'drawing.made', work({ by: b }));
    expect(drawingsOf(host.game.world)).toHaveLength(1);
  });
});

describe('getting it off again', () => {
  const clean = (g: Game) => g.options(g.player.id, { action: 'drawing.clean' })[0];
  it('takes a brush and some time, and anybody can', () => {
    const g = make('city');
    put(g, { by: 'somebody.gone' });
    stand(g);
    expect(clean(g)).toMatchObject({ enabled: false });
    g.give(g.player.id, SCRUBBER, 1);
    expect(clean(g)!.minutes).toBeGreaterThanOrEqual(10);
    expect(g.perform(clean(g)!.key).ok).toBe(true);
    expect(drawingsOf(g.world)).toHaveLength(0);
  });
  it('takes only a wet hand for chalk, or the rain', () => {
    const g = make('city');
    put(g, { tool: 'chalk' });
    stand(g);
    expect(clean(g)).toMatchObject({ enabled: true });
    put(g);
    const rain = () => g.emit('flag.set', { key: 'weather', value: { id: 'rain', label: 'Rain', line: 'It rains.' } });
    for (let i = 0; i < 5; i++) {
      rain();
      g.advance(30);
    }
    expect(drawingsOf(g.world).map((d) => d.tool)).toEqual(['spray']);
  });
  it('or it is only hidden from whoever would rather not see it', () => {
    const g = make('city');
    put(g, { by: 'somebody.gone' });
    stand(g);
    const hide = () => g.perform(g.options(g.player.id, { action: 'drawing.hide' })[0]!.key);
    hide();
    expect(hiddenFrom(g, g.player.id)).toEqual([1]);
    expect(drawingsOf(g.world)).toHaveLength(1);
    hide();
    expect(hiddenFrom(g, g.player.id)).toEqual([]);
  });
});

describe('what comes of it', () => {
  const night = (seed: number, law?: Id, tool = 'spray') => {
    const g = make('city', seed);
    const place = other(g);
    if (law)
      setLaw(
        g,
        areasAt(g, place).find((a) => !a.silent)!,
        'walls',
        law,
      );
    g.emit('move', { who: g.player.id, to: place });
    put(g, { place, tool });
    return { g, d: drawingsOf(g.world).at(-1) as Drawing };
  };
  it('is a fine or a cell when somebody sees, and nothing when nobody does', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 24; seed++) {
      const { g, d } = night(seed);
      const how = answerFor(g, g.player.id, d, 25);
      seen.add(how);
      const charge = chargeOf(g, g.player.id);
      if (how === 'unseen') expect(charge).toBeNull();
      else expect(charge).toMatchObject({ caught: how === 'stopped', fine: expect.any(Number) });
      if (charge) expect(charge.fine).toBeGreaterThan(0);
    }
    expect([...seen].sort()).toEqual(['seen', 'stopped', 'unseen']);
  }, 60_000);
  it('is nothing on your own wall, where it is allowed, or with trouble switched off', () => {
    const g = make('city');
    put(g, { place: g.player.homeId! });
    expect(answerFor(g, g.player.id, drawingsOf(g.world)[0]!, 50)).toBe('lawful');
    const free = night(3, 'free');
    expect(answerFor(free.g, free.g.player.id, free.d, 50)).toBe('lawful');
    const off = night(3);
    off.g.setOption(TROUBLE, false);
    expect(answerFor(off.g, off.g.player.id, off.d, 50)).toBe('lawful');
  });
  it('costs less for chalk and more where it is a crime', () => {
    const fine = (law: Id, tool: string) => {
      for (let seed = 1; seed < 30; seed++) {
        const { g, d } = night(seed, law, tool);
        if (answerFor(g, g.player.id, d, 50) !== 'unseen') return chargeOf(g, g.player.id)!;
      }
      throw new Error('never seen');
    };
    const [chalk, spray, crime] = [fine('fined', 'chalk'), fine('fined', 'spray'), fine('cells', 'spray')];
    expect(chalk.fine).toBeLessThan(spray.fine);
    expect(crime.fine).toBeGreaterThan(spray.fine);
    expect(crime.hours).toBeGreaterThan(spray.hours);
  }, 60_000);
});

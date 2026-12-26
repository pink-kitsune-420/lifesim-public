import { describe, expect, it } from 'vitest';
import { cantPlace, fallsWith, frameId, framed, gableOver, homely, holdsUp, inOrder, roomsIn, stillUp, type Frame, type Placed } from '../src/frame';
import { READY } from '../src/house';

const reach = (p: Placed) => (p.kind === 'roof' ? 6 : p.kind === 'beam' ? 2 : 4);
const P = (kind: Placed['kind'], level: number, x: number, z: number, more: Partial<Placed> = {}): Placed => ({
  kind,
  level,
  x,
  z,
  part: kind,
  ...more,
});
/** Puts pieces up one after another, as somebody would, and minds what the rules say about each. */
function build(pieces: readonly Placed[], from: Frame = {}): Frame {
  const f: Record<string, Placed> = { ...from };
  for (const p of pieces) {
    expect(cantPlace(f, p, reach), frameId(p)).toBeNull();
    f[frameId(p)] = p;
  }
  return f;
}
const block = (kind: 'footing' | 'floor', level: number, x: number, z: number, w: number, d: number) =>
  Array.from({ length: w * d }, (_, i) => P(kind, level, x + (i % w), z + Math.floor(i / w)));
const ring = (level: number, x: number, z: number, w: number, d: number, open: Record<string, Placed['opening']> = {}) => {
  const out: Placed[] = [];
  const wall = (a: number, b: number, axis: 'x' | 'z') => {
    const opening = open[`${a}:${b}:${axis}`];
    out.push(P('wall', level, a, b, { axis, ...(opening ? { opening } : {}) }));
  };
  for (let i = 0; i < w; i++) for (const b of [z, z + d]) wall(x + i, b, 'x');
  for (let i = 0; i < d; i++) for (const a of [x, x + w]) wall(a, z + i, 'z');
  return out;
};
const hut = () =>
  build([...block('footing', 0, 0, 0, 4, 4), ...block('floor', 0, 0, 0, 4, 4), ...ring(0, 0, 0, 4, 4, { '1:4:x': 'door', '0:1:z': 'window' })]);

describe('a house as pieces', () => {
  const parts = { footing: 'a', floor: 'b', wall: 'c', inner: 'd', roof: 'e', stairs: 'g' };
  for (const r of READY)
    it(`can be taken from a drawing: ${r.id}`, () => {
      const f = framed({ ...r.plan, parts });
      // In their order, each one finds what it needs already there.
      build(inOrder(f).map(([, p]) => p));
      expect(stillUp(f, reach).size).toBe(Object.keys(f).length);
      expect(homely(f)).toBe(true);
      const rooms = roomsIn(f);
      expect(rooms.every((q) => q.closed && q.covered)).toBe(true);
      expect(rooms.length).toBe(new Set(r.plan.floors.flatMap((rows, l) => [...rows.join('')].map((k) => `${l}${k}`))).size);
    });

  it('refuses what nothing would hold, and says why', () => {
    expect(cantPlace({}, P('wall', 0, 0, 0, { axis: 'x' }), reach)).toMatch(/foundation/);
    expect(cantPlace({}, P('floor', 0, 0, 0), reach)).toMatch(/foundation/);
    const f = hut();
    expect(cantPlace(f, P('floor', 1, 6, 6), reach)).toMatch(/Nothing would hold it/);
    expect(cantPlace(f, P('wall', 0, 0, 0, { axis: 'x' }), reach)).toMatch(/already/);
    expect(cantPlace(f, P('beam', 0, 1, 2, { axis: 'x' }), () => 1)).toMatch(/both ends/);
    expect(cantPlace(f, P('floor', 1, 1, 1), () => 0)).toMatch(/Nothing would hold it/);
  });

  it('can have a porch on posts, a balcony and a low wall round it', () => {
    let f = build(block('floor', 1, 0, 0, 4, 4), hut());
    // One square past the wall holds, two do not.
    f = build([P('floor', 1, 4, 1)], f);
    expect(cantPlace(f, P('floor', 1, 5, 1), reach)).toMatch(/Nothing would hold it/);
    f = build([P('low', 1, 5, 1, { axis: 'z' })], f);
    f = build([...block('footing', 0, 0, 4, 2, 2), P('post', 0, 0, 6), P('post', 0, 2, 6), P('beam', 0, 0, 6, { axis: 'x' }), P('beam', 0, 1, 6, { axis: 'x' })], f); // prettier-ignore
    f = build([P('roof', 1, 0, 4, { to: 'n', step: 1 }), P('roof', 1, 0, 5, { to: 'n', step: 0 })], f);
    expect(fallsWith(f, frameId(P('post', 0, 2, 6)), reach).sort()).toEqual(['beam:0:0:6:x', 'beam:0:1:6:x', 'roof:1:0:4', 'roof:1:0:5']);
  });

  it('can be any shape, and finds its own rooms', () => {
    const f = build([
      ...block('footing', 0, 0, 0, 4, 2),
      ...block('footing', 0, 0, 2, 2, 3),
      ...block('floor', 0, 0, 0, 4, 2),
      ...block('floor', 0, 0, 2, 2, 3),
      ...ring(0, 0, 0, 4, 2).filter((p) => !(p.z === 2 && p.x < 2 && p.axis === 'x')),
      ...ring(0, 0, 2, 2, 3, { '0:5:x': 'door' }).filter((p) => !(p.z === 2 && p.axis === 'x')),
    ]);
    expect(roomsIn(f)).toMatchObject([{ closed: true, covered: false, doors: 1 }]);
    expect(roomsIn(f)[0]!.squares).toHaveLength(14);
    expect(homely(f)).toBe(false);
    const dry = build([...gableOver(0, 0, 4, 2, 1, 'r'), ...gableOver(0, 2, 2, 3, 1, 'r')], f);
    expect(homely(dry)).toBe(true);
    const { 'wall:0:3:0:x': _gap, ...open } = dry;
    expect(roomsIn(open)[0]!.closed).toBe(false);
  });

  it('brings down what stood on a piece that is taken out, and nothing else', () => {
    const f = build(gableOver(0, 0, 4, 4, 1, 'r'), hut());
    expect(fallsWith(f, 'floor:0:1:1', reach)).toEqual([]);
    const { 'wall:0:0:0:x': _w, ...rest } = f;
    expect(holdsUp(rest, f['roof:1:0:0']!, reach).length).toBeGreaterThan(0);
    expect(fallsWith(f, 'footing:0:0:0', reach)).toContain('floor:0:0:0');
  });

  it('leaves the floor open where stairs come up', () => {
    const f = build([P('stairs', 0, 1, 3, { to: 'n' })], hut());
    expect(cantPlace(f, P('floor', 1, 1, 2), reach)).toMatch(/stairs come up/);
    expect(cantPlace(f, P('floor', 1, 2, 2), reach)).toBeNull();
    const roofed = build(block('floor', 1, 0, 0, 4, 4), hut());
    expect(cantPlace(roofed, P('stairs', 0, 1, 3, { to: 'n' }), reach)).toMatch(/hit your head/);
  });
});

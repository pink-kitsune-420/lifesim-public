import { describe, it, expect } from 'vitest';
import type { SkinnedMesh } from 'three';
import {
  handoffTiming,
  sampleHandoff,
  registerOuterwearPath,
  outerwearPath,
  sleeveRoll,
  rigPaletteFromVisualSpec,
  type OuterwearDefinition,
} from '@lifesim/bundled';
import { handoffClock, positionHandoff } from '../src/lib/rig3d/garment-handoff';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';
import { characterRegistry } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { Registry, type Definition } from '../src/lib/studio/registry';

const coat: OuterwearDefinition = {
  version: 1,
  style: 'example.gift:short',
  item: 'wool-coat',
  name: 'short coat',
  closure: 'open',
  seconds: 2,
  reach: 0.22,
  fold: 1,
  sleeve: 0.48,
  gripHeight: -0.2,
  gripDepth: 0.52,
};
describe('Clothed handoff', () => {
  it('requires an explicit decision at contact even after a stalled frame', () => {
    const c = handoffClock();
    c.confirm();
    expect(c.advance(100)).toBe(0.08);
    for (let i = 0; i < 100; i++) c.advance(1);
    expect(c.time).toBe(handoffTiming.meet);
    expect(c.phase).toBe('waiting');
    expect(sampleHandoff(c.time)).toMatchObject({ offer: 1, receive: 1, share: 0, withdraw: 0 });
    c.confirm();
    for (let i = 0; i < 100; i++) c.advance(0.04);
    expect(c.phase).toBe('done');
    expect(c.time).toBe(handoffTiming.end);
    expect(sampleHandoff(c.time)).toMatchObject({ share: 1, withdraw: 1 });
    expect(() => c.advance(NaN)).toThrow();
    expect(() => sampleHandoff(Infinity)).toThrow();
  });
  it.each([2, 22, 37])('cancels irreversibly at frame %i', (n) => {
    const c = handoffClock();
    for (let i = 0; i < n; i++) {
      if (i === 23) c.confirm();
      c.advance(0.08);
    }
    const before = c.time;
    c.cancel();
    c.confirm();
    expect(c.advance(20)).toBe(before);
    expect(c.phase).toBe('cancelled');
  });
  it.each([
    ['100', '100'],
    ['87', '114'],
    ['114', '87'],
  ])('passes between live hand sockets at heights %s and %s', (first, second) => {
    const a = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'jacket', heightPct: first }), render);
    const b = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer', heightPct: second }), render);
    try {
      const pose = positionHandoff(a, b);
      const left = a.root.position.clone(),
        right = b.root.position.clone();
      const start = pose(0, 0);
      // Follow the clock through the slowest supported frames. The arm solver
      // blends from its previous pose and does not teleport between targets.
      const clock = handoffClock();
      let contact = start;
      for (let i = 0; i < 17; i++) contact = pose(clock.advance(0.08), 0.08);
      expect(clock.phase).toBe('waiting');
      clock.confirm();
      let last = contact;
      for (let i = 0; i < 22; i++) last = pose(clock.advance(0.08), 0.08);
      expect(clock.phase).toBe('done');
      expect(contact.gap).toBeLessThan(0.39);
      expect(contact.gap).toBeGreaterThan(0.1);
      expect(start.center.x).toBeLessThan(contact.center.x);
      expect(last.center.x).toBeGreaterThan(contact.center.x);
      expect(last.center.x).toBeCloseTo(last.receiver.x - 0.127);
      expect(a.root.position.equals(left) && b.root.position.equals(right)).toBe(true);
    } finally {
      a.dispose();
      b.dispose();
    }
  });
});
describe('Profile geometry', () => {
  it('bounds the grips and maps rolls into the remaining length', () => {
    for (const invalid of [
      { sleeve: 0.39 },
      { sleeve: 1.1 },
      { gripHeight: -0.33 },
      { gripHeight: NaN },
      { gripDepth: 0.7 },
      { gripDepth: Infinity },
    ])
      expect(() => registerOuterwearPath({ ...coat, ...invalid })).toThrow();
    const off = registerOuterwearPath(coat);
    try {
      const path = outerwearPath(coat.style);
      expect(sleeveRoll(path, 0)).toBeCloseTo(0.52);
      expect(sleeveRoll(path, 50)).toBeCloseTo(0.76);
      expect(sleeveRoll(path, 100)).toBe(1);
      expect(sleeveRoll(undefined, 50)).toBe(0.5);
    } finally {
      off();
    }
  });
  it('changes fitted sleeve vertices with no change to the authored cut', () => {
    const positions = (sleeve: number) => {
      const off = registerOuterwearPath({ ...coat, sleeve });
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: coat.style }), render);
      try {
        const geo = (rig.root.getObjectByName('torso_clothing') as SkinnedMesh).geometry;
        return Array.from(geo.getAttribute('position').array);
      } finally {
        rig.dispose();
        off();
      }
    };
    const full = positions(1),
      short = positions(0.48);
    expect(short.length).toEqual(full.length);
    expect(short.filter((v, i) => Math.abs(v - full[i]!) > 0.001).length).toBeGreaterThan(10);
    expect(positions(1)).toEqual(full);
  });
});
describe('Session registry refresh', () => {
  const style = 'lifesim.look.topStyle',
    left = 'lifesim.look.leftCuffPct',
    right = 'lifesim.look.rightCuffPct';
  const initial = { [style]: 'jacket', [left]: 0, [right]: 0 };
  it('retains undo, redo, preferences and the original baseline through provider changes', () => {
    let d = new StudioDocument(characterRegistry([]), initial);
    d.set(left, 43);
    d.set(right, 57);
    d.undo();
    d.selection.add(left);
    d.favorites.add(right);
    const history = d.history;
    const off = registerOuterwearPath(coat);
    try {
      const old = d;
      d = d.rebind(characterRegistry([]), d.current, initial);
      expect(old.history.bytes).toBe(0);
      expect(d.history).toEqual(history);
      expect(d.selection.has(left) && d.favorites.has(right)).toBe(true);
      expect(d.recent).toContain(right);
      d.redo();
      expect(d.read(right)).toBe(57);
    } finally {
      off();
    }
    d = d.rebind(characterRegistry([]), d.current, initial);
    d.undo();
    d.undo();
    expect(d.modified).toEqual([]);
    d.redo();
    expect(d.read(left)).toBe(43);
  });
  it('drops a missing option and its whole command, retaining independent newer and older edits', () => {
    const off = registerOuterwearPath(coat);
    let d = new StudioDocument(characterRegistry([]), initial);
    try {
      d.set(right, 10);
      d.set(left, 22);
      d.setMany({ [style]: coat.style, [left]: 44 });
      d.set(right, 65);
    } finally {
      off();
    }
    const bytes = d.history.bytes;
    d = d.rebind(characterRegistry([]), { ...initial, [left]: 44, [right]: 65 }, initial);
    expect(d.history.undo).toBe(2);
    expect(d.history.bytes).toBeLessThan(bytes);
    d.undo();
    expect(d.read(right)).toBe(10);
    d.undo();
    expect(d.read(right)).toBe(0);
    expect(d.read(left)).toBe(44);
  });
  const id = 'test.gift.length';
  const def: Definition = { id, label: 'Length', type: 'number', category: 'Body', owner: 'test.gift', default: 1, min: 0, max: 100, version: 1 };
  it('cancels a draft on in-place removal and cannot restore obsolete or re-owned values', () => {
    const r = new Registry();
    r.register(def);
    const other = 'test.gift.depth';
    const remove = r.register({ ...def, id: other });
    const d = new StudioDocument(r);
    d.set(id, 2);
    d.set(other, 5);
    d.begin('Drag');
    d.preview({ [id]: 6 });
    remove();
    expect(d.read(id)).toBe(2);
    expect(d.history.undo).toBe(1);
    const next = new Registry();
    next.register({ ...def, version: 2 });
    expect(d.rebind(next, d.current, {}).history.bytes).toBe(0);
  });
});

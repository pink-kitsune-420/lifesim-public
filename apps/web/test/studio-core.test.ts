import { describe, it, expect } from 'vitest';
import { Registry, type Definition } from '../src/lib/studio/registry';
import { StudioDocument, difference } from '../src/lib/studio/document';
import { axes, characterRegistry, project, applyPatch, prefix } from '../src/lib/studio/character';

const length = 'example.tail.length',
  kind = 'example.tail.kind';
const a: Definition = {
  id: length,
  owner: 'example.tail',
  type: 'number',
  category: 'Body',
  region: 'tail',
  label: 'Length',
  default: 25,
  min: 0,
  max: 100,
  keywords: ['reach'],
  affects: ['attachment'],
  animatable: true,
};
const b: Definition = { ...a, id: kind, label: 'Kind', type: 'boolean', min: undefined, max: undefined, default: false, private: true };
function setup(maxEntries = 10) {
  const r = new Registry();
  r.register(a, b);
  return new StudioDocument(r, { [length]: 30, 'unknown.data': true }, { maxEntries });
}
describe('Studio registry', () => {
  it('registers a group atomically, searches, groups and removes deterministically', () => {
    const r = new Registry();
    expect(() => r.register(a, a)).toThrow();
    expect(r.list()).toHaveLength(0);
    const remove = r.register(a, b);
    expect(r.list('reach tail', { animatable: true }).map((d) => d.id)).toEqual([kind, length]);
    expect(r.groups('region').get('tail')).toHaveLength(2);
    expect(r.groups('category').get('Body')).toHaveLength(2);
    expect(() => r.register(a)).toThrow();
    remove();
    expect(r.list()).toHaveLength(0);
  });
  it.each([{ min: 101 }, { id: 'unscoped' }, { step: 0 }, { max: NaN }, { version: 0 }, { default: 500 }, { label: '' }])(
    'rejects malformed definitions %j',
    (invalid) => expect(() => new Registry().register({ ...a, ...invalid })).toThrow(),
  );
  it('checks dependencies against the entire candidate', () => {
    const r = new Registry();
    r.register({ ...a, dependencies: [kind], available: (read) => (read(kind) ? undefined : 'Attach first') });
    const doc = new StudioDocument(r);
    expect(() => doc.set(length, 15)).toThrow('Missing');
    r.register(b);
    expect(() => doc.set(length, 15)).toThrow('Attach');
    doc.setMany({ [length]: 15, [kind]: true });
    expect(doc.read(length)).toBe(15);
    doc.undo();
    expect(doc.read(length)).toBe(25);
    expect(doc.read(kind)).toBe(false);
    doc.redo();
    expect(doc.read(length)).toBe(15);
    r.unregister(kind);
    expect(doc.history.undo).toBe(0);
    expect(() => doc.set(length, 10)).toThrow();
  });
});
describe('Studio sessions', () => {
  it('restores sparse properties, compares snapshots and separates originals and defaults', () => {
    const d = setup();
    const initial = d.snapshot();
    expect(d.read(kind)).toBe(false);
    d.setMany({ [length]: 15, [kind]: true });
    const clone = d.clone();
    d.reset(kind);
    expect(d.current[kind]).toBeUndefined();
    expect(clone.read(kind)).toBe(true);
    d.resetCategory('Body');
    expect(d.modified).toEqual([]);
    d.resetAll(true);
    expect(d.read(length)).toBe(25);
    d.restore(initial);
    expect(difference(d.current, initial.values)).toEqual([]);
    expect(StudioDocument.parse(d.registry, d.serialize()).current).toEqual(initial.values);
    expect(() => StudioDocument.parse(d.registry, '{"version":1,"values":{"bad.key":{}}}')).toThrow();
  });
  it('coalesces 200 previews, keeps the committed snapshot and branches after undo', () => {
    const d = setup();
    const changes: string[] = [];
    d.subscribe((c) => changes.push(c.phase));
    d.begin('drag');
    for (let i = 0; i < 200; i++) d.preview({ [length]: i % 100 });
    expect(d.snapshot().values[length]).toBe(30);
    d.commit();
    expect(d.history.undo).toBe(1);
    expect(d.read(length)).toBe(99);
    d.set(length, 99);
    expect(changes).toHaveLength(201);
    d.undo();
    expect(d.read(length)).toBe(30);
    d.redo();
    expect(d.read(length)).toBe(99);
    d.undo();
    d.set(length, 33);
    expect(d.history.redo).toBe(0);
  });
  it('cancels invalid previews and rejects invalid batches without partial effects', () => {
    const d = setup();
    for (let i = 0; i < 100; i++) {
      d.begin('drag');
      d.preview({ [length]: 1 });
      d.cancel();
    }
    d.begin('bad');
    d.preview({ [length]: 10 });
    expect(() => d.preview({ [length]: Infinity })).toThrow();
    expect(d.pending).toBeUndefined();
    expect(() => d.setMany({ [kind]: true, [length]: -1 })).toThrow();
    expect(d.read(kind)).toBe(false);
    expect(d.read(length)).toBe(30);
    expect(d.history.undo).toBe(0);
  });
  it('handles unavailable dependencies and private properties on selective paste', () => {
    const d = setup();
    d.set(kind, true);
    const p = d.copy();
    expect(p.values).toEqual({ [length]: 30 });
    p.values['missing.mod'] = 1;
    p.values[length] = 50;
    expect(d.inspect(p).missing).toEqual(['missing.mod']);
    expect(d.read(length)).toBe(30);
    d.paste(p, []);
    expect(d.read(length)).toBe(30);
    d.paste(p);
    expect(d.read(length)).toBe(50);
    d.undo();
    expect(d.read(length)).toBe(30);
    expect(() => d.paste({ ...p, version: 2 })).toThrow();
  });
  it('migrates older property values without running unknown code', () => {
    const d = setup(),
      p = d.copy();
    const r = new Registry();
    r.register({ ...a, version: 2, migrate: (v) => Number(v) * 2 });
    const newer = new StudioDocument(r);
    newer.paste(p);
    expect(newer.read(length)).toBe(60);
  });
  it('limits count and bytes across 100 edits and 1000 undo/redo pairs', () => {
    const d = setup(3);
    for (let i = 0; i < 100; i++) d.set(length, i);
    expect(d.history.undo).toBe(3);
    const bytes = d.history.bytes;
    for (let i = 0; i < 1000; i++) {
      d.undo();
      d.redo();
    }
    expect(d.history.bytes).toBe(bytes);
    d.clear();
    expect(d.history.bytes).toBe(0);
    const tiny = new StudioDocument(d.registry, {}, { maxBytes: 1 });
    tiny.set(length, 20);
    expect(tiny.history.undo).toBe(0);
  });
  it('projects all 40 numeric controls without consuming unrelated legacy fields', () => {
    const r = characterRegistry([]);
    expect(axes).toHaveLength(40);
    const s = { look: { heightPct: '96' }, fields: { 'external.mod:key': 'untouched' }, traits: {} };
    const d = new StudioDocument(r, project(r, s));
    const patch = Object.fromEntries(axes.map((k) => [prefix + k, r.get(prefix + k)!.max!]));
    d.setMany(patch);
    expect(d.modified).toHaveLength(40);
    const result = applyPatch(s, d.current);
    expect(result.look.heightPct).toBe('118');
    expect(result.fields).toEqual(s.fields);
    d.undo();
    expect(d.current).toEqual({ [prefix + 'heightPct']: 96 });
  });
});

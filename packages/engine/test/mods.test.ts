import { describe, expect, it } from 'vitest';
import { loadMods, resolveMods, satisfies, type ModDefinition } from '../src';

const mod = (id: string, extra: Partial<ModDefinition> = {}): ModDefinition => ({
  id,
  name: id.toUpperCase(),
  version: '1.0.0',
  setup: () => {},
  ...extra,
});

describe('semver', () => {
  it.each([
    ['1.2.3', '^1.0.0', true],
    ['2.0.0', '^1.0.0', false],
    ['0.1.5', '^0.1.0', true],
    ['0.2.0', '^0.1.0', false],
    ['1.2.9', '~1.2.0', true],
    ['1.3.0', '~1.2.0', false],
    ['1.0.0', '>=0.9 <2', true],
    ['3.0.0', '^1.0.0 || ^3.0.0', true],
    ['1.0.0', '*', true],
    ['banana', '*', false],
  ])('%s satisfies %s -> %s', (v, range, ok) => expect(satisfies(v, range)).toBe(ok));
});

describe('resolveMods', () => {
  it('orders dependencies first and auto-enables them', () => {
    const r = resolveMods([mod('city', { requires: { social: '^1.0.0' } }), mod('social', { requires: { core: '^1.0.0' } }), mod('core')], ['city']);
    expect(r.order.map((m) => m.id)).toEqual(['core', 'social', 'city']);
    expect(r.autoEnabled.sort()).toEqual(['core', 'social']);
    expect(r.problems).toEqual([]);
  });

  it('blocks a mod with a missing dependency, and everything that needs it', () => {
    const r = resolveMods([mod('a', { requires: { ghost: '*' } }), mod('b', { requires: { a: '*' } }), mod('c')], ['a', 'b', 'c']);
    expect(r.order.map((m) => m.id)).toEqual(['c']);
    expect(r.blocked.a).toMatch(/not installed/);
    expect(r.blocked.b).toMatch(/can't load/);
  });

  it('does not auto-enable when asked not to', () => {
    const r = resolveMods([mod('a', { requires: { b: '*' } }), mod('b')], ['a'], { autoEnableDependencies: false });
    expect(r.blocked.a).toMatch(/turned off/);
  });

  it('reports version mismatches', () => {
    const r = resolveMods([mod('a', { requires: { b: '^2.0.0' } }), mod('b')], ['a', 'b']);
    expect(r.problems[0]!.kind).toBe('version-mismatch');
    expect(r.order.map((m) => m.id)).toEqual(['b']);
  });

  it('reports conflicts and keeps the other mod', () => {
    const r = resolveMods([mod('a', { conflicts: ['b'] }), mod('b')], ['a', 'b']);
    expect(r.order.map((m) => m.id)).toEqual(['b']);
    expect(r.problems[0]!.kind).toBe('conflict');
  });

  it('detects cycles', () => {
    const r = resolveMods([mod('a', { loadAfter: ['b'] }), mod('b', { loadAfter: ['a'] }), mod('c')], ['a', 'b', 'c']);
    expect(r.order.map((m) => m.id)).toEqual(['c']);
    expect(r.problems.filter((p) => p.kind === 'cycle')).toHaveLength(2);
  });

  it('honours optional dependencies and loadAfter for ordering only', () => {
    const r = resolveMods([mod('city', { optional: { weather: '*' } }), mod('weather')], ['city', 'weather']);
    expect(r.order.map((m) => m.id)).toEqual(['weather', 'city']);
    const r2 = resolveMods([mod('city', { optional: { weather: '*' } }), mod('weather')], ['city']);
    expect(r2.order.map((m) => m.id)).toEqual(['city']);
  });

  it('reports unknown and duplicate mods', () => {
    const r = resolveMods([mod('a'), mod('a')], ['a', 'nope']);
    expect(r.problems.map((p) => p.kind).sort()).toEqual(['duplicate', 'unknown']);
  });
});

describe('loadMods', () => {
  it('runs setup in order, isolates failures and skips dependents', () => {
    const calls: string[] = [];
    const { content } = loadMods(
      [
        mod('base', { setup: () => void calls.push('base') }),
        mod('broken', {
          requires: { base: '*' },
          setup: () => {
            throw new Error('boom');
          },
        }),
        mod('needs-broken', { requires: { broken: '*' }, setup: () => void calls.push('needs-broken') }),
        mod('fine', { requires: { base: '*' }, setup: () => void calls.push('fine') }),
      ],
      ['base', 'broken', 'needs-broken', 'fine'],
    );
    expect(calls).toEqual(['base', 'fine']);
    expect(content.mods.map((m) => m.id)).toEqual(['base', 'fine']);
    expect(content.problems.map((p) => [p.mod, p.kind])).toEqual([
      ['broken', 'setup-failed'],
      ['needs-broken', 'disabled-dependency'],
    ]);
  });

  it('refuses duplicate ids unless overriding, and lets dependents use custom registries and patches', () => {
    const { content } = loadMods(
      [
        mod('jobs', {
          setup(api) {
            api.defineRegistry<{ id: string; pay: number }>('jobs');
            api.item({ id: 'coffee', label: 'Coffee', tags: [] });
          },
        }),
        mod('city', {
          requires: { jobs: '*' },
          setup(api) {
            api.registry<{ id: string; pay: number }>('jobs').add({ id: 'barista', pay: 12 });
            api.item({ id: 'coffee', label: 'Better coffee', tags: [] }, { override: true });
            api.patch('item', 'coffee', (d) => ({ ...d, price: 3 }));
          },
        }),
        mod('clash', { requires: { jobs: '*' }, setup: (api) => api.item({ id: 'coffee', label: 'x', tags: [] }) }),
      ],
      ['jobs', 'city', 'clash'],
    );
    expect(content.customRegistry('jobs')!.get('barista')).toEqual({ id: 'barista', pay: 12 });
    expect(content.items.get('coffee')).toMatchObject({ label: 'Better coffee', price: 3 });
    expect(content.problems.find((p) => p.mod === 'clash')?.message).toMatch(/already registered by "city"/);
  });

  it('errors clearly when a registry is used without its mod', () => {
    const { content } = loadMods([mod('lonely', { setup: (api) => void api.registry('jobs') })], ['lonely']);
    expect(content.problems[0]!.message).toMatch(/registry "jobs" does not exist/);
  });
});

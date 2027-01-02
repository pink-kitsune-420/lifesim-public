// `npm run check` picks the tests that go with a change. If it overlooks some, nobody notices, so it is tested itself.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALWAYS, AREAS, BROAD } from '../../../scripts/check/areas.mjs';
import { distances, graphOf, kinship, pickSpecs, within } from '../../../scripts/check/pick.mjs';

const root = resolve(import.meta.dirname, '../../..');
const specs = readdirSync(resolve(root, 'e2e'))
  .filter((f) => f.endsWith('.spec.ts'))
  .map((f) => f.slice(0, -8));

describe('the areas', () => {
  it('have a place for every browser test', () => {
    expect(specs.filter((s) => !Object.values(AREAS).some((a) => a.specs.test(s)))).toEqual([]);
  });
  it('each have browser tests', () => {
    for (const [id, a] of Object.entries(AREAS))
      expect(
        specs.some((s) => a.specs.test(s)),
        id,
      ).toBe(true);
  });
  it('name only tests that are there', () => {
    for (const s of ALWAYS) expect(specs).toContain(s);
    for (const f of BROAD) expect(existsSync(resolve(root, f)), f).toBe(true);
  });
});

describe('who uses whom', () => {
  const text: Record<string, string> = {
    'a/one.ts': 'export const one = 1;',
    'a/two.ts': 'export function two() {}',
    'a/index.ts': "export * from './one';\nexport { two as zwei } from './two';",
    'a/uses-one.ts': "import { one } from './index';\nexport const more = one;",
    'a/uses-two.ts': "import {\n  zwei,\n} from './index';",
    'a/far.ts': "import { more } from './uses-one';",
    'a/late.ts': "const it = await import('./two');",
  };
  const usedBy = graphOf(root, Object.keys(text), (f) => text[f]!);
  it('looks through a file that only passes things on', () => {
    expect([...usedBy.get('a/one.ts')!]).toEqual(['a/uses-one.ts']);
    expect([...usedBy.get('a/two.ts')!].sort()).toEqual(['a/late.ts', 'a/uses-two.ts']);
  });
  it('counts the steps', () => {
    const far = distances(usedBy, ['a/one.ts']);
    expect(far.get('a/uses-one.ts')).toBe(1);
    expect(far.get('a/far.ts')).toBe(2);
    expect(far.has('a/uses-two.ts')).toBe(false);
  });
});

describe('choosing', () => {
  it('a rare word says more than a common one', () => {
    const kin = kinship(['game', 'wardrobe'], new Map([['x', 'game wardrobe'], ['y', 'game'], ['z', 'game']])); // prettier-ignore
    expect(kin.get('x')!).toBeGreaterThan(4 * kin.get('y')!);
  });
  it('always takes what was changed, and the best even if they are slow', () => {
    const t = (file: string, score: number, seconds: number, must = false) => ({ file, score, seconds, must });
    const { picked, left } = within([t('changed', 0, 90, true), t('best', 5, 40), t('slow', 4, 40), t('quick', 1, 2)], 200, 30, 1);
    expect(picked.map((p) => p.file).sort()).toEqual(['best', 'changed', 'quick']);
    expect(left.map((p) => p.file)).toEqual(['slow']);
  });
  it('the browser tests of the part with the most changes come first', () => {
    const list = ['e2e/hands.spec.ts', 'e2e/talk.spec.ts', 'e2e/smoke.spec.ts'];
    const { picked } = pickSpecs({
      specs: list,
      changed: ['apps/web/src/lib/world/hands-on.ts', 'apps/web/src/lib/world/hands.svelte.ts', 'mods/narrator/src/act.ts'],
      words: new Set(),
      texts: new Map(list.map((f) => [f, ''])),
      seconds: 60,
      times: {},
    });
    expect(picked.map((p) => p.file)).toEqual(['e2e/hands.spec.ts', 'e2e/talk.spec.ts', 'e2e/smoke.spec.ts']);
  });
});

import { expect, it } from 'vitest';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod } from '../src';

it('a pack scenario can name the views it is made for', () => {
  const scenario = { id: 'tiny.start', label: 'Tiny', description: 'A small start.', startPlace: 'oldtown.cafe', startingMoney: 100 };
  const pack = {
    format: 'lifesim-pack',
    id: 'tiny',
    name: 'Tiny',
    version: '1.0.0',
    scenarios: [
      { ...scenario, views: ['side-2d', 'vn'] },
      { ...scenario, id: 'tiny.any' },
    ],
  };
  const read = packToMod(pack);
  if (!read.ok) throw new Error(JSON.stringify(read.errors));
  const { content } = loadMods([...BUNDLED_MODS, read.mod], [...DEFAULT_MODS, 'tiny']);
  expect(content.scenarios.get('tiny.start')?.views).toEqual(['side-2d', 'vn']);
  expect(content.scenarios.get('tiny.any')?.views).toBeUndefined();
});

it('a pack item can say how big it is and what it looks like', () => {
  const item = { id: 'tiny.radio', label: 'Radio', tags: ['sold:groceries'], size: 'medium', shape: 'box' };
  const pack = (extra: object) => ({ format: 'lifesim-pack', id: 'tiny', name: 'Tiny', version: '1.0.0', items: [{ ...item, ...extra }] });
  const read = packToMod(pack({}));
  if (!read.ok) throw new Error(JSON.stringify(read.errors));
  const { content } = loadMods([...BUNDLED_MODS, read.mod], [...DEFAULT_MODS, 'tiny']);
  expect(content.items.get('tiny.radio')).toMatchObject({ size: 'medium', shape: 'box' });
  expect(packToMod(pack({ size: 'enormous' })).ok).toBe(false);
});

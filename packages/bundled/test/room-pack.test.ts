import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod, roomStartersOf } from '../src';

// The example in the modding guide is one that works.
const guide = readFileSync(new URL('../../../docs/MODDING.md', import.meta.url), 'utf8');
const example = () => JSON.parse(guide.split('### Room templates')[1]!.split('```json')[1]!.split('```')[0]!) as Record<string, never>;

it('a pack adds ready rooms, as the guide says', () => {
  const made = packToMod(example());
  if (!made.ok) throw new Error(made.errors.join('\n'));
  const { content } = loadMods([...BUNDLED_MODS, made.mod], [...DEFAULT_MODS, made.mod.id]);
  const room = roomStartersOf(content).find((t) => t.id === 'crystal-rooms.study');
  expect(room).toMatchObject({ name: 'Crystal study', kits: ['medieval'] });
  expect(room!.layout.pieces.map((p) => p.of)).toEqual(['desk', 'chair']);
});
it('says what is wrong with a room that can’t be read', () => {
  const bad = example() as unknown as { roomTemplates: { layout: unknown }[] };
  bad.roomTemplates[0]!.layout = { w: 'wide' };
  const made = packToMod(bad);
  expect(made.ok).toBe(false);
  if (!made.ok) expect(made.errors.join()).toContain('roomTemplates[0]');
});

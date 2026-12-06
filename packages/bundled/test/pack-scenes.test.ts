import { expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod } from '../src';
import pack from '../../../examples/packs/postcard.json';
it('plays a saved choice to an ending once and replays without presentation', () => {
  const checked = packToMod(pack);
  if (!checked.ok) throw Error(checked.errors.join(', '));
  const content = loadMods([...BUNDLED_MODS, checked.mod], [...DEFAULT_MODS, checked.mod.id]).content;
  let g = Game.create(content, 'city.cafe-visit', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  function run(key: string) {
    expect(g.perform(key).ok, key).toBe(true);
  }
  run('postcard.mystery||');
  run('story.choose||skip');
  expect(g.world.flags.story).toMatchObject({ step: 'postcard' });
  g = Game.load(content, g.save()).game;
  run('story.choose||choice-1');
  run('story.choose||finish');
  run('postcard.mystery||');
  run('story.choose||skip');
  run('story.choose||choice-1');
  run('story.choose||finish');
  expect(g.log.filter((e) => e.type === 'flag.set' && (e.data as { key: string }).key === 'scene.reward.postcard.mystery')).toHaveLength(1);
  expect(Game.replay(content, g.log).world).toEqual(g.world);
});

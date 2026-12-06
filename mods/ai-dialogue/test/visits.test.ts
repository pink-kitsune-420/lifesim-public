import { expect, it } from 'vitest';
import { Game, hm, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { activeTalk } from '../src';
import { moveTo } from './scenes';

it.each([
  ['city', 'city.new-in-town', 'riverside.flat', 'mara', 'meal', 'dinner'],
  ['city', 'city.new-in-town', 'oldtown.library', 'elif', 'read', 'page'],
  ['town', 'town.cottage', 'harbour.quay', 'kai', 'boats', 'boat'],
])('a shared visit to %s at %s / %s leaves a memory with its companion', (setting, scenario, location, who, activity, topic) => {
  const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS)).content;
  const g = Game.create(content, scenario, { seed: 1, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  g.advance(hm(11) - g.world.time);
  const place = activity === 'meal' ? g.player.homeId! : location;
  for (const id of [g.player.id, who]) moveTo(g, id, place);
  const scene = Game.load(content, g.save()).game;
  const startTime = scene.world.time;
  const key = `scene.visit|${who}|${activity}`;
  expect(scene.perform(key).ok).toBe(true);
  expect(scene.world.time - startTime).toBe(activity === 'meal' ? 5 : 10);
  expect(scene.memoriesOf(who, 'player').some((m) => m.kind === 'visit:' + activity)).toBe(true);
  expect(Game.replay(content, scene.log).world).toEqual(scene.world);
  expect(g.perform(`talk.start|${who}|`).ok).toBe(true);
  const offered = activeTalk(g)!.suggestions[0]!.text;
  expect(g.perform(`talk.say|${who}|s0`).ok).toBe(true);
  expect(activeTalk(g)!.lines.at(-2)!.text).toBe(offered);
  expect(g.perform(`talk.visit|${who}|${activity}`).ok).toBe(true);
  const loaded = Game.load(content, g.save()).game;
  expect(loaded.memoriesOf(who, 'player').some((m) => m.kind === 'visit:' + activity)).toBe(true);
  expect(loaded.perform(`talk.start|${who}|`).ok).toBe(true);
  expect(activeTalk(loaded)!.suggestions[0]!.text.toLowerCase()).toContain(topic);
  expect(Game.replay(content, loaded.log).world).toEqual(loaded.world);
});

import { expect, it } from 'vitest';
import { Game, SLOTS } from '@lifesim/engine';
import { moveTo, start } from './scenes';
import { activeTalk } from '../src';

it.each(['mara', 'jonas'])('previews then commits one café break with %s', (who) => {
  const g = start();
  moveTo(g, 'player', 'oldtown.cafe');
  moveTo(g, who, 'oldtown.cafe');
  g.perform(`talk.start|${who}|`);
  const key = `talk.activity|${who}|coffee`;
  const money = () => g.stat('player', 'money');
  const t = g.world.time,
    cash = money(),
    n = g.log.length;
  const panel = g.panels(SLOTS.dialog, { viewer: 'player' });
  expect(JSON.stringify(panel)).toContain('Share a coffee');
  expect([g.log.length, g.world.time, money()]).toEqual([n, t, cash]);
  expect(g.perform(key).ok).toBe(true);
  expect(g.perform(key).ok).toBe(false);
  expect([g.world.time, money()]).toEqual([t + 5, cash - 3]);
  expect(activeTalk(g)).toBeUndefined();
  expect(g.world.flags.story).toMatchObject({ with: who, step: 'cups' });
  expect(Game.replay(g.content, g.log).world).toEqual(g.world);
});
it('rechecks cost, alternatives and presence before a shared purchase', () => {
  const g = start();
  moveTo(g, 'player', 'oldtown.cafe');
  g.perform('talk.start|mara|');
  g.addStats('player', { money: -g.stat('player', 'money') });
  expect(g.perform('talk.activity|mara|coffee').reason).toMatch(/€3/);
  expect(g.options().find((o) => o.key === 'talk.activity|mara|game')?.enabled).toBe(true);
  moveTo(g, 'mara', 'oldtown.library');
  const time = g.world.time;
  expect(g.perform('talk.activity|mara|game').ok).toBe(false);
  expect(g.world.time).toBe(time);
  expect(activeTalk(g)).toBeUndefined();
  expect(g.world.flags.story).toBeFalsy();
});

it('only commits a scene choice while the original companion and price are still available', () => {
  const g = start();
  for (const id of ['player', 'jonas', 'mara']) moveTo(g, id, 'oldtown.cafe');
  const scene = () =>
    g.panels(SLOTS.activities, { viewer: 'player' }).flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])));
  const coffee = scene().find((c) => c.label === 'Share a coffee')!;
  const jonas = coffee.companions.find((c) => c.who === 'jonas')!;
  const mara = coffee.companions.find((c) => c.who === 'mara')!;
  moveTo(g, 'jonas', 'oldtown.library');
  expect(g.perform(jonas.key).ok).toBe(false);
  g.addStats('player', { money: -g.stat('player', 'money') });
  const before = [g.world.time, g.log.length];
  expect(g.perform(mara.key).reason).toContain('€3');
  expect([g.world.time, g.log.length]).toEqual(before);
  const game = scene().find((c) => c.label === 'Play checkers')!;
  expect(game.price).toBe('Free');
  const checkers = game.companions.find((c) => c.who === 'mara')!;
  expect(g.perform(checkers.key).ok).toBe(true);
  expect(g.perform(checkers.key).ok).toBe(false);
  expect(g.world.flags.story).toMatchObject({ with: 'mara', step: 'board' });
  expect(Game.replay(g.content, g.log).world).toEqual(g.world);
});

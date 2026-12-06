import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS } from '@lifesim/bundled';
import { activeTalk } from '../src';
import { at, know, moveTo, start } from './scenes';

const opening = 'Did you sketch this café?';
const callback = 'How did the sketch turn out?';
function speak(g: Game, npc: string, input: string) {
  expect(g.perform(`talk.type|${npc}|`, undefined, { input }).ok).toBe(true);
  return activeTalk(g)!.lines.at(-1)!.text;
}
function talk(g: Game, npc: string) {
  moveTo(g, 'player', g.char(npc).location);
  expect(g.perform(`talk.start|${npc}|`).ok).toBe(true);
  return activeTalk(g)!.suggestions.map((s) => s.text);
}
describe('the sketch conversation', () => {
  it('only remembers an exchange with this player and artist, across visits and saves', () => {
    const g = start();
    expect(talk(g, 'mara')).not.toContain(callback);
    speak(g, 'mara', 'How are the coffees?');
    expect(speak(g, 'mara', callback)).toMatch(/which sketch/i);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'talk:sketch')).toBe(false);
    expect(speak(g, 'mara', opening)).toMatch(/sketch|draw/i);
    const lines = activeTalk(g)!.suggestions;
    expect(lines).toHaveLength(2);
    expect(g.perform('talk.say|mara|s0').ok).toBe(true);
    expect(activeTalk(g)!.lines.at(-2)!.text).toBe(lines[0]!.text);
    expect(g.perform('talk.leave|mara|').ok).toBe(true);
    const loaded = Game.load(g.content, JSON.parse(JSON.stringify(g.save()))).game;
    expect(talk(loaded, 'mara')).toContain(callback);
    expect(speak(loaded, 'mara', callback)).toMatch(/chair/i);
    loaded.perform('talk.leave|mara|');
    expect(talk(loaded, 'jonas')).not.toContain(callback);
    expect(speak(loaded, 'jonas', opening)).toMatch(/wasn.t mine/i);
    expect(Game.replay(loaded.content, loaded.log).world).toEqual(loaded.world);
  });
  it('answers as a stranger, an acquaintance and someone on shift, with distinct replies to either suggestion', () => {
    const answers = [false, true].map((known) => {
      const g = start();
      at(g, 0, 16);
      if (known) know(g, 'mara', 'player');
      talk(g, 'mara');
      return speak(g, 'mara', opening);
    });
    expect(answers[0]).not.toBe(answers[1]);
    const replies = [0, 1].map((i) => {
      const g = start();
      talk(g, 'mara');
      expect(speak(g, 'mara', opening)).toMatch(/shift|counter/i);
      g.perform(`talk.say|mara|s${i}`);
      return activeTalk(g)!.lines.at(-1)!.text;
    });
    expect(replies[0]).not.toBe(replies[1]);
  });
});

it.each(['mara', 'jonas'])('quotes the local pastry menu to a shopper asking %s', (npc) => {
  const g = start();
  moveTo(g, npc, 'oldtown.cafe');
  talk(g, npc);
  expect(speak(g, npc, 'Which pastry costs the least?')).toMatch(/pastry.*€2.90/i);
  const library = start();
  moveTo(library, npc, 'oldtown.library');
  talk(library, npc);
  expect(speak(library, npc, 'Which pastry costs the least?')).toMatch(/no pastr|don.t see any pastr/i);
});

it('compares tagged sale items at this venue, even for a visitor with no money', () => {
  const { content } = loadMods(
    [
      ...BUNDLED_MODS,
      {
        id: 'test-bakery',
        name: 'Test bakery',
        version: '1.0.0',
        setup(api) {
          api.item({ id: 'test-bakery.tart', label: 'Small tart', price: 1.4, tags: ['pastry', 'sold:cafe'] });
          api.item({ id: 'test-bakery.other', label: 'Market tart', price: 0.5, tags: ['pastry', 'sold:groceries'] });
        },
      },
    ],
    ['city', 'ai-dialogue', 'test-bakery'],
  );
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', age: 24, pronouns: 'they' } });
  g.addStats('player', { money: -g.stat('player', 'money') });
  moveTo(g, 'elif', 'oldtown.cafe');
  talk(g, 'elif');
  expect(speak(g, 'elif', 'Which pastry costs the least?')).toMatch(/menu says the small tart is €1\.40/);
});

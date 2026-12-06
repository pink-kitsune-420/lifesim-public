import { describe, expect, it } from 'vitest';
import { Game, loadMods, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// B-009: a narrated line that opens with the speaker's name is not labelled with it again.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;

describe('B-009: talk transcript labels', () => {
  it('"Mara Kovač checks the time." has no speaker label; a spoken line keeps one', () => {
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.emit('move', { who: 'mara', to: 'oldtown.cafe' });
    g.setRelFlag('player', 'mara', 'knowsName', true);
    g.perform(g.options().find((o) => o.actionId === 'talk.start' && o.target === 'mara')!.key);
    const name = g.displayName('player', 'mara');
    for (const text of [`${name} checks the time.`, '"Busy morning."'])
      g.emit('talk.line', { line: { by: 'mara', text, t: g.world.time, source: 'template' } });
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' }).find((p) => p.id.startsWith('talk'))!;
    const lines = (panel.blocks.find((b) => b.type === 'lines') as { lines: { speaker: string; text: string }[] }).lines;
    expect(lines.at(-2)).toMatchObject({ speaker: '', text: `${name} checks the time.` });
    expect(lines.at(-1)).toMatchObject({ speaker: name, text: '"Busy morning."' });
  });
});

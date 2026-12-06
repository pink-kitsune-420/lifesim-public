import { describe, expect, it } from 'vitest';
import { SLOTS, type PanelBlock } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { at, content, know, moveTo, start } from './scenes';

// T-1204: the Talk dialog says who you're with, how they seem, and the time, which moves as you talk.
const header = (g: ReturnType<typeof start>) => {
  const p = g.panels(SLOTS.dialog, { viewer: 'player' }).find((x) => x.id === 'talk.dialog')!;
  return p.blocks[0] as Extract<PanelBlock, { type: 'person' }>;
};

describe('the talk dialog header', () => {
  it('names them, says how they seem, and shows the clock moving line by line', () => {
    const g = start(1);
    setProvider(content, null);
    at(g, 0, 10);
    know(g, 'player', 'mara');
    moveTo(g, 'player', 'oldtown.cafe');
    g.perform(g.options().find((o) => o.actionId === 'talk.start' && o.target === 'mara')!.key);
    const first = header(g);
    expect(first).toMatchObject({ type: 'person', who: 'mara', name: 'Mara Kovač', note: 'Just started', initials: 'MK' });
    expect(first.mood).toMatch(/^Seems (great|good|okay|low|miserable)\.$/);
    expect(first.clock).toMatch(/^\d\d:\d\d$/);
    for (let i = 0; i < 3; i++) g.perform(g.options().find((o) => o.actionId === 'talk.say' && o.enabled)!.key);
    const later = header(g);
    expect(later.clock).not.toBe(first.clock);
    expect(later.note).toMatch(/^Talking for \d+ min$/);
  });
});

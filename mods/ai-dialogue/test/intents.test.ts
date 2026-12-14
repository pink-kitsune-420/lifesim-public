import { describe, expect, it } from 'vitest';
import { SLOTS } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { activeTalk, menuFor } from '../src';
import { FakeProvider, followUp } from './fake';
import { content, know, moveTo, start } from './scenes';

// T-206: the model may pick `do` from the scene's real action menu; anything else becomes a wish.
function friends() {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  know(g, 'mara', 'player');
  g.relate('mara', 'player', { 'rel.familiarity': 40, 'rel.affection': 30 });
  return g;
}

describe('the action menu', () => {
  it('lists only enabled options with this person that can be offered, in their words', () => {
    const g = friends();
    g.perform('talk.start|mara|');
    const menu = menuFor(g, 'player', 'mara');
    expect(menu.find((m) => m.key === 'social.ask-number|mara|')!.label).toBe('swap phone numbers');
    // Player-side actions (compliments, small talk) are not something she would suggest.
    expect(menu.some((m) => m.key.startsWith('social.compliment') || m.key.startsWith('social.chat'))).toBe(false);
    expect(menu.every((m) => m.key.split('|')[1] === 'mara')).toBe(true);
    expect(menu.some((m) => m.key.startsWith('talk.'))).toBe(false);
    for (const m of menu) expect(g.options().find((o) => o.key === m.key)!.enabled).toBe(true);
  });

  it('with a minor, romantic options never reach the menu', () => {
    const g = friends();
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = { ...structuredClone(g.char('elif')), id: 'kid', name: 'Kid', age: 16, location: 'oldtown.cafe' };
    g.perform('talk.start|kid|');
    expect(menuFor(g, 'player', 'kid').some((m) => content.actions.get(m.key.split('|')[0]!)?.romantic)).toBe(false);
  });
});

describe('offers and wishes', () => {
  it('the schema asks for do and wish right after the line itself (constrained decoding follows field order)', async () => {
    const g = friends();
    const fake = new FakeProvider();
    setProvider(content, fake);
    await g.performAsync('talk.start|mara|');
    const schema = fake.requests[0]!.schema as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(schema.properties)).toEqual(['say', 'tone', 'intent', 'do', 'wish', 'heard']);
    expect(schema.required).toEqual(expect.arrayContaining(['do', 'wish']));
    setProvider(content, null);
  });

  it('an on-menu pick becomes an offer; accepting runs it through the engine, invited', async () => {
    const g = friends();
    const fake = new FakeProvider((req) => {
      const listed = req.messages.at(-1)!.content.includes('- swap phone numbers');
      return listed ? { say: 'Here, let me give you my number.', do: 'swap phone numbers' } : {};
    });
    setProvider(content, fake);
    await g.performAsync('talk.start|mara|');
    await g.performAsync('talk.say|mara|s0');
    const line = activeTalk(g)!.lines.at(-1)!;
    expect(line.offer).toMatchObject({ key: 'social.ask-number|mara|' });
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    const offer = panel.blocks.find((b) => b.type === 'actions' && b.label === 'Mara Kovač suggests');
    expect(offer).toBeDefined();
    expect(offer!.type === 'actions' && offer!.actions[0]).toMatchObject({ key: 'social.ask-number|mara|', enabled: true, invited: true });
    // Accept: runs through the engine with the invited hint, which makes a yes very likely.
    const r = await g.performAsync('social.ask-number|mara|', undefined, { invited: true });
    expect(r.ok).toBe(true);
    expect(g.rel('player', 'mara').flags.hasNumber).toBe(true);
    // The offer is gone once the option is.
    const after = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    expect(after.blocks.some((b) => b.type === 'actions' && b.label === 'Mara Kovač suggests')).toBe(false);
    setProvider(content, null);
  });

  it('a pick outside the menu fails the schema; the line is kept without an offer', async () => {
    const g = friends();
    setProvider(content, new FakeProvider(() => ({ say: 'Come with me to the roof.', do: 'go to the roof' })));
    await g.performAsync('talk.start|mara|');
    const line = activeTalk(g)!.lines.at(-1)!;
    expect(line.source).toBe('ai');
    expect(line.offer).toBeUndefined();
    setProvider(content, null);
  });

  it('off-menu wishes become a note and a memory; invented places in a wish are dropped', async () => {
    const g = friends();
    let wish = 'paint the river together some evening';
    setProvider(content, new FakeProvider(() => ({ say: 'You know what I would love?', wish })));
    await g.performAsync('talk.start|mara|');
    await followUp(g);
    expect(activeTalk(g)!.lines.at(-1)!.wish).toBe('paint the river together some evening');
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'wish' && /paint the river together/.test(m.text))).toBe(true);
    const panel = g.panels(SLOTS.dialog, { viewer: 'player' })[0]!;
    const lines = panel.blocks.find((b) => b.type === 'lines')!;
    expect(lines.type === 'lines' && lines.lines.at(-1)!.note).toMatch(/would like to: paint the river together/);
    wish = 'go dancing at the Blue Fox Club';
    await g.performAsync('talk.say|mara|s0');
    expect(activeTalk(g)!.lines.at(-1)!.wish).toBeUndefined();
    setProvider(content, null);
  });

  it('a pick that is no longer possible becomes a wish with the reason', async () => {
    const g = friends();
    let menuNo = '';
    const fake = new FakeProvider((req) => {
      menuNo = req.messages.at(-1)!.content.includes('- swap phone numbers') ? 'swap phone numbers' : 'none';
      return { say: 'Want my number?', do: menuNo };
    });
    setProvider(content, fake);
    await g.performAsync('talk.start|mara|');
    await followUp(g);
    // Between the model's pick and the reply landing, the option stops being possible.
    const slow = fake.complete.bind(fake);
    fake.complete = async (req) => {
      const r = await slow(req);
      g.setRelFlag('mara', 'player', 'numberAsked', g.world.time);
      return r;
    };
    await g.performAsync('talk.say|mara|s0');
    const line = activeTalk(g)!.lines.at(-1)!;
    expect(line.offer).toBeUndefined();
    expect(line.wish).toMatch(/number/i);
    expect(g.memoriesOf('mara', 'player').some((m) => m.kind === 'wish')).toBe(true);
    setProvider(content, null);
  });
});

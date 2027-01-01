import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, SLOTS } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { candidates, freshProposal, matchWords } from '../src';
import { FakeProvider } from '../../ai-dialogue/test/fake';

// T-1302: say what you do; a model (or word matching) picks a real option; nothing happens until you confirm.
const content = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'narrator']).content;
const fresh = { 'need.food': 40, 'need.energy': 60, 'need.hygiene': 50, 'need.fun': 50, 'need.social': 50 };
function at(place: string | null, h: number, m = 0): Game {
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.advance(hm(h, m) - g.world.time);
  g.emit('stats.set', { who: 'player', values: fresh });
  if (place) g.emit('move', { who: 'player', to: place });
  return g;
}
const says = (g: Game, input: string) => matchWords(g, 'player', input)?.label ?? null;
const doKey = (g: Game) => g.options('player', { action: 'narrator.do' })[0]!.key;
const panel = (g: Game) => g.panels(SLOTS.act, { viewer: 'player' }).find((p) => p.id === 'narrator.act')!;
const buttons = (g: Game) => panel(g).blocks.flatMap((b) => (b.type === 'actions' ? b.actions : []));

describe('say what you do: word matching (no model)', () => {
  it('keeps places to go on the list, however much they carry', () => {
    const g = at(null, 18);
    for (const { id: item } of g.content.items.all()) g.emit('item.add', { who: 'player', item, qty: 1 });
    const list = candidates(g, 'player');
    expect(list).toHaveLength(80);
    expect(list.filter((o) => o.category === 'Travel').length).toBeGreaterThanOrEqual(20);
    expect(says(g, 'walk to the park')).toMatch(/Riverside Park/);
  });
  it('maps everyday phrasing to the real options here', () => {
    const home = at(null, 18);
    expect(says(home, 'get something to eat')).toMatch(/^(Cook a meal|Eat )/);
    expect(says(home, "I'm tired, go to bed")).toMatch(/^Sleep|^Take a nap/);
    expect(says(home, 'have a shower')).toBe('Take a shower');
    expect(says(home, 'watch some telly')).toBe('Watch TV');
    expect(says(home, 'walk to the park')).toMatch(/Riverside Park/);
    const cafe = at('oldtown.cafe', 10);
    expect(says(cafe, 'grab a coffee')).toMatch(/^Order coffee/);
    expect(says(cafe, 'ask about a job here')).toMatch(/^Apply/);
  });

  it('says so when nothing fits, and never picks a disabled option', () => {
    const home = at(null, 18);
    expect(says(home, 'fly to the moon')).toBeNull();
    expect(says(home, '')).toBeNull();
    for (const o of candidates(home, 'player')) expect(o.enabled).toBe(true);
  });
});

describe('say what you do: the confirm', () => {
  it('typing only proposes; "Do it" is the real option; "Never mind" clears it; replay holds', () => {
    const g = at(null, 18);
    const t = g.world.time;
    g.perform(doKey(g), 'player', { input: 'have a shower' });
    // Nothing happened yet: no time, no hygiene.
    expect(g.world.time).toBe(t);
    expect(g.stat('player', 'need.hygiene')).toBe(50);
    expect(freshProposal(g)).toMatchObject({ input: 'have a shower', label: 'Take a shower', source: 'words' });
    expect(buttons(g).map((b) => b.label)).toEqual(['Do it', 'Never mind']);
    const doIt = buttons(g)[0]!;
    expect(doIt.key).toBe(g.options().find((o) => o.label === 'Take a shower')!.key);
    g.perform(doIt.key);
    expect(g.stat('player', 'need.hygiene')).toBeGreaterThan(90);
    // Done: the proposal is gone.
    expect(freshProposal(g)).toBeNull();
    // Never mind.
    g.perform(doKey(g), 'player', { input: 'watch tv' });
    g.perform(buttons(g)[1]!.key);
    expect(freshProposal(g)).toBeNull();
    expect(g.world.flags.doProposal).toBeUndefined();
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('nothing fits: a plain note, no button', () => {
    const g = at(null, 18);
    g.perform(doKey(g), 'player', { input: 'fly to the moon' });
    expect(buttons(g)).toEqual([]);
    expect(JSON.stringify(panel(g).blocks)).toContain('Nothing you can do here fits');
  });
});

describe('say what you do: with a model', () => {
  it('the model picks a number from the real list; a pick outside it falls back to words', async () => {
    const lists: string[] = [];
    let pick = 0;
    const fake = new FakeProvider((req) => {
      if (req.schemaName !== 'pick') return {};
      const list = req.messages.at(-1)!.content;
      lists.push(list);
      const n = Number(
        list
          .split('\n')
          .find((l) => /^\d+\. Watch TV/.test(l))!
          .split('.')[0],
      );
      return { pick: pick || n };
    });
    setProvider(content, fake);
    try {
      const g = at(null, 18);
      await g.performAsync(doKey(g), 'player', { input: 'something mindless and dull' });
      expect(freshProposal(g)).toMatchObject({ label: 'Watch TV', source: 'model' });
      // Words alone wouldn't have found it.
      expect(matchWords(g, 'player', 'something mindless and dull')).toBeNull();
      expect(lists[0]).toMatch(/^Actions:\n1\. /);
      // Out of range: the schema refuses it, so words decide.
      pick = 999;
      await g.performAsync(doKey(g), 'player', { input: 'have a shower' });
      expect(freshProposal(g)).toMatchObject({ label: 'Take a shower', source: 'words' });
      expect(Game.replay(content, g.log).world).toEqual(g.world);
    } finally {
      setProvider(content, null);
    }
  });

  it('the model saying none fits is believed; the model down means words', async () => {
    const fake = new FakeProvider((req) => (req.schemaName === 'pick' ? { pick: 0 } : {}));
    setProvider(content, fake);
    try {
      const g = at(null, 18);
      await g.performAsync(doKey(g), 'player', { input: 'have a shower' });
      expect(freshProposal(g)).toMatchObject({ key: null, source: 'model' });
      fake.down = true;
      await g.performAsync(doKey(g), 'player', { input: 'have a shower' });
      expect(freshProposal(g)).toMatchObject({ label: 'Take a shower', source: 'words' });
    } finally {
      setProvider(content, null);
    }
  });
});

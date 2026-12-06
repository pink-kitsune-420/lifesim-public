import { describe, expect, it } from 'vitest';
import { branchAt, buildTree, Game, leavesOf, levelSizes, loadMods, MINUTES_PER_DAY, searchTree, TREE, type ActBranch } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, makeBot, MENU_ORDER, modsForSetting } from '../src';

// T-1404: one Act tree (Go / Do / People). Everything the old list offered is in it exactly once; disabled options
// say why; levels stay short; typing everyday words finds the thing.
const WORLDS = [
  { setting: 'city', ids: DEFAULT_MODS },
  { setting: 'town', ids: modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS) },
];

function start(ids: string[], setting: string, seed: number) {
  const content = loadMods(BUNDLED_MODS, ids).content;
  const scenario = content.scenarios.all().find((s) => s.id.startsWith(`${setting}.`))!.id;
  return Game.create(content, scenario, { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('T-1404: the Act tree', () => {
  for (const w of WORLDS)
    it(`${w.setting}: every listed option exactly once, disabled ones with a reason, over 3 days`, () => {
      const g = start(w.ids, w.setting, 1);
      const choose = makeBot(g, 1);
      const sizes: number[] = [];
      let checked = 0;
      while (g.world.time < 3 * MINUTES_PER_DAY) {
        const opts = g.options();
        const tree = buildTree(g, opts, MENU_ORDER);
        const keys = leavesOf(tree).map((f) => f.leaf.option.key);
        const listed = opts.filter((o) => o.listed).map((o) => o.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect([...keys].sort()).toEqual([...listed].sort());
        for (const f of leavesOf(tree)) if (!f.leaf.option.enabled) expect(f.leaf.note, f.leaf.label).toBeTruthy();
        // T-1405: a person's branch (their panel) holds exactly the options about them.
        for (const b of branchAt(tree, [TREE.people]).node.children as ActBranch[]) {
          const theirs = opts.filter((o) => o.listed && o.target === b.who).map((o) => o.key);
          expect(b.children.map((c) => (c.kind === 'leaf' ? c.option.key : '')).sort()).toEqual(theirs.sort());
        }
        // The three roots, always.
        expect(tree.children.map((c) => c.label)).toEqual([TREE.go, TREE.do, TREE.people]);
        sizes.push(...levelSizes(tree));
        checked++;
        g.perform(choose(opts).key);
      }
      expect(checked).toBeGreaterThan(30);
      // Most levels fit on a screen.
      expect(median(sizes)).toBeLessThanOrEqual(6);
    });

  it('Go: the area you are in first, places nearest first, one way per place (the rest under Other ways)', () => {
    const g = start(DEFAULT_MODS, 'city', 1);
    const tree = buildTree(g, g.options(), MENU_ORDER);
    const go = branchAt(tree, [TREE.go]).node;
    expect(go.children[0]!.label).toBe('Riverside');
    expect(go.children[0]!.note).toBe('Where you are');
    for (const area of go.children as ActBranch[]) {
      const places = area.children.filter((c) => c.kind === 'leaf');
      expect(new Set(places.map((p) => p.label)).size).toBe(places.length);
      const mins = places.map((p) => (p.kind === 'leaf' ? p.option.minutes : 0));
      expect(mins).toEqual([...mins].sort((a, b) => a - b));
      // Never a dearer way than needed: the bus, not a taxi or a hired scooter.
      for (const p of places) if (p.kind === 'leaf' && p.option.enabled) expect((p.option.data as { cost?: number }).cost ?? 0).toBeLessThan(3);
    }
  });

  it('People: each person here, then what you can do with them, without their name repeated', () => {
    const g = start(DEFAULT_MODS, 'city', 1);
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(60);
    const tree = buildTree(g, g.options(), MENU_ORDER);
    const people = branchAt(tree, [TREE.people]).node.children as ActBranch[];
    expect(people.length).toBeGreaterThan(0);
    const mara = people.find((p) => p.who === 'mara')!;
    expect(mara.label).toMatch(/^A barista/);
    expect(mara.children.map((c) => c.label)).toContain('Introduce yourself');
    for (const c of mara.children) expect(c.label).not.toMatch(/barista with paint/);
  });

  it('a path of labels finds the branch; counts in labels may be left out', () => {
    const g = start(DEFAULT_MODS, 'city', 1);
    const tree = buildTree(g, g.options(), MENU_ORDER);
    expect(branchAt(tree, [TREE.do, TREE.notYet]).node.label).toMatch(/^Not yet \(\d+\)$/);
    expect(branchAt(tree, ['Nowhere']).path).toEqual([]);
  });
});

describe('T-1404: search finds everyday phrasing', () => {
  const g = start(DEFAULT_MODS, 'city', 1);
  const first = (q: string) => searchTree(g, buildTree(g, g.options(), MENU_ORDER), q)[0]?.leaf.option;
  it('at home, first thing', () => {
    expect(first('have a shower')?.actionId).toBe('core-life.shower');
    expect(first('get a wash')?.actionId).toBe('core-life.shower');
    expect(first('get something to eat')?.category).toMatch(/Needs/);
    expect(first("I'm hungry")?.label).toMatch(/Eat|Cook/);
    expect(first('go to the park')?.data).toMatchObject({ to: 'riverside.park' });
    // The usual way there, not a dearer one listed under Other ways.
    expect(searchTree(g, buildTree(g, g.options(), MENU_ORDER), 'go to the park')[0]!.trail).toEqual([TREE.go, 'Riverside']);
    expect(first('walk to the cafe')?.data).toMatchObject({ to: 'oldtown.cafe' });
    expect(first('fly to the moon')).toBeUndefined();
  });
  it('at the café', () => {
    g.emit('move', { who: 'player', to: 'oldtown.cafe' });
    g.advance(60);
    expect(first('get a coffee')?.label).toMatch(/coffee/i);
    expect(first('say hello to the barista')?.label).toBe('Introduce yourself to a barista with paint on her fingers');
    expect(first('chat with the barista')?.target).toBe('mara');
    expect(first('find a job')?.actionId).toMatch(/apply/);
  });
});

describe('T-1406: both bundled settings are phones', () => {
  for (const w of WORLDS)
    it(`${w.setting}: a phone, with Contacts`, () => {
      const g = start(w.ids, w.setting, 1);
      const { look, sections } = g.look();
      expect(look.title).toBe('Phone');
      expect(sections.find((s) => s.id === 'people')!.label).toBe('Contacts');
    });
});

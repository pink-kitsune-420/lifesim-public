import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import { allFacts, agendaOf, AXES, wantsOf, type WantDef } from '@lifesim/mod-social';
import { NPCS } from '@lifesim/mod-city';
import { buildSceneCard } from '@lifesim/mod-ai-dialogue';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-403: every resident wants something; resolving it changes their life.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const defs = (): WantDef[] => content.customRegistry<WantDef>('agendas')!.all();
const life = (g: Game, who: string) =>
  JSON.stringify({ routine: g.char(who).routine, budget: g.char(who).flags.budget, home: g.char(who).homeId, sleep: g.char(who).flags.sleep });
const knowWell = (g: Game, who: string) => {
  for (const [a, b] of [
    ['player', who],
    [who, 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 40, [AXES.affection]: 30, [AXES.trust]: 30 });
  }
};

/** Bring the want about: the player helps, time passes, or a friendship forms. */
function resolve(g: Game, w: WantDef): void {
  const npc = w.who;
  if (w.how.kind === 'ask') {
    knowWell(g, npc);
    g.addStats('player', { 'skill.computing': 10, money: 200, 'need.energy': 100 });
    if (w.start !== undefined) until(g, day(w.start, 9));
    for (let i = 0; i < w.how.times; i++) {
      // Meet them where they are (or at the café when they're home).
      const place = g.world.places[g.char(npc).location]?.hidden ? 'oldtown.cafe' : g.char(npc).location;
      g.emit('move', { who: npc, to: place });
      g.emit('move', { who: 'player', to: place });
      g.addStats('player', { 'need.energy': 100, 'need.food': 100 });
      const o = g.options().find((x) => x.actionId === 'social.agenda' && x.target === npc);
      expect(o?.enabled, `${npc}: ${o?.reason ?? 'no option'}`).toBe(true);
      g.perform(o!.key);
      g.advance(MINUTES_PER_DAY);
    }
  } else if (w.how.kind === 'friend') {
    g.setRelFlag(npc, 'mara', 'friends', true);
    g.setRelFlag('mara', npc, 'friends', true);
    g.advance(MINUTES_PER_DAY);
  } else {
    for (let d = 0; d < 60 && agendaOf(g, w.id)?.status !== 'done'; d++) g.advance(MINUTES_PER_DAY);
  }
}

describe('agendas', () => {
  it('every one of the 10 residents has exactly one want', () => {
    expect(
      defs()
        .map((w) => w.who)
        .sort(),
    ).toEqual(NPCS.map((n) => n.id).sort());
  });

  for (const w of defs()) {
    it(`${w.who}: "${w.text}" can be resolved, and it changes their life`, () => {
      const g = start();
      until(g, day(0, 9));
      const before = life(g, w.who);
      resolve(g, w);
      expect(agendaOf(g, w.id)?.status, w.id).toBe('done');
      expect(life(g, w.who), 'routine, budget, home or sleep').not.toBe(before);
      expect(allFacts(g).some((f) => f.id === `agenda:${w.id}`)).toBe(true);
      expect(g.memoriesOf(w.who).some((m) => m.kind === 'agenda')).toBe(true);
      expect(g.runtimeProblems).toEqual([]);
      expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    });
  }

  it("Jonas's rent crisis: it starts in week 2, and without help he closes on Saturdays", () => {
    const g = start();
    const rent = (g.char('jonas').flags.budget as { rent: number }).rent;
    until(g, day(8, 9));
    expect((g.char('jonas').flags.budget as { rent: number }).rent).toBeGreaterThan(rent);
    until(g, day(29, 9));
    expect(agendaOf(g, 'jonas.rent-crisis')?.status).toBe('failed');
    expect(g.char('jonas').routine!.some((b) => b.busy && b.days.includes(5))).toBe(false);
    expect(allFacts(g).some((f) => /closes on Saturdays/.test(f.text))).toBe(true);
  });

  it('asking for help says why you can’t yet', () => {
    const g = start();
    until(g, day(1, 13));
    knowWell(g, 'sam');
    g.emit('move', { who: 'player', to: g.char('sam').location });
    const o = g.options().find((x) => x.actionId === 'social.agenda' && x.target === 'sam');
    expect(o?.label).toBe('Help Sam Rivera build their coaching website');
    expect(o?.enabled).toBe(false);
    expect(o?.reason).toBe('You need computing level 2.');
  });

  it('the want is on their scene card and in the People tab until it is resolved', () => {
    const g = start();
    until(g, day(0, 9));
    const mara = defs().find((w) => w.who === 'mara')!;
    expect(buildSceneCard(g, 'mara', 'player').text).toContain(`What you want right now: to ${mara.text}.`);
    knowWell(g, 'mara');
    expect(wantsOf(g, 'mara').map((w) => w.id)).toEqual([mara.id]);
    resolve(g, mara);
    expect(buildSceneCard(g, 'mara', 'player').text).not.toContain('What you want right now');
    expect(wantsOf(g, 'mara')).toEqual([]);
  });

  it('older saves get the agendas when they load', () => {
    const g = start(4);
    until(g, day(0, 10));
    const save = JSON.parse(JSON.stringify(g.save())) as SaveFile;
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'city')!.version = '0.1.0';
    delete save.world.flags.agendas;
    const { game } = Game.load(content, save);
    expect(agendaOf(game, 'mara.art-course')?.status).toBe('open');
    game.advance(MINUTES_PER_DAY);
    expect(game.runtimeProblems).toEqual([]);
  });
});

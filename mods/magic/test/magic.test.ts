import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { airSupplyOf, MONEY } from '@lifesim/mod-core-life';
import {
  bleeding,
  bloodOf,
  boutOf,
  footingOf,
  missing,
  setBlood,
  startBout,
  startFight,
  takeLimb,
  tricksFor,
  useTrick,
  wound,
} from '@lifesim/mod-combat';
import { describe, expect, it } from 'vitest';
import {
  AIR_WARDED,
  cast,
  conditionOf,
  cursesOn,
  EFFECTS,
  focusOf,
  knows,
  learn,
  lessonsHere,
  MAGIC,
  rarityOf,
  spellHere,
  SPELLS,
  spellsHere,
  THEMES,
  themeOf,
} from '../src';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const start = (options: Record<string, string | boolean> = {}, seed = 5) =>
  Game.create(content, 'aldermere.cottage', { seed, player: { name: 'Wren', pronouns: 'she', age: 27 }, options } as never);
const go = (g: Game, who: Id, to: Id) => g.emit('move', { who, to });
const master = (g: Game) => g.setStats(g.player.id, { [MAGIC]: 100 });
/** Cast until it works: even a master slips now and then. */
function surely(g: Game, spell: Id, on: Id) {
  for (let i = 0; i < 20; i++) {
    g.setFlag(g.player.id, 'focus', null);
    const res = cast(g, g.player.id, spellHere(g, spell)!, on);
    if (res.worked) return res;
  }
  throw new Error(`${spell} never worked`);
}

describe('spells as data', () => {
  it('are made only of effects and curses that exist', () => {
    const effects = new Set(EFFECTS.map((e) => e.id));
    const g = start();
    for (const s of SPELLS)
      for (const p of s.parts) {
        expect(effects.has(p.does), `${s.id}: ${p.does}`).toBe(true);
        if (p.does === 'curse') expect(content.conditions.has(conditionOf(p.which!))).toBe(true);
      }
    // Every name a theme gives belongs to a spell.
    const ids = new Set(SPELLS.map((s) => s.id));
    for (const t of THEMES) for (const id of Object.keys(t.names ?? {})) expect(ids.has(id), `${t.id}: ${id}`).toBe(true);
    expect(themeOf(g).id).toBe('hearth');
  });

  it('go by the world’s own names, and there are fewer where magic is rare', () => {
    const rare = start();
    expect(rarityOf(rare)).toBe('rare');
    expect(spellHere(rare, 'mend')).toMatchObject({ label: 'Healing hands', cost: 35 });
    expect(spellHere(rare, 'regrow')).toBeNull();
    const common = start({ 'magic.level': 'common' });
    expect(spellsHere(common)).toHaveLength(SPELLS.length);
    common.setFlag(undefined, 'magicTheme', 'circuit');
    expect(spellHere(common, 'mend')?.label).toBe('Sealant spray');
    expect(spellsHere(start({ 'magic.level': 'none' }))).toEqual([]);
  });
});

describe('learning', () => {
  it('takes a teacher, a fee and two hours', () => {
    const g = start();
    while (g.world.time % 1440 < 600) g.advance(15);
    go(g, g.player.id, 'withybrook.healer');
    const had = g.stat(g.player.id, MONEY);
    const o = g.options(g.player.id, { action: 'magic.learn' }).find((x) => x.variant === 'aldermere.hazel>mend')!;
    expect(o.enabled).toBe(true);
    expect(g.perform(o.key).ok).toBe(true);
    expect(knows(g, g.player.id, 'mend')).toBe(true);
    expect(g.stat(g.player.id, MONEY)).toBe(had - 25);
  });

  it('from a book, takes being able to read it', () => {
    const g = start();
    while (g.world.time % 1440 < 600) g.advance(15);
    go(g, g.player.id, 'market.scriptorium');
    const gust = () => g.options(g.player.id, { action: 'magic.learn' }).find((o) => o.variant === 'aldermere.chained-book>gust')!;
    expect(gust()).toMatchObject({ enabled: false, reason: expect.stringMatching(/letters/) });
    g.setStats(g.player.id, { 'skill.letters': 20 });
    expect(gust().enabled).toBe(true);
  });

  it('is there in every library where magic is common, and nowhere where there is none', () => {
    const g = start({ 'magic.level': 'common' });
    go(g, g.player.id, 'market.scriptorium');
    expect(lessonsHere(g, g.player.id).length).toBe(SPELLS.length);
    const none = start({ 'magic.level': 'none' });
    go(none, none.player.id, 'withybrook.healer');
    expect(lessonsHere(none, none.player.id)).toEqual([]);
  });
});

describe('healing', () => {
  it('stops the bleeding and closes the wound', () => {
    const g = start();
    const me = g.player.id;
    master(g);
    wound(g, me, 'cut', 'forearms', 2, 'a test');
    expect(bleeding(g, me)).toHaveLength(1);
    const before = JSON.stringify(g.player.flags.medicalState);
    surely(g, 'mend', me);
    expect(bleeding(g, me)).toEqual([]);
    expect(JSON.stringify(g.player.flags.medicalState)).not.toBe(before);
    for (let i = 0; i < 4; i++) surely(g, 'mend', me);
    expect(Object.keys((g.player.flags.medicalState as { injuries: object }).injuries)).toEqual([]);
  });

  it('gives back blood, and a hand where magic is strong enough', () => {
    const g = start({ 'magic.level': 'common' });
    const me = g.player.id;
    master(g);
    setBlood(g, me, 60);
    surely(g, 'renew', me);
    expect(bloodOf(g, me)).toBeGreaterThan(80);
    takeLimb(g, me, 'leftForearm');
    surely(g, 'regrow', me);
    expect(missing(g, me)).toEqual([]);
  });

  it('lets someone breathe water for a few hours', () => {
    const g = start();
    const me = g.player.id;
    master(g);
    expect(g.hasCondition(me, 'water-breathing')).toBe(false);
    surely(g, 'gills', me);
    expect(g.hasCondition(me, 'water-breathing')).toBe(true);
    g.advance(60 * 5);
    expect(g.hasCondition(me, 'water-breathing')).toBe(false);
  });

  it('draws on something that runs out and comes back', () => {
    const g = start();
    const me = g.player.id;
    master(g);
    wound(g, me, 'cut', 'forearms', 3, 'a test');
    cast(g, me, spellHere(g, 'mend')!, me);
    const left = focusOf(g, me);
    expect(left).toBeLessThan(90);
    g.advance(120);
    expect(focusOf(g, me)).toBeCloseTo(Math.min(100, left + 18), 0);
  });
});

describe('curses', () => {
  it('weigh on someone until they wear off or are lifted', () => {
    const g = start();
    const me = g.player.id;
    master(g);
    surely(g, 'weaken', me);
    expect(cursesOn(g, me).map((c) => c.id)).toEqual(['weakness']);
    expect(footingOf(g, me).power).toBeCloseTo(0.65);
    surely(g, 'lift-curse', me);
    expect(cursesOn(g, me)).toEqual([]);
    expect(footingOf(g, me).power).toBe(1);
    surely(g, 'weaken', me);
    g.advance(2 * 1440);
    expect(cursesOn(g, me)).toEqual([]);
  });

  it('are an ill turn, and people often know whose', () => {
    let known = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const g = start({}, seed);
      const me = g.player.id;
      while (g.world.time % 1440 < 600) g.advance(15);
      go(g, me, 'withybrook.mill');
      learn(g, me, 'weaken');
      g.setStats(me, { [MAGIC]: 20 });
      const o = g.options(me, { action: 'magic.cast' }).find((x) => x.variant === 'weaken>tibalt');
      if (!o) throw new Error('not offered');
      g.perform(o.key);
      if (g.axis('tibalt', me, 'rel.tension') > 0) known++;
    }
    expect(known).toBeGreaterThan(0);
  });
});

describe('spells in a fight', () => {
  function fight(foe: Id, options = {}) {
    const g = start(options);
    while (g.world.time % 1440 < 660) g.advance(15);
    master(g);
    for (const s of ['ward', 'ember', 'gust', 'weaken']) learn(g, g.player.id, s);
    go(g, g.player.id, 'withybrook.spinney');
    startFight(g, g.player.id, foe);
    return g;
  }
  const use = (g: Game, key: string) => {
    for (let i = 0; i < 20; i++) {
      g.setFlag(g.player.id, 'focus', null);
      const r = useTrick(g, 'you', key);
      if (r.worked) return r;
    }
    throw new Error(`${key} never worked`);
  };

  it('are offered beside the strokes, and burn, shove, ward and curse', () => {
    const g = fight('corbin');
    expect(tricksFor(g, 'you').map((t) => t.key)).toEqual(expect.arrayContaining(['spell:ward', 'spell:ember', 'spell:gust', 'spell:weaken']));
    const breath = boutOf(g.world)!.them.breath;
    expect(use(g, 'spell:gust').push).toBeGreaterThan(0.5);
    expect(boutOf(g.world)!.them.breath).toBeLessThan(breath);
    use(g, 'spell:ember');
    expect(Object.keys((g.char('corbin').flags.medicalState as { injuries: object } | undefined)?.injuries ?? {}).length).toBeGreaterThan(0);
    use(g, 'spell:ward');
    expect(boutOf(g.world)!.you.ward).toBeGreaterThan(20);
    use(g, 'spell:weaken');
    expect(cursesOn(g, 'corbin').map((c) => c.id)).toEqual(['weakness']);
  });

  it('are used against you too, by those who know some', () => {
    const g = fight('nettie');
    expect(tricksFor(g, 'them').map((t) => t.key)).toEqual(expect.arrayContaining(['spell:gust', 'spell:weaken']));
    expect(tricksFor(fight('corbin'), 'them')).toEqual([]);
  });

  it('stay friendly in the training yard', () => {
    const g = start();
    while (g.world.time % 1440 < 600) g.advance(15);
    for (const s of ['weaken', 'gust']) learn(g, g.player.id, s);
    go(g, g.player.id, 'castle.yard');
    go(g, 'edda', 'castle.yard');
    startBout(g, g.player.id, 'edda');
    expect(tricksFor(g, 'you').map((t) => t.key)).toEqual(['spell:gust']);
  });

  it('play back the same', () => {
    const g = fight('nettie');
    for (const move of ['trick:spell:ember', 'high', 'trick:spell:ward', 'side']) if (boutOf(g.world)) g.perform(`combat.move||${move}`);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});

describe('air ward and built-in arcane themes', () => {
  it('grants breathable air in vacuum after casting air-ward and replays identically', () => {
    const g = start({ 'magic.level': 'common' });
    master(g);
    learn(g, g.player.id, 'air-ward');
    expect(airSupplyOf(g, g.player.id, 'none')).toBeNull();
    surely(g, 'air-ward', g.player.id);
    expect(g.hasCondition(g.player.id, AIR_WARDED)).toBe(true);
    expect(airSupplyOf(g, g.player.id, 'none')?.id).toBe('air-ward-spell');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('registers arcane-guild and high-fey themes with custom spell labels', () => {
    const g = start({ 'magic.level': 'common' });
    g.setFlag(undefined, 'magicTheme', 'arcane-guild');
    expect(themeOf(g).label).toBe('Guild Arcana');
    expect(spellHere(g, 'air-ward')?.label).toBe('Aether envelope');
    g.setFlag(undefined, 'magicTheme', 'high-fey');
    expect(themeOf(g).label).toBe('High Arcana');
    expect(spellHere(g, 'air-ward')?.label).toBe('Astral breath');
    expect(spellHere(g, 'great-mend')?.label).toBe('Grand restoration');
  });
});

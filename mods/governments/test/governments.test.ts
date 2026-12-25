import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, draftWorldPackOffline, modsForSetting, packToMod, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { chargeOf, keeperOf } from '@lifesim/mod-combat';
import { MONEY, resolveDialogueContext } from '@lifesim/mod-core-life';
import { changeStanding, factionOf, leaderOf, purseOf, setRank, standingOf } from '@lifesim/mod-factions';
import { AXES } from '@lifesim/mod-social';
import type { WageTax } from '@lifesim/mod-work';
import {
  areaOf,
  areasAt,
  areasOf,
  areaState,
  contentIn,
  governmentOf,
  headOf,
  keptBy,
  lawAt,
  lawsOf,
  livingIn,
  nextVote,
  runBy,
  setLaw,
  standingFor,
  takeOffice,
  TERM,
} from '../src';

const contents: Record<string, Content> = {};
const start = (setting = 'city', seed = 4): Game => {
  const content = (contents[setting] ??= loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  return Game.create(content, settingScenarios(content, setting)[0]!.id, { seed, player: { name: 'Alex', pronouns: 'they', age: 27 } });
};
const go = (g: Game, to: string, ...bring: string[]) => [g.player.id, ...bring].forEach((who) => g.emit('move', { who, to }));
const find = (g: Game, action: string, key: string) => g.options(g.player.id, { action }).find((o) => o.key.includes(key));
const days = (g: Game, n: number) => {
  for (let i = 0; i < n * 4; i++) {
    g.setStats(g.player.id, { 'need.energy': 80, 'need.food': 80, 'need.hygiene': 80 });
    g.advance(360);
  }
};
const replays = (g: Game) => expect(Game.replay(g.content, g.log).world).toEqual(g.world);

describe('areas', () => {
  it.each(['city', 'town', 'aldermere', 'wrenfield'])('%s: every district is somewhere, and every government is real', (setting) => {
    const g = start(setting);
    for (const a of areasOf(g)) {
      if (a.within) expect(areaOf(g, a.within), a.within).toBeTruthy();
      if (a.government) expect(governmentOf(g, a), a.government).toBeTruthy();
      if (a.government) expect(headOf(g, a), a.id).toBeTruthy();
      if (a.government) expect(livingIn(g, a).length, a.id).toBeGreaterThan(4);
      if (!a.government && !a.silent) expect(a.ruler, a.id).toBeTruthy();
      for (const [law, choice] of Object.entries(a.laws ?? {}))
        expect(
          lawsOf(g)
            .find((l) => l.id === law)
            ?.choices.map((c) => c.id),
        ).toContain(choice);
      for (const law of a.keeps ?? []) expect(a.laws?.[law], `${a.id} ${law}`).toBeTruthy();
    }
    for (const p of Object.values(g.world.places)) if (!p.hidden && p.district && p.public) expect(areasAt(g, p.id).length, p.id).toBeGreaterThan(1);
  });

  it('go from the nearest out, and the furthest that keeps a law decides it', () => {
    const g = start();
    expect(areasAt(g, 'oldtown.pub').map((a) => a.level)).toEqual(['city', 'county', 'state', 'country']);
    const city = areaOf(g, 'city.linden')!;
    expect(keptBy(g, city, 'arms')?.level).toBe('country');
    setLaw(g, city, 'arms', 'free');
    expect(lawAt(g, 'oldtown.pub', 'arms')!.id).toBe('fair');
    setLaw(g, city, 'curfew', 'night');
    expect(lawAt(g, 'oldtown.pub', 'curfew')!.id).toBe('night');
    expect(start('wrenfield').world.places['row.kitchen']).toBeTruthy();
    // Outside the wall there is no law left.
    const w = start('wrenfield');
    const outside = Object.values(w.world.places).find((p) => p.district === 'old-town')!;
    expect(lawAt(w, outside.id, 'tax')).toBeNull();
    expect(runBy(w, areaOf(w, 'wrenfield.county')!)).toBe('nobody');
  });
});

describe('laws', () => {
  it('take what they say from wages, and it goes in the purse', () => {
    const g = start();
    const city = areaOf(g, 'city.linden')!;
    const tax = g.content.customRegistry<WageTax>('wage-taxes')!.require('governments');
    expect(tax.rate(g, g.player.id, 'oldtown.cafe')).toBe(0.1);
    setLaw(g, city, 'tax', 'heavy');
    expect(tax.rate(g, g.player.id, 'oldtown.cafe')).toBe(0.2);
    const before = purseOf(g, governmentOf(g, city)!);
    tax.taken!(g, g.player.id, 'oldtown.cafe', 30);
    expect(purseOf(g, governmentOf(g, city)!)).toBe(before + 30);
  });

  it('feed someone who has nothing, for as long as there is money', () => {
    const g = start();
    const city = areaOf(g, 'city.linden')!;
    setLaw(g, city, 'relief', 'allowance');
    const got = (note: RegExp) => g.log.some((e) => e.type === 'narrate' && note.test((e.data as { text: string }).text));
    g.setStats(g.player.id, { [MONEY]: 5 });
    for (let i = 0; i < 8; i++) g.advance(1440);
    expect(got(/next to nothing/)).toBe(true);
    g.emit('faction.purse', { faction: 'city.council', to: 0 });
    setLaw(g, city, 'tax', 'none');
    for (let i = 0; i < 8; i++) g.advance(1440);
    expect(areaState(g, city.id).broke).toBe(true);
    expect(got(/no money left in Linden City/)).toBe(true);
    replays(g);
  });

  it('get you picked up after curfew, unless you walk the rounds', () => {
    const night = (watch: boolean) => {
      const g = start('aldermere');
      setLaw(g, areaOf(g, 'aldermere.manor')!, 'curfew', 'night');
      if (watch) setRank(g, factionOf(g, 'aldermere.guard')!, g.player.id, 'recruit');
      g.advance(24 * 60 + 60 - (g.world.time % 1440));
      for (let i = 0; i < 7 && !chargeOf(g, g.player.id); i++) {
        go(g, 'market.square');
        g.advance(30);
      }
      return chargeOf(g, g.player.id);
    };
    expect(night(false)).toMatchObject({ what: 'being out after curfew', caught: true });
    expect(night(true)).toBeNull();
    expect(keeperOf(start('aldermere')).id).toBe('aldermere.guard');
  });

  it('are changed by whoever runs the place, and the ones who mind say so', () => {
    const g = start('aldermere');
    const manor = areaOf(g, 'aldermere.manor')!;
    const table = governmentOf(g, manor)!;
    const me = g.player.id;
    go(g, 'castle.hall', 'edda');
    expect(find(g, 'governments.law', 'tax')).toBeUndefined();
    expect(find(g, 'governments.ask', 'tax:light')).toBeTruthy();
    setRank(g, table, me, 'elder');
    expect(find(g, 'governments.named', manor.id)!.enabled).toBe(false);
    changeStanding(g, table, me, 90, { alone: true });
    expect(g.perform(find(g, 'governments.named', manor.id)!.key).ok).toBe(true);
    expect(headOf(g, manor)).toBe(me);
    const [guild, before] = [factionOf(g, 'aldermere.guild')!, contentIn(g, manor)];
    g.perform(find(g, 'governments.law', 'tax:heavy')!.key);
    expect(lawAt(g, 'market.square', 'tax')!.id).toBe('heavy');
    expect(standingOf(g, guild, me)).toBeLessThan(0);
    expect(contentIn(g, manor)).toBeLessThan(before);
    expect(find(g, 'governments.law', 'tax')!.reason).toMatch(/still reading the last one/);
    replays(g);
  });
});

describe('votes', () => {
  it('happen without you, on the day, and keep to one leader', () => {
    const g = start('town', 7);
    const bay = areaOf(g, 'town.bay')!;
    const on = nextVote(g, bay)!;
    days(g, on - 3);
    expect(standingFor(g, bay).length).toBe(2);
    expect(standingFor(g, bay).map((c) => c.who)).toContain('gwen');
    days(g, 5);
    expect(nextVote(g, bay)).toBe(on + TERM);
    expect(standingFor(g, bay)).toEqual([]);
    expect(leaderOf(g, governmentOf(g, bay)!)).toBeTruthy();
    expect(g.runtimeProblems).toEqual([]);
    replays(g);
  });

  it('can be won by you, and what you promised becomes the law', () => {
    const g = start('city', 3);
    const city = areaOf(g, 'city.linden')!;
    const me = g.player.id;
    days(g, nextVote(g, city)! - 3);
    expect(standingFor(g, city).length).toBe(2);
    go(g, 'oldtown.pub', 'tom');
    g.perform(find(g, 'governments.stand', 'relief:bread')!.key);
    go(g, 'oldtown.pub', 'tom', 'mara');
    expect(g.perform(find(g, 'governments.campaign', '')!.key).ok).toBe(true);
    expect(standingFor(g, city).find((c) => c.who === me)!.support).toBeGreaterThan(2);
    expect(resolveDialogueContext(g, 'mara', me).sceneNotes!.join(' ')).toMatch(/Linden City votes soon.*the person you are talking to/);
    for (const who of livingIn(g, city)) if (who !== me) g.relate(who, me, { [AXES.affection]: 100, [AXES.trust]: 100 });
    days(g, 4);
    expect(headOf(g, city)).toBe(me);
    expect(lawAt(g, 'oldtown.pub', 'relief')!.id).toBe('bread');
    // Its own members can't undo that behind everybody's back.
    go(g, 'oldtown.library', 'tom');
    setRank(g, governmentOf(g, city)!, me, 'councillor');
    takeOffice(g, city, 'viktor');
    expect(find(g, 'factions.vote', 'city.council')!.reason).toBe('The whole city votes for that.');
    replays(g);
    expect(Game.load(g.content, g.save()).game.world).toEqual(g.world);
  });

  it('don’t happen when they are switched off', () => {
    const g = start('town');
    g.emit('option.set', { id: 'governments.votes', value: false });
    const on = nextVote(g, areaOf(g, 'town.bay')!)!;
    days(g, on + 1);
    expect(leaderOf(g, governmentOf(g, areaOf(g, 'town.bay')!)!)).toBe('gwen');
    expect(standingFor(g, areaOf(g, 'town.bay')!)).toEqual([]);
  });
});

it('come in packs, with every mistake named', () => {
  const pack = (areas: unknown[]) => packToMod({ format: 'lifesim-pack', id: 'kites', name: 'Kites', version: '0.1.0', areas });
  const bad = pack([
    {
      id: 'kites.a',
      name: 'A',
      level: '',
      within: 'kites.nowhere',
      districts: ['kites.none'],
      government: 'kites.nobody',
      laws: { tax: 'all' },
      chosen: 'lot',
    },
  ]);
  const said = bad.ok ? '' : bad.errors.join('\n');
  for (const part of ['.level', 'kites.nowhere', 'kites.none', 'kites.nobody', '"tax" must be one of', '.chosen']) expect(said).toContain(part);
});

it.each(['a quiet harbour town', 'a neon space station', 'a dragon kingdom', 'a zombie apocalypse'])(
  'are there in a world made up as “%s”',
  (prompt) => {
    const made = packToMod(draftWorldPackOffline(prompt).pack);
    if (!made.ok) throw new Error(made.errors.join(' '));
    const all = [...BUNDLED_MODS, made.mod];
    const { content } = loadMods(all, modsForSetting(all, made.mod.id, DEFAULT_MODS, DEFAULT_MODS));
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = Game.create(content, settingScenarios(content, made.mod.id)[0]!.id, { seed: 2, player: { name: 'Vex', pronouns: 'they', age: 26 } });
    const [a] = areasAt(g, g.player.homeId!);
    expect(headOf(g, a!)).toBeTruthy();
    expect(areasOf(g).length).toBe(2);
  },
);

it('leave fines as they were until somebody changes the law', () => {
  for (const setting of ['city', 'town', 'aldermere']) {
    const g = start(setting);
    const place = g.player.homeId!;
    for (const law of ['order', 'arms']) expect(lawAt(g, place, law)!.value, `${setting} ${law}`).toBe(1);
  }
});

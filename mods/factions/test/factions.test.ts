import { beforeAll, describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, packToMod, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { AXES, allFacts } from '@lifesim/mod-social';
import { resolveDialogueContext } from '@lifesim/mod-core-life';
import {
  changeStanding,
  changeToward,
  factionOf,
  factionsOf,
  leaderOf,
  membersOf,
  purseOf,
  rankOf,
  ranksOf,
  setRank,
  standingOf,
  towardOf,
  whyNotJoin,
} from '../src';

const load = (setting: string): Content => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const contents: Record<string, Content> = {};
const start = (setting = 'aldermere', seed = 5): Game => {
  const content = (contents[setting] ??= load(setting));
  return Game.create(content, settingScenarios(content, setting)[0]!.id, { seed, player: { name: 'Alex', pronouns: 'they', age: 27 } });
};
const go = (g: Game, to: string, ...bring: string[]) => [g.player.id, ...bring].forEach((who) => g.emit('move', { who, to }));
const find = (g: Game, action: string, key: string) => g.options(g.player.id, { action }).find((o) => o.key.includes(key));
const replays = (g: Game) => expect(Game.replay(g.content, g.log).world).toEqual(g.world);

describe('groups in every world', () => {
  it.each(['city', 'town', 'aldermere', 'wrenfield'])('%s: real people, real places, one leader each', (setting) => {
    const g = start(setting);
    const all = factionsOf(g);
    expect(all.length).toBeGreaterThan(1);
    for (const f of all) {
      expect(g.world.places[f.seat!], f.seat).toBeTruthy();
      for (const [who, rank] of Object.entries(f.members!)) {
        expect(g.world.characters[who], `${f.id}: ${who}`).toBeTruthy();
        expect(
          ranksOf(g, f).map((r) => r.id),
          f.id,
        ).toContain(rank);
      }
      expect(
        membersOf(g, f).filter((m) => m.rank.leads),
        f.id,
      ).toHaveLength(1);
      for (const other of Object.keys(f.toward ?? {})) expect(factionOf(g, other), other).toBeTruthy();
      for (const t of f.tasks ?? []) if (t.against) expect(factionOf(g, t.against), t.against).toBeTruthy();
    }
  });
});

describe('belonging', () => {
  it('lets you in once they know you, up as they think more of you, and to the head of it by a vote', () => {
    const g = start();
    const guild = factionOf(g, 'aldermere.guild')!;
    const me = g.player.id;
    go(g, 'market.goose', 'osric', 'wenna');
    expect(find(g, 'factions.join', guild.id)!.reason).toMatch(/know you well enough/);
    const help = find(g, 'factions.help', `${guild.id}:market`)!;
    expect(g.perform(help.key).ok).toBe(true);
    expect(standingOf(g, guild, me)).toBe(5);
    // Once a day.
    go(g, 'market.goose', 'osric', 'wenna');
    expect(find(g, 'factions.help', `${guild.id}:tally`)!.enabled).toBe(false);
    changeStanding(g, guild, me, 12);
    expect(g.perform(find(g, 'factions.join', guild.id)!.key).ok).toBe(true);
    expect(rankOf(g, guild, me)!.id).toBe('apprentice');

    changeStanding(g, guild, me, 30);
    expect(find(g, 'factions.rise', guild.id)!.reason).toMatch(/just got here/);
    g.advance(4 * 1440);
    go(g, 'market.goose', 'osric', 'wenna');
    g.perform(find(g, 'factions.rise', guild.id)!.key);
    expect(rankOf(g, guild, me)!.id).toBe('journeyman');

    changeStanding(g, guild, me, 40);
    // They like Osric better.
    g.perform(find(g, 'factions.vote', guild.id)!.key);
    expect(leaderOf(g, guild)).toBe('osric');
    expect(find(g, 'factions.vote', guild.id)!.reason).toMatch(/Ask again in/);
    for (const who of ['wenna', 'tibalt', 'piers']) g.relate(who, me, { [AXES.affection]: 100, [AXES.trust]: 100 });
    g.advance(29 * 1440);
    changeStanding(g, guild, me, 40);
    go(g, 'market.goose', 'osric', 'wenna');
    g.perform(find(g, 'factions.vote', guild.id)!.key);
    expect(leaderOf(g, guild)).toBe(me);
    expect(rankOf(g, guild, 'osric')!.id).toBe('warden');
    expect(membersOf(g, guild).filter((m) => m.rank.leads)).toHaveLength(1);
    replays(g);
    expect(Game.load(g.content, g.save()).game.world).toEqual(g.world);
  });

  it('spreads to friends and rivals, and won’t have you in both camps', () => {
    const g = start();
    const [guard, guild, crake] = ['guard', 'guild', 'crake'].map((id) => factionOf(g, `aldermere.${id}`)!) as [never, never, never];
    const me = g.player.id;
    changeStanding(g, crake, me, 40);
    expect(standingOf(g, guard, me)).toBeLessThan(0);
    expect(standingOf(g, guild, me)).toBeLessThan(0);
    setRank(g, crake, me, 'new');
    expect(whyNotJoin(g, guard, me)).toMatch(/Not while you are with Crake’s people/);
    // Nobody keeps someone they can't stand.
    changeStanding(g, crake, me, -100);
    expect(rankOf(g, crake, me)).toBeNull();
  });

  it('hears about violence, unless nobody saw', () => {
    const g = start();
    const guild = factionOf(g, 'aldermere.guild')!;
    const fought = (how: string, seenBy: string[]) =>
      g.emit('combat.fought', { who: g.player.id, foe: 'osric', by: 'you', winner: 'you', how, armed: false, seenBy, place: 'market.square' });
    fought('killed', []);
    expect(standingOf(g, guild, g.player.id)).toBe(0);
    fought('beaten', []);
    expect(standingOf(g, guild, g.player.id)).toBe(-16);
    g.emit('combat.bested', { who: g.player.id, foe: 'corbin', dead: false, place: 'withybrook.spinney' });
    expect(standingOf(g, factionOf(g, 'aldermere.crake')!, g.player.id)).toBeLessThan(-25);
    // The guard hears about that, too, and doesn't mind at all.
    expect(standingOf(g, factionOf(g, 'aldermere.guard')!, g.player.id)).toBeGreaterThan(0);
  });

  it('is run by whoever leads it: guests, enemies, suppers and purses', () => {
    const g = start('city');
    const me = g.player.id;
    const quiz = factionOf(g, 'city.kettle')!;
    setRank(g, quiz, me, 'organiser');
    setRank(g, quiz, 'tom', 'regular');
    go(g, 'oldtown.pub', 'nina');
    expect(find(g, 'factions.invite', quiz.id)!.enabled).toBe(false);
    g.setRelFlag(me, 'nina', 'knowsName', true);
    g.relate('nina', me, { [AXES.affection]: 40 });
    g.perform(find(g, 'factions.invite', quiz.id)!.key);
    expect(rankOf(g, quiz, 'nina')!.id).toBe('member');
    // Not on a Monday morning, when the dues come in.
    g.advance(300);
    go(g, 'oldtown.pub', 'nina');
    const before = purseOf(g, quiz);
    g.perform(find(g, 'factions.supper', quiz.id)!.key);
    expect(purseOf(g, quiz)).toBe(before - 25);
    g.advance(1440);
    const halden = factionOf(g, 'city.halden')!;
    g.perform(find(g, 'factions.deal', `${quiz.id}:${halden.id}:break`)!.key);
    expect(towardOf(g, quiz, halden)).toBe(-30);
    expect(towardOf(g, halden, quiz)).toBe(-30);
    replays(g);
  });

  it('starts one of your own, which ends when the last person leaves', () => {
    const g = start('town');
    const key = find(g, 'factions.start', 'club')!.key;
    expect(g.perform(key).ok).toBe(false);
    expect(g.perform(key, undefined, { input: 'The Gull Appreciation Society' }).ok).toBe(true);
    const mine = factionsOf(g).find((f) => f.name.startsWith('The Gull'))!;
    expect(leaderOf(g, mine)).toBe(g.player.id);
    expect(find(g, 'factions.start', 'club')).toBeUndefined();
    replays(g);
    g.perform(find(g, 'factions.leave', mine.id)!.key);
    expect(factionOf(g, mine.id)).toBeUndefined();
  });
});

describe('without you', () => {
  let g: Game;
  beforeAll(() => {
    g = start('aldermere', 9);
    const [guard, crake] = [factionOf(g, 'aldermere.guard')!, factionOf(g, 'aldermere.crake')!];
    changeToward(g, guard, crake, -100);
    setRank(g, factionOf(g, 'aldermere.guild')!, 'osric', null);
    for (let i = 0; i < 6 * 7 * 4; i++) g.advance(360);
  }, 60_000);

  it('finds someone new to lead, and quarrels people hear about', () => {
    expect(leaderOf(g, factionOf(g, 'aldermere.guild')!)).toBe('wenna');
    expect(allFacts(g).some((f) => f.id.startsWith('faction:quarrel'))).toBe(true);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('changes nothing by itself when it is told not to', () => {
    const still = start('aldermere', 9);
    still.emit('option.set', { id: 'factions.change', value: false });
    for (let i = 0; i < 4 * 7 * 5; i++) still.advance(360);
    expect(allFacts(still).some((f) => f.id.startsWith('faction:quarrel'))).toBe(false);
  });
});

it('tells the AI who somebody is with, and what they make of you', () => {
  const g = start();
  changeStanding(g, factionOf(g, 'aldermere.guard')!, g.player.id, -45);
  const notes = resolveDialogueContext(g, 'edda', g.player.id).sceneNotes!.join(' ');
  expect(notes).toMatch(/captain in the castle guard/);
  expect(notes).toMatch(/not welcome/);
});

it('comes in packs, with every mistake named', () => {
  const pack = (factions: unknown[]) => packToMod({ format: 'lifesim-pack', id: 'kites', name: 'Kites', version: '0.1.0', factions });
  const good = pack([
    {
      id: 'kites.flyers',
      name: 'The Flyers',
      about: 'Wind permitting.',
      kind: 'club',
      seat: 'oldtown.library',
      members: { mara: 'organiser' },
      joins: 'open',
    },
  ]);
  if (!good.ok) throw new Error(good.errors.join(' '));
  const all = [...BUNDLED_MODS, good.mod];
  const { content } = loadMods(all, [...modsForSetting(all, 'city', DEFAULT_MODS, DEFAULT_MODS), 'kites']);
  expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
  const g = Game.create(content, settingScenarios(content, 'city')[0]!.id, { seed: 2, player: { name: 'Vex', pronouns: 'they', age: 26 } });
  expect(leaderOf(g, factionOf(g, 'kites.flyers')!)).toBe('mara');
  const bad = pack([{ id: 'kites.x', name: '', kind: 'cult', members: { 'kites.nobody': 'boss' }, toward: { 'kites.y': 200 }, joins: 'maybe' }]);
  const said = bad.ok ? '' : bad.errors.join('\n');
  for (const part of ['.name', '.about', '.kind', 'kites.nobody', 'kites.y', '.joins']) expect(said).toContain(part);
});

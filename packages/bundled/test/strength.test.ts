import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { applyBodyZoneTraining, BUNDLED_MODS, carrySummary, DEFAULT_MODS, forceOf, HUMAN_PUSH_N, listSpeciesEntries, strengthOf } from '../src';

const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
function person(age = 27, look: object = {}) {
  const game = Game.create(content, content.scenarios.all()[0]!.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age } });
  const me = game.player.id;
  game.setFlag(me, 'visualLook', look as never);
  game.addStats(me, { 'need.energy': 100, 'need.food': 100 });
  return { game, me, times: (h?: 'push' | 'pull' | 'lift') => strengthOf(game, me, h).times };
}

describe('strength', () => {
  it('is one for an ordinary grown human, with nothing to explain', () => {
    const { game, me } = person();
    const s = strengthOf(game, me);
    expect(s.times).toBeCloseTo(1, 1);
    expect(s.word).toBe('Ordinary');
    expect(s.parts).toEqual([]);
    expect(forceOf(game, me)).toBeCloseTo(HUMAN_PUSH_N, -2);
  });

  it('goes by the kind of body: a harpy is weaker, an android, a werewolf and a giant far stronger', () => {
    const of = (speciesModel: string) => person(27, { speciesModel }).times();
    expect(of('harpy-avian')).toBeLessThan(0.6);
    expect(of('orc')).toBeGreaterThan(1.5);
    expect(of('synthetic-android')).toBeGreaterThan(2.5);
    expect(of('werewolf')).toBeGreaterThan(of('synthetic-android'));
    expect(of('giant')).toBeGreaterThan(5);
    for (const e of listSpeciesEntries()) expect(e.strength, e.id).toBeGreaterThan(0);
  });

  it('goes by how somebody is built and what they stand on, and never makes a human more than human', () => {
    const slight = person(27, { heightPct: '82', buildPct: '76', shoulderPct: '78', muscleTonePct: '0' }).times();
    const huge = person(27, { heightPct: '118', buildPct: '132', shoulderPct: '126', muscleTonePct: '100' }).times();
    expect(slight).toBeLessThan(0.65);
    expect(slight).toBeGreaterThan(0.35);
    expect(huge).toBeGreaterThan(2);
    expect(huge).toBeLessThan(3.8);
    expect(person(27, { lowerBody: 'quadruped' }).times()).toBeCloseTo(2, 1);
    expect(person(27, { wingMount: 'wing-arm' }).times()).toBeLessThan(0.7);
  });

  it('grows with training of the muscles that do the work', () => {
    const { game, me, times } = person();
    const before = { push: times('push'), pull: times('pull') };
    for (let i = 0; i < 40; i++) applyBodyZoneTraining(game, me, ['upper-back', 'biceps', 'forearms'], { secondaryZones: [], intensity: 1.5 });
    game.setFlag(me, 'bodyConditioning', Object.fromEntries(Object.entries(game.char(me).flags.bodyConditioning as object).map(([k, z]) => [k, { ...z, fatigue: 0 }])) as never); // prettier-ignore
    expect(times('pull')).toBeGreaterThan(before.pull * 1.2);
    expect(times('pull') / before.pull).toBeGreaterThan(times('push') / before.push);
    // The first session never makes anybody weaker.
    const b = person();
    applyBodyZoneTraining(b.game, b.me, ['chest'], { secondaryZones: [], intensity: 0.5 });
    expect(b.times()).toBeGreaterThanOrEqual(1);
  });

  it('fades with age, but not for those who don’t age', () => {
    expect(person(40).times()).toBeCloseTo(person(20).times(), 2);
    expect(person(75).times()).toBeLessThan(0.75);
    expect(person(75, { speciesModel: 'vampire' }).times()).toBeCloseTo(person(27, { speciesModel: 'vampire' }).times(), 2);
  });

  it('is less for whoever is hurt or worn out, and says why', () => {
    const { game, me, times } = person();
    game.setFlag(me, 'medicalState', { injuries: { biceps: { defId: 'x', zoneId: 'biceps', severity: 3, startedAt: 0, healProgress: 0 } } } as never);
    expect(times()).toBeLessThan(0.7);
    game.addStats(me, { 'need.energy': -95 });
    expect(times()).toBeLessThan(0.5);
    expect(strengthOf(game, me).parts.map((p) => p.label)).toEqual(expect.arrayContaining(['Injuries', 'Tired']));
  });

  it('decides what is a heavy load', () => {
    const load = (speciesModel?: string) => {
      const { game, me } = person(27, speciesModel ? { speciesModel } : {});
      const brick = content.items.all().find((i) => i.weightKg && i.weightKg >= 1 && i.weightKg <= 3 && i.size === 'small')!;
      game.give(me, brick.id, Math.ceil(6 / brick.weightKg!));
      return carrySummary(game, me).energyMultiplier;
    };
    expect(load('giant')).toBeLessThanOrEqual(load());
    expect(load('harpy-avian')).toBeGreaterThanOrEqual(load());
  });
});

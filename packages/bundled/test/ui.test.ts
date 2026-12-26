import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Game, loadMods, SLOTS } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

const start = (mods = DEFAULT_MODS) =>
  Game.create(loadMods(BUNDLED_MODS, mods).content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const ids = (g: Game, slot: string, subject?: string) => g.panels(slot, { viewer: g.world.playerId, subject }).map((p) => p.id);

describe('mod panels in UI slots', () => {
  it('the city fills the pause screen: Me (home, getting around, clothes, looks), Goals, Money, Jobs, and notes (T-1406)', () => {
    const g = start();
    expect(ids(g, SLOTS.me)).toEqual([
      'home.home',
      'transport.rides',
      'style.wearing',
      'governments.here',
      'crafting.you',
      'style.looks',
      'power.grid',
      'gas.net',
      'water.net',
    ]);
    expect(ids(g, SLOTS.goals)).toEqual(['aspirations.goals', 'aspirations.choose']);
    // The current and savings accounts and their statement are available from day one.
    expect(ids(g, SLOTS.money)).toEqual(['city.rent', 'bank.money', 'bank.budget', 'bank.statement', 'bank.credit']);
    expect(ids(g, SLOTS.jobs)).toEqual(['work.job', 'work.openings']);
    expect(ids(g, SLOTS.notes)).toEqual(['aspirations.note']);
    const text = JSON.stringify([SLOTS.me, SLOTS.money, SLOTS.jobs].flatMap((s) => g.panels(s, { viewer: 'player' })));
    expect(text).toMatch(/No job/);
    expect(text).toMatch(/195\.00 due Monday/);
    expect(text).toMatch(/driving licence/);
    expect(g.runtimeProblems).toEqual([]);
  });

  it('turning the transport mod off removes its panel', () => {
    const g = start(['city', 'weather']);
    expect(ids(g, SLOTS.me)).toEqual(['home.home']);
  });

  it('a job shows in the work panel once you have one', () => {
    const g = start();
    g.setFlag('player', 'job', { id: 'city.barista', since: 0, performance: 30, missed: 1, owed: 25, done: [] });
    const work = g.panels(SLOTS.jobs, { viewer: 'player' }).find((p) => p.id === 'work.job')!;
    expect(JSON.stringify(work.blocks)).toMatch(/Barista, Bean & Bloom.*shaky, 1 missed.*25\.00 due Friday/);
  });

  it('social fills the person line and card only for people you know', () => {
    const g = start();
    expect(ids(g, SLOTS.personLine, 'mara')).toEqual([]);
    g.setRelFlag('player', 'mara', 'knowsName', true);
    g.remember('player', ['mara'], 'Mara Kovač: she paints at night.', { kind: 'learned' });
    expect(ids(g, SLOTS.personLine, 'mara')).toEqual(['social.feeling']);
    const card = g.panels(SLOTS.person, { viewer: 'player', subject: 'mara' })[0]!;
    expect(card.blocks[1]).toEqual({ type: 'list', items: [{ text: 'She paints at night.' }] });
  });
});

describe('the web app owns no mod code', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  it('has no @lifesim/mod-* imports or dependencies', () => {
    const root = new URL('../../../apps/web/', import.meta.url).pathname;
    for (const f of [...files(join(root, 'src')), join(root, 'package.json')]) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/@lifesim\/mod-/);
    }
  });
});

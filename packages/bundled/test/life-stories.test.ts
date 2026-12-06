import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { fireDrama, type DramaDef } from '@lifesim/mod-drama';
import { activeStory, STORY_TIMEOUT } from '@lifesim/mod-story';
import { AXES, promisesOf } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1102: every life event is a scene with choices, and the choices lead to different places.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const ids = content
  .customRegistry<DramaDef>('drama')!
  .all()
  .map((d) => d.id);

/** A player at home at noon on Tuesday, with a job (so a layoff can happen). */
function setUp(): Game {
  const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  g.advance(MINUTES_PER_DAY + hm(12) - g.world.time);
  g.emit('move', { who: 'player', to: g.player.homeId! });
  g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 60, missed: 0, owed: 0, done: [] } });
  return g;
}
const choices = (g: Game) => g.options().filter((o) => o.actionId === 'story.choose');

/** What a choice changed: the player's stats, things, conditions, home repairs, flags, and the clock. */
function after(g: Game) {
  const p = g.player;
  const round = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  return JSON.stringify({
    t: g.world.time,
    stats: round(p.stats),
    inv: p.inventory,
    cond: p.conditions,
    broken: g.world.flags.outOfOrder ?? null,
    reference: p.flags.reference ?? null,
    phone: (g.world.flags.phone as { calls?: unknown[] } | undefined)?.calls?.length ?? 0,
  });
}

describe('life events as scenes', () => {
  it('there are ten, and each is a storylet', () => {
    expect(ids.length).toBeGreaterThanOrEqual(10);
    for (const id of ids) expect(content.customRegistry('storylets')!.get(`drama.${id}`), id).toBeDefined();
  });

  for (const id of ids)
    it(`${id}: at least two choices, each with different consequences`, () => {
      const g0 = setUp();
      fireDrama(g0, id);
      expect(activeStory(g0)?.id).toBe(`drama.${id}`);
      const labels = choices(g0).map((o) => o.label);
      expect(labels.length, id).toBeGreaterThanOrEqual(2);
      const results = new Map<string, string>();
      for (const label of labels) {
        const g = setUp();
        fireDrama(g, id);
        const opt = choices(g).find((o) => o.label === label)!;
        expect(opt.enabled, `${id}: ${label}: ${opt.reason}`).toBe(true);
        g.perform(opt.key);
        expect(activeStory(g), `${id}: ${label} ends it`).toBeUndefined();
        results.set(label, after(g));
        expect(Game.replay(content, g.log).world).toEqual(g.world);
        expect(g.runtimeProblems).toEqual([]);
      }
      expect(new Set(results.values()).size, `${id}: ${labels.join(' / ')}`).toBe(labels.length);
    });

  it('a choice you can’t afford says so', () => {
    const g = setUp();
    g.emit('stats.set', { who: 'player', values: { money: 30 } });
    fireDrama(g, 'burst-pipe');
    const plumber = choices(g).find((o) => o.label.startsWith('Call an emergency plumber'))!;
    expect(plumber.enabled).toBe(false);
    expect(plumber.reason).toBe("You can't spare €80.");
  });

  it('left alone, a life event ends with its quiet choice', () => {
    const g = setUp();
    fireDrama(g, 'lost-wallet');
    g.advance(STORY_TIMEOUT + 15);
    expect(activeStory(g)).toBeUndefined();
    const chose = g.log.filter((e) => e.type === 'story.choose').map((e) => e.data.choice);
    expect(chose).toEqual(['let-go']);
  });

  it('a want, told face to face: a scene with its person, and what you say matters', () => {
    /** Mara knows the player well enough; they spend Tuesday morning at the café. (Life events off: a quiet first day
     * with a friend would otherwise bring one of them first, T-1601.) */
    const atCafe = () => {
      const g = Game.create(content, 'city.new-in-town', {
        seed: 1,
        player: { name: 'Alex', pronouns: 'they', age: 24 },
        options: { 'drama.life-events': false },
      });
      for (const [a, b] of [
        ['player', 'mara'],
        ['mara', 'player'],
      ] as const) {
        g.setRelFlag(a, b, 'knowsName', true);
        g.relate(a, b, { [AXES.familiarity]: 25, [AXES.affection]: 15 });
      }
      g.advance(MINUTES_PER_DAY + hm(7) - g.world.time);
      g.emit('move', { who: 'player', to: 'oldtown.cafe' });
      for (let i = 0; i < 6 * 4 && !activeStory(g); i++) g.advance(15);
      return g;
    };
    const g0 = atCafe();
    const s = activeStory(g0)!;
    expect(s).toMatchObject({ id: 'social.want', with: 'mara' });
    expect(s.lines[0]!.text).toContain('apply for the evening art course at the library');
    const labels = choices(g0).map((o) => o.label);
    expect(labels).toEqual(['Offer to help her', 'Tell her to go for it', 'Say it sounds like a long shot', 'Change the subject']);
    const results = new Set<string>();
    for (const label of labels) {
      const g = atCafe();
      g.perform(choices(g).find((o) => o.label === label)!.key);
      expect(activeStory(g)).toBeUndefined();
      const ax = (k: string) => Math.round(g.axis('mara', 'player', k));
      results.add(JSON.stringify([ax(AXES.affection), ax(AXES.trust), ax(AXES.tension), promisesOf(g, 'player').length]));
      expect(Game.replay(content, g.log).world).toEqual(g.world);
    }
    expect(results.size).toBe(labels.length);
    // Told once: she doesn't tell it again.
    const g = atCafe();
    g.perform(choices(g).find((o) => o.label === 'Change the subject')!.key);
    for (let i = 0; i < 8; i++) g.advance(60);
    expect(g.log.filter((e) => e.type === 'story.start' && e.data.id === 'social.want')).toHaveLength(1);
  });

  it('B-012: away from home, a burst pipe or a power cut is news, not a bang in the bathroom', () => {
    for (const [id, home, away] of [
      ['burst-pipe', 'A bang from the bathroom', /neighbour downstairs|landlord calls/],
      ['power-cut', 'The lights flicker and die', /message from a neighbour|power cut back home/],
    ] as const) {
      const g = setUp();
      g.advance(hm(18) - (g.world.time % MINUTES_PER_DAY));
      g.emit('move', { who: 'player', to: 'oldtown.cafe' });
      fireDrama(g, id);
      const text = activeStory(g)!.lines[0]!.text;
      expect(text, id).not.toContain(home);
      expect(text, id).toMatch(away);
    }
  });
});

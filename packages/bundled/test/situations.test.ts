import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type Id } from '@lifesim/engine';
import { DRAMA_STORIES, fireSituation, knownPeople, SITUATION_STORIES, SITUATIONS, threadsOf, type SituationDef } from '@lifesim/mod-drama';
import { activeStory, startStory, type StoryCtx, type StoryletDef } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS, emptyMetrics, lifeEventStats, makeBot, metricsMod, modsForSetting, settingScenarios } from '../src';

// M16 (T-1601, T-1602): life events cast from the player's own life, threads that come back, and the gates.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = (seed = 1) => Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });

/** A month of the headless bot, as `npm run sim` plays it, with the life-event metrics. */
function botMonth(seed: number, setting = 'city', each?: (g: Game) => void) {
  const m = emptyMetrics();
  const obs = metricsMod(
    m,
    BUNDLED_MODS.map((x) => x.id),
  );
  const all = [...BUNDLED_MODS, obs];
  const c = loadMods(all, [...modsForSetting(all, setting, DEFAULT_MODS), obs.id]).content;
  const g = Game.create(c, settingScenarios(c, setting)[0]!.id, { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  const bot = makeBot(g, seed);
  let day = 0;
  while (g.world.time < 30 * MINUTES_PER_DAY) {
    g.perform(bot(g.options()).key);
    const d = Math.floor(g.world.time / MINUTES_PER_DAY);
    if (d !== day) {
      day = d;
      each?.(g);
      g.compact();
    }
  }
  return { g, m };
}

const situations = (): SituationDef[] => content.customRegistry<SituationDef>('drama-situations')!.all();
const ctxOf = (g: Game, who: Id | undefined, vars: Record<string, string>): StoryCtx => ({
  game: g,
  actor: g.player,
  ...(who ? { with: who } : {}),
  vars: { ...(who ? g.vars(who) : {}), ...vars },
});
const str = (t: string | ((c: StoryCtx) => string), c: StoryCtx) => (typeof t === 'function' ? t(c) : t);
const choicesOf = (g: Game) => g.options().filter((o) => o.actionId === 'story.choose');
const pick = (g: Game, id: string) => g.perform(choicesOf(g).find((o) => o.key.endsWith(`|${id}`))!.key);

/** Make the player and `who` acquainted. */
function acquaint(g: Game, who: Id, familiarity = 30, affection = 20) {
  g.emit('relation.flag', { from: g.world.playerId, to: who, key: 'knowsName', value: true });
  g.relate(g.world.playerId, who, { 'rel.familiarity': familiarity, 'rel.affection': affection });
  g.relate(who, g.world.playerId, { 'rel.familiarity': familiarity, 'rel.affection': affection });
}
const adultResident = (g: Game) => Object.values(g.world.characters).find((c) => !c.isPlayer && c.age >= 30)!.id;

describe('adaptive life events (M16)', () => {
  it('T-1601: over 30 days on seeds 1-3 and the town, most life events are about the player’s own people; ≥3 follow-ups; no opening repeats in 14 days; every one has 2+ choices', () => {
    for (const [seed, setting] of [
      [1, 'city'],
      [2, 'city'],
      [3, 'city'],
      [1, 'town'],
    ] as const) {
      const { g, m } = botMonth(seed, setting);
      const s = lifeEventStats(m);
      const at = `seed ${seed} ${setting}`;
      expect(s.personalShare, at).toBeGreaterThanOrEqual(0.7);
      expect(s.follows, at).toBeGreaterThanOrEqual(3);
      expect(s.repeats, at).toBe(0);
      expect(s.fewChoices, at).toBe(0);
      expect(m.lifeTexts.length, at).toBe(s.events);
      expect(g.runtimeProblems, at).toEqual([]);
    }
  }, 90_000);

  it('T-1601: every situation template, checked against 30-day worlds: casts are adults the player knows, every text and label fills', () => {
    const bad: string[] = [];
    let checked = 0;
    const check = (g: Game, story: StoryletDef, who: Id | undefined, vars: Record<string, string>) => {
      const c = ctxOf(g, who, { ...vars, ...(who ? { first: g.char(who).name.split(' ')[0]! } : {}) });
      const step = story.steps[story.start ?? 'start']!;
      for (const t of [str(story.title, c), str(step.text, c), ...step.choices.map((ch) => str(ch.label, c))])
        if (/[{}]|\[missing text/.test(t) || !t.trim()) bad.push(`${story.id}: ${t}`);
      checked++;
    };
    for (const seed of [1, 2, 3])
      botMonth(seed, 'city', (g) => {
        for (const def of situations())
          for (const cast of def.casts(g)) {
            if (cast.who) {
              const c = g.char(cast.who);
              if (c.age < 18 || c.isPlayer || !g.rel(g.world.playerId, cast.who).flags.knowsName) bad.push(`${def.id} cast ${c.name} (${c.age})`);
            }
            check(g, content.customRegistry<StoryletDef>('storylets')!.require(def.story), cast.who, {
              ...cast.vars,
              ...(cast.kind ? { kind: cast.kind } : {}),
            });
          }
        // The follow-ups, with whoever the player knows best and every kind they can carry.
        const who = knownPeople(g)[0];
        if (who)
          for (const s of SITUATION_STORIES.filter((x) => !situations().some((d) => d.story === x.id)))
            for (const kind of ['savings', 'fit', 'friends', 'promotion']) check(g, s, who, { kind, venue: 'The Venue' });
      });
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(50);
  }, 90_000);

  it('every life event’s choices lead to different consequences', () => {
    const base = start(2);
    base.advance(hm(10, 0));
    const who = adultResident(base);
    acquaint(base, who);
    base.emit('stats.set', { who: 'player', values: { money: 500 } });
    const stories = [...DRAMA_STORIES, ...SITUATION_STORIES];
    const kinds: Record<string, string[]> = {
      'drama.favour': ['wardrobe', 'plants', 'lend'],
      'drama.goal': ['savings', 'fit', 'friends', 'promotion'],
      'drama.goal-again': ['savings', 'fit', 'friends', 'promotion'],
    };
    const same: string[] = [];
    for (const s of stories) {
      for (const kind of kinds[s.id] ?? ['']) {
        const step = s.steps[s.start ?? 'start']!;
        const outcomes = step.choices.map((ch) => {
          const g = Game.load(content, structuredClone(base.save())).game;
          if (s.id === 'drama.goal' || s.id === 'drama.goal-again')
            g.emit('flag.set', { who: 'player', key: 'job', value: { id: 'city.barista', since: 0, performance: 50, missed: 0, owed: 0, done: [] } });
          startStory(g, s.id, { with: who, vars: { kind, first: g.char(who).name.split(' ')[0]!, venue: 'The Venue', amount: '€80' } });
          expect(activeStory(g)?.id, s.id).toBe(s.id);
          const opt = choicesOf(g).find((o) => o.key.endsWith(`|${ch.id}`));
          if (!opt?.enabled) return null;
          g.perform(opt.key);
          const { story: _s, storyQueue: _q, ...flags } = g.world.flags;
          return JSON.stringify([g.world.characters, g.world.relations, g.world.memories, flags]);
        });
        const offered = outcomes.filter((x) => x !== null);
        expect(offered.length, `${s.id}/${kind}: choices offered`).toBeGreaterThanOrEqual(2);
        if (new Set(offered).size !== offered.length) same.push(`${s.id}${kind ? `/${kind}` : ''}`);
      }
    }
    expect(same).toEqual([]);
  });

  it('T-1602: a declined favour changes that resident’s opinion, they remember it, and it comes back as a follow-up', () => {
    const g = start(3);
    g.advance(hm(11, 0));
    const who = adultResident(g);
    acquaint(g, who);
    const before = g.axis(who, 'player', 'rel.affection');
    const favour = situations().find((d) => d.id === 'favour')!;
    fireSituation(g, favour, { who, kind: 'plants', score: 1 });
    expect(activeStory(g)?.id).toBe('drama.favour');
    pick(g, 'decline');
    expect(g.axis(who, 'player', 'rel.affection')).toBeLessThan(before);
    expect(g.memoriesOf(who, 'player').some((m) => /couldn't help/.test(m.text))).toBe(true);
    const thread = threadsOf(g).find((t) => t.who === who)!;
    expect(thread.story).toBe('drama.favour-cool');
    // It comes back on its own once due, in waking hours.
    g.advance(thread.due - g.world.time + 13 * 60);
    expect(g.log.some((e) => e.type === 'drama.event' && e.data.follow && e.data.who === who)).toBe(true);
    expect(threadsOf(g).some((t) => t.id === thread.id)).toBe(false);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a favour nobody answered (the player walked away) is not a refusal: no hard feelings, no coolness thread', () => {
    const g = start(3);
    g.advance(hm(11, 0));
    const who = adultResident(g);
    acquaint(g, who);
    const before = g.axis(who, 'player', 'rel.affection');
    fireSituation(
      g,
      situations().find((d) => d.id === 'favour')!,
      { who, kind: 'wardrobe', score: 1 },
    );
    g.advance(13 * 60);
    expect(activeStory(g)?.id).not.toBe('drama.favour');
    expect(g.log.some((e) => e.type === 'story.choose' && e.data.choice === 'decline')).toBe(true);
    expect(g.axis(who, 'player', 'rel.affection')).toBe(before);
    expect(threadsOf(g).some((t) => t.who === who)).toBe(false);
  });

  it('T-1602: helping instead warms them, and a different thread opens', () => {
    const g = start(3);
    g.advance(hm(11, 0));
    const who = adultResident(g);
    acquaint(g, who);
    const before = g.axis(who, 'player', 'rel.affection');
    fireSituation(
      g,
      situations().find((d) => d.id === 'favour')!,
      { who, kind: 'plants', score: 1 },
    );
    pick(g, 'help.plants');
    expect(g.axis(who, 'player', 'rel.affection')).toBeGreaterThan(before);
    expect(threadsOf(g).find((t) => t.who === who)?.story).toBe('drama.favour-thanks');
  });

  it('age guard: nobody under 18 is ever cast, however well the player knows them', () => {
    const g = start(1);
    g.advance(hm(12, 0));
    // A 16-year-old neighbour the player knows well, with memories of the last days together.
    const adult = g.char(adultResident(g));
    const minor = { ...structuredClone(adult), id: 'teen', name: 'Robin Teen', age: 16, flags: {} };
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters[minor.id] = structuredClone(minor);
    acquaint(g, minor.id, 80, 80);
    g.remember('player', ['teen'], 'Talked with Robin for ages.', { salience: 6 });
    g.emit('flag.set', { who: 'player', key: 'aspirations', value: { active: { friends: 0 } } });
    expect(knownPeople(g)).not.toContain(minor.id);
    for (const def of situations()) expect(def.casts(g).map((c) => c.who)).not.toContain(minor.id);
    // An adult in the same position is cast (so the guard is what keeps Robin out).
    g.emit('character.add', { character: { ...minor, id: 'adult2', name: 'Sam Grown', age: 19 } });
    acquaint(g, 'adult2', 80, 80);
    g.remember('player', ['adult2'], 'Talked with Sam for ages.', { salience: 6 });
    expect(situations().flatMap((d) => d.casts(g).map((c) => c.who))).toContain('adult2');
  });

  it('the director needs no model: the situations are registered and life events play with the AI off', () => {
    expect(
      situations()
        .map((d) => d.id)
        .sort(),
    ).toEqual(SITUATIONS.map((d) => d.id).sort());
    const { m } = botMonth(2);
    expect(m.lifeEvents.length).toBeGreaterThan(5);
  });
});

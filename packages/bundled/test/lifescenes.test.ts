import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type Id } from '@lifesim/engine';
import { activeStory, type StoryCtx } from '@lifesim/mod-story';
import { AXES, LIFE_STORIES } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1603: residents' lives (a breakup, a falling-out, a want come true or fallen through, a move) become scenes when
// the player is there or knows the person well enough.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => {
  const g = Game.create(content, 'city.new-in-town', {
    seed: 1,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
    options: { 'drama.life-events': false },
  });
  g.advance(hm(11, 0));
  return g;
};
function know(g: Game, who: Id, familiarity = 30) {
  g.setRelFlag('player', who, 'knowsName', true);
  g.setRelFlag(who, 'player', 'knowsName', true);
  g.relate('player', who, { [AXES.familiarity]: familiarity, [AXES.affection]: 15 });
  g.relate(who, 'player', { [AXES.familiarity]: familiarity, [AXES.affection]: 15 });
}
const choices = (g: Game) => g.options().filter((o) => o.actionId === 'story.choose');
const pick = (g: Game, id: string) => g.perform(choices(g).find((o) => o.key.endsWith(`|${id}`))!.key);
const breakup = (g: Game, a: Id, b: Id) => g.emit('social.bond', { a, b, kind: 'breakup', reason: 'after 3 arguments' });
const scenes = (g: Game) => g.log.filter((e) => e.type === 'social.life-scene').map((e) => e.data as { who: Id; kind: string; how: string });

describe("residents' lives as scenes (T-1603)", () => {
  it('a breakup the player sees happen is a scene with the one they know better, there and then', () => {
    const g = start();
    const place = g.player.location;
    for (const w of ['nina', 'sam']) g.emit('move', { who: w, to: place });
    know(g, 'sam', 10);
    breakup(g, 'nina', 'sam');
    const s = activeStory(g)!;
    expect(s).toMatchObject({ id: 'social.life.breakup', with: 'sam' });
    expect(s.vars.how).toBe('here');
    expect(s.lines[0]!.text).not.toMatch(/[{}]/);
    const before = g.axis('sam', 'player', AXES.affection);
    pick(g, 'comfort.here');
    expect(g.axis('sam', 'player', AXES.affection)).toBeGreaterThan(before);
    expect(g.memoriesOf('sam', 'player').some((m) => /checked I was all right/.test(m.text))).toBe(true);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a breakup elsewhere reaches the player as news only if they know one of them well enough', () => {
    const far = start();
    breakup(far, 'nina', 'sam');
    expect(scenes(far)).toEqual([]);
    const g = start();
    know(g, 'nina', 30);
    breakup(g, 'nina', 'sam');
    expect(scenes(g)).toEqual([{ who: 'nina', kind: 'breakup', how: 'news' }]);
    expect(activeStory(g)?.title).toBe('Nina and Sam are over');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a want come true is news (as thanks if the player helped), a move asks for hands, a fall-through is a setback', () => {
    const cases: [string, 'done' | 'failed', string, RegExp][] = [
      ['elif.exams', 'done', 'social.life.news', /internship/],
      ['jonas.rent-crisis', 'done', 'social.life.news', /you helped Jonas/],
      ['daniel.deposit', 'done', 'social.life.move', /got a flat together/],
      ['jonas.rent-crisis', 'failed', 'social.life.setback', /Saturdays/],
    ];
    for (const [id, status, story, text] of cases) {
      const g = start();
      const who = id.split('.')[0]!;
      know(g, who);
      g.emit('agenda.change', { id, status, who, ...(id === 'daniel.deposit' ? { home: 'riverside.homes' } : {}) });
      const s = activeStory(g);
      expect(s?.id, id).toBe(story);
      expect(s!.lines[0]!.text, id).toMatch(text);
      expect(s!.lines[0]!.text, id).not.toMatch(/[{}]/);
    }
  });

  it('at most one a day, and not about the same person twice in a week', () => {
    const g = start();
    know(g, 'nina');
    know(g, 'elif');
    breakup(g, 'nina', 'sam');
    pick(g, 'space');
    g.emit('agenda.change', { id: 'elif.exams', status: 'done', who: 'elif' });
    expect(scenes(g).length).toBe(1);
    g.advance(MINUTES_PER_DAY + 60);
    g.emit('social.bond', { a: 'nina', b: 'jonas', kind: 'fell-out', reason: 'x' });
    expect(scenes(g).length).toBe(1);
    g.emit('agenda.change', { id: 'elif.exams', status: 'done', who: 'elif' });
    expect(scenes(g).map((s) => s.who)).toEqual(['nina', 'elif']);
  });

  it('age guard: no scene about anyone under 18', () => {
    const g = start();
    const teen = { ...structuredClone(g.char('nina')), id: 'teen', name: 'Robin Teen', age: 16, flags: {} };
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.teen = structuredClone(teen);
    know(g, 'teen', 60);
    g.emit('social.bond', { a: 'teen', b: 'sam', kind: 'fell-out', reason: 'x' });
    expect(scenes(g)).toEqual([]);
  });

  it('every scene: 2+ choices in each telling, each with a different consequence', () => {
    const base = start();
    know(base, 'nina');
    base.emit('stats.set', { who: 'player', values: { money: 300 } });
    const same: string[] = [];
    for (const s of LIFE_STORIES)
      for (const how of ['here', 'news']) {
        const step = s.steps.start!;
        const c = { game: base, actor: base.player, with: 'nina', vars: { how } } as StoryCtx;
        const offered = step.choices.filter((ch) => (ch.available ? ch.available(c) : true) === true);
        expect(offered.length, `${s.id}/${how}`).toBeGreaterThanOrEqual(2);
        const out = offered.map((ch) => {
          const g = Game.load(content, structuredClone(base.save())).game;
          g.emit('story.queue', {
            story: {
              id: s.id,
              with: 'nina',
              vars: { how, first: 'Nina', First: 'Nina', other: 'Sam', Other: 'Sam', fact: 'x.', Fact: 'X.' },
              at: g.world.time,
            },
          });
          for (let i = 0; i < 12 && !activeStory(g); i++) g.advance(5);
          expect(activeStory(g)?.id).toBe(s.id);
          pick(g, ch.id);
          const { story: _s, storyQueue: _q, ...flags } = g.world.flags;
          return JSON.stringify([g.world.characters, g.world.relations, g.world.memories, flags]);
        });
        if (new Set(out).size !== out.length) same.push(`${s.id}/${how}`);
      }
    expect(same).toEqual([]);
  });
});

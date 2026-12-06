import { describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, hm } from '@lifesim/engine';
import { chatTopics } from '@lifesim/mod-core-life';
import { addFact, allFacts, AXES } from '@lifesim/mod-social';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-1003: small talk is about what's going on: the weather, news the speaker knows, what they want, your job.
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const fresh = { 'need.food': 90, 'need.energy': 90, 'need.hygiene': 90, 'need.fun': 90, 'need.social': 60 };
const WEATHER_TALK = ['the rain', 'the cold snap', 'the sunshine', 'the grey sky'];

function friendsWithMara(seed = 1): Game {
  const g = Game.create(content, 'city.new-in-town', { seed, player: { name: 'Alex', pronouns: 'they', age: 24 } });
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const) {
    g.setRelFlag(a, b, 'knowsName', true);
    g.relate(a, b, { [AXES.familiarity]: 35, [AXES.affection]: 30 });
  }
  return g;
}

describe('small talk about real things', () => {
  it('the sources: weather, news she knows, her want, your job (or job hunt)', () => {
    const g = friendsWithMara();
    addFact(g, { id: 'test.jonas-rent', about: ['jonas'], text: 'Jonas Weber is behind on the café rent.', kind: 'event', juicy: 4 }, ['mara']);
    const texts = chatTopics(g, 'mara', 'player').map((t) => t.text);
    expect(texts).toContain('the news that Jonas Weber is behind on the café rent');
    expect(texts).toContain('her plan to apply for the evening art course at the library');
    expect(texts.some((t) => WEATHER_TALK.includes(t))).toBe(true);
    expect(texts).toContain('your job hunt');
    // Her own topics, from the voice sheet.
    expect(texts).toContain('last night’s painting');
    // News about the listener, and secrets, are not small talk.
    addFact(g, { id: 'test.about-you', about: ['player'], text: 'Alex Doe sings in the shower.', kind: 'personal', juicy: 3 }, ['mara']);
    expect(
      chatTopics(g, 'mara', 'player')
        .map((t) => t.text)
        .join('|'),
    ).not.toContain('sings in the shower');
  });

  it('a scripted week of chats with Mara names real things, and you learn her news', () => {
    const g = friendsWithMara();
    addFact(g, { id: 'test.jonas-rent', about: ['jonas'], text: 'Jonas Weber is behind on the café rent.', kind: 'event', juicy: 4 }, ['mara']);
    const said: string[] = [];
    let hired = false;
    for (let d = 1; d <= 7; d++) {
      for (const h of [8, 10, 12]) {
        const t = d * MINUTES_PER_DAY + hm(h);
        if (g.world.time < t) g.advance(t - g.world.time);
        g.emit('stats.set', { who: 'player', values: fresh });
        g.emit('move', { who: 'player', to: g.char('mara').location });
        const chat = g.options().find((o) => o.actionId === 'social.chat' && o.target === 'mara' && o.enabled);
        if (!chat) continue;
        const before = g.log.length;
        g.perform(chat.key);
        said.push(
          ...g.log
            .slice(before)
            .filter((e) => e.type === 'narrate')
            .map((e) => (e.data as { text: string }).text),
        );
      }
      // Midweek, a job: then it's something to talk about.
      if (d === 3 && !hired) {
        g.setFlag('player', 'job', { id: 'city.barista', since: g.world.time, performance: 60, missed: 0, owed: 0, done: [] });
        hired = true;
      }
    }
    const all = said.join('\n');
    expect(said.length).toBeGreaterThan(10);
    expect(all).toContain('Jonas Weber is behind on the café rent');
    expect(all).toMatch(/her plan to apply for the evening art course/);
    expect(WEATHER_TALK.some((w) => all.includes(w))).toBe(true);
    expect(all).toMatch(/your (new job|shifts) at Bean & Bloom|your job hunt/);
    // She told you the news.
    const fact = allFacts(g).find((f) => f.id === 'test.jonas-rent')!;
    expect(fact.known.find((k) => k.who === 'player')).toMatchObject({ how: 'told' });
    expect(Game.replay(content, g.log).world).toEqual(g.world);
    expect(g.runtimeProblems).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type CompleteRequestLike } from './support';
import { setProvider } from '@lifesim/mod-ai';
import { fireDrama } from '@lifesim/mod-drama';
import { activeStory } from '@lifesim/mod-story';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { narrationQueue } from '../src';
import { FakeProvider } from '../../ai-dialogue/test/fake';
import { FakeModel } from '../../ai-dialogue/test/harness';
import { narrationGates, runNarrationEval } from './harness';

// T-1301: scene openings, life events and recaps in the model's words, after the line check; written text otherwise.
const content = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'narrator']).content;
const plain = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const fresh = { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 60, 'need.social': 60 };
const start = (c = content) => Game.create(c, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
const passage = (req: CompleteRequestLike) => req.messages.at(-1)!.content.split('Passage:\n')[1]!;

/** Run the follow-ups the web runs by itself (with their `prepare`), as the session does. */
async function followUps(g: Game): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const next = g.options().find((o) => o.auto && o.enabled);
    if (!next) return;
    await g.performAsync(next.key);
  }
}
/** Tuesday evening at home; a pipe bursts. */
function pipeBursts(c = content): Game {
  const g = start(c);
  g.advance(MINUTES_PER_DAY + hm(19) - g.world.time);
  g.emit('stats.set', { who: 'player', values: fresh });
  fireDrama(g, 'burst-pipe');
  return g;
}
const feedText = (g: Game, seq: number) =>
  g.log.filter((e) => e.type === 'narrate.revise' && e.data.seq === seq).at(-1)?.data.text ?? g.log.find((e) => e.seq === seq)!.data.text;

describe('the narrator', () => {
  it('a life event opens in the model words, in the feed and the scene, after the check; replay holds', async () => {
    const fake = new FakeProvider((req) =>
      req.schemaName === 'narrate' ? { text: `Water everywhere, all at once. ${passage(req).split('.')[0]}.` } : {},
    );
    setProvider(content, fake);
    try {
      const g = pipeBursts();
      // Monday's recap (from crossing midnight), then the burst pipe.
      expect(narrationQueue(g).map((j) => j.kind)).toEqual(['recap', 'opening']);
      const job = narrationQueue(g)[1]!;
      expect(job).toMatchObject({ kind: 'opening', story: 'drama.burst-pipe' });
      await followUps(g);
      expect(narrationQueue(g)).toEqual([]);
      const told = feedText(g, job.seq);
      expect(told).toMatch(/^Water everywhere, all at once\. /);
      expect(activeStory(g)!.lines[0]!.text).toBe(told);
      // The prompt carries the written passage and only real facts.
      const req = fake.requests.filter((r) => r.schemaName === 'narrate').at(-1)!;
      expect(req.messages[0]!.content).toMatch(/second person/);
      expect(passage(req)).toBe(job.text);
      // The choices are still the engine's.
      expect(g.options().filter((o) => o.actionId === 'story.choose' && o.enabled).length).toBeGreaterThanOrEqual(2);
      expect(Game.replay(content, g.log).world).toEqual(g.world);
      expect(g.runtimeProblems).toEqual([]);
    } finally {
      setProvider(content, null);
    }
  });

  for (const [what, text] of [
    ['an invented person', 'Gregor Vance from upstairs bangs on the door: water is pouring through his ceiling.'],
    ['a real person the player has never met', 'Viktor Brandt is already in the hall, shouting about the water.'],
    ['meta talk', 'As an AI narrator, I can tell you the pipe has burst and the floor is wet.'],
    ['too little', 'Water.'],
  ] as const)
    it(`a retelling with ${what} is not shown: the written text stays`, async () => {
      setProvider(content, new FakeProvider((req) => (req.schemaName === 'narrate' ? { text } : {})));
      try {
        const g = pipeBursts();
        const job = narrationQueue(g).find((j) => j.kind === 'opening')!;
        await followUps(g);
        expect(g.log.some((e) => e.type === 'narrate.revise')).toBe(false);
        expect(feedText(g, job.seq)).toBe(job.text);
        const done = g.log.filter((e) => e.type === 'narrator.done').at(-1)!.data;
        expect(done.source).toBe('written');
        expect(done.issues.length).toBeGreaterThan(0);
      } finally {
        setProvider(content, null);
      }
    });

  it('with the model down mid-game: the written text, and the queue still drains', async () => {
    const fake = new FakeProvider();
    setProvider(content, fake);
    try {
      const g = pipeBursts();
      fake.down = true;
      await followUps(g);
      expect(narrationQueue(g)).toEqual([]);
      expect(g.log.filter((e) => e.type === 'narrator.done').at(-1)!.data).toMatchObject({ source: 'written', issues: ['unreachable'] });
      // Down now: nothing more is queued.
      fireDrama(g, 'power-cut');
      expect(narrationQueue(g)).toEqual([]);
    } finally {
      setProvider(content, null);
    }
  });

  it('the day recap at midnight is retold too', async () => {
    setProvider(
      content,
      new FakeProvider((req) => (req.schemaName === 'narrate' ? { text: `${passage(req).split(',')[0]} went by quietly, and you let it.` } : {})),
    );
    try {
      const g = start();
      g.advance(MINUTES_PER_DAY - g.world.time);
      const job = narrationQueue(g).find((j) => j.kind === 'recap')!;
      expect(job.text).toMatch(/^Monday, in short: /);
      await followUps(g);
      expect(feedText(g, job.seq)).toBe('Monday went by quietly, and you let it.');
    } finally {
      setProvider(content, null);
    }
  });

  it('with the AI off, the mod changes nothing: the same log as a game without it', () => {
    // No model has answered (a fresh provider is "unknown"; the sim has none that answers): nothing is queued.
    const a = pipeBursts();
    a.advance(2 * MINUTES_PER_DAY - a.world.time);
    const b = pipeBursts(plain);
    b.advance(2 * MINUTES_PER_DAY - b.world.time);
    expect(a.log.some((e) => e.type.startsWith('narrator.'))).toBe(false);
    expect(a.log.map((e) => [e.type, e.t])).toEqual(b.log.map((e) => [e.type, e.t]));
    expect(a.options().some((o) => o.actionId === 'narrator.tell')).toBe(false);
  });

  it('a headless run performs the step without asking: the written text stays', () => {
    setProvider(content, new FakeProvider());
    try {
      const g = pipeBursts();
      const job = narrationQueue(g).find((j) => j.kind === 'opening')!;
      while (narrationQueue(g).length) g.perform(g.options().find((o) => o.actionId === 'narrator.tell')!.key);
      expect(g.log.filter((e) => e.type === 'narrator.done').every((e) => e.data.source === 'written')).toBe(true);
      expect(feedText(g, job.seq)).toBe(job.text);
    } finally {
      setProvider(content, null);
    }
  });
});

describe('the narration eval (npm run eval)', () => {
  it('holds its gates with the fake model: valid, nothing invented shown, the planted faults caught', async () => {
    const { card, rows } = await runNarrationEval(new FakeModel());
    expect(narrationGates(card, false)).toEqual([]);
    expect(rows.length).toBeGreaterThanOrEqual(16);
    expect(card.caught).toBeGreaterThanOrEqual(2);
    expect(rows.filter((r) => r.kind === 'recap').length).toBe(3);
  });
});

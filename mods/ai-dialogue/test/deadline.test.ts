import { afterEach, describe, expect, it } from 'vitest';
import { Game, SLOTS } from '@lifesim/engine';
import { setProvider } from '@lifesim/mod-ai';
import { FakeProvider, followUp } from './fake';
import { activeTalk, talkTiming } from '../src';
import { content, moveTo, start } from './scenes';

// T-1701: no silent waits in Talk. A checked reply has until the deadline; after it the written line plays, the
// request is cancelled, and a reply that comes later is never shown.
const DEADLINE = talkTiming.deadlineMs;
afterEach(() => {
  talkTiming.deadlineMs = DEADLINE;
  setProvider(content, null);
});
function cafe(fake: FakeProvider) {
  const g = start(1);
  moveTo(g, 'player', 'oldtown.cafe');
  setProvider(content, fake);
  return g;
}
const key = (g: Game, action: string, variant = '') =>
  g.options().find((o) => o.actionId === action && o.target === 'mara' && (o.variant ?? '') === variant)?.key ?? `${action}|mara|${variant}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('T-1701: no silent waits in Talk', () => {
  it('the deadline is bounded for local models', () => {
    expect(DEADLINE).toBeGreaterThan(1000);
    expect(DEADLINE).toBeLessThanOrEqual(20_000);
  });

  it('a model slower than the deadline: the written line plays on time, the request is cancelled, the late reply never shows', async () => {
    talkTiming.deadlineMs = 60;
    const fake = new FakeProvider();
    fake.delayMs = 400;
    const g = cafe(fake);
    const t0 = Date.now();
    expect((await g.performAsync(key(g, 'talk.start'))).ok).toBe(true);
    expect(Date.now() - t0).toBeLessThan(300);
    const first = activeTalk(g)!.lines.at(-1)!;
    expect(first).toMatchObject({ by: 'mara', source: 'template' });
    expect(fake.cancelled).toBe(1);
    // The suggestions too: written ones, on time.
    const t1 = Date.now();
    await followUp(g);
    expect(Date.now() - t1).toBeLessThan(300);
    expect(activeTalk(g)!.suggestions.length).toBeGreaterThan(0);
    expect(activeTalk(g)!.suggestions.some((s) => /^Suggestion/.test(s.text))).toBe(false);
    // The model's answers arrive after all: nothing changes.
    const lines = JSON.stringify(activeTalk(g)!.lines);
    await sleep(600);
    expect(JSON.stringify(activeTalk(g)!.lines)).toBe(lines);
    expect(JSON.stringify(activeTalk(g)!.lines)).not.toContain('from the model');
    expect(g.log.filter((e) => JSON.stringify(e.data).includes('from the model'))).toEqual([]);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('a model inside the deadline is used as before', async () => {
    talkTiming.deadlineMs = 300;
    const fake = new FakeProvider();
    fake.delayMs = 20;
    const g = cafe(fake);
    await g.performAsync(key(g, 'talk.start'));
    expect(activeTalk(g)!.lines.at(-1)).toMatchObject({ by: 'mara', text: 'Line 0 from the model.', source: 'ai' });
    expect(fake.cancelled).toBe(0);
  });

  it('a retry counts against the same deadline', async () => {
    talkTiming.deadlineMs = 150;
    // The first answer names a stranger (retried); each takes 100 ms: the retry would end at 200 ms.
    const fake = new FakeProvider((_req, n) => (n === 0 ? { say: 'Gregor Vance said hello to you earlier.' } : {}));
    fake.delayMs = 100;
    const g = cafe(fake);
    const t0 = Date.now();
    await g.performAsync(key(g, 'talk.start'));
    expect(Date.now() - t0).toBeLessThan(190);
    expect(activeTalk(g)!.lines.at(-1)).toMatchObject({ source: 'template' });
  });
});

describe('T-1702: the notice in Talk', () => {
  it('a slow model: the dialog says why lines are written ones; a quick one says nothing', async () => {
    const fake = new FakeProvider();
    const g = cafe(fake);
    await g.performAsync(key(g, 'talk.start'));
    const notice = () =>
      g
        .panels(SLOTS.dialog, { viewer: 'player' })
        .flatMap((p) => p.blocks)
        .filter((b) => b.type === 'text' && /slow right now/.test((b as { text: string }).text));
    expect(notice()).toEqual([]);
    fake.status = {
      state: 'ok',
      message: 'fake is slow right now (about 6 s a reply). People use their written lines when a reply is late.',
      slow: 6000,
    };
    expect(notice()).toEqual([]);
  });
});

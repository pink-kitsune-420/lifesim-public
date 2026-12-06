import { describe, expect, it } from 'vitest';
import type { CompleteRequest } from '@lifesim/mod-ai';
import { compare, FakeModel, gates, repetitive, runEval } from './harness';
import { SCENES } from './scenes';
import { SUITE } from './suite';

// T-207: the harness must measure the fake model's known faults exactly, or its live numbers mean nothing.
/** A line after which the conversation went on (a goodbye ends it, and nothing follows to suggest). */
const activeAfter = (r: { suggest?: unknown }) => r.suggest !== undefined;
describe('eval harness', () => {
  it('scores the fake model exactly as its injected faults say', async () => {
    const fake = new FakeModel();
    const { card, rows } = await runEval(fake, { model: 'fake-model' });
    expect(card.scenes).toBe(SUITE.length);
    expect(card.requests).toBe(fake.n + fake.s);
    // Suggestions: one request after every line the model voiced, none after written lines; the broken ones fall
    // back to written suggestions.
    expect(card.suggest.requests).toBe(fake.s);
    expect(card.suggest.requests).toBe(rows.filter((r) => r.source === 'ai' && activeAfter(r)).length);
    const brokenS = Array.from({ length: fake.s }, (_, s) => FakeModel.suggestFault(s)).filter(Boolean).length;
    expect(brokenS).toBeGreaterThan(0);
    expect(card.suggest.valid_pct).toBe(Math.round((1000 * (fake.s - brokenS)) / fake.s) / 10);
    expect(rows.filter((r) => r.suggest?.source === 'template').length).toBe(brokenS);
    expect(card.suggest.p50).toBeGreaterThanOrEqual(400);
    expect(card.suggest.p95).toBeLessThanOrEqual(800);
    // First attempts: the fake's log says which requests opened a scene.
    const firstNs = rows.map((r, i) => rows.slice(0, i).reduce((n, x) => n + x.calls.length, 0));
    const badFirst = firstNs.filter((n) => FakeModel.faultOf(n) === 'json').length;
    expect(card.valid_pct).toBe(Math.round((1000 * (SUITE.length - badFirst)) / SUITE.length) / 10);
    // Every invention and meta line was caught and retried, and none was shown.
    const injected = fake.log.filter((l) => l.fault === 'invent').length;
    expect(card.caught['invented-place']).toBe(injected);
    expect(card.caught.meta).toBe(fake.log.filter((l) => l.fault === 'meta').length);
    expect(card.invented_shown).toBe(0);
    expect(rows.every((r) => !/Elm Street|as an ai/i.test(r.shown))).toBe(true);
    // Retries: one per scene whose first reply was dropped by the check.
    expect(card.retries).toBe(firstNs.filter((n) => ['invent', 'meta'].includes(FakeModel.faultOf(n) ?? '')).length);
    // The planted repeats (and the line they copy) are exactly what is detected as repetition.
    const shown = rows.filter((r) => r.source === 'ai');
    const copies = shown.filter((r) => r.shown === shown[0]!.shown).length;
    expect(copies).toBeGreaterThan(1);
    expect(card.repetition_pct).toBe(Math.round((1000 * copies) / shown.length) / 10);
    // One cold reply per conversation (one per scene), the rest warm.
    expect(rows.filter((r) => r.cold).length).toBe(SCENES.length);
    // Latencies are 900..1800 ms by request number.
    expect(card.latency_ms.p50).toBeGreaterThanOrEqual(900);
    expect(card.latency_ms.p95).toBeLessThanOrEqual(1800);
    // A failed request is not a "drop": drops are only lines the model sent and the check threw away.
    expect(card.dropped_pct).toBeLessThanOrEqual(2);
  });

  it('turns of one conversation share the prompt up to the new turn, so the server cache is reused', async () => {
    const fake = new FakeModel();
    const reqs: CompleteRequest[] = [];
    const orig = fake.complete.bind(fake);
    fake.complete = async (req?: CompleteRequest) => {
      reqs.push(req!);
      return orig(req);
    };
    await runEval(fake, { only: ['02-'] });
    expect(reqs.length).toBeGreaterThanOrEqual(5);
    // The system message (instructions and scene card) stays the same as the clock moves; only a real change in how
    // they feel about the player rewrites it (here affection crosses "like" -> "fond" once).
    const sys = reqs.map((r) => r.messages[0]!.content);
    const feelings = (t: string) => t.split('\n').find((l) => l.includes('How you feel about them'));
    sys.slice(1).forEach((t, k) => {
      if (feelings(t) === feelings(sys[k]!)) expect(t).toBe(sys[k]);
    });
    expect(new Set(sys).size).toBeLessThanOrEqual(2);
    // ...and each request extends the previous one's history: only the newest user message differs.
    const a = reqs[1]!.messages;
    const b = reqs[2]!.messages;
    expect(b.slice(0, a.length - 1)).toEqual(a.slice(0, -1));
  });

  it('gates and baseline comparison', async () => {
    const { card } = await runEval(new FakeModel(), { only: ['01-', '02-'] });
    expect(gates({ ...card, valid_pct: 97 }, false)).toContain('valid 97% < 98%');
    expect(gates({ ...card, valid_pct: 100, latency_ms: { p50: 3000, p95: 4000, cold_p50: 3000, warm_p50: 3000 } }, true)).toContain(
      'p50 3000 ms > 2500 ms',
    );
    expect(gates({ ...card, valid_pct: 100, latency_ms: { p50: 3000, p95: 4000, cold_p50: 3000, warm_p50: 3000 } }, false)).toEqual([]);
    const diff = compare({ ...card, valid_pct: 90, repetition_pct: 20 }, { ...card, valid_pct: 100, repetition_pct: 0 });
    expect(diff.filter((d) => d.regression).map((d) => d.metric)).toEqual(['valid_pct', 'repetition_pct']);
  });

  it('repetition: near-duplicates and shared openings', () => {
    expect(repetitive(['The rain is nice today.', 'The rain is nice today!', 'Something else entirely.'])).toBe(2);
    expect(repetitive(['Well, I think so too.', 'Well, I think so, maybe not.', 'No.'])).toBe(2);
    expect(repetitive(['A b c.', 'D e f.'])).toBe(0);
  });
});

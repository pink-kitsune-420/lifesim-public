import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkModel, OpenAIProvider, SLOW_REPLY_MS, type ProviderSettings, type ProviderStatus } from '../src';

// T-1702: a model too slow for a conversation says so (the status stays "ok": it answers, just late). A throttled
// server triggers the notice; a normal one doesn't; it clears once replies are quick again.
let server: Server;
let base = '';
/** How long each reply "takes", in the provider's clock: the server moves the clock on and answers at once. */
let delay = 0;
let clock = 0;
/** Real time the server holds a reply (for cancelling one). */
let hold = 0;
beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    req.on('end', () =>
      setTimeout(() => {
        clock += delay;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            model: 'm',
            choices: [{ message: { content: '{"say":"Coming right up."}' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 1, completion_tokens: 1 },
          }),
        );
      }, hold),
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const settings: () => ProviderSettings = () => ({ enabled: true, endpoint: base, model: 'm', apiKey: '', timeout: 5, structured: 'json_schema' });
/** A provider on the test's clock: a 6 s reply without waiting 6 s. */
function provider() {
  hold = 0;
  const p = new OpenAIProvider(settings(), undefined, () => clock);
  const seen: ProviderStatus[] = [];
  p.onStatus((s) => seen.push({ ...s }));
  return { p, seen };
}
const ask = (p: OpenAIProvider, maxTokens = 200) => p.complete({ messages: [{ role: 'user', content: 'hi' }], maxTokens });

describe('T-1702: the slow-model notice', () => {
  it('a throttled server: after a few slow replies the status says so, in words', async () => {
    delay = 6000;
    const { p, seen } = provider();
    for (let i = 0; i < 5; i++) expect((await ask(p)).ok).toBe(true);
    expect(p.status.state).toBe('ok');
    expect(p.status.slow).toBeGreaterThan(SLOW_REPLY_MS);
    expect(p.status.message).toMatch(/slow/i);
    expect(p.status.message).toMatch(/written lines/);
    // Said once, not on every reply.
    expect(seen.filter((s) => s.slow).length).toBe(1);
  });

  it('a normal server: no notice', async () => {
    delay = 1000;
    const { p } = provider();
    for (let i = 0; i < 6; i++) await ask(p);
    expect(p.status.state).toBe('ok');
    expect(p.status.slow).toBeUndefined();
    expect(p.status.message).not.toMatch(/slow/i);
  });

  it('one slow reply among quick ones is not enough; quick again clears it', async () => {
    const { p } = provider();
    delay = 1000;
    await ask(p);
    delay = 6000;
    await ask(p);
    delay = 1000;
    await ask(p);
    expect(p.status.slow).toBeUndefined();
    delay = 6000;
    for (let i = 0; i < 3; i++) await ask(p);
    expect(p.status.slow).toBeDefined();
    delay = 1000;
    for (let i = 0; i < 4; i++) await ask(p);
    expect(p.status.slow).toBeUndefined();
    expect(p.status.message).not.toMatch(/slow/i);
  });

  it('long pieces (an event, maxTokens 500) are not held against the model; a reply given up on counts as late', async () => {
    delay = 6000;
    const { p } = provider();
    for (let i = 0; i < 5; i++) await ask(p, 500);
    expect(p.status.slow).toBeUndefined();
    delay = 0;
    hold = 300;
    for (let i = 0; i < 3; i++) {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 40);
      const r = await p.complete({ messages: [{ role: 'user', content: 'hi' }], maxTokens: 200, signal: ctrl.signal });
      expect(r).toMatchObject({ ok: false, error: { kind: 'aborted' } });
    }
    expect(p.status.slow).toBeDefined();
  });
});

describe('T-1703: the model check', () => {
  it('quick, usable and slow models, in words, with the replies in play lately', async () => {
    delay = 800;
    const { p } = provider();
    await ask(p);
    const quick = await checkModel(p);
    expect(quick).toMatchObject({ ok: true, model: 'm', verdict: 'quick', times: [800, 800], recent: [800] });
    expect(quick.message).toBe('m answered in 0.8 s and 0.8 s. Quick enough to talk with.');
    delay = 2600;
    expect(await checkModel(p)).toMatchObject({ verdict: 'usable' });
    delay = 6000;
    const slow = await checkModel(p);
    expect(slow.verdict).toBe('slow');
    expect(slow.message).toMatch(/Too slow to talk with/);
  });

  it('no server, or the AI off: says why, times nothing', async () => {
    const down = new OpenAIProvider({ ...settings(), endpoint: 'http://127.0.0.1:9/v1' });
    const r = await checkModel(down);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Can't reach the AI server/);
    expect(r.times).toBeUndefined();
    const off = await checkModel(new OpenAIProvider({ ...settings(), enabled: false }));
    expect(off).toMatchObject({ ok: false, message: 'The AI is turned off: people use their written lines.' });
  });
});

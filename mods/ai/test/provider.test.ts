import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkSchema, OpenAIProvider, withFallback, type JsonSchema, type ProviderSettings } from '../src';

type Handler = (req: IncomingMessage, body: any, res: ServerResponse) => void;
let server: Server;
let base = '';
let handler: Handler = () => {};
const seen: any[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      seen.push({ url: req.url, method: req.method, body, auth: req.headers.authorization });
      handler(req, body, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const settings = (extra: Partial<ProviderSettings> = {}): ProviderSettings => ({
  enabled: true,
  endpoint: base,
  model: 'test-9b',
  apiKey: '',
  timeout: 2,
  structured: 'json_schema',
  ...extra,
});
const json = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
};
const reply = (content: string, finish = 'stop') => ({
  model: 'test-9b',
  choices: [{ message: { content }, finish_reason: finish }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
});

const LINE: JsonSchema = {
  type: 'object',
  properties: { say: { type: 'string', maxLength: 50 }, tone: { type: 'string', enum: ['warm', 'cold'] } },
  required: ['say', 'tone'],
  additionalProperties: false,
};
const msgs = [{ role: 'user' as const, content: 'hi' }];

describe('checkSchema', () => {
  it('accepts valid data and names each problem in invalid data', () => {
    expect(checkSchema(LINE, { say: 'hello', tone: 'warm' })).toEqual([]);
    expect(checkSchema(LINE, { say: 'x'.repeat(51), tone: 'hot', extra: 1 })).toEqual([
      'say: longer than 50 characters',
      'tone: not one of warm, cold',
      'extra: not allowed',
    ]);
    expect(checkSchema(LINE, { tone: 'warm' })).toEqual(['say: missing']);
    expect(checkSchema({ type: 'array', items: { type: 'integer', minimum: 0 }, maxItems: 2 }, [1, -1, 2.5])).toEqual([
      'too many items (3 > 2)',
      '[1]: below 0',
      '[2]: not an integer',
    ]);
  });
});

describe('OpenAIProvider', () => {
  it('sends the schema as json_schema response_format and parses the reply', async () => {
    seen.length = 0;
    handler = (_req, _body, res) => json(res, 200, reply('{"say":"Morning!","tone":"warm"}'));
    const p = new OpenAIProvider(settings({ apiKey: 'sk-test' }));
    const r = await p.complete({ messages: msgs, schema: LINE, schemaName: 'line', maxTokens: 100 });
    expect(r).toMatchObject({ ok: true, json: { say: 'Morning!', tone: 'warm' }, model: 'test-9b' });
    const body = seen[0].body;
    expect(seen[0].url).toBe('/v1/chat/completions');
    expect(seen[0].auth).toBe('Bearer sk-test');
    expect(body).toMatchObject({
      model: 'test-9b',
      max_tokens: 100,
      response_format: { type: 'json_schema', json_schema: { name: 'line', strict: true, schema: LINE } },
    });
    expect(p.status.state).toBe('ok');
  });

  it('reports token usage, with cached prompt tokens when the server says (T-207)', async () => {
    handler = (_req, _body, res) =>
      json(res, 200, {
        ...reply('{"say":"Hi.","tone":"warm"}'),
        usage: { prompt_tokens: 900, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 850 } },
      });
    const r = await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE });
    expect(r).toMatchObject({ ok: true, usage: { prompt: 900, completion: 40, cached: 850 } });
    handler = (_req, _body, res) => json(res, 200, reply('{"say":"Hi.","tone":"warm"}'));
    const plain = await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE });
    expect(plain.ok && plain.usage).toEqual({ prompt: 10, completion: 5 });
  });

  it('json_object and none modes put the schema in the prompt instead', async () => {
    seen.length = 0;
    handler = (_req, _body, res) => json(res, 200, reply('```json\n{"say":"Hi","tone":"cold"}\n```'));
    const r = await new OpenAIProvider(settings({ structured: 'none' })).complete({ messages: msgs, schema: LINE });
    expect(r).toMatchObject({ ok: true, json: { say: 'Hi', tone: 'cold' } });
    expect(seen[0].body.response_format).toBeUndefined();
    expect(seen[0].body.messages.at(-1).content).toMatch(/JSON/);
  });

  it('streams tokens over SSE and assembles the text', async () => {
    handler = (_req, body, res) => {
      expect(body.stream).toBe(true);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const part of ['{"say":', '"Hel', 'lo","tone":"warm"}'])
        res.write(`data: ${JSON.stringify({ model: 'test-9b', choices: [{ delta: { content: part } }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    };
    const tokens: string[] = [];
    const r = await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE, stream: true, onToken: (t) => tokens.push(t) });
    expect(tokens).toEqual(['{"say":', '"Hel', 'lo","tone":"warm"}']);
    expect(r).toMatchObject({ ok: true, json: { say: 'Hello', tone: 'warm' } });
  });

  it('times out instead of hanging', async () => {
    handler = () => {}; // never answers
    const t0 = Date.now();
    const r = await new OpenAIProvider(settings({ timeout: 1 })).complete({ messages: msgs });
    expect(Date.now() - t0).toBeLessThan(1800);
    expect(r).toMatchObject({ ok: false, error: { kind: 'timeout' } });
    if (!r.ok) expect(r.error.message).toMatch(/didn't answer within 1 s/);
  });

  it('reports HTTP errors, broken JSON and schema violations distinctly', async () => {
    handler = (_req, _body, res) => json(res, 500, { error: { message: 'model crashed' } });
    expect(await new OpenAIProvider(settings()).complete({ messages: msgs })).toMatchObject({ ok: false, error: { kind: 'http' } });
    handler = (_req, _body, res) => json(res, 200, reply('Sure! Here you go: {say: unquoted}'));
    expect(await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE })).toMatchObject({ ok: false, error: { kind: 'bad-json' } });
    // Cut off by the token limit (T-205): closed and used, and marked as repaired; still checked against the schema.
    handler = (_req, _body, res) => json(res, 200, reply('{"say": "Cut off mid', 'length'));
    expect(await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE })).toMatchObject({
      ok: false,
      error: { kind: 'schema', detail: ['tone: missing'] },
      partial: { say: 'Cut off mid' },
    });
    handler = (_req, _body, res) => json(res, 200, reply('{"tone":"warm","say": "Cut off mid', 'length'));
    expect(await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE })).toMatchObject({
      ok: true,
      repaired: true,
      json: { tone: 'warm', say: 'Cut off mid' },
    });
    handler = (_req, _body, res) => json(res, 200, reply('{"say":"ok","tone":"furious"}'));
    const r = await new OpenAIProvider(settings()).complete({ messages: msgs, schema: LINE });
    expect(r).toMatchObject({ ok: false, error: { kind: 'schema' } });
    if (!r.ok) expect(r.error.detail).toEqual(['tone: not one of warm, cold']);
  });

  it('an empty model setting uses the model the server has loaded', async () => {
    seen.length = 0;
    handler = (req, _body, res) => {
      if (req.url === '/v1/models')
        return json(res, 200, {
          data: [
            { id: 'big-35b', status: { value: 'unloaded' } },
            { id: 'small-9b', status: { value: 'loaded' } },
          ],
        });
      json(res, 200, reply('hello'));
    };
    const p = new OpenAIProvider(settings({ model: '' }));
    const h = await p.health();
    expect(h).toMatchObject({ ok: true, model: 'small-9b' });
    await p.complete({ messages: msgs });
    expect(seen.at(-1).body.model).toBe('small-9b');
  });

  it('a dead endpoint gives a clear message, then fails fast without touching the network', async () => {
    const p = new OpenAIProvider(settings({ endpoint: 'http://127.0.0.1:9/v1' }));
    const r = await p.complete({ messages: msgs });
    expect(r).toMatchObject({ ok: false, error: { kind: 'unreachable' } });
    if (!r.ok) expect(r.error.message).toMatch(/can't reach the AI server at http:\/\/127\.0\.0\.1:9\/v1/i);
    expect(p.status).toMatchObject({ state: 'down' });
    const t0 = Date.now();
    const again = await p.complete({ messages: msgs });
    expect(Date.now() - t0).toBeLessThan(50);
    expect(again).toMatchObject({ ok: false, error: { kind: 'unreachable' } });
  });

  it('falls back to template text when the model is unavailable or disabled', async () => {
    const dead = new OpenAIProvider(settings({ endpoint: 'http://127.0.0.1:9/v1' }));
    const r = await withFallback(dead, { messages: msgs }, () => 'Mara nods and gets back to the coffee machine.');
    expect(r).toMatchObject({ source: 'template', text: 'Mara nods and gets back to the coffee machine.' });
    expect(r.notice).toMatch(/written lines/);
    const off = await withFallback(new OpenAIProvider(settings({ enabled: false })), { messages: msgs }, () => 'template');
    expect(off).toMatchObject({ source: 'template', text: 'template', notice: undefined });
    handler = (_req, _body, res) => json(res, 200, reply('{"say":"Hey","tone":"warm"}'));
    const ok = await withFallback(new OpenAIProvider(settings()), { messages: msgs, schema: LINE }, () => 'template');
    expect(ok).toMatchObject({ source: 'ai', json: { say: 'Hey' } });
  });
});

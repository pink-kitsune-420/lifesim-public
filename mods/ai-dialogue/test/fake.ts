import { checkSchema, type CompleteRequest, type CompleteResult, type Provider, type ProviderStatus } from '@lifesim/mod-ai';
import type { Game } from '@lifesim/engine';
import type { Reply } from '../src';

/**
 * A scripted model: answers every request with `reply(req, n)`, or fails when `down`. Like a schema-constrained
 * server it only writes the fields the request's schema has, so one script covers both line requests (`n` counts
 * them) and suggestion requests (named after the line they follow: "Suggestion A0" after line 0).
 */
export class FakeProvider implements Provider {
  settings = { enabled: true, endpoint: 'http://fake/v1', model: 'fake', apiKey: '', timeout: 30, structured: 'json_schema' as const };
  status: ProviderStatus = { state: 'ok', message: 'Connected to fake.' };
  requests: CompleteRequest[] = [];
  down = false;
  n = 0;
  /** A slow model (T-1701): every answer takes this long, and it doesn't stop when the request is cancelled. */
  delayMs = 0;
  /** Requests whose caller gave up on them (their signal was aborted). */
  cancelled = 0;
  constructor(public reply: (req: CompleteRequest, n: number) => Partial<Reply> | unknown = () => ({})) {}
  async health() {
    return { ok: true, message: 'ok', model: 'fake' };
  }
  async warmUp(): Promise<CompleteResult> {
    return { ok: true, text: 'ready', ms: 1, model: 'fake' };
  }
  onStatus() {
    return () => {};
  }
  async complete(req: CompleteRequest): Promise<CompleteResult> {
    this.requests.push(req);
    if (this.delayMs) {
      req.signal?.addEventListener('abort', () => this.cancelled++);
      await new Promise((r) => setTimeout(r, this.delayMs));
    }
    if (this.down) {
      this.status = { state: 'down', message: "Can't reach the AI server at http://fake/v1. Is it running?" };
      return { ok: false, error: { kind: 'unreachable', message: this.status.message }, ms: 0 };
    }
    const suggesting = req.schemaName === 'suggest';
    const n = suggesting ? this.n - 1 : this.n++;
    const all = {
      say: `Line ${n} from the model.`,
      tone: 'friendly',
      intent: 'chat',
      do: 'none',
      wish: '',
      heard: 'chat',
      suggest: [`Suggestion A${n}`, `Suggestion B${n}`, `Suggestion C${n}`],
      suggest_as: ['ask', 'joke', 'flirt'],
      ...(this.reply(req, n) as object),
    };
    const fields = req.schema && 'properties' in req.schema ? Object.keys(req.schema.properties) : Object.keys(all);
    const json = Object.fromEntries(Object.entries(all).filter(([k]) => fields.includes(k)));
    // Like the real provider: replies that don't fit the schema are rejected.
    const problems = req.schema ? checkSchema(req.schema, json) : [];
    if (problems.length)
      return {
        ok: false,
        error: { kind: 'schema', message: "The AI reply didn't have the expected shape.", detail: problems },
        ms: 5,
        partial: json,
      };
    return { ok: true, text: JSON.stringify(json), json, ms: 5, model: 'fake' };
  }
}

/** Run the follow-up steps the web session runs by itself after a line (the suggestions request, T-207). */
export async function followUp(g: Game): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const next = g.options().find((o) => o.auto && o.enabled);
    if (!next) return;
    await g.performAsync(next.key);
  }
}

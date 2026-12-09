// A client for OpenAI-compatible chat servers (llama.cpp's llama-server, a router in front of it, or a cloud
// endpoint). It knows nothing about the game: it sends messages, constrains the reply to a JSON schema when asked,
// and turns every failure into a typed error with a message a player can read.

import { gpu } from '@lifesim/images';
import { checkSchema, type JsonSchema } from './schema';
import { repairJson } from './repair';

export interface ProviderSettings {
  enabled: boolean;
  /** Base URL ending in /v1. */
  endpoint: string;
  /** Empty: use the model the server has loaded (or its first model). */
  model: string;
  apiKey: string;
  /** Seconds. */
  timeout: number;
  /** How to ask for JSON: a server-enforced schema, a JSON-object mode, or only the prompt. */
  structured: 'json_schema' | 'json_object' | 'none';
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompleteRequest {
  messages: ChatMessage[];
  /** Ask for (and check) JSON of this shape. */
  schema?: JsonSchema;
  schemaName?: string;
  maxTokens?: number;
  temperature?: number;
  stream?: boolean;
  /** Called with each piece of text as it streams in. */
  onToken?(text: string): void;
  signal?: AbortSignal;
  /** Volatile world facts accompanying this turn. */
  context?: string;
}

/** Keep stable system instructions cacheable and supply game state with the latest user turn. */
export function messagesWithContext(req: Pick<CompleteRequest, 'messages' | 'context'>): ChatMessage[] {
  const ctx = req.context?.trim();
  const messages = [...req.messages];
  if (!ctx) return messages;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === 'user') {
      messages[i] = { ...message, content: ctx + '\n\n' + message.content };
      return messages;
    }
  }
  return [...messages, { role: 'user', content: ctx }];
}

export type ProviderErrorKind = 'disabled' | 'unreachable' | 'timeout' | 'http' | 'bad-json' | 'schema' | 'aborted';

export interface ProviderError {
  kind: ProviderErrorKind;
  /** For the player. */
  message: string;
  /** Schema problems or the server's own error text, for logs and evals. */
  detail?: string[];
}

export type CompleteResult =
  | {
      ok: true;
      text: string;
      json?: unknown;
      ms: number;
      model: string;
      /** The JSON was cut off (token limit) and closed by `repairJson`. */
      repaired?: boolean;
      usage?: { prompt: number; completion: number; cached?: number };
      finish?: string;
    }
  | {
      ok: false;
      error: ProviderError;
      ms: number;
      text?: string;
      /** For schema failures: the parsed reply, so a caller can still use the parts that are fine. */
      partial?: unknown;
    };

type RequestListener = (purpose: string) => (result: CompleteResult) => void;

export interface ProviderStatus {
  state: 'unknown' | 'ok' | 'down' | 'disabled';
  message: string;
  /** Answering, but too slow for a conversation (T-1702): the usual time of a short reply lately, in ms. */
  slow?: number;
  model?: string;
  checkedAt?: number;
}

export interface Provider {
  readonly settings: ProviderSettings;
  readonly status: ProviderStatus;
  health(): Promise<{ ok: boolean; message: string; model?: string; models?: string[] }>;
  warmUp(): Promise<CompleteResult>;
  complete(req: CompleteRequest): Promise<CompleteResult>;
  onStatus(fn: (s: ProviderStatus) => void): () => void;
  /** How long the last few short replies took, ms (T-1703). */
  recentTimes?(): number[];
  /** Local observers receive completed chat calls that began during their subscription. */
  observeRequests?(listener: RequestListener): () => void;
}

/**
 * A short reply (a line in a conversation) that takes this long is late: Talk has stopped waiting for it (T-1701).
 * When most recent short replies are late, the status says the model is slow (T-1702).
 */
export const SLOW_REPLY_MS = 3000;
/** Short requests: up to this many tokens (a line, suggestions, a narration), not an event or a summary. */
const SHORT_TOKENS = 240;
/** Of the last 5 short replies: 3 late make it slow; 1 or none late again makes it quick. */
const SLOW_WINDOW = 5;
const SLOW_ON = 3;
const SLOW_OFF = 1;

/** How long a provider that just failed is left alone before it is tried again. */
const RETRY_MS = 30_000;

/** Token counts from an OpenAI-compatible `usage` (cached prompt tokens when the server reports them). */
function usageOf(u: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } }) {
  const cached = u.prompt_tokens_details?.cached_tokens;
  return { prompt: u.prompt_tokens ?? 0, completion: u.completion_tokens ?? 0, ...(cached !== undefined ? { cached } : {}) };
}

export class OpenAIProvider implements Provider {
  status: ProviderStatus;
  private resolvedModel: string | null;
  private listeners = new Set<(s: ProviderStatus) => void>();
  private requestListeners = new Set<RequestListener>();

  observeRequests(listener: RequestListener): () => void {
    this.requestListeners.add(listener);
    return () => {
      this.requestListeners.delete(listener);
    };
  }

  private lastFailure: ProviderError | null = null;
  private downSince = 0;
  /** The last few short replies: how long each took, and whether it was late (T-1702). */
  private recent: { ms: number; late: boolean }[] = [];

  constructor(
    readonly settings: ProviderSettings,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly now: () => number = () => Date.now(),
  ) {
    this.resolvedModel = settings.model || null;
    this.status = settings.enabled
      ? { state: 'unknown', message: `Not checked yet (${settings.endpoint}).` }
      : { state: 'disabled', message: 'AI is turned off; characters use written lines.' };
  }

  onStatus(fn: (s: ProviderStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setStatus(s: ProviderStatus) {
    this.status = s;
    for (const fn of this.listeners) fn(s);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'content-type': 'application/json' };
    if (this.settings.apiKey) h.authorization = `Bearer ${this.settings.apiKey}`;
    return h;
  }

  private async fetchWithTimeout(path: string, init: RequestInit, ms: number, outer?: AbortSignal): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), ms);
    const onOuter = () => ctrl.abort(new DOMException('aborted', 'AbortError'));
    outer?.addEventListener('abort', onOuter);
    try {
      return await this.fetchImpl(`${this.settings.endpoint}${path}`, { ...init, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuter);
    }
  }

  private failure(err: unknown, outer?: AbortSignal): ProviderError {
    const e = err as { name?: string; message?: string; cause?: { code?: string } };
    if (outer?.aborted) return { kind: 'aborted', message: 'Cancelled.' };
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError' || /timeout/i.test(e?.message ?? ''))
      return { kind: 'timeout', message: `The AI server didn't answer within ${this.settings.timeout} s.` };
    return {
      kind: 'unreachable',
      message: `Can't reach the AI server at ${this.settings.endpoint}${e?.cause?.code ? ` (${e.cause.code})` : ''}. Is it running?`,
      detail: [String(e?.message ?? err)],
    };
  }

  private markDown(error: ProviderError) {
    this.lastFailure = error;
    this.downSince = this.now();
    this.setStatus({ state: 'down', message: error.message, checkedAt: this.downSince });
  }

  async health(): Promise<{ ok: boolean; message: string; model?: string; models?: string[] }> {
    if (!this.settings.enabled) return { ok: false, message: this.status.message };
    try {
      const res = await this.fetchWithTimeout('/models', { headers: this.headers() }, Math.min(5000, this.settings.timeout * 1000));
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { http: res.status });
      const body = (await res.json()) as { data?: { id: string; status?: { value?: string } }[] };
      const models = (body.data ?? []).map((m) => m.id);
      if (!this.settings.model) {
        const loaded = body.data?.find((m) => m.status?.value === 'loaded')?.id;
        this.resolvedModel = loaded ?? models[0] ?? null;
      }
      const model = this.resolvedModel ?? undefined;
      if (this.settings.model && models.length && !models.includes(this.settings.model)) {
        const message = `The server has no model called "${this.settings.model}".`;
        this.markDown({ kind: 'http', message });
        return { ok: false, message, models };
      }
      const message = model ? `Connected to ${model}.` : 'Connected, but the server lists no models.';
      this.lastFailure = null;
      this.setStatus({ state: model ? 'ok' : 'down', message, model, checkedAt: this.now() });
      return { ok: !!model, message, model, models };
    } catch (err) {
      const http = (err as { http?: number }).http;
      const error: ProviderError = http ? { kind: 'http', message: `The AI server answered with an error (HTTP ${http}).` } : this.failure(err);
      this.markDown(error);
      return { ok: false, message: error.message };
    }
  }

  async warmUp(): Promise<CompleteResult> {
    return this.complete({ messages: [{ role: 'user', content: 'Reply with the word ready.' }], maxTokens: 8 });
  }

  /**
   * A reply or a narration (T-1506): it holds the GPU while it is generated, so no picture starts meanwhile (one being
   * drawn finishes and its server frees memory). It never waits for a picture itself.
   */
  async complete(req: CompleteRequest): Promise<CompleteResult> {
    const release = gpu.hold();
    const completions = new Map<RequestListener, (result: CompleteResult) => void>();
    try {
      for (const listener of this.requestListeners) {
        try {
          completions.set(listener, listener(req.schemaName ?? 'text'));
        } catch {
          /* Diagnostics are optional. */
        }
      }
      const r = await this.completeNow(req);
      for (const [listener, finish] of completions) {
        if (this.requestListeners.has(listener)) {
          try {
            finish(r);
          } catch {
            /* A recorder cannot change the model result. */
          }
        }
      }
      this.timed(req, r);
      return r;
    } finally {
      release();
    }
  }

  recentTimes(): number[] {
    return this.recent.map((x) => x.ms);
  }

  /** Keep the time of a short reply; say so when most lately were late, and again when they aren't (T-1702). */
  private timed(req: CompleteRequest, r: CompleteResult) {
    if ((req.maxTokens ?? 300) > SHORT_TOKENS) return;
    const gaveUp = !r.ok && (r.error.kind === 'aborted' || r.error.kind === 'timeout');
    if (!r.ok && !gaveUp) return;
    this.recent = [...this.recent, { ms: r.ms, late: gaveUp || r.ms >= SLOW_REPLY_MS }].slice(-SLOW_WINDOW);
    const late = this.recent.filter((x) => x.late).length;
    const was = this.status.slow !== undefined;
    const now = was ? late > SLOW_OFF : late >= SLOW_ON;
    if (now === was || this.status.state !== 'ok') return;
    if (now) {
      const times = this.recent.map((x) => x.ms).sort((a, b) => a - b);
      const usual = times[Math.floor(times.length / 2)]!;
      const secs = Math.max(1, Math.round(usual / 1000));
      this.setStatus({
        ...this.status,
        slow: usual,
        message: `${this.status.model ?? this.settings.model ?? 'The AI'} is slow right now (about ${secs} s a reply). People use their written lines when a reply is late.`,
      });
    } else {
      const { slow: _s, ...rest } = this.status;
      this.setStatus({ ...rest, message: `Connected to ${this.status.model ?? this.resolvedModel ?? 'the AI server'}.` });
    }
  }

  private async completeNow(req: CompleteRequest): Promise<CompleteResult> {
    const t0 = this.now();
    const ms = () => this.now() - t0;
    if (!this.settings.enabled) return { ok: false, error: { kind: 'disabled', message: this.status.message }, ms: 0 };
    if (this.status.state === 'down' && this.now() - this.downSince < RETRY_MS && this.lastFailure)
      return { ok: false, error: this.lastFailure, ms: 0 };
    if (!this.resolvedModel) {
      const h = await this.health();
      if (!h.ok) return { ok: false, error: this.lastFailure ?? { kind: 'unreachable', message: h.message }, ms: ms() };
    }

    const messages = messagesWithContext(req);
    const body: Record<string, unknown> = {
      model: this.resolvedModel,
      messages,
      max_tokens: req.maxTokens ?? 300,
      temperature: req.temperature ?? 0.7,
    };
    if (req.schema) {
      if (this.settings.structured === 'json_schema') {
        body.response_format = { type: 'json_schema', json_schema: { name: req.schemaName ?? 'reply', strict: true, schema: req.schema } };
      } else {
        if (this.settings.structured === 'json_object') body.response_format = { type: 'json_object' };
        const last = messages.pop()!;
        messages.push({
          ...last,
          content: `${last.content}\n\nAnswer with JSON only, no other text, matching this JSON schema:\n${JSON.stringify(req.schema)}`,
        });
      }
    }
    if (req.stream) body.stream = true;

    let res: Response;
    try {
      res = await this.fetchWithTimeout(
        '/chat/completions',
        { method: 'POST', headers: this.headers(), body: JSON.stringify(body) },
        this.settings.timeout * 1000,
        req.signal,
      );
    } catch (err) {
      const error = this.failure(err, req.signal);
      if (error.kind !== 'aborted') this.markDown(error);
      return { ok: false, error, ms: ms() };
    }
    if (!res.ok) {
      let detail = '';
      try {
        detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
      } catch {
        /* not JSON */
      }
      return {
        ok: false,
        error: { kind: 'http', message: `The AI server answered with an error (HTTP ${res.status}).`, detail: detail ? [detail] : undefined },
        ms: ms(),
      };
    }

    let text = '';
    let model = this.resolvedModel!;
    let usage: { prompt: number; completion: number; cached?: number } | undefined;
    let finish: string | undefined;
    try {
      if (req.stream && res.body) {
        const decoder = new TextDecoder();
        let buffer = '';
        const reader = res.body.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') continue;
            const chunk = JSON.parse(data) as { model?: string; choices?: { delta?: { content?: string }; finish_reason?: string }[] };
            const piece = chunk.choices?.[0]?.delta?.content ?? '';
            if (chunk.model) model = chunk.model;
            if (chunk.choices?.[0]?.finish_reason) finish = chunk.choices[0].finish_reason;
            if (piece) {
              text += piece;
              req.onToken?.(piece);
            }
          }
        }
      } else {
        const data = (await res.json()) as {
          model?: string;
          choices?: { message?: { content?: string }; finish_reason?: string }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
        };
        text = data.choices?.[0]?.message?.content ?? '';
        finish = data.choices?.[0]?.finish_reason;
        model = data.model ?? model;
        if (data.usage) usage = usageOf(data.usage);
      }
    } catch (err) {
      const error = this.failure(err, req.signal);
      if (error.kind !== 'aborted') this.markDown(error);
      return { ok: false, error, ms: ms(), text };
    }
    if (this.status.state !== 'ok') this.setStatus({ state: 'ok', message: `Connected to ${model}.`, model, checkedAt: this.now() });
    this.lastFailure = null;

    if (!req.schema) return { ok: true, text, ms: ms(), model, usage, finish };
    let json: unknown;
    let repaired = false;
    const raw = stripFences(text);
    try {
      json = JSON.parse(raw);
    } catch {
      try {
        json = JSON.parse(repairJson(raw));
        repaired = true;
      } catch {
        return { ok: false, error: { kind: 'bad-json', message: 'The AI reply was not valid JSON.', detail: [text.slice(0, 200)] }, ms: ms(), text };
      }
    }
    const problems = checkSchema(req.schema, json);
    if (problems.length)
      return {
        ok: false,
        error: { kind: 'schema', message: "The AI reply didn't have the expected shape.", detail: problems },
        ms: ms(),
        text,
        partial: json,
      };
    return { ok: true, text, json, ms: ms(), model, usage, finish, repaired: repaired || undefined };
  }
}

/** Models sometimes wrap JSON in ``` fences or add a sentence around it; keep the outermost {...} or [...]. */
export function stripFences(text: string): string {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const start = t.search(/[{[]/);
  if (start < 0) return t;
  const open = t[start]!;
  const end = t.lastIndexOf(open === '{' ? '}' : ']');
  return end > start ? t.slice(start, end + 1) : t.slice(start);
}

export interface FallbackResult {
  text: string;
  json?: unknown;
  source: 'ai' | 'template';
  /** Why the template was used, for the player (unset when the AI is simply turned off). */
  notice?: string;
  ms: number;
}

/** Ask the model; on any failure use the written fallback so the game always has a line. */
export async function withFallback(provider: Provider, req: CompleteRequest, fallback: () => string): Promise<FallbackResult> {
  const r = await provider.complete(req);
  if (r.ok) return { text: r.text, json: r.json, source: 'ai', ms: r.ms };
  return {
    text: fallback(),
    source: 'template',
    notice: r.error.kind === 'disabled' ? undefined : `${r.error.message} Using written lines for now.`,
    ms: r.ms,
  };
}

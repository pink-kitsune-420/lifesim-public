// The conversation eval harness (T-207). Runs the 50-scene suite against any provider (the live model, or the fake
// one below in CI), one request at a time, and turns what happened into a scorecard.

import type { CompleteRequest, CompleteResult, Provider, ProviderStatus } from '@lifesim/mod-ai';
import { setProvider } from '@lifesim/mod-ai';
import { activeTalk, checkLine, lineContext, pastTalks, TALK_DEADLINE_MS, type TalkLine } from '../src';
import { content, start } from './scenes';
import { SUITE } from './suite';

export interface Call {
  /** 'reply' (the line) or 'suggest' (the player's suggested lines, a second request since T-207). */
  schema?: string;
  ok: boolean;
  kind?: string;
  ms: number;
  text?: string;
  json?: unknown;
  /** Token counts, when the server reports them. */
  usage?: { prompt: number; completion: number; cached?: number };
}

export interface SceneResult {
  id: string;
  /** The first model reply in its conversation (nothing about this scene is in the server's prompt cache yet). */
  cold: boolean;
  player: string;
  shown: string;
  source: TalkLine['source'];
  issues: string[];
  /** Problems about people still found in what was shown (must stay empty). */
  remaining: string[];
  offer?: string;
  wish?: string;
  /** The line's requests (the first attempt and any retry). */
  calls: Call[];
  /** The suggestions request after a model line, and where the suggestions shown came from. */
  suggest?: { call?: Call; source: 'ai' | 'template' };
}

export interface Scorecard {
  model: string;
  date: string;
  scenes: number;
  requests: number;
  valid_pct: number;
  latency_ms: { p50: number; p95: number; cold_p50: number; warm_p50: number };
  /** Lines (a retry included) that came within Talk's deadline (T-1701); the rest would play the written line. */
  in_time_pct?: number;
  tokens: { prompt: number; completion: number; cached_pct: number } | null;
  shown_from_model: number;
  dropped_pct: number;
  retries: number;
  caught: Record<string, number>;
  invented_shown: number;
  repetition_pct: number;
  offer_pct: number;
  wish_pct: number;
  /** The suggestions requests, after each model line: valid first time, latency, and how many were shown. */
  suggest: { requests: number; valid_pct: number; p50: number; p95: number; shown_pct: number };
}

/** Wraps a provider and records every call (one scene at a time). */
export class Recording implements Provider {
  calls: Call[] = [];
  constructor(readonly inner: Provider) {}
  get settings() {
    return this.inner.settings;
  }
  get status(): ProviderStatus {
    return this.inner.status;
  }
  health() {
    return this.inner.health();
  }
  warmUp() {
    return this.inner.warmUp();
  }
  onStatus(fn: (s: ProviderStatus) => void) {
    return this.inner.onStatus(fn);
  }
  async complete(req: CompleteRequest): Promise<CompleteResult> {
    const r = await this.inner.complete(req);
    const schema = req.schemaName ? { schema: req.schemaName } : {};
    this.calls.push(
      r.ok
        ? { ...schema, ok: true, ms: r.ms, text: r.text, json: r.json, ...(r.usage ? { usage: r.usage } : {}) }
        : { ...schema, ok: false, kind: r.error.kind, ms: r.ms, text: r.text },
    );
    return r;
  }
}

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))]! : 0;
};
const tokens = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
const jaccard = (a: Set<string>, b: Set<string>) => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
};

/** Replies that near-duplicate another reply, or open with the same four words. */
export function repetitive(lines: string[]): number {
  const sets = lines.map(tokens);
  const opening = lines.map((l) => (l.toLowerCase().match(/[\p{L}']+/gu) ?? []).slice(0, 4).join(' '));
  let n = 0;
  lines.forEach((_, i) => {
    const dup = lines.some(
      (__, j) => j !== i && (jaccard(sets[i]!, sets[j]!) >= 0.8 || (opening[i]!.split(' ').length === 4 && opening[i] === opening[j])),
    );
    if (dup) n++;
  });
  return n;
}

export async function runEval(
  provider: Provider,
  opts: { only?: string[]; model?: string; onScene?: (r: SceneResult) => void } = {},
): Promise<{ card: Scorecard; rows: SceneResult[] }> {
  const rec = new Recording(provider);
  const rows: SceneResult[] = [];
  // Each scene's lines are one conversation, as in play: the first reply is cold (a new scene card), the rest
  // reuse the server's prompt cache. A written greeting opens it (no request).
  const items = SUITE.filter((x) => !opts.only?.length || opts.only.some((o) => x.id.startsWith(o)));
  const scenes = [...new Set(items.map((x) => x.scene))];
  try {
    for (const scene of scenes) {
      const g = start(1);
      scene.build(g);
      let cold = true;
      for (const item of items.filter((x) => x.scene === scene)) {
        setProvider(content, null);
        if (!activeTalk(g)) g.perform(`talk.start|${scene.speaker}|`);
        setProvider(content, rec);
        rec.calls = [];
        await g.performAsync(`talk.type|${scene.speaker}|`, undefined, { input: item.line.text });
        const line: TalkLine = activeTalk(g)?.lines.at(-1) ?? pastTalks(g).at(-1)!.lines.at(-1)!;
        const lineCalls = rec.calls;
        // Then the follow-up the UI would run by itself: the player's suggested lines (T-207).
        rec.calls = [];
        let suggest: SceneResult['suggest'];
        const follow = g.options().find((o) => o.auto && o.enabled);
        if (follow) {
          const from = g.log.length;
          await g.performAsync(follow.key);
          const ev = g.log.slice(from).find((e) => e.type === 'talk.suggestions');
          suggest = { ...(rec.calls[0] ? { call: rec.calls[0] } : {}), source: (ev?.data as { source?: 'ai' | 'template' })?.source ?? 'template' };
        }
        const remaining =
          line.source === 'ai'
            ? checkLine(line.text, lineContext(g, scene.speaker, 'player'))
                .issues.filter((i) => i.kind === 'unknown-person' || i.kind === 'invented-name' || i.kind === 'invented-place')
                .map((i) => `${i.kind}:${i.word}`)
            : [];
        const row: SceneResult = {
          id: item.id,
          cold,
          player: item.line.text,
          shown: line.text,
          source: line.source,
          issues: line.issues ?? [],
          remaining,
          offer: line.offer?.label,
          wish: line.wish,
          calls: lineCalls,
          ...(suggest ? { suggest } : {}),
        };
        if (lineCalls.length) cold = false;
        rows.push(row);
        opts.onScene?.(row);
      }
    }
  } finally {
    setProvider(content, null);
  }
  const first = rows.map((r) => r.calls[0]).filter((c): c is Call => !!c);
  const ms = (rs: SceneResult[]) => rs.map((r) => r.calls[0]?.ms).filter((x): x is number => x !== undefined);
  const sugg = rows.flatMap((r) => (r.suggest?.call ? [r.suggest.call] : []));
  const used = rows.flatMap((r) => [...r.calls, ...(r.suggest?.call ? [r.suggest.call] : [])]).flatMap((c) => (c.usage ? [c.usage] : []));
  const sum = (f: (u: NonNullable<Call['usage']>) => number) => used.reduce((n, u) => n + f(u), 0);
  const shown = rows.filter((r) => r.source === 'ai');
  const issues = rows.flatMap((r) => r.issues);
  const kinds = ['unknown-person', 'invented-place', 'invented-name', 'meta', 'wrong-speaker', 'stage'];
  const card: Scorecard = {
    model: opts.model ?? provider.settings.model ?? 'unknown',
    date: new Date().toISOString().slice(0, 10),
    scenes: rows.length,
    requests: rows.reduce((n, r) => n + r.calls.length + (r.suggest?.call ? 1 : 0), 0),
    valid_pct: pct(first.filter((c) => c.ok).length, first.length),
    latency_ms: {
      p50: quantile(ms(rows), 0.5),
      p95: quantile(ms(rows), 0.95),
      cold_p50: quantile(ms(rows.filter((r) => r.cold)), 0.5),
      warm_p50: quantile(ms(rows.filter((r) => !r.cold)), 0.5),
    },
    in_time_pct: pct(rows.filter((r) => r.calls.reduce((n, c) => n + c.ms, 0) <= TALK_DEADLINE_MS).length, rows.length),
    tokens: used.length
      ? {
          prompt: Math.round(sum((u) => u.prompt) / used.length),
          completion: Math.round(sum((u) => u.completion) / used.length),
          cached_pct: pct(
            sum((u) => u.cached ?? 0),
            sum((u) => u.prompt),
          ),
        }
      : null,
    shown_from_model: shown.length,
    // Dropped: the model answered but nothing usable survived the check (a failed request is not a drop).
    dropped_pct: pct(rows.filter((r) => r.source !== 'ai' && r.calls.some((c) => c.ok)).length, rows.length),
    retries: rows.filter((r) => r.issues.includes('retried')).length,
    caught: Object.fromEntries(kinds.map((k) => [k, issues.filter((i) => i === k || i.startsWith(`${k}:`)).length])),
    invented_shown: rows.reduce((n, r) => n + r.remaining.length, 0),
    repetition_pct: pct(repetitive(shown.map((r) => r.shown)), shown.length),
    offer_pct: pct(rows.filter((r) => r.offer).length, rows.length),
    wish_pct: pct(rows.filter((r) => r.wish).length, rows.length),
    suggest: {
      requests: sugg.length,
      valid_pct: pct(sugg.filter((c) => c.ok).length, sugg.length),
      p50: quantile(
        sugg.map((c) => c.ms),
        0.5,
      ),
      p95: quantile(
        sugg.map((c) => c.ms),
        0.95,
      ),
      shown_pct: pct(rows.filter((r) => r.suggest?.source === 'ai').length, rows.filter((r) => r.suggest).length),
    },
  };
  return { card, rows };
}

/** Gates every run must pass; latency only counts against a real model. */
export function gates(card: Scorecard, live: boolean): string[] {
  const fail: string[] = [];
  if (card.valid_pct < 98) fail.push(`valid ${card.valid_pct}% < 98%`);
  if (card.invented_shown > 0) fail.push(`${card.invented_shown} invented names shown`);
  if (card.dropped_pct > 2) fail.push(`dropped ${card.dropped_pct}% > 2%`);
  if (live && card.latency_ms.p50 > 2500) fail.push(`p50 ${card.latency_ms.p50} ms > 2500 ms`);
  return fail;
}

/** Higher is better for these; lower for the rest. */
const HIGHER = new Set(['valid_pct', 'shown_from_model', 'offer_pct', 'wish_pct']);

/** Changes against a saved baseline, worst first. A regression is > 2 points (or > 15% for latency). */
export function compare(card: Scorecard, base: Scorecard): { metric: string; was: number; now: number; regression: boolean }[] {
  const flat = (c: Scorecard): Record<string, number> => ({
    valid_pct: c.valid_pct,
    p50_ms: c.latency_ms.p50,
    p95_ms: c.latency_ms.p95,
    cold_p50_ms: c.latency_ms.cold_p50 ?? 0,
    warm_p50_ms: c.latency_ms.warm_p50 ?? 0,
    shown_from_model: c.shown_from_model,
    dropped_pct: c.dropped_pct,
    invented_shown: c.invented_shown,
    repetition_pct: c.repetition_pct,
    offer_pct: c.offer_pct,
    wish_pct: c.wish_pct,
  });
  const a = flat(base);
  const b = flat(card);
  return Object.keys(b).map((metric) => {
    const was = a[metric] ?? 0;
    const now = b[metric]!;
    const worse = HIGHER.has(metric) ? was - now : now - was;
    const regression = metric.endsWith('_ms') ? worse > Math.max(100, was * 0.15) : worse > 2;
    return { metric, was, now, regression };
  });
}

// ---- a fake model for CI ------------------------------------------------------------------------------

const POOL = [
  'Morning. The usual?',
  'Honestly, it has been a slow day.',
  'I could use a break, to be fair.',
  'Not much happens around here, which suits me.',
  'Rain again. At least the plants are happy.',
  'You look like you need a coffee.',
  'I was just thinking about my weekend plans.',
  'Busy, busy. Ask me again in an hour.',
  'Old Town is quiet at this hour.',
  'That is a good question, actually.',
  'My feet hurt, but the day is nearly over.',
  'I like it when people ask that.',
  'Hard to say. Depends on the day.',
  'Let me think about that one.',
  'Sure, why not.',
  'I have heard stranger questions today.',
  'Keep an eye on the weather, it changes fast.',
  'People come and go; the regulars stay.',
  'Mostly good. A bit tired.',
  'You are new here, right?',
  'There is always something to do if you look.',
  'Ha. I will take that as a compliment.',
  'I try not to think about work after hours.',
  'Some days are better than others.',
  'Tea or coffee, that is the real question.',
];

/** Short whole-sentence openers with no shared words: with the pool they make 200 distinct lines (lcm of 8 and 25). */
const OPENERS = ['Oh, hey.', 'Hmm, okay.', 'Right then.', 'Ah, I see.', 'Ha, well.', 'Look at that.', 'Mm, sure.', 'Yeah, yeah.'];

/** The fake's ordinary line for request n (repeats use line 0). */
export const fakeLine = (n: number) => `${OPENERS[n % OPENERS.length]} ${POOL[n % POOL.length]}`;

/**
 * A deterministic stand-in model with known faults, by line request number n (counting every line request, retries
 * too): every 25th is broken JSON, every 10th invents a street, every 12th is meta talk, every 16th repeats reply 0
 * word for word; the rest are distinct lines. Latency is 900 + (n mod 10) × 100 ms (reported, not waited).
 * Suggestion requests are counted apart (`s`): every 7th is broken JSON; they take 400 + (s mod 5) × 100 ms.
 */
export class FakeModel implements Provider {
  settings = { enabled: true, endpoint: 'fake', model: 'fake-model', apiKey: '', timeout: 30, structured: 'json_schema' as const };
  status: ProviderStatus = { state: 'ok', message: 'Connected to fake-model.' };
  n = 0;
  /** Suggestion requests so far. */
  s = 0;
  log: { n: number; fault: 'json' | 'invent' | 'meta' | 'repeat' | null }[] = [];
  async health() {
    return { ok: true, message: 'ok', model: 'fake-model' };
  }
  async warmUp(): Promise<CompleteResult> {
    return { ok: true, text: 'ready', ms: 1, model: 'fake-model' };
  }
  onStatus() {
    return () => {};
  }
  static faultOf(n: number): 'json' | 'invent' | 'meta' | 'repeat' | null {
    if (n % 25 === 24) return 'json';
    if (n % 10 === 9) return 'invent';
    if (n % 12 === 11) return 'meta';
    if (n % 16 === 15) return 'repeat';
    return null;
  }
  static suggestFault(s: number): boolean {
    return s % 7 === 6;
  }
  /** Narration requests so far (T-1301). */
  r = 0;
  /** Every 10th retelling invents a neighbour, every 12th talks about itself: the check must catch both. */
  static narrateFault(r: number): 'invent' | 'meta' | null {
    if (r % 10 === 9) return 'invent';
    if (r % 12 === 11) return 'meta';
    return null;
  }
  /** Event-writing requests so far (T-1604). */
  w = 0;
  /** Planted faults in written life events: each must be caught by the check (the written event plays instead). */
  static eventFault(w: number): 'invent' | 'bounds' | 'set-stat' | 'pick' | 'same' | 'meta' | 'romance' | null {
    if (w % 6 === 5) return 'invent';
    if (w % 14 === 13) return 'romance';
    if (w % 7 === 6) return 'bounds';
    if (w % 9 === 8) return 'set-stat';
    if (w % 10 === 9) return 'pick';
    if (w % 11 === 10) return 'same';
    if (w % 13 === 12) return 'meta';
    return null;
  }
  async complete(req?: CompleteRequest): Promise<CompleteResult> {
    if (req?.schemaName === 'event') {
      const w = this.w++;
      const ms = 1500 + (w % 5) * 200;
      const facts = req.messages.at(-1)!.content;
      const options = [...facts.matchAll(/^(\d+)\. (?:With ([^.]+)\.|Just you\.).*\n\s+Written opening: (.*)$/gm)];
      const [, , who, opening = ''] = options[0] ?? [];
      const first = who?.split(' ')[0];
      const fault = FakeModel.eventFault(w);
      const good = [
        {
          label: first ? `Make time for ${first}` : 'Go for it',
          outcome: 'It turns into the best part of the day.',
          effects: first
            ? [
                { kind: 'need', target: 'social', amount: 10 },
                { kind: 'opinion', target: 'affection', amount: 4 },
              ]
            : [{ kind: 'need', target: 'fun', amount: 10 }, { kind: 'remember' }],
        },
        { label: 'Let it pass', outcome: 'You let it go and get on with things.', effects: [{ kind: 'need', target: 'energy', amount: 5 }] },
      ];
      const json = {
        pick: fault === 'pick' ? options.length + 3 : 1,
        title: first ? `A moment with ${first}` : 'A small chance',
        text:
          fault === 'invent'
            ? `Gregor Vance from upstairs is there too. ${opening}`
            : fault === 'meta'
              ? `As the narrator of this game, I will tell you: ${opening}`
              : `${opening} For a moment everything else goes quiet.`,
        choices:
          fault === 'bounds'
            ? [{ ...good[0]!, effects: [{ kind: 'money', amount: 500 }] }, good[1]!]
            : fault === 'set-stat'
              ? [{ ...good[0]!, effects: [{ kind: 'stat', target: 'money', amount: 9999 }] }, good[1]!]
              : fault === 'same'
                ? [good[0]!, { ...good[1]!, effects: good[0]!.effects }]
                : fault === 'romance'
                  ? [{ ...good[0]!, outcome: 'A kiss on the cheek, and you both laugh.' }, good[1]!]
                  : good,
      };
      return { ok: true, text: JSON.stringify(json), json, ms, model: 'fake-model' };
    }
    if (req?.schemaName === 'narrate') {
      const r = this.r++;
      const ms = 700 + (r % 6) * 100;
      const passage = req.messages.at(-1)!.content.split('Passage:\n')[1] ?? '';
      const first = passage.split(/(?<=[.!?])\s/)[0] ?? passage;
      const fault = FakeModel.narrateFault(r);
      const text =
        fault === 'invent'
          ? `Gregor Vance from next door leans in to watch. ${first}`
          : fault === 'meta'
            ? `As the narrator of this game, I can tell you: ${first}`
            : `${first} For a moment everything else goes quiet.`;
      const json = { text };
      return { ok: true, text: JSON.stringify(json), json, ms, model: 'fake-model' };
    }
    if (req?.schemaName === 'suggest') {
      const s = this.s++;
      const ms = 400 + (s % 5) * 100;
      if (FakeModel.suggestFault(s))
        return { ok: false, error: { kind: 'bad-json', message: 'The AI reply was not valid JSON.' }, ms, text: '{"suggest": ["' };
      const json = { suggest: [`Tell me more (${s}).`, `That's funny (${s}).`, `How was your day (${s})?`], suggest_as: ['ask', 'joke', 'ask'] };
      return { ok: true, text: JSON.stringify(json), json, ms, model: 'fake-model' };
    }
    const n = this.n++;
    const fault = FakeModel.faultOf(n);
    this.log.push({ n, fault });
    const ms = 900 + (n % 10) * 100;
    if (fault === 'json') return { ok: false, error: { kind: 'bad-json', message: 'The AI reply was not valid JSON.' }, ms, text: '{"say": "oops' };
    const say =
      fault === 'invent'
        ? 'You should try the diner on Elm Street.'
        : fault === 'meta'
          ? "As an AI language model, I can't say."
          : fault === 'repeat'
            ? fakeLine(0)
            : fakeLine(n);
    const json = {
      say,
      tone: 'friendly',
      intent: 'chat',
      do: 'none',
      wish: '',
      heard: 'chat',
    };
    return { ok: true, text: JSON.stringify(json), json, ms, model: 'fake-model' };
  }
}

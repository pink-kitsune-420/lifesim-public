// The conversation eval (T-207): the scene suite (scenes × lines) against the fake model (default, for CI) or a live
// OpenAI-compatible server, printed as a scorecard and compared with the saved baseline for that model.
//
//   npm run eval                                   # fake model, no network
//   npm run eval -- --live <model> [--endpoint URL] [--only 01-,02-] [--save-baseline]
//
// Exit code 1 when a gate fails (valid < 98%, invented names shown, drops > 2%, live p50 > 2.5 s).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { OpenAIProvider, type Provider } from '@lifesim/mod-ai';
import { talkTiming, TALK_DEADLINE_MS } from '@lifesim/mod-ai-dialogue';
import { compare, FakeModel, gates, runEval, type Scorecard } from '../mods/ai-dialogue/test/harness';
import { narrationGates, runNarrationEval } from '../mods/narrator/test/harness';
import { eventGates, runEventEval } from '../mods/narrator/test/events-harness';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

// The eval measures the model itself: no Talk deadline (T-1701), so a slow reply is timed, not cut short. "in time" says
// how many would have fit inside it.
talkTiming.deadlineMs = Infinity;
const liveModel = arg('live');
const live = liveModel !== undefined;
let provider: Provider;
let model: string;
if (live) {
  const p = new OpenAIProvider({
    enabled: true,
    endpoint: arg('endpoint') ?? 'http://127.0.0.1:8080/v1',
    model: liveModel,
    apiKey: process.env.LIFESIM_AI_KEY ?? '',
    timeout: 30,
    structured: 'json_schema',
  });
  const h = await p.health();
  console.log(h.message);
  if (!h.ok) process.exit(2);
  model = liveModel || h.model || 'unknown';
  const warm = await p.warmUp();
  console.log(`warm-up: ${warm.ok ? `ok (${warm.ms} ms)` : warm.error.message}`);
  provider = p;
} else {
  provider = new FakeModel();
  model = 'fake-model';
}

const only = arg('only')?.split(',').filter(Boolean);
const { card, rows } = await runEval(provider, {
  model,
  only,
  onScene: (r) => {
    if (!live) return;
    const mark = r.source === 'ai' ? ' ' : '!';
    console.log(
      `${mark} ${r.id.padEnd(28)} ${r.calls
        .map((c) => c.ms)
        .join('+')
        .padStart(9)} ms  ${r.shown.slice(0, 90)}`,
    );
  },
});

/** JSON formatted with the repo's Prettier settings, so `npm run verify` stays green after a run. */
const pretty = async (file: string, data: unknown) => format(JSON.stringify(data), { ...(await resolveConfig(file)), parser: 'json' });

const safe = model.replace(/[^\w.-]+/g, '_');
const fmt = (c: Scorecard) =>
  [
    `model            ${c.model}`,
    `scenes/requests  ${c.scenes} / ${c.requests}`,
    `valid (1st try)  ${c.valid_pct}%`,
    `latency p50/p95  ${c.latency_ms.p50} / ${c.latency_ms.p95} ms  (first reply in a conversation ${c.latency_ms.cold_p50}, later ${c.latency_ms.warm_p50})`,
    `in time          ${c.in_time_pct ?? '-'}% of lines within Talk's ${TALK_DEADLINE_MS / 1000} s (the rest would play the written line)`,
    `tokens / reply   ${c.tokens ? `${c.tokens.prompt} in (${c.tokens.cached_pct}% cached), ${c.tokens.completion} out` : 'not reported'}`,
    `shown from model ${c.shown_from_model}   dropped ${c.dropped_pct}%   retried ${c.retries}`,
    `caught           ${
      Object.entries(c.caught)
        .filter(([, n]) => n)
        .map(([k, n]) => `${k} ${n}`)
        .join(', ') || 'nothing'
    }`,
    `invented shown   ${c.invented_shown}`,
    `repetition       ${c.repetition_pct}%`,
    `offers / wishes  ${c.offer_pct}% / ${c.wish_pct}%`,
    // Since T-207 the player's suggested lines come in a second request after the line is shown.
    ...(c.suggest
      ? [
          `suggestions      ${c.suggest.requests} requests, valid ${c.suggest.valid_pct}%, p50/p95 ${c.suggest.p50} / ${c.suggest.p95} ms, model's shown ${c.suggest.shown_pct}%`,
        ]
      : []),
  ].join('\n');
console.log(`\n${fmt(card)}`);

// The narrator (T-1301): openings, life events and recaps retold, checked like lines.
const narration = only ? null : await runNarrationEval(provider);
if (narration) {
  const n = narration.card;
  console.log(
    `narration        ${n.requests} requests, valid ${n.valid_pct}%, p50/p95 ${n.p50} / ${n.p95} ms, shown ${n.shown_pct}%, caught ${n.caught}, invented shown ${n.invented_shown}`,
  );
  if (live) for (const r of narration.rows) console.log(`  ${r.source === 'ai' ? ' ' : '!'} ${r.id.padEnd(22)} ${r.shown.slice(0, 90)}`);
}

// Life events written by the model (T-1604): checked against the people and places in them, effects bounded.
const events = only ? null : await runEventEval(provider);
if (events) {
  const e = events.card;
  console.log(
    `events           ${e.requests} requests, valid ${e.valid_pct}%, p50/p95 ${e.p50} / ${e.p95} ms, shown ${e.shown_pct}%, caught ${e.caught}` +
      `${live ? '' : ` (planted ${e.planted}, missed ${e.planted_missed})`}, invented shown ${e.invented_shown}, out of bounds ${e.out_of_bounds_shown}`,
  );
  if (live)
    for (const r of events.rows)
      console.log(
        `  ${r.source === 'ai' ? ' ' : '!'} ${r.id.padEnd(9)} ${r.source === 'ai' ? r.shown.slice(0, 90) : r.issues.join(', ').slice(0, 90)}`,
      );
}

const baseDir = 'docs/reports/evals/baselines';
const basePath = `${baseDir}/${safe}.json`;
if (!only && existsSync(basePath)) {
  const base = JSON.parse(readFileSync(basePath, 'utf8')) as Scorecard;
  console.log(`\nvs baseline (${base.date}):`);
  for (const d of compare(card, base))
    if (d.was !== d.now) console.log(`  ${d.regression ? 'WORSE' : '     '} ${d.metric.padEnd(18)} ${d.was} -> ${d.now}`);
}
const failed = [...gates(card, live), ...(narration ? narrationGates(narration.card, live) : []), ...(events ? eventGates(events.card, live) : [])];
if (live) {
  const ticket = process.env.TICKET ?? 'eval';
  const out = `docs/reports/evals/${ticket}-${safe}.json`;
  mkdirSync('docs/reports/evals', { recursive: true });
  writeFileSync(
    out,
    await pretty(out, {
      ...card,
      gates: failed,
      rows,
      ...(narration ? { narration: narration.card, narration_rows: narration.rows } : {}),
      ...(events ? { events: events.card, event_rows: events.rows } : {}),
    }),
  );
  console.log(`\n-> ${out}`);
}
if (flag('save-baseline')) {
  if (only) throw new Error('A baseline needs the full suite (no --only).');
  mkdirSync(baseDir, { recursive: true });
  writeFileSync(basePath, await pretty(basePath, card));
  console.log(`baseline saved: ${basePath}`);
}
console.log(failed.length ? `\nFAILED: ${failed.join('; ')}` : '\nall gates pass');
process.exit(failed.length ? 1 : 0);

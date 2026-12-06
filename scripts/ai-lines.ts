// The line-check suite (T-205; eleven scenes × five lines), live against the local model: one request per scene (the greeting is a
// written line), one at a time. Raw replies are saved, so the check can be re-run offline after changing it:
//   npm run ai:lines -- [--model <id>]          live
//   npm run ai:lines -- --replay <scorecard>    re-check saved replies, no requests
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { OpenAIProvider, setProvider, type CompleteRequest, type CompleteResult, type Provider } from '@lifesim/mod-ai';
import { activeTalk, checkLine, lineContext, pastTalks, type TalkLine } from '@lifesim/mod-ai-dialogue';
import { content, start } from '../mods/ai-dialogue/test/scenes';
import { SUITE } from '../mods/ai-dialogue/test/suite';

const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : dflt;
};
const replayFile = arg('replay', '');

interface Recorded {
  ok: boolean;
  text?: string;
  json?: unknown;
  partial?: unknown;
  error?: { kind: string; message: string; detail?: string[] };
  ms: number;
}

/** Records what the model said, per scene, or plays a scene's recorded replies back (a retry the tape doesn't have fails). */
class Recorder implements Provider {
  log: Recorded[] = [];
  tape: Recorded[] = [];
  constructor(private readonly inner: Provider | null) {}
  get settings() {
    return (
      this.inner?.settings ?? { enabled: true, endpoint: 'replay', model: 'replay', apiKey: '', timeout: 30, structured: 'json_schema' as const }
    );
  }
  get status() {
    return this.inner?.status ?? { state: 'ok' as const, message: 'replay' };
  }
  health() {
    return this.inner ? this.inner.health() : Promise.resolve({ ok: true, message: 'replay', model: 'replay' });
  }
  warmUp() {
    return this.inner!.warmUp();
  }
  onStatus(fn: Parameters<Provider['onStatus']>[0]) {
    return this.inner ? this.inner.onStatus(fn) : () => {};
  }
  async complete(req: CompleteRequest): Promise<CompleteResult> {
    if (!this.inner) {
      const r: Recorded = this.tape[this.log.length] ?? { ok: false, error: { kind: 'http', message: 'not on the tape' }, ms: 0 };
      this.log.push(r);
      return r.ok
        ? { ok: true, text: r.text ?? '', json: r.json, ms: r.ms, model: 'replay' }
        : { ok: false, error: r.error as never, ms: r.ms, text: r.text, partial: r.partial };
    }
    const r = await this.inner.complete(req);
    this.log.push(
      r.ok ? { ok: true, text: r.text, json: r.json, ms: r.ms } : { ok: false, text: r.text, error: r.error, partial: r.partial, ms: r.ms },
    );
    return r;
  }
}

let model = 'replay';
let recorder: Recorder;
let requests = 0;
let tapes = new Map<string, Recorded[]>();
if (replayFile) {
  const old = JSON.parse(readFileSync(replayFile, 'utf8')) as { model: string; rows: { id: string; raw: Recorded[] | Recorded }[] };
  model = old.model;
  tapes = new Map(old.rows.map((r) => [r.id, Array.isArray(r.raw) ? r.raw : [r.raw]]));
  recorder = new Recorder(null);
} else {
  const live = new OpenAIProvider({
    enabled: true,
    endpoint: arg('endpoint', 'http://127.0.0.1:8080/v1'),
    model: arg('model', ''),
    apiKey: process.env.LIFESIM_AI_KEY ?? '',
    timeout: 30,
    structured: 'json_schema',
  });
  const h = await live.health();
  console.log(h.message);
  if (!h.ok) process.exit(2);
  model = h.model!;
  const warm = await live.warmUp();
  console.log(`warm-up: ${warm.ok ? 'ok' : warm.error.message}`);
  requests = 2;
  recorder = new Recorder(live);
}
setProvider(content, recorder);

const rows: Record<string, unknown>[] = [];
const only = arg('only', '');
for (const item of SUITE.filter((x) => !only || only.split(',').some((o) => x.id.startsWith(o)))) {
  const g = start(1);
  item.scene.build(g);
  // The written greeting (no request), then one model reply to the player's line.
  setProvider(content, null);
  g.perform(`talk.start|${item.scene.speaker}|`);
  setProvider(content, recorder);
  recorder.log = [];
  recorder.tape = tapes.get(item.id) ?? [];
  await g.performAsync(`talk.type|${item.scene.speaker}|`, undefined, { input: item.line.text });
  if (!replayFile) requests += recorder.log.length;
  // The reply is the last line, in the open conversation or, if they walked off, the one just finished.
  const line: TalkLine = activeTalk(g)?.lines.at(-1) ?? pastTalks(g).at(-1)!.lines.at(-1)!;
  const raw = recorder.log[0]!;
  const rawSay = (raw.json as { say?: string } | undefined)?.say ?? (raw.partial as { say?: string } | undefined)?.say ?? null;
  // Re-check what was shown, in its own scene: anything about people still flagged here is a failure.
  const remaining =
    line.source === 'ai'
      ? checkLine(line.text, lineContext(g, item.scene.speaker, 'player'))
          .issues.filter((i) => i.kind === 'unknown-person' || i.kind === 'invented-name')
          .map((i) => `${i.kind}:${i.word}`)
      : [];
  rows.push({
    id: item.id,
    player: item.line.text,
    raw_say: rawSay,
    shown: line.text,
    source: line.source,
    issues: line.issues ?? [],
    remaining,
    ended: !activeTalk(g),
    ms: raw.ms,
    raw: recorder.log,
  });
  process.stdout.write(line.source === 'ai' ? (line.issues?.length ? 'c' : '.') : 'x');
}
console.log();
const issueList = rows.flatMap((r) => (r.issues as string[]).map((i) => ({ id: r.id, issue: i })));
const count = (prefix: string) => issueList.filter((i) => i.issue.startsWith(prefix)).length;
const dropped = rows.filter((r) => r.source !== 'ai' && !(r.issues as string[]).some((i) => i.startsWith('model:')));
const modelFailures = rows.filter((r) => (r.issues as string[]).some((i) => i.startsWith('model:')));
const card = {
  ticket: 'T-205',
  date: new Date().toISOString().slice(0, 10),
  model,
  requests,
  scenes: rows.length,
  shown_from_model: rows.filter((r) => r.source === 'ai').length,
  lines_cleaned: rows.filter((r) => r.source === 'ai' && (r.issues as string[]).length).length,
  lines_dropped: dropped.length,
  dropped_pct: Math.round((1000 * dropped.length) / rows.length) / 10,
  model_failures: modelFailures.length,
  caught: {
    unknown_person: count('unknown-person'),
    invented_place: count('invented-place'),
    invented_name: count('invented-name'),
    meta: count('meta'),
    wrong_speaker: count('wrong-speaker'),
    stage: count('stage'),
  },
  invented_people_shown: rows.reduce((n, r) => n + (r.remaining as string[]).length, 0),
  rows,
};
mkdirSync('docs/reports/evals', { recursive: true });
const file = arg('out', '') || replayFile || `docs/reports/evals/T-205-${model.replace(/[^\w.-]+/g, '_')}.json`;
writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
console.log(
  `${card.shown_from_model}/${card.scenes} model lines shown (${card.lines_cleaned} cleaned), ${card.lines_dropped} dropped (${card.dropped_pct}%), ${card.model_failures} model failures; caught ${JSON.stringify(card.caught)} -> ${file}`,
);
for (const i of issueList) console.log(`  ${i.id}: ${i.issue}`);

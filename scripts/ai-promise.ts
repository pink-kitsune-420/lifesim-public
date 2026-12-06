// T-301 live check: does a broken promise come up unprompted in the next conversation?
// Three runs (seeds 1-3): Alex promises to meet Mara in the park and doesn't go; the next morning at the café Alex
// starts a conversation and opens with a neutral line. Both of Mara's lines (greeting and reply) are checked.
//
//   npm run ai:promise -- --model <id> [--endpoint URL]

import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { OpenAIProvider, setProvider } from '@lifesim/mod-ai';
import { activeTalk } from '@lifesim/mod-ai-dialogue';
import { type Pledge } from '@lifesim/mod-social';
import { at, content, know, moveTo, start } from '../mods/ai-dialogue/test/scenes';

const arg = (name: string, dflt = '') => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : dflt;
};
const live = new OpenAIProvider({
  enabled: true,
  endpoint: arg('endpoint', 'http://127.0.0.1:8080/v1'),
  model: arg('model'),
  apiKey: process.env.LIFESIM_AI_KEY ?? '',
  timeout: 30,
  structured: 'json_schema',
});
const h = await live.health();
console.log(h.message);
if (!h.ok) process.exit(2);
const model = arg('model') || h.model || 'unknown';
const warm = await live.warmUp();
console.log(`warm-up: ${warm.ok ? 'ok' : warm.error.message}`);

/** Mentions of the missed meeting, in any wording we've seen; every line is also printed for a human to judge. */
const MENTION =
  /\b(waited|wait(ing)? for you|didn'?t (come|show|turn up|make it)|never (came|showed)|stood (me )?up|no-?show|yesterday|park|promise|where were you|forgot)\b/i;
const OPENER = "Morning! How's it going?";

const runs: { seed: number; greeting: string; reply: string; source: string[]; mentioned: boolean }[] = [];
let requests = 1;
for (const seed of [1, 2, 3]) {
  const g = start(seed);
  at(g, 0, 15);
  know(g, 'mara', 'player');
  g.relate('mara', 'player', { 'rel.familiarity': 40, 'rel.affection': 25, 'rel.trust': 30 });
  const t = g.world.time;
  const promise: Pledge = {
    id: `meet:player:mara:${t}`,
    kind: 'meet',
    by: 'player',
    to: 'mara',
    made: t,
    place: 'riverside.park',
    at: t + 60,
    due: t + 120,
    status: 'open',
  };
  g.emit('promise.make', { promise });
  g.setFlag('mara', 'appointment', { place: 'riverside.park', from: t + 45, until: t + 150 });
  moveTo(g, 'player', 'riverside.homes');
  at(g, 1, 8);
  moveTo(g, 'player', 'oldtown.cafe');
  setProvider(content, live);
  await g.performAsync('talk.start|mara|');
  await g.performAsync('talk.type|mara|', undefined, { input: OPENER });
  requests += 2;
  setProvider(content, null);
  const lines = activeTalk(g)?.lines ?? [];
  const mara = lines.filter((l) => l.by === 'mara');
  const greeting = mara[0]?.text ?? '';
  const reply = mara[1]?.text ?? '';
  const mentioned = MENTION.test(greeting) || MENTION.test(reply);
  runs.push({ seed, greeting, reply, source: mara.map((l) => l.source), mentioned });
  console.log(`\nseed ${seed}${mentioned ? '  [brought it up]' : ''}\n  mara: ${greeting}\n  alex: ${OPENER}\n  mara: ${reply}`);
}
const hits = runs.filter((r) => r.mentioned && r.source.every((s) => s === 'ai')).length;
console.log(`\n${hits}/3 runs: the broken promise came up unprompted (model lines only); ${requests} requests`);
const out = `docs/reports/evals/T-301-${model.replace(/[^\w.-]+/g, '_')}.json`;
const card = { ticket: 'T-301', model, date: new Date().toISOString().slice(0, 10), opener: OPENER, requests, hits, runs };
writeFileSync(out, await format(JSON.stringify(card), { ...(await resolveConfig(out)), parser: 'json' }));
console.log(`-> ${out}`);
process.exit(hits >= 2 ? 0 : 1);

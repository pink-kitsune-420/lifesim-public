// Live check for T-202: real token counts of the ten golden scene cards (director prefix + card) on the model
// server's tokenizer (llama.cpp's /tokenize). One request at a time.
//   npm run ai:cards -- [--endpoint http://127.0.0.1:8080/v1] [--model <id>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { OpenAIProvider } from '@lifesim/mod-ai';
import { budgetFor, buildSceneCard, DIRECTOR_PREFIX, estimateTokens } from '@lifesim/mod-ai-dialogue';
import { SCENES, start } from '../mods/ai-dialogue/test/scenes';

const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]! : dflt;
};
const endpoint = arg('endpoint', 'http://127.0.0.1:8080/v1');
const provider = new OpenAIProvider({ enabled: true, endpoint, model: arg('model', ''), apiKey: '', timeout: 30, structured: 'json_schema' });
const health = await provider.health();
console.log(health.message);
if (!health.ok) process.exit(2);
const model = health.model!;
const root = endpoint.replace(/\/v1\/?$/, '');
const budget = budgetFor('medium');

const rows: { scene: string; estimated: number; tokens: number }[] = [];
for (const scene of SCENES) {
  const g = start(1);
  scene.build(g);
  const card = buildSceneCard(g, scene.speaker, 'player', budget);
  const text = `${DIRECTOR_PREFIX}\n\n${card.text}`;
  const res = await fetch(`${root}/tokenize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, content: text }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`tokenize failed: HTTP ${res.status}`);
  const { tokens } = (await res.json()) as { tokens: number[] };
  rows.push({ scene: scene.name, estimated: estimateTokens(DIRECTOR_PREFIX) + card.tokens, tokens: tokens.length });
  console.log(`${scene.name.padEnd(28)} estimated ${String(rows.at(-1)!.estimated).padStart(5)}  real ${String(tokens.length).padStart(5)}`);
}
const max = Math.max(...rows.map((r) => r.tokens));
const card = {
  ticket: 'T-202',
  date: new Date().toISOString().slice(0, 10),
  model,
  budget: budget.tokens,
  max_tokens: max,
  prefix_tokens_estimated: estimateTokens(DIRECTOR_PREFIX),
  rows,
};
mkdirSync('docs/reports/evals', { recursive: true });
const file = `docs/reports/evals/T-202-${model.replace(/[^\w.-]+/g, '_')}.json`;
writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
console.log(`largest card ${max} tokens (budget ${budget.tokens}) -> ${file}`);
process.exit(max <= budget.tokens ? 0 : 1);

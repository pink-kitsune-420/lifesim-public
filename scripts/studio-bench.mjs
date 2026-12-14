// Run with node --expose-gc --import tsx scripts/studio-bench.mjs
import assert from 'node:assert/strict';
import { characterRegistry, axes, prefix } from '../apps/web/src/lib/studio/character.ts';
import { StudioDocument } from '../apps/web/src/lib/studio/document.ts';

const r = characterRegistry([]);
const seed = Object.fromEntries(axes.map((k) => [prefix + k, r.get(prefix + k).default]));
const id = prefix + 'chestPct';
const d = new StudioDocument(r, seed);
const text = d.serialize();
const runs = {};
function sample(name, n, fn) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    fn(i);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  runs[name] = { n, medianMs: times[Math.floor(n / 2)], p95Ms: times[Math.floor(n * 0.95)], totalMs: times.reduce((a, b) => a + b) };
}
for (let i = 0; i < 1000; i++) d.set(id, 80 + (i % 50));
d.clear();
sample('singleEdit', 100, (i) => d.set(id, 80 + (i % 50)));
assert.equal(d.history.undo, 100);
sample('undoRedoPair', 1000, () => {
  d.undo();
  d.redo();
});
const bytes = d.history.bytes;
sample('cancelDrag', 100, () => {
  d.begin('Drag');
  for (let j = 0; j < 200; j++) d.preview({ [id]: 80 + (j % 50) });
  d.cancel();
});
assert.equal(d.history.bytes, bytes);
d.clear();
d.begin('Drag');
sample('preview', 200, (i) => d.preview({ [id]: 80 + (i % 40) }));
d.commit();
assert.equal(d.history.undo, 1);
sample('search', 1000, (i) => r.list(i % 2 ? 'chest' : 'arm'));
function load() {
  const loaded = StudioDocument.parse(r, text);
  loaded.dispose();
}
for (let i = 0; i < 500; i++) load();
global.gc?.();
const heap = process.memoryUsage().heapUsed;
sample('reload', 2000, load);
global.gc?.();
const delta = process.memoryUsage().heapUsed - heap;
console.log(
  JSON.stringify(
    {
      node: process.version,
      properties: r.list().length,
      axes: axes.length,
      estimatedBytesFor100Edits: bytes,
      heapDeltaAfterReload: global.gc ? delta : null,
      runs,
    },
    null,
    2,
  ),
);
d.dispose();

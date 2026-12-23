// Run with node --import tsx scripts/body-sweep.mjs [count] [firstSeed] [outputDir]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { rigDimensionKeys, rigPaletteFromVisualSpec, resolveArtStyle, visualSpecFromCharacter } from '../packages/bundled/src/index.ts';
import {
  evaluateUniversalHuman,
  buildFittedGarmentGeometry,
  garmentSourceIndices,
  GARMENT_BITS,
} from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { fitLegBends } from '../apps/web/src/lib/rig3d/leg-weights.ts';
import { resolveStyleProfile } from '../apps/web/src/lib/rig3d/style-profile.ts';
import { limits, captureShape, readProgression, shapeAt, defaultPlayback } from '../apps/web/src/lib/body-shape.ts';

const [count = 1000, first = 1831, dir = 'body-results'] = process.argv.slice(2);
if (!Number.isSafeInteger(+count) || count < 1 || count > 100000 || !Number.isSafeInteger(+first)) throw Error('Invalid sample range');
mkdirSync(dir, { recursive: true });
const render = resolveArtStyle('semi-realistic-anime').render;
const profile = resolveStyleProfile(render);
const palette = (spec) => rigPaletteFromVisualSpec(spec, { age: 28, actorId: 'body-sweep' });
const evaluate = (spec) => evaluateUniversalHuman(palette(spec), render, profile);
const baseline = evaluate({});
const tris = baseline.asset.allTris;
const samples = [];
const rows = [];
const dist = (pos, a, b) => Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
function strain(pos, draw) {
  let largest = 0,
    smallest = Infinity;
  const graph = [];
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i],
      b = tris[i + 1],
      c = tris[i + 2];
    const normal = dist(baseline.bodyPos, a, b);
    if (normal < 1e-6) continue;
    const ratio = dist(pos, a, b) / normal;
    largest = Math.max(largest, ratio);
    smallest = Math.min(smallest, ratio);
    if (draw && i % 6 === 0)
      graph.push(Math.round(pos[3 * a] * 1000), Math.round(pos[3 * a + 1] * 1000), Math.round(pos[3 * a + 2] * 1000), Math.round(100 * ratio));
  }
  return { largest, smallest, graph };
}
for (let i = 0; i < Number(count); i++) {
  const seed = Number(first) + i;
  let state = seed >>> 0;
  const draw = (min, max) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return min + Math.floor((state / 4294967296) * (max - min + 1));
  };
  const spec = Object.fromEntries(Object.entries(limits).map(([key, [lo, hi]]) => [key, String(draw(lo, hi))]));
  const start = performance.now();
  const ev = evaluate(spec);
  const faults = [];
  for (const part of ['joints', 'bodyPos', 'bodyNormals', 'lashPos', 'skirtPos', 'teethPos', 'tonguePos']) {
    if (!ev[part].every(Number.isFinite)) faults.push(part);
  }
  const floor = Math.min(...ev.bodyPos.filter((_, k) => k % 3 === 1));
  if (Math.abs(floor) > 1e-5) faults.push('floor');
  const bitMask = [GARMENT_BITS.TEE, GARMENT_BITS.TANK, GARMENT_BITS.TROUSERS, GARMENT_BITS.LONGSLEEVE][seed % 4];
  const isUpper = !!(bitMask & (GARMENT_BITS.TANK | GARMENT_BITS.TEE | GARMENT_BITS.LONGSLEEVE));
  const fit = buildFittedGarmentGeometry(ev, {
    retainSources: true,
    bitMask,
    offsetM: 0.006 * (1 + Number(spec.garmentEasePct) * 0.005),
  });
  const source = garmentSourceIndices(fit);
  const attr = fit.attributes;
  if (!source?.length || !attr.position.array.every(Number.isFinite)) faults.push('garment');
  const expIdx = new Uint8Array(source.length * 4);
  const expW = new Float32Array(source.length * 4);
  for (let j = 0; j < source.length; j++) {
    const b = 4 * source[j],
      d = 4 * j;
    for (let k = 0; k < 4; k++) {
      expIdx[d + k] = ev.asset.bodySkinIdx[b + k];
      expW[d + k] = ev.asset.bodySkinW[b + k] / 255;
    }
  }
  fitLegBends(ev, source, expIdx, expW, true);
  const names = ev.asset.meta.boneNames;
  const chestBone = names.indexOf('chest');
  const neckBone = names.indexOf('neck');
  const lUpperArm = names.indexOf('lUpperArm');
  const rUpperArm = names.indexOf('rUpperArm');
  const lShoulder = names.indexOf('lShoulder');
  const rShoulder = names.indexOf('rShoulder');
  for (let j = 0; j < source.length; j++) {
    const weight = attr.skinWeight.array,
      idx = attr.skinIndex.array;
    const base = 4 * j;
    const slots = expIdx.subarray(base, base + 4);
    const hasChest = chestBone >= 0 && slots.includes(chestBone);
    const hasArm = (lUpperArm >= 0 && slots.includes(lUpperArm)) || (rUpperArm >= 0 && slots.includes(rUpperArm));
    const hasCollar =
      neckBone >= 0 && slots.includes(neckBone) && ((lShoulder >= 0 && slots.includes(lShoulder)) || (rShoulder >= 0 && slots.includes(rShoulder)));
    // Upper garments run bindGarmentOpenings, redistributing weight among already-occupied slots on collar/armhole vertices.
    const openingEligible = isUpper && hasChest && (hasArm || hasCollar);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = base + k;
      if (!Number.isFinite(weight[w]) || weight[w] < -1e-6) faults.push('weight sum');
      sum += weight[w];
      if (idx[w] !== expIdx[w]) faults.push('transfer');
      else if (openingEligible) {
        if (weight[w] > 1e-6 && !(expW[w] > 0)) faults.push('transfer');
      } else if (Math.abs(weight[w] - expW[w]) > 1e-6) faults.push('transfer');
    }
    if (Math.abs(sum - 1) > 0.005) faults.push('weight sum');
    if (faults.length) break;
  }
  const ms = performance.now() - start;
  const bytes =
    Object.values(attr).reduce((n, a) => n + a.array.byteLength, fit.index.array.byteLength) + ev.bodyPos.byteLength + ev.bodyNormals.byteLength;
  fit.dispose();
  const saved = visualSpecFromCharacter({ id: 'body-sweep', flags: { visualLook: JSON.parse(JSON.stringify(spec)) } });
  const p = palette(saved);
  const look = captureShape('Body ' + seed, p, [], {}, saved);
  const file = { version: 2, points: [look], playback: defaultPlayback() };
  const points = readProgression(JSON.parse(JSON.stringify(file)), []).points;
  const sampled = shapeAt(points, 0, [], {}, p);
  for (const k of rigDimensionKeys) if (saved[k] !== spec[k] || sampled.look[k] !== spec[k]) faults.push(k);
  const { smallest, largest, graph } = strain(ev.bodyPos, i < 4);
  if (!Number.isFinite(largest) || smallest === 0) faults.push('collapsed edge');
  rows.push({ seed, ms: +ms.toFixed(2), bytes, smallest: +smallest.toFixed(3), largest: +largest.toFixed(3), faults: [...new Set(faults)], look });
  if (graph.length) samples.push({ seed, graph });
  if (faults.length) process.exitCode = 1;
}
const csv = [
  'seed,ms,bytes,min_edge_ratio,max_edge_ratio,faults',
  ...rows.map((r) => [r.seed, r.ms, r.bytes, r.smallest, r.largest, r.faults.join('|')].join(',')),
].join('\n');
writeFileSync(join(dir, 'bodies.csv'), csv + '\n');
const result = { version: 2, points: rows.slice(0, 4).map((r) => r.look), playback: defaultPlayback() };
writeFileSync(join(dir, 'generated-looks.json'), JSON.stringify(result, null, 2));
const failed = rows.filter((r) => r.faults.length);
console.log(
  JSON.stringify({
    count: rows.length,
    failed: failed.length,
    firstFailure: failed[0]?.faults,
    seed: first,
    msMedian: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
    maxBytes: Math.max(...rows.map((r) => r.bytes)),
  }),
);
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LifeSim · Body sweep</title>
<style>body{background:#101c23;color:#ecf5fe;font:16px/1.45 system-ui;margin:3vw auto;padding:0 2vw;max-width:1100px}a,output,b{color:#9beee2}summary,button{cursor:pointer}canvas{background:#172631;max-width:100%}button,select,input{background:#284354;color:white;padding:.5rem;border:1px solid #7192a1;border-radius:.35rem}section{display:flex;gap:2vw;flex-wrap:wrap}p{max-width:80ch}table{font:14px monospace;border-collapse:collapse;width:100%}td,th{padding:7px;border-bottom:1px solid #496479;text-align:left}main{overflow:auto;max-height:54vh}th{position:sticky;top:0;background:#223948}</style>
<h1>Base · body sweep</h1><p><b>${rows.length - failed.length} / ${rows.length}</b> passed finite surface, floor, garment weight and save checks. Each seed produces one distinct body. These checks run on the rest mesh. See the paired motion report for animated tests.</p>
<section><div><h2>Edge length</h2><select id="seed" aria-label="Sample body"></select> <input type=range id="yaw" min="-180" max="180" value="12" aria-label="Rotate body"><br><canvas id="view" width="450" height="420"></canvas><p>Sampled ratios to default body<br><span style="color:#84b7ff">Shorter</span> · neutral · <span style="color:#ffae70">longer</span></p></div>
<div><h2>Cost per seed</h2><p>Evaluation and one fitted shell in ms</p><canvas width="500" height="150" id="time"></canvas><p>Body positions, normals and garment buffers in KiB</p><canvas width="500" height="150" id="memory"></canvas></div></section>
<p><a href="bodies.csv">CSV</a> · <a href="generated-looks.json">First four looks</a> · Select a seed to download one editable look. Reproduce with <code>node --import tsx scripts/body-sweep.mjs 1 SEED</code></p>
<label><input id="bad" type="checkbox"> Failures only</label> <output id="total"></output><main><table><thead><tr><th>Seed</th><th>ms</th><th>Bytes</th><th>Min ratio</th><th>Max ratio</th><th>Result</th></tr></thead><tbody></tbody></table></main>
<script>
const rows=${JSON.stringify(rows)},samples=${JSON.stringify(samples)},get=id=>document.getElementById(id);
const pick=get('seed'),yaw=get('yaw');
samples.forEach((s,i)=>pick.add(new Option('Body '+s.seed,i)));
function draw(){const ctx=get('view').getContext('2d'),points=samples[pick.value].graph,t=yaw.value*Math.PI/180;
 ctx.clearRect(0,0,450,420);
 for(let k=0;k<points.length;k+=4){const r=points[k+3];ctx.fillStyle=r>115?'#ffae70':r<85?'#84b7ff':'#98cec3';ctx.fillRect(225+.19*(points[k]*Math.cos(t)-points[k+2]*Math.sin(t)),414-points[k+1]*.19,2,2)}}
pick.onchange=yaw.oninput=draw;draw();
function chart(id,values){const ctx=get(id).getContext('2d'),max=Math.max(...values);ctx.fillStyle='#82d8c9';values.forEach((v,i)=>ctx.fillRect(500*i/values.length,150,Math.max(1,490/values.length),-120*v/max));ctx.fillStyle='white';ctx.font='14px system-ui';ctx.fillText('Peak '+max.toFixed(2),8,20)}
chart('time',rows.map(r=>r.ms));chart('memory',rows.map(r=>r.bytes/1024));
const body=document.querySelector('tbody');
function show(){body.replaceChildren();for(const r of rows){if(get('bad').checked&&!r.faults.length)continue;const tr=body.insertRow(),button=document.createElement('button');button.textContent=r.seed;tr.insertCell().append(button);button.onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({version:2,points:[r.look],playback:${JSON.stringify(result.playback)}})],{type:'application/json'}));a.download='body-'+r.seed+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};for(const v of [r.ms,r.bytes,r.smallest,r.largest,r.faults.join(', ')||'Pass'])tr.insertCell().textContent=v}get('total').value=body.rows.length+' shown'}
get('bad').onchange=show;show();
</script></html>`;
writeFileSync(join(dir, 'body-review.html'), page);

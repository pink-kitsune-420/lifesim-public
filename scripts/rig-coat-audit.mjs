// node --import tsx scripts/rig-coat-audit.mjs [--cycles | --lift | --adjust | --cuffs] [--verify] [profile...]
// Compare complete fitted panels, including the shirt below a split front.
// Fixed named adult fixtures only. No saved character or game is loaded.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { handlingProfile, resolveArtStyle, rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { buildProceduralAnimeRig } from '../apps/web/src/lib/rig3d/index.ts';
import { coatProfiles as looks, runFixture } from './rig-audit-fixture.mjs';
import { bandProbe } from './rig-band-probe.mjs';

const args = process.argv.slice(2);
const verify = args.includes('--verify');
const modes = ['--cycles', '--adjust', '--lift', '--cuffs'].filter((flag) => args.includes(flag));
assert.ok(modes.length <= 1, 'Select a single movement');
const cycles = modes.includes('--cycles'),
  adjust = modes.includes('--adjust'),
  lift = modes.includes('--lift'),
  cuffs = modes.includes('--cuffs');
const selected = args.filter((x) => x !== '--verify' && !modes.includes(x));
const names = selected.length ? selected : Object.keys(looks);
const isWorker = process.env.RIG_COAT_WORKER === '1';
if (!isWorker && names.length >= 4) {
  const self = fileURLToPath(import.meta.url);
  const workerCount = Math.min(names.length, Math.max(2, Math.min(6, Math.floor(os.availableParallelism() / 2))));
  const chunks = Array.from({ length: workerCount }, () => []);
  names.forEach((n, i) => chunks[i % workerCount].push(n));
  const extraFlags = [...modes, ...(verify ? ['--verify'] : [])];
  let totalSamples = 0,
    totalFailed = 0,
    exitCode = 0;
  await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise((resolve) => {
          const child = fork(self, [...extraFlags, ...chunk], {
            env: { ...process.env, RIG_COAT_WORKER: '1' },
            execArgv: process.execArgv,
            stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
          });
          child.stdout.on('data', (d) => process.stdout.write(d));
          let errBuf = '';
          child.stderr.on('data', (d) => {
            errBuf += d.toString();
          });
          child.on('close', (code) => {
            if (code !== 0) exitCode = code || 1;
            const lines = errBuf.trim().split('\n').filter(Boolean);
            for (const line of lines) {
              try {
                const s = JSON.parse(line);
                if (typeof s.samples === 'number' && typeof s.failed === 'number') {
                  totalSamples += s.samples;
                  totalFailed += s.failed;
                  continue;
                }
              } catch {}
              process.stderr.write(line + '\n');
            }
            resolve();
          });
        }),
    ),
  );
  console.error(JSON.stringify({ samples: totalSamples, failed: totalFailed }));
  if (exitCode !== 0) process.exit(exitCode);
  if (verify) assert.equal(totalFailed, 0, 'Coat observations with crossings, inward, thin or degenerate faces');
  process.exit(0);
}
const render = resolveArtStyle('soft-anime-cel').render;
let samples = 0,
  failed = 0;
function observe(rig, skin, name, style, sleeves) {
  const measure = bandProbe(rig, skin, 'coat');
  return (pose, step, open, cycle = 0, bind = false, hand = null) => {
    const r = measure(bind);
    // A missing panel or an omitted covered face must fail the audit.
    if (verify) assert.deepEqual([r.skin, r.cloth, r.visible], [8230, 7096, 5410], 'Fitted coat band');
    const { skin: body, cloth, mixed } = r.counts;
    const { folded, slivers, degenerate } = r.quality;
    if (body || cloth || mixed || folded || slivers || degenerate) failed++;
    samples++;
    console.log(JSON.stringify({ name, style, pose, step, open, cycle, hand, ...(sleeves ? { sleeves } : {}), ...r }));
  };
}
for (const name of names) {
  assert.ok(Object.hasOwn(looks, name), 'Unknown profile ' + name);
  for (const style of adjust ? ['jacket', 'parka'] : ['blazer', 'jacket', 'parka']) {
    const look = { ...looks[name], topStyle: style, bottomStyle: 'jeans' };
    const openings = style === 'blazer' ? [100] : adjust ? [0] : [0, 55, 100];
    const settings = cuffs
      ? [
          [35, 0],
          [0, 70],
          [70, 35],
          [100, 100],
        ]
      : [undefined];
    for (const start of openings)
      for (const sleeves of settings) {
        if (!lift) {
          runFixture(
            name,
            (rig, skin) => {
              if (style !== 'blazer' || sleeves) {
                assert.ok(rig.adjustments);
                rig.adjustments.set({
                  ...(style !== 'blazer' ? { jacketOpenPct: start } : {}),
                  ...(sleeves ? { leftCuffPct: sleeves[0], rightCuffPct: sleeves[1] } : {}),
                });
              }
              const record = observe(rig, skin, name, style, sleeves);
              let frame = 0;
              return (pose, step, bind = false, cycle = 0) => {
                let open = start;
                if (adjust) {
                  open = Math.abs(((frame + 50) % 100) - 50) * 2;
                  if (!bind) rig.adjustments.set({ jacketOpenPct: open });
                  frame++;
                }
                record(pose, step, open, cycle, bind);
              };
            },
            { cycles: cycles ? 2 : 1, everyFrame: cycles || adjust, collection: { [name]: look } },
          );
          continue;
        }
        const spec = Object.fromEntries(Object.entries(look).map(([k, v]) => [k, String(v)]));
        for (const hand of ['left', 'right']) {
          const pal = rigPaletteFromVisualSpec(spec, { age: 32, dressState: 'clothed' });
          const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
          const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
          try {
            if (style !== 'blazer') {
              assert.ok(rig.adjustments);
              rig.adjustments.set({ jacketOpenPct: start });
            }
            const record = observe(rig, rig.root.getObjectByName('torso_skin'), name, style);
            let t = 0;
            const dt = profile.seconds / 44;
            function tick() {
              rig.update(dt, (t += dt));
              rig.root.updateMatrixWorld(true);
            }
            for (let i = 0; i < 4; i++) tick();
            rig.dressing.handle('worn', 0.8, () => {});
            for (let f = 0; f <= 94; f++) {
              if (f === 51) {
                assert.ok(rig.dressing.held);
                rig.dressing.decide('return');
              }
              if (f) tick();
              record(f <= 44 ? 'lift' : f <= 50 ? 'pause' : 'return', f, start, 1, false, hand);
            }
          } finally {
            rig.dispose();
          }
        }
      }
  }
}
// Each side counts separately, including the initial bind/settling frame.
const perBuild = lift ? 2 * 7 * 95 : adjust ? 2 * 250 : cycles ? 7 * 499 : 7 * 12 * (cuffs ? 4 : 1);
assert.equal(samples, names.length * perBuild, 'Incomplete sequence');
console.error(JSON.stringify({ samples, failed }));
if (verify) assert.equal(failed, 0, 'Coat observations with crossings, inward, thin or degenerate faces');

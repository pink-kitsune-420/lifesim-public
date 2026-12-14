// Run with node --expose-gc --import tsx scripts/studio-fabric-bench.mjs
// Measure complete CPU rig updates. No WebGL, display or timing assertions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../apps/web/src/lib/rig3d/index.ts';
import {
  registerAnatomyExtension,
  unregisterAnatomyExtension,
  rigPaletteFromVisualSpec,
  isModApiCompatible,
  resolveArtStyle,
} from '@lifesim/bundled';

const cape = 'example.cape',
  field = cape + ':mantle';
const render = resolveArtStyle('semi-realistic-anime').render;
function build() {
  const palette = rigPaletteFromVisualSpec(
    { topStyle: 'jacket', bottomStyle: 'skirt', heightPct: '100', hipPct: '100' },
    { age: 28, customAnatomy: { [field]: 'worn' } },
  );
  return buildProceduralAnimeRig(palette, render);
}
function run(fps, enabled, bodyLoop) {
  const rig = build(),
    fabric = rig.fabric,
    samples = [];
  try {
    assert.equal(fabric.count, 2);
    fabric.enable(enabled);
    rig.setAnimationState({ bodyLoop });
    let maxOffset = 0,
      contacts = 0;
    for (let i = -fps; i < fps * 3; i++) {
      if (i === 0) fabric.gust();
      const start = performance.now();
      rig.update(1 / fps, (i + fps) / fps);
      if (i < 0) continue;
      samples.push(performance.now() - start);
      for (const panel of fabric.stats.panels) {
        assert(Number.isFinite(panel.maxOffset));
        maxOffset = Math.max(maxOffset, panel.maxOffset);
        contacts += panel.contacts;
      }
    }
    samples.sort((a, b) => a - b);
    const ms = (p) => Number(samples[Math.floor(samples.length * p)].toFixed(3));
    return {
      fps,
      bodyLoop,
      enabled,
      updates: samples.length,
      medianMs: ms(0.5),
      p95Ms: ms(0.95),
      maxGuideOffsetMm: Math.round(maxOffset * 1000),
      contactCorrections: contacts,
    };
  } finally {
    rig.dispose();
    assert.equal(fabric.count, 0);
  }
}
function retire() {
  const r = build();
  r.update(1 / 60, 0);
  const mesh = r.root.getObjectByName(cape + '.mantle');
  let disposed = 0;
  mesh.geometry.addEventListener('dispose', () => disposed++);
  mesh.material.addEventListener('dispose', () => disposed++);
  r.dispose();
  r.dispose();
  assert.equal(disposed, 2);
  assert.equal(mesh.parent, null);
  assert.equal(r.fabric.count, 0);
}
try {
  runInNewContext(readFileSync(new URL('../examples/body-mods/cape.js', import.meta.url), 'utf8'), {
    __LIFESIM_MOD_API__: { registerAnatomyExtension, registerRig3DAttachmentHook, isModApiCompatible },
  });
  const results = [];
  for (const fps of [30, 60])
    for (const loop of ['walk', 'seated', 'dance']) for (const enabled of [false, true]) results.push(run(fps, enabled, loop));
  retire();
  global.gc?.();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 16; i++) retire();
  global.gc?.();
  console.log(
    JSON.stringify(
      { node: process.version, results, retiredPairs: 16, heapDeltaBytes: global.gc ? process.memoryUsage().heapUsed - before : null },
      null,
      2,
    ),
  );
} finally {
  unregisterRig3DAttachmentHook(cape);
  unregisterAnatomyExtension(cape);
}

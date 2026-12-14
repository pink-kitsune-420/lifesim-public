// node --import tsx scripts/rig-toe-audit.mjs [--verify] [--extended]
// Use the complete welded source around the toes. A shoe can mask the
// problem in ordinary playback. Every size uses the same triangle set.
import assert from 'node:assert/strict';
import { getUniversalHumanAsset, evaluateUniversalHuman } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { resolveStyleProfile } from '../apps/web/src/lib/rig3d/style-profile.ts';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { BufferGeometry, BufferAttribute, Mesh } from 'three';
import { inspectMeshQuality, inspectCrossings } from '../apps/web/src/lib/rig3d/mesh-quality.ts';
const a = getUniversalHumanAsset(),
  tris = a.allTris;
const render = resolveArtStyle('soft-anime-cel').render,
  profile = resolveStyleProfile(render);
const idx = [],
  m = new Map();
for (let i = 0; i < tris.length; i += 3) {
  const t = tris.subarray(i, i + 3);
  if (t.some((j) => a.bodyPos[3 * j + 1] / a.meta.posQuant < 0.135)) {
    for (const v of t) {
      if (!m.has(v)) m.set(v, m.size);
      idx.push(m.get(v));
    }
  }
}
const verts = Array.from(m.keys());
const geo = new BufferGeometry(),
  pos = new BufferAttribute(new Float32Array(m.size * 3), 3),
  normal = new BufferAttribute(new Float32Array(m.size * 3), 3);
geo.setAttribute('position', pos);
geo.setAttribute('normal', normal);
geo.setIndex(idx);
const mesh = new Mesh(geo);
const verify = process.argv.includes('--verify');
const extended = process.argv.includes('--extended');
for (const arg of process.argv.slice(2)) assert(['--verify', '--extended'].includes(arg), 'Unknown option ' + arg);
let failures = 0,
  observations = 0;
assert(verts.length && idx.length);
const variants = extended
  ? [18, 36, 62, 85, 96].flatMap((age) => [82, 100, 118].flatMap((h) => [80, 120].map((size) => [age, h, size])))
  : [
      [32, 100, 100],
      [60, 100, 120],
      [86, 100, 80],
      [22, 83, 120],
      [75, 118, 80],
    ];
for (const [age, h, size] of variants)
  for (const blend of [-100, -90, -82, -72, -50, 0, 50, 60, 68, 72, 76, 80, 82, 86, 90, 95, 100]) {
    const look = {
      frameBlendPct: String(blend),
      heightPct: String(h),
      footPct: String(size),
      shoeStyle: 'sandals',
      topStyle: 'hoodie',
      bottomStyle: 'jeans',
    };
    const pal = rigPaletteFromVisualSpec(look, { age, dressState: 'clothed' });
    const ev = evaluateUniversalHuman(pal, render, profile);
    for (const [k, i] of verts.entries()) {
      pos.setXYZ(k, ...ev.bodyPos.subarray(3 * i, 3 * i + 3));
      normal.setXYZ(k, ...ev.bodyNormals.subarray(3 * i, 3 * i + 3));
    }
    const q = inspectMeshQuality(geo),
      x = inspectCrossings(mesh, Infinity);
    const sample = x.pairs.slice(0, 3).map((p) => p.map((t) => idx.slice(t * 3, t * 3 + 3).map((k) => verts[k])));
    observations++;
    if (q.folded || q.slivers || q.shortEdges || x.count) failures++;
    console.log(JSON.stringify({ age, h, size, blend, ...q, cross: x.count, sample }));
  }

geo.dispose();
mesh.material.dispose();
assert.equal(observations, extended ? 510 : 85);
if (verify) assert.equal(failures, 0, 'Foot samples with crossings, slivers, short edges or reversed faces');

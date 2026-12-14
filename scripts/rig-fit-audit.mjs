// Run in Base with node --import tsx scripts/rig-fit-audit.mjs.
// Only synthetic adult measurements. No editor state, identity data or saves.
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { evaluateUniversalHuman, resolveStyleProfile } from '../apps/web/src/lib/rig3d/index.ts';
import { buildFittedGarmentGeometry, GARMENT_BITS, garmentSourceIndices } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectCrossings, inspectMeshQuality } from '../apps/web/src/lib/rig3d/mesh-quality.ts';

const render = resolveArtStyle('soft-anime-cel').render;
const style = resolveStyleProfile(render);
const look = (spec) =>
  rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'shorts', ...spec }, { actorId: 'hip-motion', age: 32, dressState: 'clothed' });
const evaluate = (palette) => evaluateUniversalHuman(palette, render, style);
const bodies = [
  {},
  { frameBlendPct: '100', chestPct: '75', chestContourPct: '0' },
  { frameBlendPct: '-100', chestPct: '75', chestContourPct: '0' },
  { frameBlendPct: '100', chestPct: '135', chestContourPct: '100' },
  { frameBlendPct: '0', chestPct: '100', chestContourPct: '50' },
  { upperArmLenPct: '85', shoulderPct: '78', armPct: '132', chestStyle: 'bound' },
  { bodyFatPct: '60', chestStyle: 'developed', chestPct: '135', chestContourPct: '92', shoulderPct: '88' },
];
const garments = [
  ['TEE', 0.0056, 0.68],
  ['LONGSLEEVE', 0.0072, 0.88],
  ['TANK', 0.0056, 0.68],
  ['UNDERWEAR_TOP', 0.0028, 0.45],
  ['TROUSERS', 0.0064, 0],
];
const totals = {
  panels: 0,
  folded: 0,
  slivers: 0,
  crossings: 0,
  negativeClearance: 0,
  normalMismatch: 0,
  seams: 0,
  matchedVertices: 0,
  maxSeparationMm: 0,
  shapes: 0,
  skinFolds: 0,
  shirtFolds: 0,
};
const record = (row) => console.log(JSON.stringify(row));
for (const [id, spec] of bodies.entries()) {
  const body = evaluate(look(spec));
  for (const [cut, offsetM, drapeStrength] of garments) {
    const g = buildFittedGarmentGeometry(body, { bitMask: GARMENT_BITS[cut], offsetM, drapeStrength, retainSources: true });
    const source = garmentSourceIndices(g),
      p = g.getAttribute('position');
    assert(source.length === p.count && p.count > 0);
    let negativeClearance = 0,
      min = Infinity;
    const a = new Vector3(),
      delta = new Vector3(),
      normal = new Vector3();
    for (let i = 0; i < p.count; i++) {
      const k = 3 * source[i];
      delta.fromBufferAttribute(p, i).sub(a.fromArray(body.bodyPos, k));
      const gap = delta.dot(normal.fromArray(body.bodyNormals, k)) * 1000;
      assert(Number.isFinite(gap));
      if (gap < 0) negativeClearance++;
      min = Math.min(min, gap);
    }
    const { folded, slivers, normalMismatch, triangles } = inspectMeshQuality(g);
    const crossings = inspectCrossings(new Mesh(g)).count;
    record({ kind: 'fit', id, cut, triangles, folded, slivers, normalMismatch, negativeClearance, minClearanceMm: min, crossings });
    totals.panels++;
    totals.folded += folded;
    totals.slivers += slivers;
    totals.normalMismatch += normalMismatch;
    totals.negativeClearance += negativeClearance;
    totals.crossings += crossings;
    g.dispose();
  }
}

const seamCases = [
  {},
  { heightPct: '82', legLenPct: '84', hipPct: '110', thighPct: '135' },
  { heightPct: '118', legLenPct: '118', thighPct: '75', chestPct: '135', chestStyle: 'developed' },
  { frameBlendPct: '100', legLenPct: '115', hipPct: '78' },
  { thighBalancePct: '-35', hipDepthPct: '55', torsoLenPct: '112', muscleTonePct: '90' },
];
for (const [id, spec] of seamCases.entries()) {
  const ev = evaluate(look({ ...spec, bottomStyle: 'jeans' }));
  const hip = ev.joints[3 * 13 + 1] - 0.04,
    knee = ev.joints[3 * 14 + 1] + 0.02;
  const trouser = { bitMask: GARMENT_BITS.TROUSERS, offsetM: 0.0064, retainSources: true };
  const fits = [];
  const pieces = [
    { bitMask: GARMENT_BITS.TEE, offsetM: 0.0056, drapeStrength: 0.68, join: trouser },
    { ...trouser, minY: hip, freezeMinYEdge: true },
    { ...trouser, minY: knee, freezeMinYEdge: true, maxY: hip, freezeMaxYEdge: true },
    { ...trouser, maxY: knee, freezeMaxYEdge: true },
  ];
  const gs = pieces.map((opts) =>
    buildFittedGarmentGeometry(ev, opts, {
      ease: 1,
      drapeStrength: opts.drapeStrength ?? 0,
      register(fit) {
        fits.push(fit);
      },
    }),
  );
  for (const ease of [1, 0.5, 1.5]) {
    for (const [i, fit] of fits.entries()) fit(ease, pieces[i].drapeStrength ?? 0);
    const rows = gs.map(
      (g) => new Map(Array.from(garmentSourceIndices(g), (v, i) => [v, new Vector3().fromBufferAttribute(g.attributes.position, i)])),
    );
    for (let i = 0; i < 3; i++) {
      const dist = [...rows[i]].filter(([v]) => rows[i + 1].has(v)).map(([v, p]) => p.distanceTo(rows[i + 1].get(v)) * 1000);
      assert(dist.length >= 40);
      const maxMm = Math.max(...dist);
      record({ kind: 'join', id, ease, seam: ['waist', 'hip', 'knee'][i], samples: dist.length, maxMm });
      totals.seams++;
      totals.matchedVertices += dist.length;
      totals.maxSeparationMm = Math.max(totals.maxSeparationMm, maxMm);
    }
  }
  gs.forEach((g) => g.dispose());
}

// Use the same source patch in all shapes. Selecting triangles from
// deformed positions could move a failing face outside the observation.
const asset = evaluate(look({})).asset;
const keep = new Set();
for (let i = 0; i < asset.bodyPos.length; i += 3) {
  const q = asset.meta.posQuant;
  if (Math.hypot(Math.abs(asset.bodyPos[i] / q) - 0.09, asset.bodyPos[i + 1] / q - 1.211, asset.bodyPos[i + 2] / q - 0.149) < 0.065) keep.add(i / 3);
}
function patch(index, lookup) {
  const out = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (t.some((v) => keep.has(lookup ? lookup[v] : v))) out.push(...t);
  }
  assert(out.length > 600);
  return out;
}
const skin = patch(asset.allTris);
const folded = (pos, nrm, index) => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setIndex(index);
  const count = inspectMeshQuality(g).folded;
  g.dispose();
  return count;
};
const scales = [0.75, 0.92, 1, 1.17, 1.35];
const contours = [0, 12, 22, 35, 48, 55, 75, 100];
for (const frame of [-100, -82, -60, -35, 0, 30, 60, 80, 100]) {
  for (const chest of scales)
    for (const value of contours) {
      const body = evaluate(look({ frameBlendPct: String(frame), chestContourPct: String(value), chestPct: String(Math.round(100 * chest)) }));
      const g = buildFittedGarmentGeometry(body, { bitMask: GARMENT_BITS.TEE, offsetM: 0.0056, drapeStrength: 0.68, retainSources: true });
      const skinFolds = folded(body.bodyPos, body.bodyNormals, skin);
      const shirtFolds = folded(g.attributes.position.array, g.attributes.normal.array, patch(g.index.array, garmentSourceIndices(g)));
      record({ kind: 'shape', frame, chest, value, skinFolds, shirtFolds });
      totals.shapes++;
      totals.skinFolds += skinFolds;
      totals.shirtFolds += shirtFolds;
      g.dispose();
    }
}
record({ kind: 'total', ...totals });
if (process.argv.includes('--verify')) {
  assert.equal(totals.panels, 35);
  assert.equal(totals.seams, 45);
  assert.equal(totals.shapes, 360);
  for (const name of ['folded', 'slivers', 'crossings', 'negativeClearance', 'maxSeparationMm', 'skinFolds', 'shirtFolds'])
    assert.equal(totals[name], 0, name);
}

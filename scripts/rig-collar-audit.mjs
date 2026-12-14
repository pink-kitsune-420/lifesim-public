// node --import tsx scripts/rig-collar-audit.mjs [--grid | --cycles] [--verify] [profile ...]
// Fixed clothed fixtures. Include all original torso skin, even where the
// top hides it. Also check that the visible neck stays joined to the head.
import assert from 'node:assert/strict';
import { handlingProfile, resolveArtStyle, rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { buildProceduralAnimeRig } from '../apps/web/src/lib/rig3d/index.ts';
import { profiles, runFixture } from './rig-audit-fixture.mjs';
import { neckProbe } from './rig-neck-probe.mjs';
import { bandProbe } from './rig-band-probe.mjs';

const args = process.argv.slice(2);
const verify = args.includes('--verify'),
  grid = args.includes('--grid'),
  cycles = args.includes('--cycles');
assert.ok(!(grid && cycles), 'Run the garment grid separately from movement cycles');
const looks = {
  ...profiles,
  rounded: { shoulderPct: 88, bodyFatPct: 60, chestPct: 135, chestContourPct: 92 },
  tall: { heightPct: 114, shoulderPct: 114, upperArmLenPct: 115, forearmLenPct: 85, handPct: 120 },
  short: { heightPct: 87, shoulderPct: 90, upperArmLenPct: 85, forearmLenPct: 115, handPct: 80 },
  broad: { shoulderPct: 120, chestPct: 130, handPct: 110 },
  compactHand: {
    heightPct: 82,
    shoulderPct: 78,
    armPct: 132,
    upperArmLenPct: 85,
    forearmLenPct: 115,
    handPct: 80,
    chestPct: 132,
    chestContourPct: 92,
  },
  longHand: { heightPct: 118, shoulderPct: 120, upperArmLenPct: 115, forearmLenPct: 85, handPct: 120, chestPct: 130 },
};
const names = args.filter((a) => !['--verify', '--grid', '--cycles'].includes(a));
const available = cycles ? profiles : looks;
const selected = names.length ? names : cycles || grid ? Object.keys(available) : ['standard', 'long', 'full'];
const render = resolveArtStyle('soft-anime-cel').render;
const styles = grid ? ['blazer', 'tee', 'hoodie', 'dress', 'sweater', 'tank', 'parka'] : ['blazer', 'tank'];
const sides = grid ? ['left', 'right'] : ['left'];
const steps = 44;
let samples = 0,
  failed = 0;
function measure(rig, key) {
  const join = neckProbe(rig);
  const inspect = bandProbe(rig, rig.root.getObjectByName('torso_skin'), 'collar');
  const { vertices, edges, weightErrors, missing } = join;
  assert.equal(vertices, 52);
  assert.equal(edges, 52);
  return (pose, k, bind = false, cycle = 0) => {
    const { neck, uv, lining } = join.sample();
    const band = inspect(bind);
    const row = { ...key, pose, k, cycle, vertices, edges, missing, weightErrors, neck, uv, lining, ...band };
    const { quality: q, counts: c } = band;
    assert.equal(neck.pairs, 56);
    assert.equal(uv.pairs, 29);
    assert.equal(lining.pairs, 38);
    if (
      weightErrors ||
      missing ||
      neck.gapMm > 0.001 ||
      uv.gapMm > 0.001 ||
      neck.split ||
      uv.split ||
      q.folded ||
      q.slivers ||
      c.skin ||
      c.mixed ||
      c.cloth
    )
      failed++;
    console.log(JSON.stringify(row));
    samples++;
  };
}
for (const name of selected) {
  assert.ok(Object.hasOwn(available, name), 'Unknown profile ' + name);
  if (cycles) {
    runFixture(name, (rig) => measure(rig, { name }), { everyFrame: true, cycles: 2 });
    continue;
  }
  for (const hand of sides)
    for (const style of styles) {
      const spec = Object.fromEntries(Object.entries(looks[name]).map(([k, v]) => [k, String(v)]));
      const pal = rigPaletteFromVisualSpec({ ...spec, topStyle: style, bottomStyle: 'jeans' }, { age: 32, dressState: 'clothed' });
      const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
      const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
      try {
        let time = 0;
        const dt = profile.seconds / steps;
        const tick = () => {
          rig.update(dt, (time += dt));
          rig.root.updateMatrixWorld(true);
        };
        const record = measure(rig, { name, hand, style });
        for (let i = 0; i < 4; i++) tick();
        rig.dressing.handle('worn', 0.8, () => {});
        record('start', 0);
        for (let k = 1; k <= 2 * steps + 6; k++) {
          if (k === steps + 7) {
            assert.ok(rig.dressing.held);
            rig.dressing.decide('return');
          }
          tick();
          record(k <= steps ? 'lift' : k <= steps + 6 ? 'pause' : 'return', k);
        }
      } finally {
        rig.dispose();
      }
    }
}
assert.equal(samples, selected.length * (cycles ? 499 : sides.length * styles.length * (2 * steps + 7)));
console.error(JSON.stringify({ samples, failed }));
if (verify) assert.equal(failed, 0, 'Collar samples with join, orientation, shape or crossing failures');

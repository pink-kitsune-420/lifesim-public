// node --import tsx scripts/rig-foot-audit.mjs [--cycles] [--grid] [--verify] [profile ...]
// The grid is independent of the standard ten. It varies both shoe size
// and exposed coverage. Keep masked skin in the test for closed shoes.
import assert from 'node:assert/strict';
import { bandProbe } from './rig-band-probe.mjs';
import { profiles, runFixture } from './rig-audit-fixture.mjs';

const cuts = ['sneakers', 'boots', 'loafers', 'sandals', 'barefoot'];
const fits = [
  { heightPct: 82, legLenPct: 84, footPct: 80, calfPct: 120, garmentEasePct: 100 },
  { heightPct: 82, legLenPct: 84, footPct: 120, calfPct: 78, garmentEasePct: -100 },
  { heightPct: 118, legLenPct: 116, footPct: 80, calfPct: 120, garmentEasePct: 100, frameBlendPct: 100 },
  { heightPct: 118, legLenPct: 116, footPct: 120, calfPct: 78, garmentEasePct: 100, frameBlendPct: -100 },
  { footPct: 120, calfPct: 120, frameBlendPct: 0, buildPct: 112, garmentEasePct: 100 },
  { footPct: 80, calfPct: 120, frameBlendPct: 82, buildPct: 86 },
  { footPct: 80, calfPct: 80, frameBlendPct: -82, bottomStyle: 'shorts' },
  { footPct: 120, heightPct: 110, lowerLegLenPct: 88, frameBlendPct: 96, bottomStyle: 'shorts' },
  { footPct: 100, bodyFatPct: 56, calfPct: 114, frameBlendPct: 92, thighBalancePct: 70 },
  { footPct: 116, bodyFatPct: 10, calfPct: 90, thighBalancePct: -80, lowerLegLenPct: 112 },
];
const grid = Object.create(null);
for (const [i, look] of fits.entries()) for (const shoeStyle of cuts) grid[shoeStyle + i] = { ...look, shoeStyle };

const collection = process.argv.includes('--grid') ? grid : profiles;
for (const arg of process.argv.slice(2)) if (arg.startsWith('--')) assert(['--grid', '--cycles', '--verify'].includes(arg), 'Unknown option ' + arg);
const names = process.argv.slice(2).filter((t) => !t.startsWith('--'));
const cycles = process.argv.includes('--cycles'),
  verify = process.argv.includes('--verify');
const failures = [];
for (const name of names.length ? names : Object.keys(collection)) {
  let count = 0;
  runFixture(
    name,
    (rig, body) => {
      const withShoes = collection[name].shoeStyle !== 'barefoot';
      assert.equal(!!rig.root.getObjectByName('shoes'), withShoes, name + ' shoe selection');
      const sample = bandProbe(rig, body, 'feet');
      return (pose, frame, bind, cycle = 0) => {
        const row = { name, pose, frame, cycle, ...sample(bind) };
        count++;
        assert(row.skin > 0 && (!withShoes || row.cloth > 0), name + ' missing triangles');
        console.log(JSON.stringify(row));
        const { skin, cloth, mixed } = row.counts;
        if (verify && (skin || cloth || mixed)) failures.push(row);
      };
    },
    { collection, everyFrame: cycles, cycles: cycles ? 2 : 1 },
  );
  assert.equal(count, cycles ? 499 : 12, name + ' observation count');
}
if (failures.length) {
  console.error(failures.slice(0, 3));
  throw Error(failures.length + ' foot samples with crossings');
}

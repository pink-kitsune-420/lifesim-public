// node --import tsx scripts/rig-fold-audit.mjs [--verify] [--cycles] [profile ...]
// Full skin at the central thigh crease plus every face of the selected
// panels. All inputs are fixed, clothed procedural fixtures.
import assert from 'node:assert/strict';
import { foldProbe, panelNames } from './rig-fold-probe.mjs';
import { profiles, runFixture } from './rig-audit-fixture.mjs';
const args = process.argv.slice(2);
const cycles = args.includes('--cycles'),
  verify = args.includes('--verify');
const names = args.filter((n) => n !== '--cycles' && n !== '--verify');
const failures = [];
for (const name of names.length ? names : Object.keys(profiles)) {
  let count = 0;
  runFixture(
    name,
    (rig, torso) => {
      const sample = foldProbe(rig, torso);
      const names = ['groin', ...panelNames.filter((k) => rig.root.getObjectByName(k)?.visible)];
      return (pose, step, bind = false, cycle = 0) => {
        const data = sample(bind);
        assert.deepEqual(Object.keys(data), names);
        for (const [region, q] of Object.entries(data)) {
          if (q.folded || q.slivers || q.degenerate) failures.push({ name, pose, step, cycle, region, faces: q.flagged });
        }
        console.log(JSON.stringify({ name, pose, step, cycle, data }));
        count++;
      };
    },
    { everyFrame: cycles, cycles: cycles ? 2 : 1 },
  );
  assert.equal(count, cycles ? 499 : 12);
}
if (verify && failures.length) {
  console.error(failures.slice(0, 4));
  throw Error(failures.length + ' samples by panel or region with folds, narrow faces or degenerate geometry');
}

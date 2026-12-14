// node --import tsx scripts/rig-hair-audit.mjs [--grid | --turns | --cycles | --layers] [--verify] [profile ...]
// Clothed synthetic adults. No data is read from a save or an editor.
import assert from 'node:assert/strict';
import { rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { coatProfiles, createAuditRig, runFixture } from './rig-audit-fixture.mjs';
import { hairProbe } from './rig-hair-probe.mjs';

const profiles = {
  standard: {},
  small: { heightPct: 82, headPct: 86 },
  large: { heightPct: 118, headPct: 114 },
  broad: { headPct: 114, bodyFatPct: 75 },
  long: { heightPct: 118, headPct: 86, shoulderPct: 120 },
};
const layeredProfiles = {
  ...coatProfiles,
  shortest: { ...coatProfiles.ample, headPct: 114, torsoLenPct: 87 },
  longest: { ...coatProfiles.tall, headPct: 86, torsoLenPct: 112 },
  large: profiles.large,
  round: profiles.broad,
};
const fronts = ['wispy', 'blunt', 'curtain', 'parted', 'side-swept', 'pushed-back', 'none'];
const backs = ['buzz', 'cropped', 'chin-bob', 'shoulder', 'mid-back', 'waist-long', 'top-bun', 'low-ponytail', 'twin-braids', 'half-up'];
const textures = ['straight', 'wavy', 'curly', 'coily'];
const angles = [
  [0, 0, 0],
  [0, 0.42, 0],
  [0, -0.42, 0],
  [0.32, 0, 0],
  [-0.28, 0, 0],
  [0, 0, 0.2],
  [0, 0, -0.2],
  [0.32, 0.42, 0.2],
  [-0.28, -0.42, -0.2],
  [0, 0, 0],
];
const args = process.argv.slice(2);
const mode = args.filter((a) => a.startsWith('--') && a !== '--verify');
assert.ok(mode.length <= 1 && (!mode.length || ['--grid', '--turns', '--cycles', '--layers'].includes(mode[0])), 'Choose one supported hair audit');
const grid = mode[0] === '--grid',
  turns = mode[0] === '--turns',
  cycles = mode[0] === '--cycles';
const layers = mode[0] === '--layers';
const collectionProfiles = layers ? layeredProfiles : profiles;
const all = Object.keys(collectionProfiles);
const selected = args.filter((a) => !a.startsWith('--'));
const keys = ['head', 'body', 'fabric', 'self', 'cords', 'detached', 'loose', 'looseTies', 'folded', 'slivers', 'shortEdges', 'open', 'flat'];
let failed = 0;
for (const name of selected.length ? selected : all) {
  const actor = all.indexOf(name);
  assert.notEqual(actor, -1, 'Unknown profile ' + name);
  for (const [index, hairBack] of backs.entries()) {
    if (layers && !['waist-long', 'twin-braids', 'shoulder', 'low-ponytail'].includes(hairBack)) continue;
    const waves = layers ? ['straight', 'coily'] : grid || turns ? textures : [textures[(actor + index) % textures.length]];
    const bangs = grid ? fronts : layers || turns ? ['wispy'] : [fronts[(actor + index) % fronts.length]];
    for (const topStyle of layers ? ['blazer', 'jacket', 'parka'] : ['blazer'])
      for (const hairTexture of waves)
        for (const hairBangs of bangs) {
          const look = { ...collectionProfiles[name], hairBangs, hairBack, hairTexture, topStyle, bottomStyle: 'jeans', hairColor: 'espresso' };
          const palette = rigPaletteFromVisualSpec(Object.fromEntries(Object.entries(look).map(([key, value]) => [key, String(value)])), {
            age: 32,
            dressState: 'clothed',
          });
          assert.equal(palette.hairBangs, hairBangs);
          assert.equal(palette.hairBack, hairBack);
          assert.equal(palette.hairTexture, hairTexture);
          const collection = { [name]: look };
          function sample(rig, pose, step, cycle) {
            const { metrics, parts, between } = hairProbe(rig);
            const row = { name, topStyle, hairBangs, hairBack, hairTexture, pose, step, cycle, metrics, between };
            // Record every crossing group and include the per-mesh counts for
            // every static combination or any failing frame.
            const invalid = keys.some((k) => metrics[k] !== 0);
            if (invalid) failed++;
            if (grid || invalid) row.parts = parts;
            console.log(JSON.stringify(row));
          }
          if (cycles || !mode.length) {
            runFixture(name, (rig) => (pose, step, _bind, cycle) => sample(rig, pose, step, cycle ?? 0), {
              cycles: cycles ? 2 : 1,
              everyFrame: cycles,
              collection,
            });
          } else {
            const rig = createAuditRig(name, collection);
            try {
              if (grid) sample(rig, 'bind', 0, 0);
              else {
                const head = rig.root.getObjectByName('head');
                for (const [step, angle] of angles.entries()) {
                  if (layers && ![0, 7, 8].includes(step)) continue;
                  head.rotation.set(...angle);
                  sample(rig, 'turn', step, 0);
                }
              }
            } finally {
              rig.dispose();
            }
          }
        }
  }
}
if (args.includes('--verify')) assert.equal(failed, 0, 'Hair checks failed in ' + failed + ' frames');

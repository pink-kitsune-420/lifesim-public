// The same fitted adults, step size and shot order for regional and bend audits.
import assert from 'node:assert/strict';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '../packages/bundled/src/index.ts';
import { buildProceduralAnimeRig, setAnatomyDetailSetting } from '../apps/web/src/lib/rig3d/index.ts';

export const profiles = {
  standard: {},
  compact: { heightPct: 82, legLenPct: 84, thighPct: 115, footPct: 80, shoeStyle: 'boots', topStyle: 'hoodie' },
  long: { heightPct: 118, legLenPct: 116, hipPct: 90, footPct: 120, shoeStyle: 'loafers', skin: 'porcelain' },
  mixed: { thighPct: 134, hipPct: 78, bottomStyle: 'shorts', shoeStyle: 'sandals', skin: 'chestnut' },
  wide: { hipPct: 132, shoulderPct: 120, legLenPct: 92, calfPct: 120, topStyle: 'tank' },
  arms: { shoulderPct: 78, armPct: 132, upperArmLenPct: 85, forearmLenPct: 115, handPct: 120 },
  narrow: { thighPct: 76, hipPct: 80, waistPct: 80, handPct: 80, chestStyle: 'flat', shoeStyle: 'barefoot' },
  full: { shoulderPct: 88, chestPct: 135, chestContourPct: 92, chestStyle: 'developed', bodyFatPct: 60, topStyle: 'hoodie', shoeStyle: 'boots' },
  fit: { muscleTonePct: 92, bodyFatPct: 12, armPct: 120, chestStyle: 'bound', topStyle: 'tank', shoeStyle: 'loafers' },
  varied: { shoulderSlopePct: -40, armBalancePct: 45, thighBalancePct: -35, hipDepthPct: 55, chestPct: 90, torsoLenPct: 112, shoeStyle: 'sandals' },
};
// Additional adult builds for the layered sleeve and handle checks.
export const coatProfiles = {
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
  ample: { ...profiles.full, heightPct: 82, chestPct: 135, chestContourPct: 100, shoulderPct: 78, bodyFatPct: 75 },
  bust: { chestStyle: 'developed', chestPct: 122, bodyFatPct: 22, chestContourPct: 75 },
  slim: { chestStyle: 'subtle', chestPct: 130, chestContourPct: 92, bodyFatPct: 10 },
  tiny: { chestStyle: 'developed', heightPct: 82 },
  high: { ...profiles.full, heightPct: 118 },
};

const render = resolveArtStyle('soft-anime-cel').render;
setAnatomyDetailSetting('high');

export function createAuditRig(name, collection = profiles) {
  assert(Object.hasOwn(collection, name), 'Unknown profile ' + name);
  const look = { topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers', skin: 'caramel', outfitColor: 'cobalt', ...collection[name] };
  const spec = Object.fromEntries(Object.entries(look).map(([key, value]) => [key, String(value)]));
  const palette = rigPaletteFromVisualSpec(spec, { actorId: 'hip-motion', age: 32, dressState: 'clothed' });
  return buildProceduralAnimeRig(palette, render);
}

export function runFixture(name, makeProbe, { cycles = 1, everyFrame = false, collection = profiles } = {}) {
  const rig = createAuditRig(name, collection);
  try {
    rig.setDetailViewDistance(0.35);
    const torso = rig.root.getObjectByName('torso_skin');
    const record = makeProbe(rig, torso, name);
    record('bind', 0, true);
    let t = 0;
    for (let i = 0; i < 4; i++) rig.update(1 / 60, (t += 1 / 60));
    for (let cycle = 1; cycle <= cycles; cycle++) {
      for (const [pose, steps] of [
        ['squat-stand', [34]],
        ['sit-couch-relax', [34]],
        ['squat-deep', [5, 12, 34]],
        ['squat-stand', [10, 34]],
        ['reaching', [34]],
        ['walk', [15, 45]],
        ['squat-stand', [34]],
      ]) {
        if (pose === 'walk' || pose === 'reaching') rig.setAnimationState({ bodyLoop: pose });
        else {
          rig.applyPose(BUILTIN_POSES[pose]);
          rig.setAnimationState({ bodyLoop: 'pose-static' });
        }
        for (let f = 1; f <= steps.at(-1); f++) {
          rig.update(1 / 60, (t += 1 / 60));
          if (!everyFrame && !steps.includes(f)) continue;
          rig.root.updateMatrixWorld(true);
          record(pose, f, false, cycle);
        }
      }
    }
  } finally {
    rig.dispose();
  }
}

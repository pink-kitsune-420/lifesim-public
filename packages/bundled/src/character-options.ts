// Optional, independent character settings. Absent fields retain the original rig.
const option = (id: string, label: string) => ({ id, label });
const segment = [
  option('none', 'Unchanged'),
  option('wrap', 'Elastic wrap'),
  option('cast', 'Support cast'),
  option('residual', 'Residual limb with liner'),
];
const optic = [
  option('inherit', 'Use character pattern'),
  option('natural', 'Natural'),
  option('camera', 'Camera aperture'),
  option('glowing-cyber-ring', 'Bionic ring'),
  option('slitted-reptile', 'Vertical pupil'),
  option('horizontal', 'Horizontal pupil'),
  option('double-pupil', 'Double pupil'),
  option('starry-galaxy', 'Star field'),
  option('faceted-insect', 'Faceted'),
  option('dark-sclera', 'Dark sclera'),
];
const shape = [
  option('auto', 'Follow face'),
  option('round', 'Round'),
  option('oval', 'Tall oval'),
  option('wide', 'Wide oval'),
  option('diamond', 'Diamond'),
];
export const characterOptions = {
  eyeLayout: [option('paired', 'Two eyes'), option('central', 'Single eye · visor'), option('third', 'Third eye'), option('four', 'Four eyes')],
  leftOptic: optic,
  rightOptic: optic,
  leftIrisShape: shape,
  rightIrisShape: shape,
  mobilityAid: [
    option('none', 'None'),
    option('wheelchair', 'Manual wheelchair'),
    option('crutches', 'Forearm crutches'),
    option('white-cane', 'White cane'),
    option('walking-stick', 'Walking stick'),
  ],
  aidSide: [option('right', 'Right'), option('left', 'Left')],
  leftForearm: segment,
  rightForearm: segment,
  leftLowerLeg: segment,
  rightLowerLeg: segment,
};
export const irisTints = ['leftIrisTint', 'rightIrisTint'] as const;
export type CharacterOptions = Partial<Record<keyof typeof characterOptions | (typeof irisTints)[number], string>>;
export function readCharacterOptions(look?: Record<string, unknown>): CharacterOptions {
  const result: CharacterOptions = {};
  if (!look) return result;
  for (const k of Object.keys(characterOptions) as (keyof typeof characterOptions)[]) {
    const v = look[k];
    if (typeof v === 'string' && characterOptions[k].some((x) => x.id === v)) result[k] = v;
  }
  for (const k of irisTints) {
    const v = look[k];
    if (typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)) result[k] = v;
  }
  return result;
}

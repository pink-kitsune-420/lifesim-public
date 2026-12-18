import * as THREE from 'three';
import { FANTASY_SPECIES, type RigPalette } from '@lifesim/bundled';

export type LowerBodyPlanId = 'biped' | 'digitigrade' | 'quadruped' | 'serpentine' | 'arachnid' | 'aquatic-fin' | 'cecaelia-tentacles' | 'gelatinous';

export type ArmPairCount = 0 | 1 | 2 | 3;
export type WingPairCount = 0 | 1 | 2;
export type WingMountId = 'none' | 'wing-arm' | 'dorsal-wing';

export type TailChainId = 'none' | 'mammalian' | 'reptilian-thick' | 'draconic' | 'feathered-fan' | 'serpentine-trunk' | 'barbed';

export type SurfaceMediumId = 'silicone' | 'satin-polymer' | 'ceramic' | 'carbon' | 'titanium' | 'steel' | 'bronze' | 'gold' | 'skin' | 'fur' | 'scales' | 'chitin' | 'feathers' | 'synth-metal' | 'translucent-gel';

export type HeadMorphId =
  | (typeof FANTASY_SPECIES)[keyof typeof FANTASY_SPECIES]['head']
  | 'human'
  | 'kemonomimi'
  | 'muzzle-canine'
  | 'muzzle-feline'
  | 'muzzle-equine'
  | 'snout-reptilian'
  | 'snout-draconic'
  | 'beak-avian'
  | 'insectoid-mandible'
  | 'slime-smooth';

export type GenderPresentationId = 'feminine' | 'masculine' | 'androgynous' | 'custom';

export interface BodyPlanDescriptor {
  speciesId: string;
  lowerBody: LowerBodyPlanId;
  armPairs: ArmPairCount;
  wingPairs: WingPairCount;
  wingMount: WingMountId;
  tailChain: TailChainId;
  surfaceMedium: SurfaceMediumId;
  headMorph: HeadMorphId;
  genderPresentation: GenderPresentationId;
}

export interface AdaptivePortAnchorFrame {
  portKey: 'pelvicAnterior' | 'pelvicInferior' | 'pelvicPosterior' | 'perinealBridge';
  offsetM: [number, number, number];
  axisLocal: [number, number, number];
  upLocal: [number, number, number];
}

export interface TopologyMetrics {
  hideBipedalLegs: boolean;
  isQuadruped: boolean;
  isSerpentine: boolean;
  isArachnid: boolean;
  isAquatic: boolean;
  isGelatinous: boolean;
  groundOffsetM: number;
  centerOfMassOffsetM: [number, number, number];
  cameraRadiusScale: number;
  cameraTargetOffsetM: [number, number, number];
  clothingBottomSupported: boolean;
  clothingFootwearSupported: boolean;
  portAnchors: Record<'pelvicAnterior' | 'pelvicInferior' | 'pelvicPosterior' | 'perinealBridge', AdaptivePortAnchorFrame>;
  multiPartnerOffsetM: [number, number, number];
}

export interface ExtensionBoneSpec {
  name: string;
  parentName: string;
  localOffset: [number, number, number];
  /** Socket offsets stay fixed by default. Distal links can inherit stature or all body axes. */
  scaleWith?: 'height' | 'body';
  chainRole: 'spine' | 'tail' | 'wing' | 'extraArm' | 'taurLeg' | 'serpentineCoil' | 'arachnidLeg' | 'arachnidAbdomen' | 'aquaticFin' | 'tentacle';
}

const SPECIES_DEFAULT_PLANS: Record<string, Partial<BodyPlanDescriptor>> = {
  ...Object.fromEntries(Object.entries(FANTASY_SPECIES).map(([id, model]) => [id, {
    lowerBody: model.legs,
    armPairs: 1,
    wingPairs: model.wings,
    wingMount: model.wings ? 'dorsal-wing' : 'none',
    surfaceMedium: model.surface,
    headMorph: model.head,
    tailChain: resolveTailFromPalette(id, model.tail),
  } satisfies Partial<BodyPlanDescriptor>])),
  human: {
    lowerBody: 'biped',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'skin',
    headMorph: 'human',
  },
  kemonomimi: {
    lowerBody: 'biped',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'skin',
    headMorph: 'kemonomimi',
  },
  'anthro-canine': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'fur',
    headMorph: 'muzzle-canine',
  },
  'anthro-feline': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'fur',
    headMorph: 'muzzle-feline',
  },
  'anthro-equine': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'fur',
    headMorph: 'muzzle-equine',
  },
  'anthro-draconic': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 1,
    wingMount: 'dorsal-wing',
    tailChain: 'draconic',
    surfaceMedium: 'scales',
    headMorph: 'snout-draconic',
  },
  'anthro-lagomorph': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'fur',
    headMorph: 'kemonomimi',
  },
  'anthro-avian': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 1,
    wingMount: 'dorsal-wing',
    tailChain: 'feathered-fan',
    surfaceMedium: 'feathers',
    headMorph: 'beak-avian',
  },
  'synthetic-android': {
    lowerBody: 'biped',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'synth-metal',
    headMorph: 'human',
  },
  'harpy-avian': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 1,
    wingMount: 'wing-arm',
    tailChain: 'feathered-fan',
    surfaceMedium: 'feathers',
    headMorph: 'beak-avian',
  },
  'slime-gelatinous': {
    lowerBody: 'gelatinous',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'translucent-gel',
    headMorph: 'slime-smooth',
  },
  centaur: {
    lowerBody: 'quadruped',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'mammalian',
    surfaceMedium: 'fur',
    headMorph: 'human',
  },
  'lamia-naga': {
    lowerBody: 'serpentine',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'serpentine-trunk',
    surfaceMedium: 'scales',
    headMorph: 'human',
  },
  'arachne-insectoid': {
    lowerBody: 'arachnid',
    armPairs: 2,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'chitin',
    headMorph: 'insectoid-mandible',
  },
  'lizardfolk-reptilian': {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'reptilian-thick',
    surfaceMedium: 'scales',
    headMorph: 'snout-reptilian',
  },
  dragonkin: {
    lowerBody: 'digitigrade',
    armPairs: 1,
    wingPairs: 1,
    wingMount: 'dorsal-wing',
    tailChain: 'draconic',
    surfaceMedium: 'scales',
    headMorph: 'snout-draconic',
  },
  merfolk: {
    lowerBody: 'aquatic-fin',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'scales',
    headMorph: 'human',
  },
  cecaelia: {
    lowerBody: 'cecaelia-tentacles',
    armPairs: 1,
    wingPairs: 0,
    wingMount: 'none',
    tailChain: 'none',
    surfaceMedium: 'skin',
    headMorph: 'human',
  },
};

function resolveGenderPresentation(pal: Partial<RigPalette>): GenderPresentationId {
  const explicit = pal.genderPresentation as GenderPresentationId | undefined;
  if (explicit === 'feminine' || explicit === 'masculine' || explicit === 'androgynous' || explicit === 'custom') {
    return explicit;
  }
  const blend = typeof pal.frameBlendPct === 'number' ? pal.frameBlendPct : 50;
  if (blend <= 35) return 'feminine';
  if (blend >= 65) return 'masculine';
  return 'androgynous';
}

function resolveTailFromPalette(speciesId: string, tailStyle?: string, lowerBody?: LowerBodyPlanId): TailChainId {
  if (lowerBody === 'serpentine') return 'serpentine-trunk';
  if (tailStyle === 'none' || (lowerBody === 'aquatic-fin' && (!tailStyle || tailStyle === 'auto'))) return 'none';
  if (tailStyle === 'draconic-ridged') return 'draconic';
  if (tailStyle === 'avian-fan') return 'feathered-fan';
  if (tailStyle === 'reptilian-thick' || tailStyle === 'shark-fin') return 'reptilian-thick';
  if (tailStyle === 'barbed' || tailStyle === 'spade') return 'barbed';
  if (tailStyle && tailStyle !== 'auto') return 'mammalian';
  return SPECIES_DEFAULT_PLANS[speciesId]?.tailChain ?? 'none';
}

// Studio, skin generation, footwear and pose evaluation must use the same
// effective stance. A stance override never replaces a specialty body plan.
export function resolveLowerBodyPlan(pal: Pick<Partial<RigPalette>, 'speciesModel' | 'legStance' | 'lowerBody'>): LowerBodyPlanId {
  const base = SPECIES_DEFAULT_PLANS[pal.speciesModel || 'human'];
  const variant = pal.lowerBody?.trim();
  const plan = variant && variant !== 'auto' ? variant as LowerBodyPlanId : base?.lowerBody ?? 'biped';
  if (plan === 'biped' || plan === 'digitigrade') {
    if (pal.legStance === 'plantigrade') return 'biped';
    if (pal.legStance === 'digitigrade') return 'digitigrade';
  }
  return plan;
}

export function resolveBodyPlanDescriptor(pal: Partial<RigPalette> = {}): BodyPlanDescriptor {
  const speciesId = typeof pal.speciesModel === 'string' && pal.speciesModel.trim() ? pal.speciesModel : 'human';
  const base = SPECIES_DEFAULT_PLANS[speciesId] ?? SPECIES_DEFAULT_PLANS.human!;

  const autoStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() && v !== 'auto' ? v.trim() : undefined);

  const lowerBody = resolveLowerBodyPlan(pal);

  const armRaw = pal.armPairs === 'auto' || pal.armPairs === undefined ? base.armPairs : pal.armPairs;
  const rawArmPairs = Number(armRaw ?? 1);
  const armPairs: ArmPairCount = !Number.isFinite(rawArmPairs) || rawArmPairs === 1 ? 1 : rawArmPairs <= 0 ? 0 : rawArmPairs === 2 ? 2 : 3;

  const wingRaw = pal.wingPairs === 'auto' || pal.wingPairs === undefined ? base.wingPairs : pal.wingPairs;
  const rawWingPairs = Number(wingRaw ?? 0);
  const wingPairs: WingPairCount = !Number.isFinite(rawWingPairs) || rawWingPairs <= 0 ? 0 : rawWingPairs >= 2 ? 2 : 1;

  let wingMount: WingMountId = (autoStr(pal.wingMount) as WingMountId | undefined) ?? base.wingMount ?? 'none';
  if (wingPairs === 0) wingMount = 'none';
  else if (wingMount === 'none') wingMount = 'dorsal-wing';

  const tailChain = resolveTailFromPalette(speciesId, pal.tailStyle, lowerBody);
  const surfaceMedium: SurfaceMediumId = (autoStr(pal.surfaceMedium) as SurfaceMediumId | undefined) ?? base.surfaceMedium ?? 'skin';
  const headMorph: HeadMorphId = (autoStr(pal.headMorph) as HeadMorphId | undefined) ?? base.headMorph ?? 'human';
  const genderPresentation = resolveGenderPresentation(pal);

  return {
    speciesId,
    lowerBody,
    armPairs,
    wingPairs,
    wingMount,
    tailChain,
    surfaceMedium,
    headMorph,
    genderPresentation,
  };
}

export function computeTopologyMetrics(plan: BodyPlanDescriptor, scale = 1): TopologyMetrics {
  const isQuadruped = plan.lowerBody === 'quadruped';
  const isSerpentine = plan.lowerBody === 'serpentine';
  const isArachnid = plan.lowerBody === 'arachnid';
  const isAquatic = plan.lowerBody === 'aquatic-fin' || plan.lowerBody === 'cecaelia-tentacles';
  const isGelatinous = plan.lowerBody === 'gelatinous' || plan.surfaceMedium === 'translucent-gel';
  const hideBipedalLegs = isQuadruped || isSerpentine || isArachnid || isAquatic;

  const groundOffsetM = isQuadruped ? 0.14 * scale : isArachnid ? 0.08 * scale : isSerpentine ? -0.22 * scale : isAquatic ? -0.06 * scale : 0;

  const centerOfMassOffsetM: [number, number, number] = isQuadruped
    ? [0, 0.04 * scale, -0.26 * scale]
    : isArachnid
      ? [0, 0.02 * scale, -0.22 * scale]
      : isSerpentine
        ? [0, -0.14 * scale, -0.08 * scale]
        : [0, 0, 0];

  const cameraRadiusScale = isQuadruped || isArachnid ? 1.42 : isSerpentine || isAquatic || plan.wingPairs > 0 ? 1.28 : 1.0;

  const cameraTargetOffsetM: [number, number, number] = isQuadruped
    ? [0, 0.08 * scale, -0.24 * scale]
    : isArachnid
      ? [0, 0.02 * scale, -0.18 * scale]
      : isSerpentine
        ? [0, -0.08 * scale, -0.16 * scale]
        : [0, 0, 0];

  const portAnchors: TopologyMetrics['portAnchors'] = isQuadruped
    ? {
        pelvicAnterior: { portKey: 'pelvicAnterior', offsetM: [0, -0.04 * scale, -0.52 * scale], axisLocal: [0, -0.2, -0.98], upLocal: [0, 1, 0] },
        pelvicInferior: {
          portKey: 'pelvicInferior',
          offsetM: [0, -0.1 * scale, -0.54 * scale],
          axisLocal: [0, -0.55, -0.84],
          upLocal: [0, 0.84, -0.55],
        },
        pelvicPosterior: { portKey: 'pelvicPosterior', offsetM: [0, 0.02 * scale, -0.6 * scale], axisLocal: [0, -0.15, -0.99], upLocal: [0, 1, 0] },
        perinealBridge: {
          portKey: 'perinealBridge',
          offsetM: [0, -0.04 * scale, -0.57 * scale],
          axisLocal: [0, -0.35, -0.94],
          upLocal: [0, 0.94, -0.35],
        },
      }
    : isSerpentine
      ? {
          pelvicAnterior: {
            portKey: 'pelvicAnterior',
            offsetM: [0, -0.1 * scale, 0.08 * scale],
            axisLocal: [0, -0.28, 0.96],
            upLocal: [0, 0.96, 0.28],
          },
          pelvicInferior: {
            portKey: 'pelvicInferior',
            offsetM: [0, -0.18 * scale, 0.06 * scale],
            axisLocal: [0, -0.45, 0.89],
            upLocal: [0, 0.89, 0.45],
          },
          pelvicPosterior: {
            portKey: 'pelvicPosterior',
            offsetM: [0, -0.16 * scale, -0.06 * scale],
            axisLocal: [0, -0.45, -0.89],
            upLocal: [0, 0.89, -0.45],
          },
          perinealBridge: { portKey: 'perinealBridge', offsetM: [0, -0.17 * scale, 0.0], axisLocal: [0, -0.85, 0.52], upLocal: [0, 0.52, 0.85] },
        }
      : isArachnid
        ? {
            pelvicAnterior: {
              portKey: 'pelvicAnterior',
              offsetM: [0, -0.06 * scale, -0.22 * scale],
              axisLocal: [0, -0.86, 0.5],
              upLocal: [0, 0.5, 0.86],
            },
            pelvicInferior: {
              portKey: 'pelvicInferior',
              offsetM: [0, -0.11 * scale, -0.3 * scale],
              axisLocal: [0, -0.96, 0.28],
              upLocal: [0, 0.28, 0.96],
            },
            pelvicPosterior: {
              portKey: 'pelvicPosterior',
              offsetM: [0, -0.06 * scale, -0.44 * scale],
              axisLocal: [0, -0.5, -0.86],
              upLocal: [0, 0.86, -0.5],
            },
            perinealBridge: {
              portKey: 'perinealBridge',
              offsetM: [0, -0.09 * scale, -0.36 * scale],
              axisLocal: [0, -0.92, -0.39],
              upLocal: [0, 0.39, -0.92],
            },
          }
        : isAquatic
          ? {
              pelvicAnterior: {
                portKey: 'pelvicAnterior',
                offsetM: [0, -0.08 * scale, 0.07 * scale],
                axisLocal: [0, -0.35, 0.94],
                upLocal: [0, 0.94, 0.35],
              },
              pelvicInferior: {
                portKey: 'pelvicInferior',
                offsetM: [0, -0.15 * scale, 0.05 * scale],
                axisLocal: [0, -0.52, 0.85],
                upLocal: [0, 0.85, 0.52],
              },
              pelvicPosterior: {
                portKey: 'pelvicPosterior',
                offsetM: [0, -0.13 * scale, -0.06 * scale],
                axisLocal: [0, -0.45, -0.89],
                upLocal: [0, 0.89, -0.45],
              },
              perinealBridge: {
                portKey: 'perinealBridge',
                offsetM: [0, -0.14 * scale, 0.0],
                axisLocal: [0, -0.88, 0.47],
                upLocal: [0, 0.47, 0.88],
              },
            }
          : {
            pelvicAnterior: { portKey: 'pelvicAnterior', offsetM: [0, 0, 0], axisLocal: [0, -0.15, 0.98], upLocal: [0, 0.98, 0.15] },
            pelvicInferior: { portKey: 'pelvicInferior', offsetM: [0, 0, 0], axisLocal: [0, -0.97, 0.24], upLocal: [0, 0.24, 0.97] },
            pelvicPosterior: { portKey: 'pelvicPosterior', offsetM: [0, 0, 0], axisLocal: [0, -0.78, -0.62], upLocal: [0, 0.62, -0.78] },
            perinealBridge: { portKey: 'perinealBridge', offsetM: [0, 0, 0], axisLocal: [0, -0.96, -0.28], upLocal: [0, 0.28, -0.96] },
          };

  const multiPartnerOffsetM: [number, number, number] = isQuadruped
    ? [0, 0.08 * scale, -0.48 * scale]
    : isArachnid
      ? [0, 0.04 * scale, -0.34 * scale]
      : [0, 0, 0];

  return {
    hideBipedalLegs,
    isQuadruped,
    isSerpentine,
    isArachnid,
    isAquatic,
    isGelatinous,
    groundOffsetM,
    centerOfMassOffsetM,
    cameraRadiusScale,
    cameraTargetOffsetM,
    clothingBottomSupported: !hideBipedalLegs,
    clothingFootwearSupported: !hideBipedalLegs && plan.lowerBody === 'biped',
    portAnchors,
    multiPartnerOffsetM,
  };
}

export function computeExtensionBoneSpecs(plan: BodyPlanDescriptor): ExtensionBoneSpec[] {
  const specs: ExtensionBoneSpec[] = [
    { name: 'lumbarFlex', parentName: 'spine', localOffset: [0, 0.04, 0], chainRole: 'spine' },
    { name: 'ribCageL', parentName: 'chest', localOffset: [0.06, 0.03, 0.04], chainRole: 'spine' },
    { name: 'ribCageR', parentName: 'chest', localOffset: [-0.06, 0.03, 0.04], chainRole: 'spine' },
  ];

  // Bones are attached in order. Build the hindquarters before the tail root.
  if (plan.lowerBody === 'quadruped') {
    specs.push(
      { name: 'taurSpine0', parentName: 'hips', localOffset: [0, -0.04, -0.26], chainRole: 'taurLeg' },
      { name: 'taurSpine1', parentName: 'taurSpine0', localOffset: [0, 0.02, -0.34], chainRole: 'taurLeg' },
    );
  }

  // Articulated tail chain (replaces non-bone rigid tail groups)
  if (plan.tailChain !== 'none' && plan.lowerBody !== 'serpentine') {
    const segs = plan.tailChain === 'draconic' || plan.tailChain === 'reptilian-thick' ? 5 : 4;
    const stepZ = plan.tailChain === 'feathered-fan' ? -0.055 : -0.105;
    for (let i = 0; i < segs; i++) {
      specs.push({
        name: `tail${i}`,
        parentName: i === 0 ? (plan.lowerBody === 'quadruped' ? 'taurSpine1' : 'hips') : `tail${i - 1}`,
        localOffset: i === 0 ? (plan.lowerBody === 'quadruped' ? [0, 0, -0.09] : [0, 0.03, -0.09]) : [0, -0.015, stepZ],
        chainRole: 'tail',
      });
    }
  }

  // Wing bone chains (1 or 2 pairs)
  if (plan.wingPairs > 0) {
    for (let p = 0; p < plan.wingPairs; p++) {
      const suffix = p === 0 ? '' : `${p + 1}`;
      for (const side of ['L', 'R'] as const) {
        const sgn = side === 'L' ? 1 : -1;
        const parent0 = plan.wingMount === 'wing-arm' && p === 0 ? (side === 'L' ? 'lUpperArm' : 'rUpperArm') : 'chest';
        const rootOffset: [number, number, number] =
          plan.wingMount === 'wing-arm' && p === 0 ? [sgn * 0.03, -0.02, -0.03] : [sgn * 0.07, 0.09 - p * 0.09, -0.09];
        specs.push(
          { name: `wing${side}${suffix}_0`, parentName: parent0, localOffset: rootOffset, chainRole: 'wing' },
          { name: `wing${side}${suffix}_1`, parentName: `wing${side}${suffix}_0`, localOffset: [sgn * 0.16, 0.07, -0.03], chainRole: 'wing' },
          { name: `wing${side}${suffix}_2`, parentName: `wing${side}${suffix}_1`, localOffset: [sgn * 0.22, 0.03, -0.02], chainRole: 'wing' },
          { name: `wing${side}${suffix}_3`, parentName: `wing${side}${suffix}_2`, localOffset: [sgn * 0.24, -0.06, -0.015], chainRole: 'wing' },
        );
      }
    }
  }

  // Extra arm pairs (armPairs >= 2 -> 4 or 6 arms)
  for (let p = 1; p < plan.armPairs; p++) {
    const idx = p + 1;
    const dropY = 0.14 - 0.095 * (p - 1);
    for (const side of ['L', 'R'] as const) {
      const sgn = side === 'L' ? 1 : -1;
      specs.push(
        { name: `extraArm${side}${idx}_upper`, parentName: 'spine', localOffset: [sgn * 0.108, dropY, 0.028], chainRole: 'extraArm', scaleWith: 'body' },
        {
          name: `extraArm${side}${idx}_fore`,
          parentName: `extraArm${side}${idx}_upper`,
          localOffset: [sgn * 0.02, -0.22, 0.03],
          chainRole: 'extraArm',
          scaleWith: 'body',
        },
        { name: `extraArm${side}${idx}_hand`, parentName: `extraArm${side}${idx}_fore`, localOffset: [0, -0.2, 0.04], chainRole: 'extraArm', scaleWith: 'body' },
      );
    }
  }

  // Quadruped / Centaur legs
  if (plan.lowerBody === 'quadruped') {
    for (const [tag, parent, xOff, zOff] of [
      ['FL', 'hips', 0.104, 0.015],
      ['FR', 'hips', -0.104, 0.015],
      ['BL', 'taurSpine1', 0.104, 0.067],
      ['BR', 'taurSpine1', -0.104, 0.067],
    ] as const) {
      specs.push(
        { name: `taur${tag}_upper`, parentName: parent, localOffset: [xOff, parent === 'hips' ? -0.1 : -0.08, zOff], chainRole: 'taurLeg' },
        { name: `taur${tag}_lower`, parentName: `taur${tag}_upper`, localOffset: [0, -0.32, -0.03], chainRole: 'taurLeg', scaleWith: 'height' },
        { name: `taur${tag}_fetlock`, parentName: `taur${tag}_lower`, localOffset: [0, -0.32, 0.02], chainRole: 'taurLeg', scaleWith: 'height' },
        { name: `taur${tag}_hoof`, parentName: `taur${tag}_fetlock`, localOffset: [0, -0.12, 0.03], chainRole: 'taurLeg', scaleWith: 'height' },
      );
    }
  }

  // Serpentine / Lamia / Naga multi-segment coil chain
  if (plan.lowerBody === 'serpentine') {
    for (let i = 0; i < 8; i++) {
      specs.push({
        name: `coil${i}`,
        parentName: i === 0 ? 'hips' : `coil${i - 1}`,
        localOffset: i === 0 ? [0, 0.02, 0] : i <= 2 ? [0, -0.29, -0.035] : i === 3 ? [0, -0.2, -0.16] : [0, -0.022, -0.27],
        chainRole: 'serpentineCoil',
        scaleWith: i > 0 ? 'height' : undefined,
      });
    }
  }

  // Arachnid posterior abdomen + 8 procedural 3-segment spider legs
  if (plan.lowerBody === 'arachnid') {
    specs.push(
      { name: 'abdomen0', parentName: 'hips', localOffset: [0, -0.03, -0.13], chainRole: 'arachnidAbdomen' },
      { name: 'abdomen1', parentName: 'abdomen0', localOffset: [0, 0.04, -0.26], chainRole: 'arachnidAbdomen' },
    );
    for (let leg = 0; leg < 8; leg++) {
      const side = leg % 2 === 0 ? 1 : -1;
      const pair = Math.floor(leg / 2); // 0..3 front-to-back
      // Leave the front arms a clear path alongside the shell. Offset the
      // knee and the socket independently, keeping the ankle and foot fixed.
      const socketBack = pair === 0 ? 0.028 : 0;
      const kneeBack = pair === 0 ? 0.125 : 0;
      const kneeOut = pair === 0 ? 0.092 : 0;
      const zOff = 0.04 - pair * 0.1 - socketBack;
      const fanYaw = (1.5 - pair) * 0.63;
      specs.push(
        { name: `spiderLeg${leg}_coxa`, parentName: 'abdomen0', localOffset: [side * 0.14, -0.05, zOff], chainRole: 'arachnidLeg' },
        {
          name: `spiderLeg${leg}_femur`,
          parentName: `spiderLeg${leg}_coxa`,
          localOffset: [side * (0.28 * Math.cos(fanYaw) + kneeOut), 0.22, 0.24 * Math.sin(fanYaw) - kneeBack + socketBack],
          chainRole: 'arachnidLeg',
          scaleWith: 'height',
        },
        {
          name: `spiderLeg${leg}_tibia`,
          parentName: `spiderLeg${leg}_femur`,
          localOffset: [side * (0.22 * Math.cos(fanYaw) - kneeOut), -0.68, 0.16 * Math.sin(fanYaw) + kneeBack],
          chainRole: 'arachnidLeg',
          scaleWith: 'height',
        },
      );
    }
  }

  // Aquatic Merfolk fin chain OR Cecaelia 6-tentacle chains
  if (plan.lowerBody === 'aquatic-fin') {
    for (let i = 0; i < 5; i++) {
      specs.push({
        name: `fin${i}`,
        parentName: i === 0 ? 'hips' : `fin${i - 1}`,
        localOffset: i === 0 ? [0, -0.08, 0] : [0, -0.21, -0.015],
        chainRole: 'aquaticFin',
        scaleWith: i > 0 ? 'height' : undefined,
      });
    }
  } else if (plan.lowerBody === 'cecaelia-tentacles') {
    for (let t = 0; t < 6; t++) {
      const ang = (t / 6) * Math.PI * 2;
      for (let s = 0; s < 3; s++) {
        specs.push({
          name: `tentacle${t}_${s}`,
          parentName: s === 0 ? 'hips' : `tentacle${t}_${s - 1}`,
          localOffset: s === 0 ? [Math.cos(ang) * 0.108, -0.154, Math.sin(ang) * 0.093] : [Math.cos(ang) * 0.12, -0.268, Math.sin(ang) * 0.12],
          chainRole: 'tentacle',
          scaleWith: s > 0 ? 'height' : undefined,
        });
      }
    }
  }

  return specs;
}

export function appendAdaptiveExtensionBones(bones: THREE.Bone[], bonesByName: Record<string, THREE.Bone>, plan: BodyPlanDescriptor, scaleXZ = 1, scaleY = 1): THREE.Bone[] {
  const specs = computeExtensionBoneSpecs(plan);
  const created: THREE.Bone[] = [];
  for (const spec of specs) {
    if (bonesByName[spec.name]) continue;
    const parent = bonesByName[spec.parentName] ?? bonesByName.hips ?? bones[0];
    if (!parent) continue;
    const b = new THREE.Bone();
    b.name = spec.name;
    b.position.set(spec.localOffset[0], spec.localOffset[1], spec.localOffset[2]);
    // Scale the load-bearing links, keeping the hip, carapace and barrel
    // sockets seated in their own surfaces. Grounding uses these same links.
    if (spec.scaleWith) b.position.y *= scaleY;
    if (spec.scaleWith === 'body') {
      b.position.x *= scaleXZ;
      b.position.z *= scaleXZ;
    }
    b.userData.chainRole = spec.chainRole;
    parent.add(b);
    bones.push(b);
    bonesByName[spec.name] = b;
    created.push(b);
  }
  return created;
}

export function shouldCullBipedalLegTriangle(
  skinIndices: ArrayLike<number>,
  skinWeights: ArrayLike<number>,
  vertIndices: [number, number, number],
  legBoneSet: ReadonlySet<number>,
  positions: ArrayLike<number>,
  pelvisCutoffY: number,
): boolean {
  for (const vi of vertIndices) {
    const y = positions[vi * 3 + 1] ?? 0;
    if (y >= pelvisCutoffY) return false;
    let legW = 0;
    for (let c = 0; c < 4; c++) {
      const bi = skinIndices[vi * 4 + c] ?? 0;
      const bw = skinWeights[vi * 4 + c] ?? 0;
      if (legBoneSet.has(bi)) legW += bw;
    }
    if (legW < 0.45) return false;
  }
  return true;
}

export const RigTopologyAdapter = {
  resolve: resolveBodyPlanDescriptor,
  metrics: computeTopologyMetrics,
  boneSpecs: computeExtensionBoneSpecs,
  appendBones: appendAdaptiveExtensionBones,
  shouldCullLegTri: shouldCullBipedalLegTriangle,
};

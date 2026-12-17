import type { Game, Id } from '@lifesim/engine';
import { resolveBiology, type BiologyProfile } from './biology-profiles';
// Fictional organ profiles for Studio. The numerical response is an animation
// model, never a measurement, diagnosis or prediction about a real person.
export type ExchangeType = 'biological' | 'augmented' | 'bionic' | 'radiator' | 'branchial' | 'foliar' | 'diffuse' | 'none';
export type PumpType = 'biological' | 'cyber' | 'fusion' | 'nucleus' | 'none';
export type RespiratoryPlan = {
  exchange: ExchangeType;
  pump: PumpType;
  medium: 'blood' | 'coolant' | 'sap' | 'gel' | 'none';
  dynamic: boolean;
};
export type BodyConfiguration = {
  biology?: BiologyProfile;
  abdominalType?: string;
  repairAbility?: string;
  surfaceMedium?: string;

  speciesModel?: string;
  internalOrganOverride?: string;
  lungType?: string;
  pumpType?: string;
  exchangeModel?: string;
};

export function respiratoryPlan(pal: BodyConfiguration): RespiratoryPlan {
  const model = pal.speciesModel ?? 'human';
  const legacy = pal.internalOrganOverride;
  const bio = pal.biology ?? resolveBiology(model);
  const gel = bio.reformsGelMass;
  const synthetic = bio.usesBatteryNotFood && !bio.hasOrganicMetabolism;
  const absent = model === 'skeleton' || model === 'ghost';
  const aquatic = ['merfolk', 'cecaelia', 'anthro-shark', 'kraken', 'abyssal'].includes(model);
  const plant = ['dryad', 'plantfolk', 'mushroom'].includes(model);
  let exchange: ExchangeType = absent ? 'none' : synthetic ? 'radiator' : gel ? 'diffuse' : aquatic ? 'branchial' : plant ? 'foliar' : 'biological';
  let pump: PumpType = absent ? 'none' : synthetic ? 'fusion' : gel ? 'nucleus' : 'biological';
  if (!absent) {
    if (bio.organOverrides.includes('radiator-lungs')) exchange = 'radiator';
    if (bio.organOverrides.includes('cyber-pump-heart')) pump = 'cyber';
    if (bio.organOverrides.includes('synth-fusion-core')) pump = 'fusion';
    if (bio.organOverrides.includes('slime-nucleus')) pump = 'nucleus';
  }
  if (legacy === 'radiator-lungs') exchange = 'radiator';
  if (legacy === 'cyber-pump-heart') pump = 'cyber';
  if (legacy === 'synth-fusion-core') pump = 'fusion';
  if (legacy === 'slime-nucleus') pump = 'nucleus';
  switch (pal.lungType) {
    case 'biological':
    case 'augmented':
    case 'bionic':
    case 'radiator':
    case 'branchial':
    case 'foliar':
    case 'diffuse':
      exchange = pal.lungType;
  }
  switch (pal.pumpType) {
    case 'biological':
    case 'cyber':
    case 'fusion':
    case 'nucleus':
      pump = pal.pumpType;
  }
  if (model === 'skeleton') exchange = pump = 'none';
  const medium =
    exchange === 'none' ? 'none' : exchange === 'radiator' ? 'coolant' : exchange === 'foliar' ? 'sap' : exchange === 'diffuse' ? 'gel' : 'blood';
  return { exchange, pump, medium, dynamic: pal.exchangeModel === 'dynamic' };
}

export function abdominalPlan(pal: BodyConfiguration) {
  if (pal.speciesModel === 'skeleton') return 'none';
  switch (pal.abdominalType) {
    case 'biological':
    case 'processor':
    case 'enhanced':
    case 'alchemical':
      return pal.abdominalType;
  }
  if (pal.internalOrganOverride === 'alchemical-stomach') return 'alchemical';
  if (pal.speciesModel === 'ghost') return 'none';
  const bio = pal.biology ?? resolveBiology(pal.speciesModel);
  if (bio.organOverrides.includes('alchemical-stomach')) return 'alchemical';
  return bio.usesBatteryNotFood || pal.internalOrganOverride === 'synth-fusion-core' ? 'processor' : 'biological';
}

export function bodyConfigurationOf(game: Game, who: Id): BodyConfiguration {
  const flags = game.char(who).flags;
  const look = flags.visualLook as BodyConfiguration | undefined;
  return { ...look, biology: resolveBiology(look?.speciesModel, flags.biologyProfile) };
}

export type Tissue = 'living' | 'mechanical' | 'gel' | 'inert' | 'plant';
export type RepairPlan = { tissue: Tissue; rate: number; selfRepair: boolean; vascular: boolean };
// Species supply defaults. Repair capability and material remain independent,
// so a living character may carry a self-repairing prosthesis.
export function repairPlan(pal: BodyConfiguration): RepairPlan {
  const model = pal.speciesModel ?? 'human';
  const bio = pal.biology ?? resolveBiology(model);
  const tissue: Tissue =
    model === 'ghost' || model === 'skeleton'
      ? 'inert'
      : bio.reformsGelMass
        ? 'gel'
        : !bio.hasOrganicMetabolism
          ? 'mechanical'
          : ['dryad', 'plantfolk', 'mushroom'].includes(model)
            ? 'plant'
            : 'living';
  const vascular = tissue === 'living' && respiratoryPlan(pal).medium === 'blood';
  const selfRepair = pal.repairAbility === 'self-repair';
  const rate =
    pal.repairAbility === 'manual'
      ? 0
      : tissue === 'mechanical' || tissue === 'inert'
        ? selfRepair
          ? 2
          : 0
        : pal.repairAbility === 'slow'
          ? 0.5
          : pal.repairAbility === 'rapid'
            ? 2
            : pal.repairAbility === 'standard'
              ? 1
              : tissue === 'gel'
                ? 4
                : tissue === 'plant'
                  ? 0.7
                  : model === 'zombie'
                    ? 0.35
                    : model === 'werewolf' || model === 'vampire'
                      ? 2
                      : 1;
  return { tissue, rate, selfRepair, vascular };
}
export function repairPlanOf(game: Game, who: Id) {
  return repairPlan(bodyConfigurationOf(game, who));
}

// The injury registry only identifies a region. Do not guess a side from a
// single prosthesis. Surface marks have precise anchors and resolve separately.
export function zoneRepair(game: Game, who: Id, zone: string): RepairPlan {
  const plan = repairPlanOf(game, who);
  const look = game.char(who).flags.visualLook as Record<string, unknown> | undefined;
  const pair =
    zone === 'forearms' ? ['leftArmSlot', 'rightArmSlot'] : ['calves', 'quads', 'hamstrings'].includes(zone) ? ['leftLegSlot', 'rightLegSlot'] : [];
  const materials = pair.map((k) => look?.[k]);
  if (materials.length && materials.every((x) => x === 'slime-gel'))
    return { ...plan, tissue: 'gel', rate: look?.repairAbility === 'manual' ? 0 : 4, vascular: false };
  if (
    materials.length &&
    materials.every(
      (x) => typeof x === 'string' && ['bionic-chrome', 'bionic-matte', 'synth-skin', 'crystal-prosthetic', 'translucent-acrylic'].includes(x),
    )
  )
    return { ...plan, tissue: 'mechanical', rate: plan.selfRepair ? 2 : 0, vascular: false };
  return plan;
}

// What one blow does, worked out from numbers alone: the stroke, the guard, the armour, and what gets through.
import type { Armour, Harm, HarmKind, Stroke, Weapon } from './arms';

/** What someone does about a blow. Shields cover the upper or the lower half. */
export type Guard = 'none' | 'shield-high' | 'shield-low' | 'step';
export const GUARDS: readonly Guard[] = ['none', 'shield-high', 'shield-low', 'step'];

export interface BlowIn {
  stroke: Stroke;
  weapon: Weapon;
  /** The arm behind it: 1 for someone ordinary, fresh and unhurt. */
  power: number;
  /** 0 to 100. */
  skill: number;
  /** 0 fresh to 1 spent: strokes go wide. */
  spent?: number;
  guard: Guard;
  /** 0 to 1: how well the guard was timed. A shield that has been up a while still works; a step back has to be on time. */
  timing: number;
  guardSkill: number;
  /** How well their legs carry them, 0 to 1. */
  legs: number;
  shield: Armour | null;
  worn: readonly Armour[];
  /** Three rolls, 0 to 1: where it lands, how clean it is, how well they guard. */
  rolls: readonly [number, number, number];
}

export type Outcome = 'missed' | 'blocked' | 'turned' | 'landed';
export interface BlowOut {
  outcome: Outcome;
  /** Where it was going. */
  zone: string;
  /** The harm that got through, and the worst kind of it. */
  through: number;
  kind: HarmKind;
  /** 0: nothing to show for it. 1 to 3: a wound. */
  severity: 0 | 1 | 2 | 3;
  /** Breath it takes out of the one defending. */
  shock: number;
  /** Blocked so well that the attacker is wide open. */
  opened: boolean;
}

const AIMS: Record<Stroke, readonly (readonly [zone: string, share: number])[]> = {
  high: [['head', 0.38], ['shoulders', 0.37], ['chest', 0.25]], // prettier-ignore
  side: [['biceps', 0.3], ['forearms', 0.25], ['chest', 0.2], ['abs', 0.25]], // prettier-ignore
  low: [['quads', 0.65], ['calves', 0.35]], // prettier-ignore
  thrust: [['chest', 0.5], ['abs', 0.5]], // prettier-ignore
};
const KINDS: readonly HarmKind[] = ['cut', 'pierce', 'blunt', 'burn'];

/** The share of a stroke a guard is in the way of. */
export function covers(guard: Guard, stroke: Stroke): number {
  if (guard === 'shield-high') return { high: 1, side: 0.85, thrust: 0.9, low: 0.05 }[stroke];
  if (guard === 'shield-low') return { high: 0.05, side: 0.55, thrust: 0.7, low: 1 }[stroke];
  return 0;
}

function aim(stroke: Stroke, roll: number): string {
  let left = roll;
  for (const [zone, share] of AIMS[stroke]) if ((left -= share) < 0) return zone;
  return AIMS[stroke][0]![0];
}

/** What is left of a blow under armour. An edge that armour stops still arrives as a knock. */
export function throughArmour(harm: Harm, zone: string, worn: readonly Armour[]): Harm {
  let left = { ...harm };
  for (const a of worn) {
    if (!a.covers.includes(zone)) continue;
    const knock = left.cut * a.stops.cut * 0.3 + left.pierce * a.stops.pierce * 0.2;
    left = {
      cut: left.cut * (1 - a.stops.cut),
      pierce: left.pierce * (1 - a.stops.pierce),
      blunt: (left.blunt + knock) * (1 - a.stops.blunt),
      burn: (left.burn ?? 0) * (1 - (a.stops.burn ?? a.stops.cut / 2)),
    };
  }
  return left;
}

export function woundOf(harm: Harm, practice = false): { kind: HarmKind; through: number; severity: 0 | 1 | 2 | 3 } {
  const kind = KINDS.reduce((best, k) => ((harm[k] ?? 0) > (harm[best] ?? 0) ? k : best), 'blunt' as HarmKind);
  // Bruises take more than nicks do.
  const most = harm[kind] ?? 0;
  const n = most * (kind === 'blunt' ? 0.85 : 1);
  const severity = n < 13 ? 0 : practice || n < 30 ? 1 : n < 50 ? 2 : 3;
  return { kind, through: Math.round(most * 10) / 10, severity };
}

export function resolveBlow(b: BlowIn): BlowOut {
  const zone = aim(b.stroke, b.rolls[0]);
  const none = { zone, through: 0, kind: 'blunt' as const, severity: 0 as const, shock: 0, opened: false };
  // The better swordsman, on even terms, gets through a little more often.
  const edge = (b.skill - b.guardSkill) / 100;
  if (b.guard === 'step') {
    const away = (0.25 + 0.7 * b.timing) * (0.4 + 0.6 * b.legs) - edge * 0.25;
    if (b.rolls[2] < away) return { ...none, outcome: 'missed' };
  }
  // Nobody hits every time, even with nothing in the way.
  if (b.rolls[1] < 0.12 - b.skill * 0.001 + (b.spent ?? 0) * 0.3) return { ...none, outcome: 'missed' };
  // With training, they are often not quite where the blow goes, shield or no shield.
  if (b.rolls[2] > 1 - Math.max(0, b.guardSkill - b.skill * 0.5) * 0.0042 * (0.4 + 0.6 * b.legs)) return { ...none, outcome: 'missed' };
  const base = b.stroke === 'thrust' ? b.weapon.thrust : b.weapon.swing;
  const force = b.power * (0.7 + 0.45 * b.rolls[1]) * (0.85 + b.skill * 0.003);
  let harm: Harm = { cut: base.cut * force, pierce: base.pierce * force, blunt: base.blunt * force };
  const full = harm.cut + harm.pierce + harm.blunt;

  const inWay = b.shield ? covers(b.guard, b.stroke) : 0;
  if (inWay && b.rolls[2] < inWay * (0.86 + 0.14 * b.timing) - Math.max(0, edge) * 0.2) {
    const { stops } = b.shield!;
    harm = { cut: 0, pierce: 0, blunt: harm.blunt * (1 - stops.blunt) * 0.5 };
    const opened = b.timing > 0.75 && b.rolls[2] < 0.35 + b.guardSkill * 0.004;
    return { ...none, outcome: 'blocked', shock: Math.round(Math.min(22, full * 0.28 * (1 - 0.5 * b.timing))), opened };
  }
  const wound = woundOf(throughArmour(harm, zone, b.worn), b.weapon.practice);
  return { ...wound, zone, outcome: wound.severity ? 'landed' : 'turned', shock: Math.round(Math.min(26, full * 0.32)), opened: false };
}

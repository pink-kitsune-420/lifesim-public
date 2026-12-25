// Wounds are injuries like any other, so they heal, show and are looked after the way sprains are. What they add is
// blood, and what they take away is the use of an arm or a leg.
import type { Game, Id, ModApi } from '@lifesim/engine';
import {
  applyFirstAid,
  inflictLocalizedInjury,
  medicalConfigOf,
  medicalStateOf,
  registerInjuryDef,
  repairPlanOf,
  type ActiveLocalizedInjury,
  type LocalizedInjuryDef,
  bodyLiquid,
  splashOn,
} from '@lifesim/mod-core-life';
import type { HarmKind } from './arms';
import { die } from './fallen';
import { feetOf, handsOf } from './limbs';
import { deadly } from './violence';

const PLACES: readonly (readonly [zone: string, name: string, clue: string])[] = [
  ['head', 'head', 'holding their head carefully'],
  ['shoulders', 'shoulder', 'keeping one shoulder still'],
  ['chest', 'ribs', 'breathing shallowly'],
  ['abs', 'side', 'pressing a hand to their side'],
  ['biceps', 'upper arm', 'carrying one arm close'],
  ['forearms', 'forearm', 'favouring one arm'],
  ['quads', 'thigh', 'walking stiffly'],
  ['calves', 'shin', 'limping'],
];
const KIND: Record<HarmKind, { label: string; hours: number; pain: number; hint: string }> = {
  cut: { label: 'Cut', hours: 58, pain: 46, hint: 'Bind it to stop the bleeding, keep it clean and give it days, not hours.' },
  pierce: { label: 'Stab wound', hours: 90, pain: 60, hint: 'Bind it at once and rest. These go deeper than they look.' },
  blunt: { label: 'Bruised', hours: 26, pain: 30, hint: 'Something cold helps. So does not being hit there again.' },
  burn: { label: 'Burn', hours: 64, pain: 55, hint: 'Cool water first, then a clean loose dressing. Leave blisters alone.' },
};
export const woundId = (kind: HarmKind, zone: string): Id => `wound.${kind}.${zone}`;
export const isOpen = (i: ActiveLocalizedInjury) => /^wound\.(cut|pierce)\./.test(i.defId);

export function registerWounds(api: ModApi): void {
  for (const [zone, name, clue] of PLACES)
    for (const [kind, k] of Object.entries(KIND) as [HarmKind, (typeof KIND)[HarmKind]][]) {
      const def: LocalizedInjuryDef = {
        id: woundId(kind, zone),
        label: kind === 'blunt' ? `Bruised ${name}` : `${k.label} to the ${name}`,
        zoneId: zone as LocalizedInjuryDef['zoneId'],
        summary: { cut: 'An open wound.', pierce: 'A deep wound.', blunt: 'Sore and turning colours.', burn: 'Red, tight and very sore.' }[kind],
        baseHealHours: k.hours,
        painLevel: k.pain,
        careHint: k.hint,
        visibleClue: clue,
      };
      registerInjuryDef(api, def);
    }
}

/** Give someone a wound. Says nothing itself: the fight does the talking. */
export function wound(game: Game, who: Id, kind: HarmKind, zone: string, severity: 1 | 2 | 3, cause: string): boolean {
  const runs = (kind === 'cut' || kind === 'pierce') && bodyLiquid(game, who);
  if (runs) splashOn(game, who, runs, severity * 0.25);
  return inflictLocalizedInjury(game, who, woundId(kind, zone), { severity, cause, silent: true }).ok;
}

/** How much an injury still hampers, 0 to 1. */
const bother = (i: ActiveLocalizedInjury) => (i.severity / 3) * (1 - i.healProgress / 100);
/** The injuries as saved, without a copy: this is asked on every step someone takes. */
const saved = (game: Game, who: Id) =>
  (game.world.characters[who]?.flags.medicalState as { injuries?: Record<string, ActiveLocalizedInjury> } | undefined)?.injuries;
const sum = (game: Game, who: Id, zones: readonly string[], each: number) => {
  const hurt = saved(game, who);
  return hurt ? zones.reduce((n, z) => n + (hurt[z] ? bother(hurt[z]) * each : 0), 0) : 0;
};
/** What is left of the strength of their arms, 0.35 to 1. */
export const armsLeft = (game: Game, who: Id) =>
  Math.max(0.35, 1 - sum(game, who, ['shoulders', 'biceps', 'triceps', 'forearms'], 0.6)) * [0.4, 0.8, 1][handsOf(game, who)]!;
/** How well their legs still carry them, 0.4 to 1. */
export const legsLeft = (game: Game, who: Id) =>
  Math.min([0.3, 0.55, 1][feetOf(game, who)]!, Math.max(0.4, 1 - sum(game, who, ['quads', 'hamstrings', 'calves', 'glutes'], 0.65)));

// ---- Blood

interface Blood {
  /** 0 to 100, when `at` was the time. */
  v: number;
  at: number;
}
/** Below this someone faints. */
export const FAINT = 40;
export const bloodOf = (game: Game, who: Id): number => (game.world.characters[who]?.flags.blood as unknown as Blood | undefined)?.v ?? 100;
export const setBlood = (game: Game, who: Id, v: number) =>
  game.setFlag(who, 'blood', (v >= 100 ? null : { v: Math.round(v * 10) / 10, at: game.world.time }) as never);

const bound = (i: ActiveLocalizedInjury) => i.wrappedAt !== undefined || i.healProgress >= 35;
/** The wounds that still bleed. */
export function bleeding(game: Game, who: Id): ActiveLocalizedInjury[] {
  const open = Object.values(saved(game, who) ?? {}).filter((i) => isOpen(i) && !bound(i));
  return open.length && repairPlanOf(game, who).vascular ? open : [];
}
/** Points of blood lost in an hour. */
export const bloodLoss = (game: Game, who: Id) => bleeding(game, who).reduce((n, i) => n + [0, 0.8, 5, 16][i.severity]!, 0);

/** Bind one wound. */
export function bind(game: Game, who: Id, zone: string): { ok: boolean; message: string } {
  return applyFirstAid(game, who, zone as Parameters<typeof applyFirstAid>[2], 'wrap');
}

/** Bind everything that bleeds: what whoever finds you does first. */
export function bindAll(game: Game, who: Id): number {
  const open = bleeding(game, who);
  for (const i of open) markBound(game, who, i);
  return open.length;
}

/** Heal the worst wounds first, `points` of the hundred each takes. A graver wound asks more. Returns what was done. */
export function mend(game: Game, who: Id, points: number): { healed: string[]; eased: string[] } {
  const st = medicalStateOf(game, who);
  const injuries = { ...st.injuries };
  const done = { healed: [] as string[], eased: [] as string[] };
  let left = points;
  for (const [zone, i] of Object.entries(injuries).sort(([, a], [, b]) => bother(b) - bother(a))) {
    if (left <= 0) break;
    const per = [1, 1, 1.6, 2.6][i.severity]!;
    const gain = Math.min(100 - i.healProgress, left / per);
    left -= gain * per;
    if (i.healProgress + gain >= 99.5) {
      delete injuries[zone as keyof typeof injuries];
      done.healed.push(zone);
    } else {
      injuries[zone as keyof typeof injuries] = { ...i, healProgress: Math.round((i.healProgress + gain) * 10) / 10 };
      done.eased.push(zone);
    }
  }
  if (done.healed.length || done.eased.length) game.emit('medical.update', { who, state: { ...st, injuries } as never });
  return done;
}

/** An hour of bleeding, or of getting better. */
export function stepBlood(game: Game, who: Id): void {
  const was = bloodOf(game, who);
  const loss = medicalConfigOf(game).localizedInjuries ? bloodLoss(game, who) : 0;
  if (!loss && was >= 100) return;
  const now = loss ? was - loss : Math.min(100, was + 1.4);
  const me = game.world.playerId === who;
  if (now < FAINT && loss) {
    if (deadly(game)) return die(game, who, 'loss of blood');
    // Nobody dies of it here: someone always comes by in time.
    const { injuries } = medicalStateOf(game, who);
    setBlood(game, who, FAINT + 4);
    for (const i of Object.values(injuries)) if (isOpen(i) && !bound(i)) markBound(game, who, i);
    if (me) {
      game.addStats(who, { 'need.energy': -40 });
      game.narrate('The edges of everything go soft. When they come back, someone has bound your wounds and put a blanket over you.', 'warn');
      game.remember(who, [], 'Fainted from loss of blood, and was found in time.', { kind: 'health', salience: 8 });
    }
    return;
  }
  setBlood(game, who, now);
  if (!me || !loss) return;
  if (was >= 70 && now < 70) game.narrate('You are light-headed. That wound needs binding.', 'warn');
}

function markBound(game: Game, who: Id, i: ActiveLocalizedInjury): void {
  const st = medicalStateOf(game, who);
  const state = { ...st, injuries: { ...st.injuries, [i.zoneId]: { ...i, wrappedAt: game.world.time } } };
  game.emit('medical.update', { who, state: state as never });
}

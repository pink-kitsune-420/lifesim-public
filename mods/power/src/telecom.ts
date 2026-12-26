// Communications lines sharing street poles (cable/fibre TV & internet in modern ages, telegraph in industrial ages),
// plus event-driven pole/wire shock and fall hazards.

import type { Game, Id, World } from '@lifesim/engine';
import { diceFor, inflictLocalizedInjury, trackAgeIdOf } from '@lifesim/mod-core-life';
import { faultsOf, type Fault, type FaultCause } from './grid';
import { breakLine } from './state';

export type TelecomEra = 'none' | 'telegraph' | 'cable';

const TELEGRAPH_AGES = new Set<Id>(['steam', 'electric']);
const CABLE_AGES = new Set<Id>(['digital', 'connected', 'automated', 'starfaring']);

/** Which overhead communications system runs on street poles in this world's comms technology track. */
export function telecomEraOf(world: World): TelecomEra {
  const age = trackAgeIdOf(world, 'comms');
  if (TELEGRAPH_AGES.has(age)) return 'telegraph';
  if (CABLE_AGES.has(age)) return 'cable';
  return 'none';
}

export interface Telegram {
  id: string;
  at: number;
  from: Id;
  to?: Id;
  district: Id;
  text: string;
}

export const telegramsOf = (world: World): readonly Telegram[] => (world.flags.telegrams as unknown as readonly Telegram[] | undefined) ?? [];

export function breakCableLine(game: Game, district: Id, cause: FaultCause, at: { x?: number; z?: number; by?: Id; hours?: number } = {}): Fault {
  return breakLine(game, `cable:${district}`, cause, at);
}

export function breakTelegraphLine(game: Game, district: Id, cause: FaultCause, at: { x?: number; z?: number; by?: Id; hours?: number } = {}): Fault {
  return breakLine(game, `telegraph:${district}`, cause, at);
}

export const unreportedCable = (game: Game, district: Id): Fault[] => faultsOf(game.world).filter((f) => f.id === `cable:${district}` && !f.told);

export const unreportedTelegraph = (game: Game, district: Id): Fault[] =>
  faultsOf(game.world).filter((f) => f.id === `telegraph:${district}` && !f.told);

/**
 * Event-driven hazard from touching a live power wire or falling from a utility pole/line.
 * Uses only registered injuries from `medical-sim.ts` so saves and replays stay deterministic.
 */
export function poleHazard(game: Game, who: Id, kind: 'shock' | 'fall', metres = 5): 'landed' | 'hurt' | 'shocked' {
  if (kind === 'shock') {
    const dice = diceFor(game, `pole-shock|${who}`);
    const sev: 1 | 2 | 3 = dice.next() < 0.35 ? 3 : 2;
    inflictLocalizedInjury(game, who, 'inj.wrist-sprain', {
      severity: sev,
      cause: 'an electric shock from a live power line',
      silent: true,
    });
    if (sev === 3) {
      inflictLocalizedInjury(game, who, 'inj.shoulder-tendinitis', {
        severity: 2,
        cause: 'an electric shock from a live power line',
        silent: true,
      });
    }
    game.addStats(who, { 'need.energy': -18, 'need.fun': -12 });
    game.narrate('A blinding snap throws you back off the cross-arm — the upper wire was live!', 'bad');
    game.remember(who, [], 'Got shocked on a live power line.', { kind: 'life', salience: 6 });
    return 'shocked';
  }
  const dice = diceFor(game, `pole-fall|${who}|${metres.toFixed(2)}`);
  const bad: 1 | 2 | 3 = metres > 4.5 ? 3 : metres > 2.8 ? 2 : 1;
  const hurt = dice.next() < Math.min(0.95, 0.16 + (metres - 1.5) * 0.24);
  const parts = ['inj.ankle-sprain', 'inj.wrist-sprain'];
  if (dice.next() < 0.5) parts.reverse();
  if (bad === 3) parts.push('inj.lower-back-strain');
  const cause = 'a fall from a utility pole';
  const did = hurt ? parts.slice(0, bad).filter((p) => inflictLocalizedInjury(game, who, p, { severity: bad, cause, silent: true }).ok) : [];
  game.addStats(who, { 'need.energy': -4 * bad, 'need.fun': -6 });
  game.narrate(
    did.length ? 'You hit the pavement hard after slipping off the utility pole.' : 'You drop off the pole and land hard, somehow shaking it off.',
    did.length ? 'bad' : 'warn',
  );
  if (did.length) game.remember(who, [], 'Fell from a utility pole.', { kind: 'life', salience: 5 });
  return did.length ? 'hurt' : 'landed';
}

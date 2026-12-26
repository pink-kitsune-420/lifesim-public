// Living structures: rain/gutter dampness & rot, fire ignition/spread/collapse, off-world habitat pressure breaches,
// and piece-level or hired repairs. All state lives on `House` flags via replay-safe events.
import type { Game, Id } from '@lifesim/engine';
import { diceFor, groundOfDistrict, isStormy, weatherOver } from '@lifesim/mod-core-life';
import { patchHouse, housesOf, workRemaining, type House } from './house';
import { partBook } from './parts';
import { comesDown } from './structure';
import { tradeForItem } from './trades';
import { awardTradeXp, settleHouse } from './work';

export type WearMode = 'off' | 'gentle' | 'realistic';

export interface HouseHealthSummary {
  worstCondition: number;
  damagedCount: number;
  dampCount: number;
  burningCount: number;
  gutterBlocked: boolean;
  breach: House['breach'] | null;
  status: 'sound' | 'damp' | 'damaged' | 'burning' | 'breached';
}

export const buildingWearMode = (game: Game): WearMode => {
  if (!game.content.worldOptions.has('building.wear')) return 'gentle';
  const v = game.option<string>('building.wear');
  return v === 'off' || v === 'realistic' ? v : 'gentle';
};

export const buildingFireEnabled = (game: Game): boolean => {
  if (!game.content.worldOptions.has('building.fire')) return true;
  return game.option<string>('building.fire') !== 'off';
};

export function houseHealthSummary(_game: Game, h: House): HouseHealthSummary {
  const frameIds = Object.keys(h.frame);
  let worstCondition = 100;
  let damagedCount = 0;
  for (const id of frameIds) {
    const cond = h.worn[id] ?? 100;
    if (cond < worstCondition) worstCondition = cond;
    if (cond < 95) damagedCount++;
  }
  const dampCount = Object.values(h.damp ?? {}).filter((d) => d >= 10).length;
  const burningCount = Object.keys(h.fire ?? {}).length;
  const breach = h.breach ?? null;
  const gutterBlocked = !!h.gutterBlocked;
  const status: HouseHealthSummary['status'] = burningCount
    ? 'burning'
    : breach
      ? 'breached'
      : damagedCount > 0
        ? 'damaged'
        : dampCount > 0 || gutterBlocked
          ? 'damp'
          : 'sound';
  return { worstCondition, damagedCount, dampCount, burningCount, gutterBlocked, breach, status };
}

/** Start a fire on a specific or most-flammable standing piece. Returns `false` if fire is disabled or nothing can burn. */
export function ignitePiece(game: Game, houseId: string, pieceId?: string, cause = 'a spark'): boolean {
  if (!buildingFireEnabled(game)) return false;
  const h = housesOf(game.world)[houseId];
  if (!h) return false;
  const book = partBook(game);
  const targetId =
    pieceId && h.frame[pieceId] && (book(h.frame[pieceId]!.part)?.burns ?? 0) > 0.15
      ? pieceId
      : Object.entries(h.frame)
          .map(([id, p]) => ({ id, burns: book(p.part)?.burns ?? 0 }))
          .filter((x) => x.burns > 0.15)
          .sort((a, b) => b.burns - a.burns)[0]?.id;
  if (!targetId) return false;
  const fire = { ...(h.fire ?? {}), [targetId]: Math.max(45, h.fire?.[targetId] ?? 0) };
  patchHouse(game, houseId, { fire });
  if (game.char(h.own).isPlayer) {
    game.narrate(`Smoke and orange flame break out in ${h.name} from ${cause}!`, 'bad');
    game.interrupt(`Fire at ${h.name}!`);
  }
  return true;
}

/** Put out all active flames on a house, leaving scorched pieces slightly worn. */
export function extinguishHouseFire(game: Game, houseId: string, who?: Id): boolean {
  const h = housesOf(game.world)[houseId];
  if (!h?.fire || !Object.keys(h.fire).length) return false;
  const worn = { ...h.worn };
  for (const id of Object.keys(h.fire)) {
    worn[id] = Math.min(worn[id] ?? 100, 78);
  }
  patchHouse(game, houseId, { worn }, ['fire']);
  if (who && game.char(who).isPlayer) {
    game.narrate(`You douse the last embers at ${h.name}. A few scorched pieces will need repairs.`, 'good');
  }
  return true;
}

/** Trigger an off-world pressure breach on a habitat dome or airless/thin-air structure. */
export function triggerHabitatBreach(game: Game, houseId: string, cause: 'micrometeoroid' | 'thermal' | 'seal' = 'micrometeoroid'): boolean {
  const h = housesOf(game.world)[houseId];
  if (!h || h.breach) return false;
  const candidates = Object.entries(h.frame).filter(([, p]) => p.kind === 'roof' || p.kind === 'wall');
  const picked = (candidates.find(([, p]) => p.kind === 'roof') ?? candidates[0])?.[0];
  if (!picked) return false;
  const worn = { ...h.worn, [picked]: Math.min(h.worn[picked] ?? 100, 35) };
  const breach: NonNullable<House['breach']> = { pieceId: picked, cause, severity: 1, at: game.world.time };
  patchHouse(game, houseId, { worn, breach });
  settleHouse(game, houseId);
  if (game.char(h.own).isPlayer) {
    game.narrate(`Pressure alarm! A ${cause} breach at ${h.name} has depressurized the habitat until patched.`, 'bad');
    game.interrupt(`Pressure breach at ${h.name}!`);
  }
  return true;
}

/** Seal an active habitat pressure breach and restore breathable cabin air. */
export function patchHabitatBreach(game: Game, houseId: string, who?: Id): boolean {
  const h = housesOf(game.world)[houseId];
  if (!h?.breach) return false;
  const worn = { ...h.worn, [h.breach.pieceId]: Math.max(h.worn[h.breach.pieceId] ?? 0, 95) };
  patchHouse(game, houseId, { worn }, ['breach']);
  settleHouse(game, houseId);
  if (who) awardTradeXp(game, who, { masonry: 1.5 });
  if (who && game.char(who).isPlayer) {
    game.narrate(`You weld a fresh patch across the hull breach at ${h.name}. Cabin pressure stabilizes.`, 'good');
  }
  return true;
}

/** Clear debris clogging the gutters of a house. */
export function clearBlockedGutter(game: Game, houseId: string): boolean {
  const h = housesOf(game.world)[houseId];
  if (!h?.gutterBlocked) return false;
  patchHouse(game, houseId, {}, ['gutterBlocked']);
  return true;
}

/** Repair up to `maxPieces` most-worn or damp standing pieces and return trade hours worked. */
export function repairDamagedPieces(
  game: Game,
  houseId: string,
  who?: Id,
  maxPieces = 3,
): { repaired: string[]; tradeHours: Partial<Record<'carpentry' | 'masonry' | 'electrical' | 'plumbing', number>> } {
  const h = housesOf(game.world)[houseId];
  if (!h) return { repaired: [], tradeHours: {} };
  const damp = { ...(h.damp ?? {}) };
  const worn = { ...h.worn };
  const candidates = Object.keys(h.frame)
    .map((id) => ({ id, cond: worn[id] ?? 100, wet: damp[id] ?? 0 }))
    .filter((x) => x.cond < 95 || x.wet >= 10)
    .sort((a, b) => a.cond - b.cond || b.wet - a.wet)
    .slice(0, maxPieces);
  if (!candidates.length) return { repaired: [], tradeHours: {} };
  const tradeHours: Partial<Record<'carpentry' | 'masonry' | 'electrical' | 'plumbing', number>> = {};
  for (const c of candidates) {
    worn[c.id] = 100;
    delete damp[c.id];
    const trade = tradeForItem({ kind: 'piece', piece: h.frame[c.id]! });
    tradeHours[trade] = (tradeHours[trade] ?? 0) + 0.5;
  }
  const drop: (keyof House)[] = Object.keys(damp).length ? [] : ['damp'];
  patchHouse(game, houseId, { worn, ...(drop.length ? {} : { damp }) }, drop);
  if (who) awardTradeXp(game, who, tradeHours);
  return { repaired: candidates.map((c) => c.id), tradeHours };
}

/** Restore every damaged/damp piece and clear blocked gutters on a house (used by hired contractors). */
export function restoreAllPieces(game: Game, houseId: string): number {
  const h = housesOf(game.world)[houseId];
  if (!h) return 0;
  let fixed = 0;
  const worn = { ...h.worn };
  for (const id of Object.keys(h.frame)) {
    if ((worn[id] ?? 100) < 95 || (h.damp?.[id] ?? 0) >= 10) {
      worn[id] = 100;
      fixed++;
    }
  }
  const drop: (keyof House)[] = [];
  if (h.damp) drop.push('damp');
  if (h.gutterBlocked) drop.push('gutterBlocked');
  if (fixed || drop.length) patchHouse(game, houseId, { worn }, drop);
  return fixed;
}

/** Hourly simulation of rain/gutter dampness, rot, fire progression/spread/collapse, and off-world breaches. */
export function tickLivingStructures(game: Game): void {
  const mode = buildingWearMode(game);
  if (mode === 'off') return;
  const scale = mode === 'realistic' ? 1.2 : 0.55;
  const book = partBook(game);
  const fireOn = buildingFireEnabled(game);
  const weatherId = weatherOver(game.world)?.id ?? '';
  const stormy = isStormy(game.world);
  const wet = weatherId === 'rain' || stormy;

  for (const id of Object.keys(housesOf(game.world))) {
    let h = housesOf(game.world)[id];
    if (!h || !Object.keys(h.frame).length) continue;
    const g = groundOfDistrict(game.world, h.district);
    const hasOpenWeather = !g?.adrift && (g?.air ?? 'open') === 'open';
    const dice = diceFor(game, `living|${h.id}|${game.world.time}`);
    const damp = { ...(h.damp ?? {}) };
    const worn = { ...h.worn };
    let gutterBlocked = !!h.gutterBlocked;
    let changed = false;

    // 1. Rain, gutters, damp & rot
    if (hasOpenWeather) {
      if (wet && h.fittings?.gutter?.done && !gutterBlocked && dice.next() < 0.04 * scale) {
        gutterBlocked = true;
        changed = true;
        if (game.char(h.own).isPlayer) game.narrate(`Leaves and grit clog the gutters on ${h.name} during the rain.`, 'warn');
      }
      for (const [pid, piece] of Object.entries(h.frame)) {
        const part = book(piece.part);
        if (!part) continue;
        const exposed = piece.kind === 'roof' || piece.kind === 'wall' || piece.kind === 'footing';
        if (wet && exposed && part.soaks > 0) {
          const gain = Math.round(part.soaks * (1.2 - part.keeps * 0.5) * (gutterBlocked ? 2.4 : 1) * 14 * scale);
          if (gain > 0) {
            const next = Math.min(100, (damp[pid] ?? 0) + gain);
            if (next !== (damp[pid] ?? 0)) {
              damp[pid] = next;
              changed = true;
            }
          }
        } else if (!wet && (damp[pid] ?? 0) > 0) {
          const next = damp[pid]! - 8;
          if (next <= 0) delete damp[pid];
          else damp[pid] = next;
          changed = true;
        }
        if ((damp[pid] ?? 0) >= 55 && part.soaks > 0) {
          const rotLoss = Math.max(1, Math.round(part.soaks * 4 * scale));
          const cur = worn[pid] ?? 100;
          const nextCond = Math.max(0, cur - rotLoss);
          if (nextCond !== cur) {
            worn[pid] = nextCond;
            changed = true;
          }
        }
      }
    }

    // 2. Fire progression, spread & structural collapse
    let fire: Record<string, number> | undefined = h.fire ? { ...h.fire } : undefined;
    let fell: string[] = [];
    if (fireOn && fire && Object.keys(fire).length) {
      const nextFire: Record<string, number> = { ...fire };
      const entries = Object.entries(fire);
      for (const [pid, intensity] of entries) {
        const piece = h.frame[pid];
        const part = piece ? book(piece.part) : undefined;
        if (!piece || !part) {
          delete nextFire[pid];
          changed = true;
          continue;
        }
        if (wet && hasOpenWeather) {
          const cooled = intensity - 22;
          if (cooled <= 0) {
            delete nextFire[pid];
            changed = true;
            continue;
          }
          nextFire[pid] = cooled;
        } else {
          nextFire[pid] = Math.min(100, intensity + 6);
        }
        const burnLoss = Math.round((10 + part.burns * 14) * (stormy ? 1.35 : 1));
        worn[pid] = Math.max(0, (worn[pid] ?? 100) - burnLoss);
        changed = true;
        // Spread to adjacent flammable standing pieces
        for (const [oid, other] of Object.entries(h.frame)) {
          if (nextFire[oid] !== undefined || oid === pid) continue;
          const op = book(other.part);
          if (!op || op.burns <= 0.15) continue;
          const dist = Math.abs(other.x - piece.x) + Math.abs(other.z - piece.z) + Math.abs(other.level - piece.level);
          if (dist <= 1 && dice.next() < (0.28 + op.burns * 0.25) * (wet ? 0.25 : 1)) {
            nextFire[oid] = 35;
            changed = true;
          }
        }
      }
      fire = Object.keys(nextFire).length ? nextFire : undefined;
      if (Object.values(worn).some((v) => v <= 0)) {
        const collapsed = comesDown(h.frame, book, worn);
        fell = collapsed.fell;
      }
    }

    if (changed || fell.length) {
      const nextFrame = { ...h.frame };
      const nextDraft = { ...h.draft };
      for (const fid of fell) {
        if (nextFrame[fid]) {
          nextDraft[fid] = nextFrame[fid]!;
          delete nextFrame[fid];
          delete worn[fid];
          delete damp[fid];
          if (fire) delete fire[fid];
        }
      }
      if (fire && !Object.keys(fire).length) fire = undefined;
      const patch: Partial<House> = {
        worn,
        ...(fell.length ? { frame: nextFrame, draft: nextDraft } : {}),
        ...(Object.keys(damp).length ? { damp } : {}),
        ...(gutterBlocked ? { gutterBlocked: true } : {}),
        ...(fire ? { fire } : {}),
      };
      const drop: (keyof House)[] = [];
      if (!Object.keys(damp).length && h.damp) drop.push('damp');
      if (!gutterBlocked && h.gutterBlocked) drop.push('gutterBlocked');
      if (!fire && h.fire) drop.push('fire');
      patchHouse(game, h.id, patch, drop);
      if (fell.length) {
        settleHouse(game, h.id);
        if (game.char(h.own).isPlayer) {
          game.narrate(`${fell.length} weakened piece${fell.length > 1 ? 's' : ''} at ${h.name} gave way and collapsed!`, 'bad');
        }
      }
      h = housesOf(game.world)[id]!;
    }

    // 3. Off-world micrometeoroid breach on completed pressurized habitat domes
    if (
      h.buildingClass === 'habitat-dome' &&
      !h.breach &&
      workRemaining(h) === 0 &&
      (g?.air === 'none' || g?.air === 'thin') &&
      dice.next() < 0.008 * scale
    ) {
      triggerHabitatBreach(game, h.id, 'micrometeoroid');
    }
  }
}

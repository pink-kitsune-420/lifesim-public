// Unified world/multiplayer edit permission policy (`world.mp-policy`).
// Governs who may break, dismantle, salvage, or modify terrain & structures without accidental-hit guards or fines.
// Permanent replayable event (NOT noise); untouched worlds omit `world.flags.mpPolicy` completely.

import { owns, type Game, type Id, type ModApi, type World } from '@lifesim/engine';
import { sandboxRulesOf } from './sandbox-rules';

export const MP_POLICY_FLAG = 'mpPolicy';

export type MpPolicyMode = 'law-plot' | 'coop-shared' | 'free-edit';

export type TabletopTimeoutPolicy = 'auto-play' | 'forfeit';
export type CardCensorStyle = 'classic-back' | 'pixel-blur' | 'frosted-bar' | 'custom-pack';

export interface MpTabletopPolicy {
  disablePvpAutoplay: boolean;
  disablePvpHints: boolean;
  allowPveAssist: boolean;
  turnClockSec: 0 | 30 | 60 | 120;
  timeoutPolicy: TabletopTimeoutPolicy;
  allowCashStakes: boolean;
  spectatorsSeeHoleCards: boolean;
  defaultCardCensorStyle: CardCensorStyle;
}

export const DEFAULT_MP_TABLETOP_POLICY: MpTabletopPolicy = {
  disablePvpAutoplay: true,
  disablePvpHints: true,
  allowPveAssist: true,
  turnClockSec: 0,
  timeoutPolicy: 'auto-play',
  allowCashStakes: true,
  spectatorsSeeHoleCards: false,
  defaultCardCensorStyle: 'classic-back',
};

export interface MpPolicyState {
  mode: MpPolicyMode;
  coOwners?: Record<string, Id[]>;
  tabletop?: Partial<MpTabletopPolicy>;
  updatedBy?: Id;
  updatedAt?: number;
}

export interface WorldEditTarget {
  kind: string;
  placeId?: Id;
  ownerId?: Id;
  isPublic?: boolean;
  isUtility?: boolean;
  isWild?: boolean;
}

export interface EditPermissionResult {
  allowed: boolean;
  mode: MpPolicyMode;
  requiresGuard: boolean;
  incursConsequence: boolean;
  reason?: string;
  guardWarning?: string;
}

const DEFAULT_POLICY: MpPolicyState = { mode: 'law-plot' };

export function mpPolicyOf(world: World): MpPolicyState {
  const raw = world.flags[MP_POLICY_FLAG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_POLICY;
  const obj = raw as Partial<MpPolicyState>;
  const mode: MpPolicyMode = obj.mode === 'coop-shared' || obj.mode === 'free-edit' ? obj.mode : 'law-plot';
  return {
    mode,
    ...(obj.coOwners ? { coOwners: obj.coOwners } : {}),
    ...(obj.tabletop ? { tabletop: obj.tabletop } : {}),
    ...(obj.updatedBy ? { updatedBy: obj.updatedBy } : {}),
    ...(obj.updatedAt !== undefined ? { updatedAt: obj.updatedAt } : {}),
  };
}

const VALID_CLOCKS = new Set<number>([0, 30, 60, 120]);
const VALID_CENSOR_STYLES = new Set<CardCensorStyle>(['classic-back', 'pixel-blur', 'frosted-bar', 'custom-pack']);

function normalizeTabletopPolicy(raw: Partial<MpTabletopPolicy> | undefined): MpTabletopPolicy {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MP_TABLETOP_POLICY };
  const turnClockSec =
    typeof raw.turnClockSec === 'number' && VALID_CLOCKS.has(raw.turnClockSec)
      ? (raw.turnClockSec as 0 | 30 | 60 | 120)
      : DEFAULT_MP_TABLETOP_POLICY.turnClockSec;
  const timeoutPolicy: TabletopTimeoutPolicy = raw.timeoutPolicy === 'forfeit' ? 'forfeit' : 'auto-play';
  const defaultCardCensorStyle: CardCensorStyle =
    raw.defaultCardCensorStyle && VALID_CENSOR_STYLES.has(raw.defaultCardCensorStyle)
      ? raw.defaultCardCensorStyle
      : DEFAULT_MP_TABLETOP_POLICY.defaultCardCensorStyle;
  return {
    disablePvpAutoplay: typeof raw.disablePvpAutoplay === 'boolean' ? raw.disablePvpAutoplay : DEFAULT_MP_TABLETOP_POLICY.disablePvpAutoplay,
    disablePvpHints: typeof raw.disablePvpHints === 'boolean' ? raw.disablePvpHints : DEFAULT_MP_TABLETOP_POLICY.disablePvpHints,
    allowPveAssist: typeof raw.allowPveAssist === 'boolean' ? raw.allowPveAssist : DEFAULT_MP_TABLETOP_POLICY.allowPveAssist,
    turnClockSec,
    timeoutPolicy,
    allowCashStakes: typeof raw.allowCashStakes === 'boolean' ? raw.allowCashStakes : DEFAULT_MP_TABLETOP_POLICY.allowCashStakes,
    spectatorsSeeHoleCards:
      typeof raw.spectatorsSeeHoleCards === 'boolean' ? raw.spectatorsSeeHoleCards : DEFAULT_MP_TABLETOP_POLICY.spectatorsSeeHoleCards,
    defaultCardCensorStyle,
  };
}

function isDefaultTabletopPolicy(p: MpTabletopPolicy): boolean {
  return (
    p.disablePvpAutoplay === DEFAULT_MP_TABLETOP_POLICY.disablePvpAutoplay &&
    p.disablePvpHints === DEFAULT_MP_TABLETOP_POLICY.disablePvpHints &&
    p.allowPveAssist === DEFAULT_MP_TABLETOP_POLICY.allowPveAssist &&
    p.turnClockSec === DEFAULT_MP_TABLETOP_POLICY.turnClockSec &&
    p.timeoutPolicy === DEFAULT_MP_TABLETOP_POLICY.timeoutPolicy &&
    p.allowCashStakes === DEFAULT_MP_TABLETOP_POLICY.allowCashStakes &&
    p.spectatorsSeeHoleCards === DEFAULT_MP_TABLETOP_POLICY.spectatorsSeeHoleCards &&
    p.defaultCardCensorStyle === DEFAULT_MP_TABLETOP_POLICY.defaultCardCensorStyle
  );
}

/** Read effective tabletop PvP fairness & card privacy rules (defaults when absent). */
export function mpTabletopPolicyOf(world: World): MpTabletopPolicy {
  return normalizeTabletopPolicy(mpPolicyOf(world).tabletop);
}

/** Update tabletop PvP fairness & card privacy rules via replayable `world.mp-policy`. */
export function setMpTabletopPolicy(game: Game, patch: Partial<MpTabletopPolicy>, actorId?: Id): void {
  const next = normalizeTabletopPolicy({ ...mpTabletopPolicyOf(game.world), ...patch });
  game.emit('world.mp-policy', {
    tabletop: next,
    ...(actorId !== undefined ? { updatedBy: actorId } : {}),
  });
}

/** Check whether Autoplay or Move Hints/Lessons are permitted under current `mp-policy` rules. */
export function isTabletopAssistAllowed(world: World, opts: { isPvp: boolean; kind: 'autoplay' | 'hint' }): boolean {
  const p = mpTabletopPolicyOf(world);
  if (opts.isPvp) return opts.kind === 'autoplay' ? !p.disablePvpAutoplay : !p.disablePvpHints;
  return p.allowPveAssist;
}

export function isCoOwnerOf(world: World, targetId: string, actorId: Id): boolean {
  const list = mpPolicyOf(world).coOwners?.[targetId];
  return Array.isArray(list) && list.includes(actorId);
}

export function setMpPolicy(game: Game, patch: { mode?: MpPolicyMode; coOwners?: Record<string, Id[]>; actorId?: Id }): void {
  game.emit('world.mp-policy', {
    ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
    ...(patch.coOwners !== undefined ? { coOwners: patch.coOwners } : {}),
    ...(patch.actorId !== undefined ? { updatedBy: patch.actorId } : {}),
  });
}

export function addCoOwner(game: Game, targetId: string, actorId: Id, by?: Id): void {
  const cur = mpPolicyOf(game.world);
  const nextCo = { ...(cur.coOwners ?? {}) };
  const list = new Set(nextCo[targetId] ?? []);
  list.add(actorId);
  nextCo[targetId] = [...list];
  setMpPolicy(game, { coOwners: nextCo, actorId: by });
}

export function removeCoOwner(game: Game, targetId: string, actorId: Id, by?: Id): void {
  const cur = mpPolicyOf(game.world);
  const existing = cur.coOwners?.[targetId];
  if (!existing?.includes(actorId)) return;
  const nextCo = { ...(cur.coOwners ?? {}) };
  const filtered = existing.filter((id) => id !== actorId);
  if (filtered.length) nextCo[targetId] = filtered;
  else delete nextCo[targetId];
  setMpPolicy(game, { coOwners: nextCo, actorId: by });
}

/**
 * Evaluate whether `actorId` may edit/break `target` under the current `world.mp-policy` and sandbox rules.
 * Returns whether an accidental-hit guard confirmation is required and whether law/owner consequences apply.
 */
export function canEditWorldTarget(game: Game, actorId: Id, target: WorldEditTarget): EditPermissionResult {
  const { world } = game;
  const mode = mpPolicyOf(world).mode;
  const actor = world.characters[actorId];

  if (sandboxRulesOf(game).freeEdit || !!actor?.flags.sandbox) {
    return { allowed: true, mode, requiresGuard: false, incursConsequence: false };
  }
  if (mode === 'free-edit') {
    return { allowed: true, mode: 'free-edit', requiresGuard: false, incursConsequence: false };
  }
  if (target.isWild) {
    return { allowed: true, mode, requiresGuard: false, incursConsequence: false };
  }

  const place = target.placeId ? world.places[target.placeId] : undefined;
  const ownsTarget =
    (!!target.ownerId && target.ownerId === actorId) ||
    (!!place && (owns(place, actorId) || actor?.homeId === place.id)) ||
    (!!target.placeId && isCoOwnerOf(world, target.placeId, actorId));
  if (ownsTarget) {
    return { allowed: true, mode, requiresGuard: false, incursConsequence: false };
  }

  if (mode === 'coop-shared' && place && !target.isUtility && !target.isPublic) {
    const ownedByPlayer = Object.values(world.characters).some((c) => c.isPlayer && (owns(place, c.id) || c.homeId === place.id));
    if (ownedByPlayer) {
      return { allowed: true, mode, requiresGuard: false, incursConsequence: false };
    }
  }

  const guardWarning = target.isUtility
    ? 'Public utility — damaging it will cause an outage and incur fines.'
    : target.isPublic
      ? 'Public property — damaging it incurs fines and dispatches repair crews.'
      : 'Someone else’s property — damaging it triggers owner and law consequences.';

  return {
    allowed: true,
    mode,
    requiresGuard: true,
    incursConsequence: true,
    reason: guardWarning,
    guardWarning,
  };
}

export function registerMpPolicy(api: ModApi): void {
  api.event<{ mode?: MpPolicyMode; coOwners?: Record<string, Id[]>; tabletop?: Partial<MpTabletopPolicy>; updatedBy?: Id }>({
    id: 'world.mp-policy',
    reduce(world, d) {
      const prev = mpPolicyOf(world);
      const mode: MpPolicyMode = d.mode ?? prev.mode;
      const rawCo = d.coOwners !== undefined ? d.coOwners : prev.coOwners;
      const cleanCo: Record<string, Id[]> = {};
      if (rawCo) {
        for (const [k, list] of Object.entries(rawCo)) {
          if (Array.isArray(list) && list.length > 0) cleanCo[k] = [...new Set(list)];
        }
      }
      const hasCo = Object.keys(cleanCo).length > 0;
      const mergedTabletop = normalizeTabletopPolicy({ ...normalizeTabletopPolicy(prev.tabletop), ...(d.tabletop ?? {}) });
      const hasCustomTabletop = !isDefaultTabletopPolicy(mergedTabletop);
      if (mode === 'law-plot' && !hasCo && !hasCustomTabletop) {
        delete world.flags[MP_POLICY_FLAG];
        return;
      }
      world.flags[MP_POLICY_FLAG] = {
        mode,
        ...(hasCo ? { coOwners: cleanCo } : {}),
        ...(hasCustomTabletop ? { tabletop: mergedTabletop } : {}),
        ...(d.updatedBy !== undefined ? { updatedBy: d.updatedBy } : prev.updatedBy !== undefined ? { updatedBy: prev.updatedBy } : {}),
        updatedAt: world.time,
      } as never;
    },
  });
}

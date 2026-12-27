// Physical position & room-aware action gating for walkable modes (3D, 2.5D, 2D Side, Angled 2D, Top-Down).
// Text and VN modes are never gated so turn-based / narrative players are never locked out.
// Pure TS, zero game.rng mutation, imports only from @lifesim/engine and local view-mode helper.

import type { Game } from '@lifesim/engine';
import { isWalkableWorldMode, type WorldViewMode } from './world-view-mode';

export interface LocationGateContext {
  worldViewMode: WorldViewMode;
  /** True when the player is on the open street / outdoors (not in an instanced interior room). */
  outdoors: boolean;
  /** Non-null when physically standing inside a walkable open-world building shell. */
  insideBuildingPlaceId?: string | null;
  insideBuildingLabel?: string | null;
  insideRoomKind?: string | null;
  insideRoomName?: string | null;
  /** True when physically standing aboard a moving vehicle / transit deck. */
  onDeck?: boolean;
  /** True when near an outdoor campfire / hearth / cooking station. */
  nearHearth?: boolean;
  /** True when near an outdoor workshop yard / forge / repair bay. */
  nearWorkshop?: boolean;
}

export interface LocationGateResult {
  allowed: boolean;
  reason?: string;
  targetHint?: string;
  requiredKind?: 'workshop' | 'kitchen' | 'bedroom' | 'bathroom' | 'workplace';
}

const WORKSHOP_ACTION_RE = /^transport\.(build|manufacture|service|repair|upgrade|paint)/i;
const COOK_ACTION_RE = /^core-life\.cook(\b|$)|^cooking\./i;
const SLEEP_ACTION_RE = /^core-life\.sleep(\b|$)/i;
const SHOWER_ACTION_RE = /^core-life\.(shower|bath|wash)(\b|$)/i;
const WORK_SHIFT_RE = /^work\.(shift|clock-in|work)(\b|$)/i;

const WORKSHOP_TAGS = new Set(['workshop', 'garage', 'smithy', 'forge', 'factory', 'mechanic', 'repair', 'yard', 'artificer', 'maker']);
const KITCHEN_TAGS = new Set(['kitchen', 'home', 'cafe', 'bakery', 'restaurant', 'diner', 'hearth', 'tavern', 'inn', 'galley']);
const SLEEP_TAGS = new Set(['bedroom', 'home', 'inn', 'hotel', 'suite', 'quarters', 'bunk', 'camp']);
const BATH_TAGS = new Set(['bathroom', 'washroom', 'bath', 'spa', 'shower', 'clinic', 'home', 'locker']);

function hasTag(tags: readonly string[], set: ReadonlySet<string>): boolean {
  return tags.some((t) => set.has(t.toLowerCase()));
}

function roomMatches(kind: string | null | undefined, name: string | null | undefined, set: ReadonlySet<string>): boolean {
  const k = (kind ?? '').toLowerCase();
  const n = (name ?? '').toLowerCase();
  if (k && set.has(k)) return true;
  for (const word of set) if (n.includes(word)) return true;
  return false;
}

function findMatchingPlaceLabel(game: Game, tags: ReadonlySet<string>): string | undefined {
  const match = Object.values(game.world.places).find((p) => hasTag(p.tags, tags));
  return match?.name;
}

function describeWhere(game: Game, ctx: LocationGateContext): string {
  if (ctx.onDeck) return 'aboard a moving vehicle';
  if (ctx.insideBuildingLabel) return `inside ${ctx.insideBuildingLabel}`;
  if (!ctx.outdoors) {
    const place = game.world.places[game.player.location];
    return `in ${ctx.insideRoomName ?? place?.name ?? 'this room'}`;
  }
  const place = game.world.places[game.player.location];
  return place ? `outdoors at ${place.name}` : 'outdoors on the street';
}

/**
 * Evaluate whether `actionId` can be invoked from the player's current physical location in walkable modes.
 * Always allows in non-walkable (`text` / `vn`) modes.
 */
export function evaluateActionLocationGate(game: Game, actionId: string, ctx: LocationGateContext): LocationGateResult {
  if (!isWalkableWorldMode(ctx.worldViewMode)) return { allowed: true };

  const placeId = ctx.insideBuildingPlaceId ?? (!ctx.outdoors ? game.player.location : null);
  const activePlace = placeId ? game.world.places[placeId] : null;
  const activeTags = activePlace?.tags ?? [];
  const physicallyIndoors = !ctx.outdoors || !!ctx.insideBuildingPlaceId;
  const where = describeWhere(game, ctx);

  // 1. Workshop / vehicle assembly / service actions
  if (WORKSHOP_ACTION_RE.test(actionId)) {
    const ok =
      !ctx.onDeck &&
      (ctx.nearWorkshop ||
        (physicallyIndoors && (roomMatches(ctx.insideRoomKind, ctx.insideRoomName, WORKSHOP_TAGS) || hasTag(activeTags, WORKSHOP_TAGS))));
    if (!ok) {
      const hint = findMatchingPlaceLabel(game, WORKSHOP_TAGS);
      return {
        allowed: false,
        requiredKind: 'workshop',
        reason: `Requires a workshop or garage — you are currently ${where}.`,
        ...(hint ? { targetHint: `Head to ${hint}` } : { targetHint: 'Walk into a workshop, garage, or smithy' }),
      };
    }
    return { allowed: true };
  }

  // 2. Cooking actions
  if (COOK_ACTION_RE.test(actionId)) {
    const ok =
      !ctx.onDeck &&
      (ctx.nearHearth ||
        (physicallyIndoors && (roomMatches(ctx.insideRoomKind, ctx.insideRoomName, KITCHEN_TAGS) || hasTag(activeTags, KITCHEN_TAGS))));
    if (!ok) {
      const hint = findMatchingPlaceLabel(game, KITCHEN_TAGS);
      return {
        allowed: false,
        requiredKind: 'kitchen',
        reason: `Requires a kitchen or hearth — you are currently ${where}.`,
        ...(hint ? { targetHint: `Head to ${hint}` } : { targetHint: 'Step inside a kitchen or beside a campfire' }),
      };
    }
    return { allowed: true };
  }

  // 3. Sleep actions
  if (SLEEP_ACTION_RE.test(actionId)) {
    const ok =
      !ctx.onDeck &&
      (ctx.nearHearth || (physicallyIndoors && (roomMatches(ctx.insideRoomKind, ctx.insideRoomName, SLEEP_TAGS) || hasTag(activeTags, SLEEP_TAGS))));
    if (!ok) {
      const hint = findMatchingPlaceLabel(game, SLEEP_TAGS);
      return {
        allowed: false,
        requiredKind: 'bedroom',
        reason: `Requires a bed or shelter — you are currently ${where}.`,
        ...(hint ? { targetHint: `Head to ${hint}` } : { targetHint: 'Go inside your home or an inn' }),
      };
    }
    return { allowed: true };
  }

  // 4. Shower / bath actions
  if (SHOWER_ACTION_RE.test(actionId)) {
    const ok = !ctx.onDeck && physicallyIndoors && (roomMatches(ctx.insideRoomKind, ctx.insideRoomName, BATH_TAGS) || hasTag(activeTags, BATH_TAGS));
    if (!ok) {
      const hint = findMatchingPlaceLabel(game, BATH_TAGS);
      return {
        allowed: false,
        requiredKind: 'bathroom',
        reason: `Requires a bathroom or bathhouse — you are currently ${where}.`,
        ...(hint ? { targetHint: `Head to ${hint}` } : { targetHint: 'Step inside a bathroom or spa' }),
      };
    }
    return { allowed: true };
  }

  // 5. Work shift actions (require being inside a building when physically walking outside)
  if (WORK_SHIFT_RE.test(actionId)) {
    if (ctx.onDeck || (!physicallyIndoors && !ctx.nearWorkshop)) {
      return {
        allowed: false,
        requiredKind: 'workplace',
        reason: `Step inside your workplace to start a shift — you are currently ${where}.`,
        targetHint: 'Walk through the entrance door of your workplace',
      };
    }
  }

  return { allowed: true };
}

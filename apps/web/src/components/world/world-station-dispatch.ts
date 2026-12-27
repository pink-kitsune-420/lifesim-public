import { dirtyDishesAt, washKitchenDishes } from '@lifesim/bundled';
import { session } from '../../lib/session.svelte';
import { ui } from '../../lib/ui.svelte';
import { completeActivityStation, launchActivityStation, seatActorAtStation, type ActivityStation } from '../../lib/world/activity-stations';
import { worldMultiplayer } from '../../lib/world/multiplayer-client';
import type { WorldController, WorldPosture } from '../../lib/world/world-controller';

export interface DispatchWorldStationOptions {
  onPosture?: (posture: WorldPosture) => void;
  onNotice?: (message: string) => void;
  onHairStation?: (kind: 'grooming' | 'clinic-hair') => void;
}

function tryPerformStationAction(pattern: RegExp): boolean {
  const g = session.game;
  if (!g) return false;
  const match = g.options(g.player.id).find((o) => o.enabled && (pattern.test(o.actionId) || pattern.test(o.label)));
  if (!match) return false;
  void session.perform(match.key);
  return true;
}

/**
 * Shared station dispatcher used by 3D, 2.5D, 2D Side, and Top-Down stages so every
 * walkable view invokes the exact same simulation actions and stages.
 */
export function dispatchWorldStation(worldCtrl: WorldController | null, station: ActivityStation, opts: DispatchWorldStationOptions = {}): void {
  const g = session.game;
  if (!g || !worldCtrl) return;
  // At a table: take the chair, facing it.
  if (station.yaw !== undefined && station.posture === 'sit') worldCtrl.sitAt(station.x, station.z, station.yaw);
  else seatActorAtStation(worldCtrl, station);
  opts.onPosture?.(station.posture);

  if (station.kind === 'cooking') {
    ui.open('kitchen', null);
    return;
  }
  if (station.kind === 'sleep') {
    if (!tryPerformStationAction(/\b(sleep|nap|bed|rest)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'wash') {
    if (!tryPerformStationAction(/\b(shower|wash|bath|hygiene|freshen)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'toilet') {
    if (!tryPerformStationAction(/\b(toilet|bathroom|relief|latrine|privy)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'course') {
    if (!tryPerformStationAction(/\b(study|read|write|course|learn|research)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'shop') {
    ui.open('shop', null);
    return;
  }
  if (station.kind === 'dishwash') {
    const dirtyCount = Math.max(0, dirtyDishesAt(g, g.player.location));
    ui.openStage({
      kind: 'dishwash',
      dirtyCount,
      onScrubComplete: () => {
        session.mutate((game) => {
          washKitchenDishes(game, game.player.id, game.player.location, { scrubbed: true });
        });
        ui.closeStage();
      },
      onQuickWash: () => {
        session.mutate((game) => {
          washKitchenDishes(game, game.player.id, game.player.location, { scrubbed: false });
        });
        ui.closeStage();
      },
    });
    return;
  }
  if (station.kind === 'workout') {
    ui.open('train', null);
    return;
  }
  if (station.kind === 'grooming' || station.kind === 'clinic-hair') {
    if (opts.onHairStation) opts.onHairStation(station.kind);
    else ui.open('health', null);
    return;
  }
  if (station.kind === 'minigame' && station.minigameSpec) {
    ui.openStage({
      kind: 'minigame',
      spec: station.minigameSpec,
      optionLabel: station.label,
      onComplete: (score, autoCompleted) => {
        session.mutate((game) => {
          completeActivityStation(game, station, score, autoCompleted);
        });
        opts.onNotice?.(`Completed ${station.label} (${Math.round(score)}%)`);
      },
    });
    return;
  }

  // Board & card tables (Chess, Checkers, Poker, Solitaire)
  session.mutate((game) => {
    launchActivityStation(game, station, {
      companionId: null,
      multiplayerRoomId: worldMultiplayer.connected ? station.tableId : null,
    });
  });
  if (worldMultiplayer.connected && station.tableId && (station.kind === 'chess' || station.kind === 'checkers' || station.kind === 'poker')) {
    worldMultiplayer.joinTable(station.tableId, station.kind);
  }
}

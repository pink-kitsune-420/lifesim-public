import {
  activeCookSlotsAt,
  carriedPlateOf,
  carryWalkedPlateToTable,
  clearActiveTabletopGame,
  dirtyDishesAt,
  interactionModeOf,
  kitchenEraLabelsOf,
  kitchenLiveOf,
  openFridgeLive,
  openKitchenPickerLive,
  resolveWorldProfile,
  resumeKitchenCookSlot,
  startBedLive,
  startCafeBarLive,
  startCouchLive,
  startDeskLive,
  startGroomingLive,
  startKitchenStove,
  startLaundryLive,
  startLiveInteraction,
  startSinkDishwashLive,
  startTabletopSession,
  startTidyLive,
  startWardrobeLive,
  startWorkoutLive,
  startWorkstationLive,
  stepTidyLive,
  stepWorkstationLive,
  storeCatalogForPlace,
  washKitchenDishes,
  type CouchPropKind,
  type LiveStationKind,
  type SeatFurnitureKind,
  type TabletopGameKind,
} from '@lifesim/bundled';
import { ADULT_AGE } from '@lifesim/engine';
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

interface LiveSessionHooks {
  onFinish?: () => void;
  onOpenClassic?: () => void;
  onHairStation?: () => void;
}

const sessionHooks = new Map<string, LiveSessionHooks>();

export function takeLiveSessionHooks(sessionId: string): LiveSessionHooks | undefined {
  const h = sessionHooks.get(sessionId);
  if (h) sessionHooks.delete(sessionId);
  return h;
}

export function peekLiveSessionHooks(sessionId: string): LiveSessionHooks | undefined {
  return sessionHooks.get(sessionId);
}

function tryPerformStationAction(pattern: RegExp): boolean {
  const g = session.game;
  if (!g) return false;
  const match = g.options(g.player.id).find((o) => o.enabled && (pattern.test(o.actionId) || pattern.test(o.label)));
  if (!match) return false;
  void session.perform(match.key);
  return true;
}

function openClassicStation(station: ActivityStation, opts: DispatchWorldStationOptions): void {
  const g = session.game;
  if (!g) return;
  if (station.kind === 'fridge' || station.kind === 'cooking') {
    ui.open('kitchen', null);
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
  if (station.kind === 'workout') {
    ui.open('train', null);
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
  if (station.kind === 'wardrobe') {
    ui.open('storage', null, { id: 'closet' });
    return;
  }
  if (station.kind === 'laundry') {
    if (!tryPerformStationAction(/\b(laundry|wash clothes|fold)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'couch') {
    if (!tryPerformStationAction(/\b(unwind|watch tv|tv|relax)\b/i)) ui.open('act', null);
    return;
  }
  if (station.kind === 'tidy') {
    session.mutate((game) => {
      stepTidyLive(game, game.player.id, { finish: true });
    });
    opts.onNotice?.('Room swept tidy.');
    return;
  }
  if (station.kind === 'cafe-bar') {
    ui.open('shop', null);
    return;
  }
  if (station.kind === 'workstation') {
    session.mutate((game) => {
      startWorkstationLive(game, game.player.id, { playMode: 'managed' });
      stepWorkstationLive(game, game.player.id, { finish: true });
    });
    opts.onNotice?.('Completed workstation batch.');
  }
}

function liveKindFor(kind: ActivityStation['kind']): LiveStationKind | null {
  switch (kind) {
    case 'cooking':
      return 'kitchen-stove';
    case 'dishwash':
      return 'kitchen-sink';
    case 'sleep':
      return 'bed';
    case 'wash':
    case 'toilet':
      return 'grooming';
    case 'course':
      return 'desk';
    case 'workout':
      return 'workout';
    case 'minigame':
      return 'minigame';
    default:
      return null;
  }
}

/**
 * Shared station dispatcher used by 3D, 2.5D, 2D Side, and Top-Down stages so every
 * walkable view respects `interaction.mode` (`live` | `classic` | `quick`) and invokes
 * the exact same simulation actions without hijacking spatial views with text-mode modals.
 */
export function dispatchWorldStation(worldCtrl: WorldController | null, station: ActivityStation, opts: DispatchWorldStationOptions = {}): void {
  const g = session.game;
  if (!g || !worldCtrl) return;
  if (station.yaw !== undefined && station.posture === 'sit') worldCtrl.sitAt(station.x, station.z, station.yaw);
  else seatActorAtStation(worldCtrl, station);
  opts.onPosture?.(station.posture);

  if (station.kind === 'shop') {
    const hasCatalog =
      storeCatalogForPlace(g, g.player.location).length > 0 || g.options(g.player.id).some((o) => o.listed && o.category === 'Shop' && !o.target);
    if (hasCatalog) ui.open('shop', null);
    else ui.open('act', null, { path: ['Do'] });
    return;
  }
  if (station.kind === 'clinic-hair') {
    if (opts.onHairStation) opts.onHairStation(station.kind);
    else ui.open('health', null);
    return;
  }

  const mode = interactionModeOf(g);

  // Slice 10: Home Living, Grooming, Wardrobe, Laundry, Tidy & Couch In-World
  const isHomeDomain =
    station.kind === 'sleep' ||
    station.kind === 'wash' ||
    station.kind === 'toilet' ||
    station.kind === 'grooming' ||
    station.kind === 'wardrobe' ||
    station.kind === 'laundry' ||
    station.kind === 'tidy' ||
    station.kind === 'couch';
  if (isHomeDomain) {
    if (station.kind === 'grooming' && mode === 'classic') {
      if (opts.onHairStation) opts.onHairStation('grooming');
      else ui.open('health', null);
      return;
    }
    if (mode === 'classic') {
      openClassicStation(station, opts);
      return;
    }
    if (mode === 'quick') {
      if (station.kind === 'sleep') {
        if (!tryPerformStationAction(/\b(sleep|nap|bed|rest)\b/i)) openClassicStation(station, opts);
      } else if (station.kind === 'wash') {
        if (!tryPerformStationAction(/\b(shower|wash|bath|hygiene|freshen)\b/i)) openClassicStation(station, opts);
      } else if (station.kind === 'toilet') {
        if (!tryPerformStationAction(/\b(toilet|bathroom|relief|latrine|privy)\b/i)) openClassicStation(station, opts);
      } else if (station.kind === 'grooming') {
        if (!tryPerformStationAction(/\b(groom|freshen|get ready)\b/i)) opts.onHairStation?.('grooming');
      } else {
        openClassicStation(station, opts);
      }
      return;
    }
    const player = worldCtrl.getPlayer();
    const coords = {
      x: station.x,
      y: player.y,
      z: station.z,
      ...(station.yaw !== undefined ? { yaw: station.yaw } : {}),
      ...(player.roomId ? { roomId: player.roomId } : {}),
    };
    const lbl = station.label.toLowerCase();
    const inferredSeatKind: SeatFurnitureKind = lbl.includes('armchair')
      ? 'armchair'
      : lbl.includes('stool')
        ? 'stool'
        : lbl.includes('bench')
          ? 'bench'
          : lbl.includes('chair')
            ? 'chair'
            : lbl.includes('bath') || lbl.includes('tub')
              ? 'bath'
              : lbl.includes('shower')
                ? 'shower'
                : station.kind === 'sleep'
                  ? 'bed'
                  : 'sofa';
    // If carrying a plate and clicking any dining chair/seat, sit IN THAT chair with the plate on the table in front of you!
    if (station.kind === 'couch' && carriedPlateOf(g.world, g.player.id)) {
      session.mutate((game) => {
        carryWalkedPlateToTable(game, game.player.id, { x: station.x, z: station.z });
      });
      opts.onNotice?.(`Sat at ${station.label} with your meal.`);
      return;
    }
    const roomProps = worldCtrl.getCurrentRoomProps();
    const invEntries = Object.entries(g.player.inventory).filter(([, qty]) => qty > 0);
    const hasBookItem = invEntries.some(([id]) => {
      const def = g.content.items.get(id);
      return Boolean(def?.tags?.includes('book') || /book|novel|journal/i.test(id) || (def?.label && /book|novel|journal/i.test(def.label)));
    });
    const hasDrinkItem = invEntries.some(([id]) => {
      const def = g.content.items.get(id);
      return Boolean(def?.tags?.includes('drink') || /mug|coffee|tea|cup|drink/i.test(id) || (def?.label && /mug|coffee|tea|drink/i.test(def.label)));
    });
    const era = resolveWorldProfile(g.world).eraFamily;
    const availableProps: CouchPropKind[] = [];
    if (roomProps.some((p) => p.kind === 'tv')) availableProps.push('tv');
    if (hasBookItem || roomProps.some((p) => p.kind === 'bookcase')) availableProps.push('book');
    if (hasDrinkItem) availableProps.push('mug');
    if (era === 'modern' || era === 'scifi') availableProps.push('phone');
    session.mutate((game) => {
      if (station.kind === 'sleep') startBedLive(game, game.player.id, { ...coords, seatKind: 'bed' });
      else if (station.kind === 'wash') {
        const isSink = lbl.includes('sink') || lbl.includes('basin') || lbl.includes('vanity') || lbl === 'wash up';
        if (isSink) {
          startGroomingLive(game, game.player.id, { ...coords, activity: 'sink' });
        } else {
          const isBath = lbl.includes('bath') || lbl.includes('tub');
          startGroomingLive(game, game.player.id, { ...coords, activity: isBath ? 'bath' : 'shower', seatKind: isBath ? 'bath' : 'shower' });
        }
      } else if (station.kind === 'toilet') startGroomingLive(game, game.player.id, { ...coords, activity: 'toilet', seatKind: 'toilet' });
      else if (station.kind === 'grooming') {
        startGroomingLive(game, game.player.id, { ...coords, activity: lbl.includes('mirror') ? 'mirror' : 'sink' });
      } else if (station.kind === 'wardrobe') startWardrobeLive(game, game.player.id, coords);
      else if (station.kind === 'laundry') startLaundryLive(game, game.player.id, coords);
      else if (station.kind === 'tidy') startTidyLive(game, game.player.id, coords);
      else if (station.kind === 'couch') startCouchLive(game, game.player.id, { ...coords, seatKind: inferredSeatKind, availableProps });
    });
    const started = g.world.flags.liveInteractions as Record<string, { id: string }> | undefined;
    const liveId = started?.[g.player.id]?.id;
    if (liveId) {
      sessionHooks.set(liveId, {
        onOpenClassic: () => {
          if (station.kind === 'grooming' && opts.onHairStation) opts.onHairStation('grooming');
          else openClassicStation(station, opts);
        },
        ...(station.kind === 'grooming' && opts.onHairStation ? { onHairStation: () => opts.onHairStation!('grooming') } : {}),
      });
    }
    opts.onNotice?.(`${station.label} — Live mode (Esc to exit).`);
    return;
  }

  // Slice 11: Work, Crafting, Cafe/Shop Counter, Desk & Gym Stations In-World
  const isWorkDomain = station.kind === 'workstation' || station.kind === 'cafe-bar' || station.kind === 'course' || station.kind === 'workout';
  if (isWorkDomain && mode === 'live') {
    const player = worldCtrl.getPlayer();
    const coords = {
      x: station.x,
      y: player.y,
      z: station.z,
      ...(station.yaw !== undefined ? { yaw: station.yaw } : {}),
      ...(player.roomId ? { roomId: player.roomId } : {}),
    };
    session.mutate((game) => {
      if (station.kind === 'workstation') startWorkstationLive(game, game.player.id, coords);
      else if (station.kind === 'cafe-bar') {
        startCafeBarLive(game, game.player.id, { ...coords, mode: station.id.endsWith(':clerk-till') ? 'shop-clerk' : 'barista' });
      } else if (station.kind === 'course') startDeskLive(game, game.player.id, coords);
      else if (station.kind === 'workout') startWorkoutLive(game, game.player.id, coords);
    });
    const started = g.world.flags.liveInteractions as Record<string, { id: string }> | undefined;
    const liveId = started?.[g.player.id]?.id;
    if (liveId) {
      sessionHooks.set(liveId, {
        onOpenClassic: () => openClassicStation(station, opts),
      });
    }
    opts.onNotice?.(`${station.label} — Live mode (Esc to exit).`);
    return;
  }
  if (isWorkDomain && mode === 'classic') {
    openClassicStation(station, opts);
    return;
  }

  // Hero Kitchen & Food loop: Fridge opens directly; Cook opens "Where & What to Cook" picker (zero presumptuous fridge walk!)
  if (station.kind === 'fridge' || station.kind === 'cooking') {
    if (mode === 'classic') {
      ui.open('kitchen', null);
      return;
    }
    if (mode === 'quick') {
      if (!tryPerformStationAction(/\b(cook|meal|snack|eat)\b/i)) ui.open('kitchen', null);
      return;
    }
    session.mutate((game) => {
      const existing = kitchenLiveOf(game.world, game.player.id);
      if (station.kind === 'fridge') {
        openFridgeLive(game, game.player.id, game.player.location);
      } else {
        const parked = activeCookSlotsAt(game.world, game.player.location);
        if (parked.length > 0) {
          resumeKitchenCookSlot(game, game.player.id, game.player.location, parked[0]!.slotId);
        } else if (existing && existing.pickedItems.length > 0) {
          startKitchenStove(game, game.player.id);
        } else {
          openKitchenPickerLive(game, game.player.id, game.player.location);
        }
      }
    });
    const started = g.world.flags.liveInteractions as Record<string, { id: string }> | undefined;
    const liveId = started?.[g.player.id]?.id;
    if (liveId) {
      sessionHooks.set(liveId, {
        onOpenClassic: () => openClassicStation(station, opts),
      });
    }
    const curStage = kitchenLiveOf(g.world, g.player.id)?.stage;
    const noticeLabel =
      curStage === 'stove' ? station.label : curStage === 'fridge' ? kitchenEraLabelsOf(g.world).coldStorage : 'What would you like to cook?';
    opts.onNotice?.(`${noticeLabel} — choose ingredients or cooking style (Esc to close).`);
    return;
  }

  // Multi-step in-world Dishwashing at the real kitchen sink / washbasin (Live mode)
  if (station.kind === 'dishwash' && mode === 'live') {
    session.mutate((game) => {
      startSinkDishwashLive(game, game.player.id, game.player.location);
    });
    const started = g.world.flags.liveInteractions as Record<string, { id: string }> | undefined;
    const liveId = started?.[g.player.id]?.id;
    if (liveId) {
      sessionHooks.set(liveId, {
        onOpenClassic: () => openClassicStation(station, opts),
      });
    }
    opts.onNotice?.(`${kitchenEraLabelsOf(g.world).sink} — step-by-step dishwashing (Esc to close).`);
    return;
  }

  const liveKind = liveKindFor(station.kind);

  const finishStation = () => {
    if (station.kind === 'dishwash') {
      session.mutate((game) => {
        washKitchenDishes(game, game.player.id, game.player.location, { scrubbed: true });
      });
      opts.onNotice?.('Dishes washed cleanly.');
      return;
    }
    if (station.kind === 'minigame' && station.minigameSpec) {
      session.mutate((game) => {
        completeActivityStation(game, station, 85, mode === 'quick');
      });
      opts.onNotice?.(`Completed ${station.label}.`);
      return;
    }
    if (station.kind === 'cooking') {
      if (!tryPerformStationAction(/\b(cook|meal|snack|eat)\b/i)) ui.open('kitchen', null);
      else opts.onNotice?.(`Finished cooking at ${station.label}.`);
      return;
    }
    if (station.kind === 'workout') {
      if (!tryPerformStationAction(/\b(workout|exercise|train|run|stretch)\b/i)) ui.open('train', null);
      else opts.onNotice?.(`Finished workout at ${station.label}.`);
      return;
    }
    openClassicStation(station, opts);
  };

  if (liveKind && mode === 'live') {
    const player = worldCtrl.getPlayer();
    const roomId = player.roomId;
    let startedId = '';
    session.mutate((game) => {
      const s = startLiveInteraction(game, {
        actorId: game.player.id,
        stationKind: liveKind,
        stationId: station.id ?? `${station.kind}:${Math.round(station.x * 10)}:${Math.round(station.z * 10)}`,
        label: station.label,
        placeId: game.player.location,
        ...(roomId ? { roomId } : {}),
        x: station.x,
        y: player.y,
        z: station.z,
        ...(station.yaw !== undefined ? { yaw: station.yaw } : {}),
      });
      startedId = s.id;
    });
    if (startedId) {
      sessionHooks.set(startedId, {
        onFinish: finishStation,
        onOpenClassic: () => openClassicStation(station, opts),
      });
    }
    opts.onNotice?.(`${station.label} — Live mode (Esc to exit).`);
    return;
  }

  if (liveKind && mode === 'quick') {
    finishStation();
    return;
  }

  if (liveKind && mode === 'classic') {
    openClassicStation(station, opts);
    return;
  }

  // Board & card tables (Chess, Checkers, Poker, Solitaire, and custom JSON board-rules).
  const isTabletop = station.kind === 'chess' || station.kind === 'checkers' || station.kind === 'poker' || station.kind === 'solitaire';
  const mpRoomId = worldMultiplayer.connected && station.tableId ? station.tableId : null;
  const adultCompanion = isTabletop
    ? (g.presentAt(g.player.location, g.player.id).find((c) => !c.isPlayer && (typeof c.age !== 'number' || c.age >= ADULT_AGE))?.id ?? null)
    : null;

  session.mutate((game) => {
    if (isTabletop) clearActiveTabletopGame(game);
    launchActivityStation(game, station, {
      companionId: adultCompanion,
      multiplayerRoomId: mpRoomId,
    });
    if (isTabletop && mode === 'live') {
      const player = worldCtrl.getPlayer();
      const ttKind = station.kind as TabletopGameKind;
      startTabletopSession(game, {
        actorId: game.player.id,
        tableId: station.tableId ?? station.id ?? `${station.kind}:${Math.round(station.x * 10)}:${Math.round(station.z * 10)}`,
        gameKind: ttKind,
        title: ttKind === 'chess' ? 'Chess' : ttKind === 'checkers' ? 'Checkers' : ttKind === 'poker' ? 'Poker (Hold’em)' : 'Solitaire',
        companionId: adultCompanion,
        multiplayerRoomId: mpRoomId,
        placeId: game.player.location,
        ...(player.roomId ? { roomId: player.roomId } : {}),
        x: station.x,
        y: player.y,
        z: station.z,
        ...(station.yaw !== undefined ? { yaw: station.yaw } : {}),
      });
    }
  });
  if (isTabletop && mode === 'live') {
    opts.onNotice?.(`${station.label} — live tabletop (Esc to stand up).`);
  }
  if (worldMultiplayer.connected && station.tableId && (station.kind === 'chess' || station.kind === 'checkers' || station.kind === 'poker')) {
    worldMultiplayer.joinTable(station.tableId, station.kind);
  }
}

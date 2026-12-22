import {
  BUILTIN_MINIGAMES,
  applyMinigameOutcome,
  checkersRules,
  chessRules,
  startBoard,
  startPoker,
  type MinigameMechanic,
  type MinigameOutcome,
  type MinigameSpec,
} from '@lifesim/bundled';
import type { Game, Place, RoomDef } from '@lifesim/engine';
import type { InteriorZone, WorldController, WorldPosture } from './world-controller';

export type ActivityStationKind =
  'cooking' | 'dishwash' | 'workout' | 'chess' | 'checkers' | 'poker' | 'solitaire' | 'minigame' | 'grooming' | 'clinic-hair';

export type StationFurnitureType = 'stove' | 'sink' | 'mat' | 'game-table' | 'card-table' | 'desk' | 'couch' | 'bed';

export interface ActivityStation {
  id: string;
  roomId: string;
  spotId?: string;
  label: string;
  kind: ActivityStationKind;
  furnitureType: StationFurnitureType;
  x: number;
  z: number;
  radiusM: number;
  posture: WorldPosture;
  mechanic?: MinigameMechanic;
  minigameSpec?: MinigameSpec;
  tableId?: string;
  seats: number;
}

const MECHANICS: readonly MinigameMechanic[] = ['precision', 'breath', 'focus', 'sequence', 'memory', 'sort', 'rhythm', 'observe'];

function minigameForMechanic(mechanic: MinigameMechanic): MinigameSpec {
  return BUILTIN_MINIGAMES.find((m) => m.mechanic === mechanic) ?? BUILTIN_MINIGAMES[0]!;
}

/**
 * Bind LifeSim's reusable minigames, board/card games, and station activities
 * to walkable 3D/2.5D furniture stations inside an instanced room.
 */
export function buildRoomActivityStations(place: Place, room: RoomDef, zone: InteriorZone): ActivityStation[] {
  const stations: ActivityStation[] = [];
  const w = zone.space.width;
  const d = zone.space.depth;
  const kind = room.kind;

  const add = (partial: Omit<ActivityStation, 'roomId'>) => {
    const safe = zone.clampPosition(partial.x, partial.z, 0.25);
    stations.push({ ...partial, roomId: room.id, x: safe.x, z: safe.z });
  };

  if (kind === 'kitchen' || room.id === 'kitchen') {
    add({
      id: `${room.id}:stove`,
      label: 'Cook at Stove & Counter',
      kind: 'cooking',
      furnitureType: 'stove',
      x: w * 0.22,
      z: -d * 0.26,
      radiusM: 1.35,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:sink`,
      label: 'Wash Dishes at Sink',
      kind: 'dishwash',
      furnitureType: 'sink',
      x: -w * 0.22,
      z: -d * 0.26,
      radiusM: 1.35,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:prep-sort`,
      label: 'Pantry Sort Challenge',
      kind: 'minigame',
      furnitureType: 'desk',
      x: 0,
      z: d * 0.14,
      radiusM: 1.25,
      posture: 'stand',
      mechanic: 'sort',
      minigameSpec: minigameForMechanic('sort'),
      seats: 1,
    });
  } else if (kind === 'gym' || kind === 'weights' || kind === 'cardio') {
    add({
      id: `${room.id}:workout-mat`,
      label: 'Guided Workout Mat',
      kind: 'workout',
      furnitureType: 'mat',
      x: 0,
      z: 0,
      radiusM: 1.5,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:rhythm-pad`,
      label: 'Cardio Rhythm Station',
      kind: 'minigame',
      furnitureType: 'mat',
      x: -w * 0.26,
      z: d * 0.16,
      radiusM: 1.3,
      posture: 'stand',
      mechanic: 'rhythm',
      minigameSpec: minigameForMechanic('rhythm'),
      seats: 1,
    });
  } else if (kind === 'bedroom') {
    add({
      id: `${room.id}:breath-bed`,
      label: 'Rest & Mindful Breathing',
      kind: 'minigame',
      furnitureType: 'bed',
      x: w * 0.18,
      z: -d * 0.14,
      radiusM: 1.5,
      posture: 'lie',
      mechanic: 'breath',
      minigameSpec: minigameForMechanic('breath'),
      seats: 1,
    });
    add({
      id: `${room.id}:desk-study`,
      label: 'Study Desk (Focus / Memory)',
      kind: 'minigame',
      furnitureType: 'desk',
      x: -w * 0.25,
      z: -d * 0.18,
      radiusM: 1.35,
      posture: 'sit',
      mechanic: 'memory',
      minigameSpec: minigameForMechanic('memory'),
      seats: 1,
    });
  } else if (kind === 'bathroom' || kind === 'locker' || room.id === 'bathroom') {
    add({
      id: `${room.id}:vanity-grooming`,
      label: 'Sink & Razor Grooming',
      kind: 'grooming',
      furnitureType: 'sink',
      x: -w * 0.22,
      z: -d * 0.22,
      radiusM: 1.35,
      posture: 'stand',
      seats: 1,
    });
  } else if (kind === 'clinic-exam' || kind === 'clinic-waiting' || place.kind === 'clinic' || place.kind === 'hospital') {
    add({
      id: `${room.id}:clinic-hair-suite`,
      label: 'Laser & Electrolysis Care',
      kind: 'clinic-hair',
      furnitureType: 'desk',
      x: 0,
      z: -d * 0.15,
      radiusM: 1.45,
      posture: 'sit',
      seats: 1,
    });
  } else {
    // Living room / lounge / cafe / study / patio: board, card, & focus stations
    add({
      id: `${room.id}:chess-table`,
      label: 'Chess & Checkers Table',
      kind: 'chess',
      furnitureType: 'game-table',
      x: -w * 0.2,
      z: d * 0.08,
      radiusM: 1.4,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:board`,
      seats: 2,
    });
    add({
      id: `${room.id}:checkers-table`,
      label: 'Checkers Seat',
      kind: 'checkers',
      furnitureType: 'game-table',
      x: -w * 0.2,
      z: d * 0.24,
      radiusM: 1.3,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:checkers`,
      seats: 2,
    });
    add({
      id: `${room.id}:card-table`,
      label: 'Poker & Solitaire Card Table',
      kind: 'poker',
      furnitureType: 'card-table',
      x: w * 0.24,
      z: d * 0.1,
      radiusM: 1.4,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:cards`,
      seats: 4,
    });
    add({
      id: `${room.id}:solitaire-seat`,
      label: 'Solo Solitaire Deck',
      kind: 'solitaire',
      furnitureType: 'card-table',
      x: w * 0.24,
      z: d * 0.26,
      radiusM: 1.25,
      posture: 'sit',
      seats: 1,
    });
    add({
      id: `${room.id}:couch-lounge`,
      label: 'Couch Focus & Observation',
      kind: 'minigame',
      furnitureType: 'couch',
      x: 0,
      z: -d * 0.22,
      radiusM: 1.45,
      posture: 'sit',
      mechanic: 'focus',
      minigameSpec: minigameForMechanic('focus'),
      seats: 2,
    });
  }

  // Ensure every room has at least one accessible minigame station bound to a real spot
  if (!stations.some((s) => s.kind === 'minigame')) {
    const idx = Math.abs(room.id.length + place.id.length) % MECHANICS.length;
    const mech = MECHANICS[idx]!;
    add({
      id: `${room.id}:universal-${mech}`,
      label: `${minigameForMechanic(mech).title}`,
      kind: 'minigame',
      furnitureType: 'desk',
      x: 0,
      z: d * 0.16,
      radiusM: 1.35,
      posture: 'sit',
      mechanic: mech,
      minigameSpec: minigameForMechanic(mech),
      seats: 1,
    });
  }

  return stations;
}

export function findNearestActivityStation(stations: readonly ActivityStation[], x: number, z: number, maxDistM = 1.6): ActivityStation | null {
  let best: ActivityStation | null = null;
  let bestDist = maxDistM;
  for (const s of stations) {
    const dist = Math.hypot(s.x - x, s.z - z);
    if (dist <= Math.min(maxDistM, s.radiusM + 0.25) && dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  return best;
}

export function seatActorAtStation(controller: WorldController, station: ActivityStation): void {
  controller.setPosture(station.posture);
}

export interface StationLaunchResult {
  kind: ActivityStationKind;
  station: ActivityStation;
  minigameSpec?: MinigameSpec;
  tableId?: string;
}

export function launchActivityStation(
  game: Game,
  station: ActivityStation,
  opts?: { companionId?: string | null; multiplayerRoomId?: string | null },
): StationLaunchResult {
  const resident = opts?.companionId ?? null;
  if (station.kind === 'chess') {
    startBoard(game, resident, chessRules, false, !!opts?.multiplayerRoomId);
  } else if (station.kind === 'checkers') {
    startBoard(game, resident, checkersRules, false, !!opts?.multiplayerRoomId);
  } else if (station.kind === 'poker') {
    startPoker(game, resident, 'holdem');
  } else if (station.kind === 'solitaire') {
    const solOpt = game.options(game.player.id, { action: 'activities.solitaire' }).find((o) => o.enabled);
    if (solOpt) game.perform(solOpt.key);
  }
  return {
    kind: station.kind,
    station,
    minigameSpec: station.minigameSpec,
    tableId: station.tableId,
  };
}

export function completeActivityStation(game: Game, station: ActivityStation, score: number, autoCompleted = false): MinigameOutcome | null {
  const spec = station.minigameSpec ?? minigameForMechanic(station.mechanic ?? 'precision');
  return applyMinigameOutcome(game, game.player.id, spec, score, autoCompleted);
}

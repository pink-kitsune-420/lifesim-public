import {
  BUILTIN_MINIGAMES,
  applyMinigameOutcome,
  checkersRules,
  chessRules,
  startBoard,
  startPoker,
  startSolitaire,
  type BoardRules,
  type FurnitureFitTag,
  type MinigameMechanic,
  type MinigameOutcome,
  type MinigameSpec,
  type WorldKitId,
} from '@lifesim/bundled';
import type { Game, Place, RoomDef } from '@lifesim/engine';
import type { InteriorZone, WorldController, WorldPosture } from './world-controller';

export type ActivityStationKind =
  | 'cooking'
  | 'fridge'
  | 'dishwash'
  | 'workout'
  | 'chess'
  | 'checkers'
  | 'poker'
  | 'solitaire'
  | 'minigame'
  | 'grooming'
  | 'wardrobe'
  | 'laundry'
  | 'couch'
  | 'tidy'
  | 'workstation'
  | 'cafe-bar'
  | 'clinic-hair'
  | 'shop'
  | 'course'
  | 'sleep'
  | 'wash'
  | 'toilet';

export type StationFurnitureType =
  'stove' | 'fridge' | 'sink' | 'mat' | 'game-table' | 'card-table' | 'desk' | 'couch' | 'bed' | 'counter' | 'console';

export interface ActivityStation {
  id: string;
  roomId: string;
  spotId?: string;
  label: string;
  kind: ActivityStationKind;
  furnitureType: StationFurnitureType;
  x: number;
  /** Optional floor height in metres for multi-storey walk-in houses. */
  y?: number;
  z: number;
  radiusM: number;
  posture: WorldPosture;
  /** Physical seat height above floor in metres (used on non-standard scaled furniture). */
  seatHeightM?: number;
  /** Ergonomic body-plan tags supported by this station's furniture. */
  fits?: readonly FurnitureFitTag[];
  mechanic?: MinigameMechanic;
  minigameSpec?: MinigameSpec;
  tableId?: string;
  seats: number;
  /** Which way someone using it faces, when the furniture decides. */
  yaw?: number;
}

export function minigameForMechanic(mechanic: MinigameMechanic): MinigameSpec {
  return BUILTIN_MINIGAMES.find((m) => m.mechanic === mechanic) ?? BUILTIN_MINIGAMES[0]!;
}

/**
 * Bind LifeSim's reusable minigames, board/card games, shop counters, and room activities
 * to walkable furniture stations using place tags and room kinds (setting-free).
 */
/** What the same spots are called where there are no ovens or sofas. Null: there is no such thing here. */
const MEDIEVAL_LABELS: Record<string, string | null> = {
  fridge: 'Open larder & root bin',
  stove: 'Cook at the hearth',
  sink: 'Scrub the pots',
  'prep-sort': 'Sort the larder',
  'workout-mat': 'Train on the mat',
  'rhythm-pad': 'Drill your footwork',
  'breath-bed': 'Lie down and breathe',
  'desk-study': 'Read by candlelight',
  'vanity-grooming': 'Basin and razor',
  bed: 'Straw mattress',
  wardrobe: 'Clothes chest',
  'shower-bath': 'Washtub & pitcher',
  'hamper-laundry': 'Laundry hamper',
  'laundry-station': 'Washtub & line',
  'home-tidy': 'Sweep hearth & floor',
  'living-focus': 'Sit by the hearth',
  workstation: 'Forge & Workbench',
  'barista-bar': 'Tavern Tap & Board',
  'clerk-till': 'Trade Counter',
  'clinic-hair-suite': null,
  'bench-observe': 'Sit and watch the world',
  'shop-counter': 'See what’s for sale',
  'bar-counter': 'Order at the board',
  'card-table': 'Card table',
  'chess-table': 'Chess and draughts',
  'study-desk': 'Writing desk',
  'couch-lounge': 'Sit by the fire',
};

/** What there is no power, or nobody left, for. */
const RUINED_LABELS: Record<string, string | null> = { 'clinic-hair-suite': null };
/** Nobody behind it. */
const SERVED = ['shop-counter', 'bar-counter', 'cafe-counter', 'barista-bar', 'clerk-till'];

export function buildRoomActivityStations(place: Place, room: RoomDef, zone: InteriorZone, kit?: WorldKitId | null): ActivityStation[] {
  const stations: ActivityStation[] = [];
  const w = zone.space.width;
  const d = zone.space.depth;
  const kind = room.kind;
  const tags = place.tags ?? [];

  const isOutdoor =
    tags.includes('outdoors') || place.kind === 'park' || kind === 'outdoors' || kind === 'yard' || kind === 'patio' || kind === 'garden';
  const isCafe = place.kind === 'cafe' || tags.includes('cafe') || tags.includes('shop:cafe');
  const isBar = place.kind === 'pub' || tags.includes('bar') || tags.includes('shop:bar');
  const isShop =
    !isCafe &&
    !isBar &&
    (place.kind === 'shop' ||
      place.kind === 'clothes-shop' ||
      place.kind === 'furniture-shop' ||
      place.kind === 'pharmacy' ||
      tags.some((t) => t.startsWith('shop:')));
  const isLibraryOrStudy = place.kind === 'library' || kind === 'study' || tags.includes('library');
  const isHome = place.kind === 'home' || tags.includes('home');

  const add = (partial: Omit<ActivityStation, 'roomId'>) => {
    const safe = zone.clampPosition(partial.x, partial.z, 0.25);
    stations.push({ ...partial, roomId: room.id, x: safe.x, z: safe.z });
  };

  // Nobody sits down among the cells for the fun of it.
  if (kind === 'dungeon') return stations;
  if (kind === 'cellar' || kind === 'crypt' || kind === 'dungeon' || kind === 'loft') {
    add({
      id: `${room.id}:rest`,
      label: kind === 'loft' ? 'Sit and look out' : 'Sit and listen',
      kind: 'couch',
      furnitureType: 'couch',
      x: w * 0.24,
      z: d * 0.24,
      radiusM: 1.2,
      posture: 'sit',
      seats: 1,
    });
  } else if (kind === 'helm') {
    add({
      id: `${room.id}:course`,
      label: 'Set a course',
      kind: 'course',
      furnitureType: 'console',
      x: 0,
      z: -d * 0.24,
      radiusM: 1.5,
      posture: 'sit',
      seats: 1,
    });
  } else if (kind === 'kitchen' || room.id === 'kitchen') {
    add({
      id: `${room.id}:fridge`,
      label: 'Open Fridge & Pantry',
      kind: 'fridge',
      furnitureType: 'fridge',
      x: -w * 0.34,
      z: -d * 0.14,
      radiusM: 1.45,
      posture: 'stand',
      yaw: -Math.PI / 2,
      seats: 1,
    });
    add({
      id: `${room.id}:stove`,
      label: 'Cook at Stove & Counter',
      kind: 'cooking',
      furnitureType: 'stove',
      x: w * 0.22,
      z: -d * 0.26,
      radiusM: 1.35,
      posture: 'stand',
      yaw: Math.PI,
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
      yaw: Math.PI,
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
      id: `${room.id}:bed`,
      label: 'Bed & Alarm',
      kind: 'sleep',
      furnitureType: 'bed',
      x: w * 0.24,
      z: -d * 0.14,
      radiusM: 1.5,
      posture: 'lie',
      seats: 1,
    });
    add({
      id: `${room.id}:wardrobe`,
      label: 'Wardrobe & Closet',
      kind: 'wardrobe',
      furnitureType: 'console',
      x: -w * 0.34,
      z: 0.12,
      radiusM: 1.45,
      posture: 'stand',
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
    add({
      id: `${room.id}:shower-bath`,
      label: 'Shower & Bath',
      kind: 'wash',
      furnitureType: 'sink',
      x: w * 0.22,
      z: -d * 0.22,
      radiusM: 1.4,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:hamper-laundry`,
      label: 'Laundry Hamper',
      kind: 'laundry',
      furnitureType: 'console',
      x: w * 0.22,
      z: d * 0.18,
      radiusM: 1.35,
      posture: 'stand',
      seats: 1,
    });
  } else if (kind === 'laundry') {
    add({
      id: `${room.id}:laundry-station`,
      label: 'Laundry & Folding',
      kind: 'laundry',
      furnitureType: 'console',
      x: 0,
      z: -d * 0.18,
      radiusM: 1.5,
      posture: 'stand',
      seats: 2,
    });
  } else if (kind === 'workshop' || kind === 'factory' || kind === 'smithy' || kind === 'studio') {
    add({
      id: `${room.id}:workstation`,
      label: 'Workshop Bench & Smelter',
      kind: 'workstation',
      furnitureType: 'desk',
      x: 0,
      z: -d * 0.2,
      radiusM: 1.5,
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
  } else if (isOutdoor) {
    // Keep outdoor spaces free of indoor game tables.
    add({
      id: `${room.id}:bench-observe`,
      label: 'Park Bench',
      kind: 'couch',
      furnitureType: 'couch',
      x: 0,
      z: -d * 0.12,
      radiusM: 1.45,
      posture: 'sit',
      seats: 2,
    });
  } else if (isCafe) {
    add({
      id: `${room.id}:cafe-counter`,
      label: 'Café Counter',
      kind: 'shop',
      furnitureType: 'counter',
      x: 0,
      z: -d * 0.28,
      radiusM: 1.5,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:barista-bar`,
      label: 'Barista Espresso & Shift Bar',
      kind: 'cafe-bar',
      furnitureType: 'counter',
      x: w * 0.24,
      z: -d * 0.28,
      radiusM: 1.4,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:cafe-lounge`,
      label: 'Window Lounge Seat',
      kind: 'couch',
      furnitureType: 'couch',
      x: -w * 0.24,
      z: d * 0.04,
      radiusM: 1.35,
      posture: 'sit',
      seats: 2,
    });
    add({
      id: `${room.id}:chess-table`,
      label: 'Café Chess & Cards Table',
      kind: 'chess',
      furnitureType: 'game-table',
      x: w * 0.24,
      z: d * 0.04,
      radiusM: 1.4,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:board`,
      seats: 2,
    });
  } else if (isShop) {
    add({
      id: `${room.id}:shop-counter`,
      label: 'Shop Counter',
      kind: 'shop',
      furnitureType: 'counter',
      x: 0,
      z: -d * 0.24,
      radiusM: 1.5,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:clerk-till`,
      label: 'Shop Clerk Shift Counter',
      kind: 'cafe-bar',
      furnitureType: 'counter',
      x: w * 0.26,
      z: -d * 0.24,
      radiusM: 1.4,
      posture: 'stand',
      seats: 1,
    });
  } else if (isBar) {
    add({
      id: `${room.id}:bar-counter`,
      label: 'Bar Counter',
      kind: 'shop',
      furnitureType: 'counter',
      x: 0,
      z: -d * 0.28,
      radiusM: 1.5,
      posture: 'stand',
      seats: 1,
    });
    add({
      id: `${room.id}:card-table`,
      label: 'Poker & Solitaire Card Table',
      kind: 'poker',
      furnitureType: 'card-table',
      x: w * 0.26,
      z: -d * 0.02,
      radiusM: 1.4,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:cards`,
      seats: 4,
    });
    add({
      id: `${room.id}:chess-table`,
      label: 'Chess & Checkers Table',
      kind: 'chess',
      furnitureType: 'game-table',
      x: -w * 0.26,
      z: -d * 0.02,
      radiusM: 1.4,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:board`,
      seats: 2,
    });
  } else if (isLibraryOrStudy) {
    add({
      id: `${room.id}:study-desk`,
      label: 'Reading & Focus Desk',
      kind: 'minigame',
      furnitureType: 'desk',
      x: -w * 0.22,
      z: -d * 0.16,
      radiusM: 1.35,
      posture: 'sit',
      mechanic: 'focus',
      minigameSpec: minigameForMechanic('focus'),
      seats: 1,
    });
    add({
      id: `${room.id}:chess-table`,
      label: 'Chess Table',
      kind: 'chess',
      furnitureType: 'game-table',
      x: w * 0.22,
      z: -d * 0.12,
      radiusM: 1.35,
      posture: 'sit',
      tableId: `${place.id}:${room.id}:board`,
      seats: 2,
    });
  } else if (kind === 'cave' || kind === 'sewer' || kind === 'chapel' || kind === 'hall') {
    const rest = room.spots?.find((s) => s.posture === 'sit');
    add({
      id: `${room.id}:rest`,
      label: 'Sit and listen',
      kind: 'couch',
      furnitureType: 'couch',
      x: ((rest?.rx ?? 0.28) - 0.5) * w,
      z: ((rest?.ry ?? 0.36) - 0.5) * d,
      radiusM: 1.3,
      posture: 'sit',
      seats: 2,
    });
  } else if (isHome) {
    // Games are played wherever a set has been put on a table: see `tableGames`.
    add({
      id: `${room.id}:couch-lounge`,
      label: 'Living Room Couch',
      kind: 'couch',
      furnitureType: 'couch',
      x: 0,
      z: -d * 0.24,
      radiusM: 1.45,
      posture: 'sit',
      seats: 3,
    });
    add({
      id: `${room.id}:home-tidy`,
      label: 'Tidy & Sweep',
      kind: 'tidy',
      furnitureType: 'mat',
      x: -w * 0.28,
      z: d * 0.18,
      radiusM: 1.35,
      posture: 'stand',
      seats: 1,
    });
  }

  // Augment directly usable stations from real placed furniture props in this room (deduped within 0.55m).
  if (zone.plan?.props?.length) {
    zone.plan.props.forEach((p, idx) => {
      if (p.wall) return;
      const nearby = stations.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 0.55);
      if (nearby) return;
      const yaw = (p.turns * Math.PI) / 2;
      if (p.kind === 'chair' || p.kind === 'armchair' || p.kind === 'sofa' || p.kind === 'bench' || p.kind === 'stool') {
        const nice =
          p.kind === 'sofa' ? 'Sofa' : p.kind === 'armchair' ? 'Armchair' : p.kind === 'bench' ? 'Bench' : p.kind === 'stool' ? 'Stool' : 'Chair';
        add({
          id: `${room.id}:prop-seat:${idx}`,
          label: nice,
          kind: 'couch',
          furnitureType: 'couch',
          x: p.x,
          z: p.z,
          yaw,
          radiusM: p.kind === 'sofa' || p.kind === 'bench' ? 1.55 : 1.15,
          posture: 'sit',
          seats: p.kind === 'sofa' ? 3 : p.kind === 'bench' ? 2 : 1,
        });
      } else if (p.kind === 'bed') {
        add({
          id: `${room.id}:prop-bed:${idx}`,
          label: 'Bed',
          kind: 'sleep',
          furnitureType: 'bed',
          x: p.x,
          z: p.z,
          yaw,
          radiusM: 2.15,
          posture: 'lie',
          seats: p.w >= 1.4 || p.d >= 1.4 ? 2 : 1,
        });
      } else if (p.kind === 'shower' || p.kind === 'bath') {
        add({
          id: `${room.id}:prop-${p.kind}:${idx}`,
          label: p.kind === 'bath' ? 'Bathtub' : 'Shower',
          kind: 'wash',
          furnitureType: 'sink',
          x: p.x,
          z: p.z,
          yaw,
          radiusM: 1.85,
          posture: 'stand',
          seats: 1,
        });
      }
    });
  }

  if (tags.includes('derelict'))
    for (const id of SERVED)
      while (stations.some((s) => s.id.endsWith(`:${id}`)))
        stations.splice(
          stations.findIndex((s) => s.id.endsWith(`:${id}`)),
          1,
        );
  const labels = kit === 'medieval' ? MEDIEVAL_LABELS : kit === 'ruined' ? RUINED_LABELS : null;
  if (!labels) return stations;
  return stations.flatMap((s) => {
    const label = labels[s.id.slice(room.id.length + 1)];
    return label === null ? [] : [{ ...s, label: label ?? s.label }];
  });
}

export function findNearestActivityStation(stations: readonly ActivityStation[], x: number, z: number, maxDistM = 1.6): ActivityStation | null {
  let best: ActivityStation | null = null;
  let bestDist = maxDistM;
  for (const s of stations) {
    const dist = Math.hypot(s.x - x, s.z - z);
    const tied = best !== null && Math.abs(dist - bestDist) < 1e-4 && best.kind === 'couch' && s.kind !== 'couch';
    if (dist <= Math.min(maxDistM, s.radiusM + 0.25) && (dist < bestDist - 1e-4 || tied)) {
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
  opts?: { companionId?: string | null; multiplayerRoomId?: string | null; boardRuleId?: string | null },
): StationLaunchResult {
  const resident = opts?.companionId ?? null;
  if (opts?.boardRuleId) {
    const customRules = game.content.customRegistry<BoardRules>('board-rules')?.get(opts.boardRuleId);
    if (customRules) startBoard(game, resident, customRules, false, !!opts?.multiplayerRoomId);
  } else if (station.kind === 'chess') {
    startBoard(game, resident, chessRules, false, !!opts?.multiplayerRoomId);
  } else if (station.kind === 'checkers') {
    startBoard(game, resident, checkersRules, false, !!opts?.multiplayerRoomId);
  } else if (station.kind === 'poker') {
    startPoker(game, resident, 'holdem');
  } else if (station.kind === 'solitaire') {
    startSolitaire(game);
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

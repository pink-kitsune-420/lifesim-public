// Structural classes and ready multi-class blueprints for houses, mansions, castles, factories,
// skyscrapers, power stations, waterworks, and sewage works — all built on the same `Frame` engine.
import type { Game, Id } from '@lifesim/engine';
import { ageNamed, trackAgeOf } from '@lifesim/mod-core-life';
import { frameId, gableOver, type FrameLimits, type Placed } from './frame';
import type { HouseDraft } from './house';
import { kitOf } from './parts';
import type { ExtraSlot, RoomUse } from './plan';

export type BuildingClass =
  | 'house'
  | 'mansion'
  | 'castle'
  | 'factory'
  | 'skyscraper'
  | 'power-plant'
  | 'waterworks'
  | 'sewage-works'
  | 'launch-pad'
  | 'habitat-dome'
  | 'realm-portal';

export interface BuildingClassDef extends FrameLimits {
  id: BuildingClass;
  label: string;
  description: string;
  reach: number;
  maxStoreys: number;
  crewSize: number;
  placeKind: string;
  minAge?: Id;
  requiresMagic?: boolean;
  utility?: 'power' | 'water' | 'sewage' | 'spaceport' | 'habitat' | 'portal';
}

export const BUILDING_CLASSES: Record<BuildingClass, BuildingClassDef> = {
  house: {
    id: 'house',
    label: 'House',
    description: 'Cottages, cabins, and family homes up to three storeys.',
    reach: 12,
    maxStoreys: 3,
    crewSize: 3,
    placeKind: 'home',
  },
  mansion: {
    id: 'mansion',
    label: 'Mansion',
    description: 'Grand multi-room manor up to four storeys with brick or stone masonry.',
    reach: 18,
    maxStoreys: 4,
    crewSize: 6,
    placeKind: 'home',
  },
  castle: {
    id: 'castle',
    label: 'Castle / Keep',
    description: 'Fortified ashlar stone keep with watchtowers and crenellated battlements.',
    reach: 22,
    maxStoreys: 5,
    crewSize: 8,
    placeKind: 'keep',
  },
  factory: {
    id: 'factory',
    label: 'Factory',
    description: 'Wide-span industrial steel-truss hall with brick dado cladding and sawtooth skylights.',
    reach: 24,
    maxStoreys: 3,
    crewSize: 8,
    placeKind: 'factory',
    minAge: 'steam',
  },
  skyscraper: {
    id: 'skyscraper',
    label: 'Skyscraper',
    description: 'High-rise tower on deep caisson piles with steel core columns and glass curtain walls.',
    reach: 18,
    maxStoreys: 10,
    crewSize: 14,
    placeKind: 'tower',
    minAge: 'electric',
  },
  'power-plant': {
    id: 'power-plant',
    label: 'Power Station',
    description: 'Turbine and boiler house that feeds 20 MW into the district grid when finished.',
    reach: 20,
    maxStoreys: 3,
    crewSize: 10,
    placeKind: 'power-station',
    minAge: 'steam',
    utility: 'power',
  },
  waterworks: {
    id: 'waterworks',
    label: 'Waterworks',
    description: 'Treatment and pump house that refills and expands the district water supply when finished.',
    reach: 18,
    maxStoreys: 2,
    crewSize: 8,
    placeKind: 'waterworks',
    minAge: 'steam',
    utility: 'water',
  },
  'sewage-works': {
    id: 'sewage-works',
    label: 'Sewage Works',
    description: 'Clarifier and pump station that clears district sewer backups when finished.',
    reach: 18,
    maxStoreys: 2,
    crewSize: 8,
    placeKind: 'sewage-works',
    minAge: 'steam',
    utility: 'sewage',
  },
  'launch-pad': {
    id: 'launch-pad',
    label: 'Launch Pad',
    description: 'Blast-trench concrete rocket pad and blockhouse granting a 25% local launch fuel discount and port access.',
    reach: 24,
    maxStoreys: 2,
    crewSize: 10,
    placeKind: 'launch-site',
    minAge: 'digital',
    utility: 'spaceport',
  },
  'habitat-dome': {
    id: 'habitat-dome',
    label: 'Pressurized Habitat Dome',
    description: 'Airtight geodesic dome with life-support and closed-loop water recycling for off-world colonies.',
    reach: 20,
    maxStoreys: 2,
    crewSize: 8,
    placeKind: 'habitat',
    minAge: 'digital',
    utility: 'habitat',
  },
  'realm-portal': {
    id: 'realm-portal',
    label: 'Realm Portal',
    description: 'Runed stone archway and ley-ring gate opening instant crossings to linked worlds when magic is present.',
    reach: 16,
    maxStoreys: 2,
    crewSize: 6,
    placeKind: 'realm-portal',
    minAge: 'medieval',
    requiresMagic: true,
    utility: 'portal',
  },
};

export function magicAvailableForBuilding(game: Game): boolean {
  const flag = game.world.flags.magicLevel;
  if (flag === 'rare' || flag === 'common') return true;
  if (!game.content.isLoaded('magic') || !game.content.worldOptions.has('magic.level')) return false;
  const chosen = game.option<string>('magic.level');
  if (chosen === 'rare' || chosen === 'common') return true;
  if (chosen === 'none') return false;
  const themeId = typeof game.world.flags.magicTheme === 'string' ? game.world.flags.magicTheme : undefined;
  const theme = themeId ? game.content.customRegistry<{ id: string; rarity: string }>('magic-themes')?.get(themeId) : undefined;
  return !!theme && theme.rarity !== 'none';
}

export const classCaps = (cls?: BuildingClass): BuildingClassDef => (cls ? BUILDING_CLASSES[cls] : BUILDING_CLASSES.house);

export function classesFor(game: Game): BuildingClassDef[] {
  const now = trackAgeOf(game.world, 'building', game).order;
  const magic = magicAvailableForBuilding(game);
  const ord = (id: Id | undefined) => (id ? (ageNamed(game, id)?.order ?? 0) : 0);
  return Object.values(BUILDING_CLASSES).filter((c) => (!c.minAge || ord(c.minAge) <= now) && (!c.requiresMagic || magic));
}

export interface ReadyBlueprint {
  id: Id;
  buildingClass: BuildingClass;
  label: string;
  description: string;
  kits?: readonly string[];
  minAge?: Id;
  requiresMagic?: boolean;
  build(game: Game): HouseDraft;
}

const put = (frame: Record<string, Placed>, p: Placed) => {
  frame[frameId(p)] = p;
};

function rectSlab(
  frame: Record<string, Placed>,
  kind: 'footing' | 'floor' | 'roof',
  level: number,
  x0: number,
  z0: number,
  w: number,
  d: number,
  part: Id,
) {
  for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) put(frame, { kind, level, x, z, part });
}

function rectWalls(
  frame: Record<string, Placed>,
  level: number,
  x0: number,
  z0: number,
  w: number,
  d: number,
  part: Id,
  openings: Record<string, Placed['opening']> = {},
) {
  for (let x = x0; x < x0 + w; x++) {
    const nOp = openings[`n:${x}`];
    const sOp = openings[`s:${x}`];
    put(frame, { kind: 'wall', level, x, z: z0, axis: 'x', part, ...(nOp ? { opening: nOp } : {}) });
    put(frame, { kind: 'wall', level, x, z: z0 + d, axis: 'x', part, ...(sOp ? { opening: sOp } : {}) });
  }
  for (let z = z0; z < z0 + d; z++) {
    const wOp = openings[`w:${z}`];
    const eOp = openings[`e:${z}`];
    put(frame, { kind: 'wall', level, x: x0, z, axis: 'z', part, ...(wOp ? { opening: wOp } : {}) });
    put(frame, { kind: 'wall', level, x: x0 + w, z, axis: 'z', part, ...(eOp ? { opening: eOp } : {}) });
  }
}

function paintUses(uses: Record<string, RoomUse>, level: number, x0: number, z0: number, w: number, d: number, use: RoomUse) {
  for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) uses[`${level}:${x}:${z}`] = use;
}

function buildMansion(kit: string): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  const footing = kit === 'medieval' ? 'footing.stone' : 'footing.concrete';
  const floor = kit === 'medieval' ? 'floor.boards' : 'floor.concrete';
  const wall = kit === 'medieval' ? 'wall.stone' : 'wall.brick';
  const roof = kit === 'medieval' ? 'roof.tiles' : 'roof.tiles';
  const stairs = kit === 'station' || kit === 'sci-fi' ? 'stairs.metal' : 'stairs.wood';
  const [W, D] = [8, 6];
  rectSlab(frame, 'footing', 0, 0, 0, W, D, footing);
  rectSlab(frame, 'floor', 0, 0, 0, W, D, floor);
  rectWalls(frame, 0, 0, 0, W, D, wall, {
    's:3': 'door',
    's:1': 'wide',
    's:6': 'wide',
    'n:1': 'window',
    'n:4': 'window',
    'n:6': 'window',
    'w:2': 'window',
    'e:2': 'window',
  });
  paintUses(uses, 0, 0, 0, 4, 3, 'kitchen');
  paintUses(uses, 0, 4, 0, 4, 3, 'study');
  paintUses(uses, 0, 0, 3, 4, 3, 'living');
  paintUses(uses, 0, 4, 3, 4, 3, 'hall');
  // Central staircase leaving stairwell opening on floor 1.
  put(frame, { kind: 'stairs', level: 0, x: 5, z: 3, to: 'n', part: stairs });
  rectSlab(frame, 'floor', 1, 0, 0, W, D, floor);
  delete frame['floor:1:5:3'];
  delete frame['floor:1:5:2'];
  // Load-bearing interior wall dividing west and east wings with doorway arches.
  for (let z = 0; z < D; z++) {
    put(frame, {
      kind: 'wall',
      level: 0,
      x: 4,
      z,
      axis: 'z',
      part: kit === 'medieval' ? 'inner.boards' : 'inner.brick',
      ...(z === 4 ? { opening: 'door' as const } : {}),
    });
  }
  rectWalls(frame, 1, 0, 0, W, D, wall, {
    's:1': 'window',
    's:3': 'window',
    's:6': 'window',
    'n:1': 'window',
    'n:6': 'window',
    'w:2': 'window',
    'e:2': 'window',
  });
  for (let z = 0; z < D; z++) {
    put(frame, {
      kind: 'wall',
      level: 1,
      x: 4,
      z,
      axis: 'z',
      part: kit === 'medieval' ? 'inner.boards' : 'inner.brick',
      ...(z === 4 ? { opening: 'door' as const } : {}),
    });
  }
  paintUses(uses, 1, 0, 0, 4, 3, 'bedroom');
  paintUses(uses, 1, 4, 0, 4, 3, 'bedroom');
  paintUses(uses, 1, 0, 3, 4, 3, 'bathroom');
  paintUses(uses, 1, 4, 3, 4, 3, 'hall');
  for (const r of gableOver(0, 0, W, D, 2, roof)) put(frame, r);
  const fittings: Partial<Record<ExtraSlot, Id>> =
    kit === 'medieval'
      ? { chimney: 'chimney.stone' }
      : { gutter: 'gutter.metal', chimney: 'chimney.brick', wiring: 'wiring.copper', plumbing: 'plumbing.copper' };
  return { frame, uses, fittings, buildingClass: 'mansion' };
}

function buildCastle(kit: string): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  const [W, D] = [8, 8];
  rectSlab(frame, 'footing', 0, 0, 0, W, D, 'footing.stone');
  rectSlab(frame, 'floor', 0, 0, 0, W, D, 'floor.boards');
  rectWalls(frame, 0, 0, 0, W, D, 'wall.battlement', {
    's:3': 'door',
    'n:2': 'window',
    'n:5': 'window',
    'w:3': 'window',
    'e:3': 'window',
  });
  paintUses(uses, 0, 0, 0, W, D, 'hall');
  put(frame, { kind: 'stairs', level: 0, x: 1, z: 6, to: 'n', part: 'stairs.wood' });

  // Second keep storey.
  rectSlab(frame, 'floor', 1, 0, 0, W, D, 'floor.boards');
  delete frame['floor:1:1:6'];
  delete frame['floor:1:1:5'];
  // Mid-keep stone cross-wall & ground-level tower wall so both keep and watchtower bear straight onto stone footings.
  for (let z = 0; z < D; z++) {
    put(frame, { kind: 'wall', level: 0, x: 4, z, axis: 'z', part: 'wall.stone', ...(z === 3 ? { opening: 'door' as const } : {}) });
  }
  for (let x = 0; x < 4; x++) {
    put(frame, { kind: 'wall', level: 0, x, z: 4, axis: 'x', part: 'wall.stone', ...(x === 1 ? { opening: 'door' as const } : {}) });
  }
  rectWalls(frame, 1, 0, 0, W, D, 'wall.battlement', {
    's:2': 'window',
    's:5': 'window',
    'n:2': 'window',
    'n:5': 'window',
    'w:2': 'window',
    'e:2': 'window',
  });
  for (let z = 0; z < D; z++) {
    put(frame, { kind: 'wall', level: 1, x: 4, z, axis: 'z', part: 'wall.stone', ...(z === 3 ? { opening: 'door' as const } : {}) });
  }
  // Load-bearing stone tower base wall under z=4 so watchtower walls bear straight onto stone rather than floorboards.
  for (let x = 0; x < 4; x++) {
    put(frame, { kind: 'wall', level: 1, x, z: 4, axis: 'x', part: 'wall.stone', ...(x === 1 ? { opening: 'door' as const } : {}) });
  }
  paintUses(uses, 1, 0, 0, 4, D, 'bedroom');
  paintUses(uses, 1, 4, 0, 4, D, 'study');
  put(frame, { kind: 'stairs', level: 1, x: 2, z: 2, to: 'n', part: 'stairs.wood' });

  // Main flat battlement parapet roof over the keep, leaving NW 4x4 watchtower to rise one storey higher.
  for (let z = 0; z < D; z++) {
    for (let x = 0; x < W; x++) {
      if (x < 4 && z < 4) continue;
      put(frame, { kind: 'roof', level: 2, x, z, part: 'roof.battlement' });
    }
  }
  // NW 4x4 Watchtower rising to level 2 with crenellated roof at level 3.
  rectSlab(frame, 'floor', 2, 0, 0, 4, 4, 'floor.boards');
  delete frame['floor:2:2:2'];
  delete frame['floor:2:2:1'];
  rectWalls(frame, 2, 0, 0, 4, 4, 'wall.battlement', { 's:1': 'window', 'n:2': 'window', 'w:1': 'window', 'e:1': 'window' });
  paintUses(uses, 2, 0, 0, 4, 4, 'workshop');
  rectSlab(frame, 'roof', 3, 0, 0, 4, 4, 'roof.battlement');
  return {
    frame,
    uses,
    fittings: { chimney: 'chimney.stone', ...(kit === 'modern' ? { wiring: 'wiring.copper', plumbing: 'plumbing.lead' } : {}) },
    buildingClass: 'castle',
  };
}

function buildFactoryBay(
  buildingClass: 'factory' | 'power-plant' | 'waterworks' | 'sewage-works',
  W: number,
  D: number,
  storeys: number,
): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  rectSlab(frame, 'footing', 0, 0, 0, W, D, 'footing.caisson');
  rectSlab(frame, 'floor', 0, 0, 0, W, D, 'floor.concrete');
  rectWalls(frame, 0, 0, 0, W, D, 'wall.industrial', {
    [`s:${Math.floor(W / 2)}`]: 'door',
    's:1': 'wide',
    [`s:${W - 2}`]: 'wide',
    'n:2': 'window',
    [`n:${W - 3}`]: 'window',
  });
  paintUses(uses, 0, 0, 0, W, D, 'workshop');
  // Internal steel column/truss spine so wide industrial spans carry effortlessly.
  const midX = Math.floor(W / 2);
  for (let z = 1; z < D; z++) put(frame, { kind: 'post', level: 0, x: midX, z, part: 'post.steel' });
  for (let z = 0; z < D; z++) put(frame, { kind: 'beam', level: 0, x: midX, z, axis: 'z', part: 'beam.truss' });
  if (storeys >= 2) {
    put(frame, { kind: 'stairs', level: 0, x: 1, z: D - 2, to: 'n', part: 'stairs.metal' });
    rectSlab(frame, 'floor', 1, 0, 0, W, D, 'floor.concrete');
    delete frame[`floor:1:1:${D - 2}`];
    delete frame[`floor:1:1:${D - 3}`];
    rectWalls(frame, 1, 0, 0, W, D, 'wall.industrial', {
      's:2': 'window',
      [`s:${W - 3}`]: 'window',
      'n:2': 'window',
      [`n:${W - 3}`]: 'window',
    });
    for (let z = 1; z < D; z++) put(frame, { kind: 'post', level: 1, x: midX, z, part: 'post.steel' });
    for (let z = 0; z < D; z++) put(frame, { kind: 'beam', level: 1, x: midX, z, axis: 'z', part: 'beam.truss' });
    paintUses(uses, 1, 0, 0, W, D, 'workshop');
  }
  rectSlab(frame, 'roof', storeys, 0, 0, W, D, 'roof.truss');
  const chimney = buildingClass === 'power-plant' ? 'chimney.brick' : 'chimney.flue';
  return {
    frame,
    uses,
    fittings: { gutter: 'gutter.metal', chimney, wiring: 'wiring.industrial', plumbing: 'plumbing.mains' },
    buildingClass,
  };
}

function buildSkyscraper(): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  const [W, D, FLOORS] = [6, 6, 6];
  rectSlab(frame, 'footing', 0, 0, 0, W, D, 'footing.caisson');
  for (let l = 0; l < FLOORS; l++) {
    rectSlab(frame, 'floor', l, 0, 0, W, D, 'floor.concrete');
    if (l > 0) {
      // Clear stairwell shaft directly above previous storey's stairs (alternating x=2 / x=3 so every flight lands on solid concrete).
      const prevX = (l - 1) % 2 === 0 ? 2 : 3;
      delete frame[`floor:${l}:${prevX}:4`];
      delete frame[`floor:${l}:${prevX}:3`];
    }
    rectWalls(frame, l, 0, 0, W, D, 'wall.curtain', l === 0 ? { 's:2': 'door', 's:3': 'wide', 'n:2': 'wide' } : {});
    // Reinforced concrete/steel core columns around central elevator & stair bay.
    for (const [cx, cz] of [
      [2, 2],
      [4, 2],
      [2, 4],
      [4, 4],
    ] as const) {
      put(frame, { kind: 'post', level: l, x: cx, z: cz, part: 'post.core' });
    }
    for (const x of [2, 3]) {
      put(frame, { kind: 'beam', level: l, x, z: 2, axis: 'x', part: 'beam.truss' });
      put(frame, { kind: 'beam', level: l, x, z: 4, axis: 'x', part: 'beam.truss' });
    }
    if (l < FLOORS - 1) {
      put(frame, { kind: 'stairs', level: l, x: l % 2 === 0 ? 2 : 3, z: 4, to: 'n', part: 'stairs.metal' });
    }
    paintUses(uses, l, 0, 0, W, D, l === 0 ? 'hall' : l === FLOORS - 1 ? 'living' : 'study');
  }
  rectSlab(frame, 'roof', FLOORS, 0, 0, W, D, 'roof.truss');
  return {
    frame,
    uses,
    fittings: { gutter: 'gutter.metal', wiring: 'wiring.industrial', plumbing: 'plumbing.pex' },
    buildingClass: 'skyscraper',
  };
}

function buildLaunchPad(): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  // Full 6x6 blast-trench concrete pad; control blockhouse occupies the west 4x6 edge with an open flame apron on the east.
  rectSlab(frame, 'footing', 0, 0, 0, 6, 6, 'footing.launch-pad');
  rectSlab(frame, 'floor', 0, 0, 0, 4, 6, 'floor.concrete');
  rectWalls(frame, 0, 0, 0, 4, 6, 'wall.industrial', {
    's:1': 'door',
    'e:2': 'wide',
    'e:3': 'window',
    'n:1': 'window',
    'w:2': 'window',
  });
  paintUses(uses, 0, 0, 0, 4, 3, 'study');
  paintUses(uses, 0, 0, 3, 4, 3, 'workshop');
  rectSlab(frame, 'roof', 1, 0, 0, 4, 6, 'roof.truss');
  return {
    frame,
    uses,
    fittings: { gutter: 'gutter.metal', wiring: 'wiring.industrial', plumbing: 'plumbing.mains' },
    buildingClass: 'launch-pad',
  };
}

function buildHabitatDome(kit: string): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  const offworld = kit === 'station' || kit === 'otherworld' || kit === 'lunar' || kit === 'martian';
  const footing = offworld ? 'footing.pad' : 'footing.concrete';
  const floor = offworld ? 'floor.deck' : 'floor.concrete';
  const inner = offworld ? 'inner.panel' : 'inner.studs';
  const [W, D] = [6, 6];
  rectSlab(frame, 'footing', 0, 0, 0, W, D, footing);
  rectSlab(frame, 'floor', 0, 0, 0, W, D, floor);
  rectWalls(frame, 0, 0, 0, W, D, 'wall.pressure-hull', {
    's:2': 'door',
    's:4': 'window',
    'n:2': 'window',
    'n:4': 'window',
    'w:2': 'window',
    'e:2': 'window',
  });
  for (let x = 0; x < W; x++) {
    put(frame, { kind: 'wall', level: 0, x, z: 3, axis: 'x', part: inner, ...(x === 2 ? { opening: 'door' as const } : {}) });
  }
  paintUses(uses, 0, 0, 0, 3, 3, 'bedroom');
  paintUses(uses, 0, 3, 0, 3, 3, 'kitchen');
  paintUses(uses, 0, 0, 3, 3, 3, 'living');
  paintUses(uses, 0, 3, 3, 3, 3, 'workshop');
  rectSlab(frame, 'roof', 1, 0, 0, W, D, 'roof.pressure-dome');
  return {
    frame,
    uses,
    fittings: { wiring: 'wiring.life-support', plumbing: 'plumbing.water-recycler' },
    buildingClass: 'habitat-dome',
  };
}

function buildRealmPortal(): HouseDraft {
  const frame: Record<string, Placed> = {};
  const uses: Record<string, RoomUse> = {};
  const [W, D] = [4, 4];
  rectSlab(frame, 'footing', 0, 0, 0, W, D, 'footing.ley-ring');
  rectSlab(frame, 'floor', 0, 0, 0, W, D, 'floor.vault');
  rectWalls(frame, 0, 0, 0, W, D, 'wall.portal-arch', {
    's:1': 'door',
    'n:1': 'wide',
    'w:1': 'window',
    'e:1': 'window',
  });
  paintUses(uses, 0, 0, 0, 2, D, 'hall');
  paintUses(uses, 0, 2, 0, 2, D, 'study');
  rectSlab(frame, 'roof', 1, 0, 0, W, D, 'roof.battlement');
  return {
    frame,
    uses,
    fittings: { wiring: 'wiring.crystal-conduit' },
    buildingClass: 'realm-portal',
  };
}

export const BUILDING_BLUEPRINTS: readonly ReadyBlueprint[] = [
  {
    id: 'bp.mansion',
    buildingClass: 'mansion',
    label: 'Manor Mansion',
    description: '12×9 m two-storey manor with grand hall, study, kitchen, bedrooms, and brick chimney.',
    build: (g) => buildMansion(kitOf(g.world)),
  },
  {
    id: 'bp.castle',
    buildingClass: 'castle',
    label: 'Stone Castle Keep',
    description: '12×12 m ashlar stone keep with watchtower and crenellated battlements.',
    build: (g) => buildCastle(kitOf(g.world)),
  },
  {
    id: 'bp.factory',
    buildingClass: 'factory',
    label: 'Industrial Factory',
    description: '15×9 m steel-truss hall with brick dado cladding, sawtooth skylights, and flue.',
    minAge: 'steam',
    build: () => buildFactoryBay('factory', 10, 6, 1),
  },
  {
    id: 'bp.sawmill',
    buildingClass: 'factory',
    label: 'Lumber Sawmill',
    description: '12×9 m timber-and-stone sawshed for debarking logs, cutting beams, and kiln-drying planks.',
    minAge: 'medieval',
    build: () => buildFactoryBay('factory', 8, 6, 1),
  },
  {
    id: 'bp.refinery',
    buildingClass: 'factory',
    label: 'Fuel & Oil Refinery',
    description: '12×9 m industrial distillation bay refining crude oil into fuel, lubricant, and bitumen.',
    minAge: 'steam',
    build: () => buildFactoryBay('factory', 8, 6, 1),
  },
  {
    id: 'bp.warehouse',
    buildingClass: 'factory',
    label: 'Logistics Warehouse',
    description: '15×9 m wide-span depot hall with pallet racking and shop restock loading docks.',
    minAge: 'medieval',
    build: () => buildFactoryBay('factory', 10, 6, 1),
  },
  {
    id: 'bp.skyscraper',
    buildingClass: 'skyscraper',
    label: '6-Storey Tower',
    description: '9×9 m glass curtain-wall skyscraper on deep caisson piles with steel core columns.',
    minAge: 'electric',
    build: () => buildSkyscraper(),
  },
  {
    id: 'bp.power-plant',
    buildingClass: 'power-plant',
    label: 'Power Station',
    description: '12×9 m two-storey boiler & turbine hall feeding +20 MW into the district grid.',
    minAge: 'steam',
    build: () => buildFactoryBay('power-plant', 8, 6, 2),
  },
  {
    id: 'bp.waterworks',
    buildingClass: 'waterworks',
    label: 'Waterworks',
    description: '12×9 m pump & treatment hall refilling and boosting the district water tower.',
    minAge: 'steam',
    build: () => buildFactoryBay('waterworks', 8, 6, 1),
  },
  {
    id: 'bp.sewage-works',
    buildingClass: 'sewage-works',
    label: 'Sewage Works',
    description: '12×9 m clarifier & pump station clearing district sewer backups once online.',
    minAge: 'steam',
    build: () => buildFactoryBay('sewage-works', 8, 6, 1),
  },
  {
    id: 'bp.launch-pad',
    buildingClass: 'launch-pad',
    label: 'Rocket Launch Pad',
    description: '9×9 m blast-trench concrete pad and control blockhouse unlocking local launches at 25% fuel discount.',
    minAge: 'digital',
    build: () => buildLaunchPad(),
  },
  {
    id: 'bp.habitat-dome',
    buildingClass: 'habitat-dome',
    label: 'Habitat Dome',
    description: '9×9 m pressurized geodesic dome with O₂ scrubbing and closed-loop water recycling for off-world living.',
    minAge: 'digital',
    build: (g) => buildHabitatDome(kitOf(g.world)),
  },
  {
    id: 'bp.realm-portal',
    buildingClass: 'realm-portal',
    label: 'Realm Portal',
    description: '6×6 m ley-inscribed stone gatehouse linking worlds when magic is enabled.',
    minAge: 'medieval',
    requiresMagic: true,
    build: () => buildRealmPortal(),
  },
];

export function readyBlueprints(game: Game): ReadyBlueprint[] {
  const now = trackAgeOf(game.world, 'building', game).order;
  const magic = magicAvailableForBuilding(game);
  const ord = (id: Id | undefined) => (id ? (ageNamed(game, id)?.order ?? 0) : 0);
  return BUILDING_BLUEPRINTS.filter(
    (b) => (!b.minAge || ord(b.minAge) <= now) && (!b.requiresMagic || magic) && (!b.kits || b.kits.includes(kitOf(game.world))),
  );
}

// Construction machines parked on a building site, by technological age. They unlock `by: 'machine'` methods in `methods.ts`
// and builder bots can even advance work on their own every hour.
import type { Game, Id, ModApi, World } from '@lifesim/engine';
import { ageNamed, TECH_AGES, trackAgeIdOf, trackAgeOf } from '@lifesim/mod-core-life';
import { cargoDef, cargoOf } from './cargo';
import { frameBounds, UNIT, type Frame } from './frame';
import { kitOf, type PartNeed } from './parts';

export type MachineKind = 'hand-crane' | 'steam-shovel' | 'steam-crane' | 'digger' | 'crane' | 'tower-crane' | 'concrete-lorry' | 'builder-bot';
export type MachineRole = 'digger' | 'crane' | 'mixer' | 'bot';

export interface MachineDef {
  id: MachineKind;
  label: string;
  about: string;
  role: MachineRole;
  from: Id;
  until?: Id;
  hirePrice: number;
  buildNeeds?: readonly PartNeed[];
  buildMinutes?: number;
  w: number;
  d: number;
  h: number;
}

export interface SiteMachine {
  id: string;
  kind: Id;
  since: number;
  hired?: boolean;
  built?: boolean;
}

export const MACHINES: readonly MachineDef[] = [
  {
    id: 'hand-crane',
    label: 'Treadwheel crane',
    about: 'A timber A-frame hoist turned by hand or foot. Lifts stone blocks, logs and beams cleanly onto the walls.',
    role: 'crane',
    from: 'ancient',
    until: 'renaissance',
    hirePrice: 18,
    buildNeeds: [
      { tag: 'material:beam', n: 4, label: 'beams' },
      { tag: 'material:wood', n: 2, label: 'planks' },
    ],
    buildMinutes: 60,
    w: 2.2,
    d: 3.0,
    h: 4.8,
  },
  {
    id: 'steam-shovel',
    label: 'Steam shovel',
    about: 'A coal-fired excavator on iron tracks that bites through footing trenches.',
    role: 'digger',
    from: 'steam',
    until: 'electric',
    hirePrice: 120,
    w: 2.4,
    d: 4.4,
    h: 3.8,
  },
  {
    id: 'steam-crane',
    label: 'Steam crane',
    about: 'A boiler-driven iron jib crane for swinging heavy walls, beams and roof trusses.',
    role: 'crane',
    from: 'steam',
    until: 'electric',
    hirePrice: 140,
    w: 2.4,
    d: 3.8,
    h: 6.2,
  },
  {
    id: 'digger',
    label: 'Mini digger',
    about: 'A rubber-tracked hydraulic excavator. Cuts clean foundation trenches fast.',
    role: 'digger',
    from: 'digital',
    until: 'connected',
    hirePrice: 160,
    w: 1.6,
    d: 3.2,
    h: 2.3,
  },
  {
    id: 'crane',
    label: 'Mobile crane',
    about: 'A telescoping crane with outriggers for lifting panels, beams, floors and roof sections.',
    role: 'crane',
    from: 'digital',
    until: 'connected',
    hirePrice: 220,
    w: 2.4,
    d: 5.2,
    h: 8.2,
  },
  {
    id: 'tower-crane',
    label: 'Tower crane',
    about: 'A tall lattice tower crane with slewing jib and counter-weights for skyscrapers, factories and major works.',
    role: 'crane',
    from: 'electric',
    until: 'connected',
    hirePrice: 460,
    w: 3.0,
    d: 3.0,
    h: 22,
  },
  {
    id: 'concrete-lorry',
    label: 'Concrete lorry',
    about: 'A rotating drum mixer lorry that pours footings straight down the chute.',
    role: 'mixer',
    from: 'digital',
    until: 'connected',
    hirePrice: 140,
    w: 2.2,
    d: 5.6,
    h: 3.1,
  },
  {
    id: 'builder-bot',
    label: 'Builder bots',
    about: 'A pair of autonomous fabricator bots that work through every hour while stock lasts.',
    role: 'bot',
    from: 'automated',
    hirePrice: 180,
    w: 1.4,
    d: 1.2,
    h: 1.35,
  },
];

const ageOrder = (id: Id | undefined, otherwise: number) => TECH_AGES.find((a) => a.id === id)?.order ?? otherwise;
const currentOrder = (world: World) => ageOrder(trackAgeIdOf(world, 'building'), 60);

const allMachines = (game: Game): readonly MachineDef[] => game.content.customRegistry<MachineDef>('building-machines')?.all() ?? MACHINES;

export const machineDef = (game: Game, id: Id): MachineDef | undefined => allMachines(game).find((m) => m.id === id);

/** Construction machines available in this world's building/automation tracks (always allowing a hand-built treadwheel crane in ruined worlds). */
export function machinesFor(game: Game): MachineDef[] {
  const order = (id: Id | undefined, otherwise: number) => (id ? (ageNamed(game, id)?.order ?? otherwise) : otherwise);
  const ruined = kitOf(game.world) === 'ruined';
  return allMachines(game).filter((m) => {
    const now = trackAgeOf(game.world, m.role === 'bot' ? 'automation' : 'building', game).order;
    return (order(m.from, Infinity) <= now && now <= order(m.until, Infinity)) || (ruined && m.id === 'hand-crane');
  });
}

/** Local hire price scaled to the world's economy and `building.cost`. */
export function machineHireCost(game: Game, def: MachineDef): number {
  const kit = kitOf(game.world);
  const goods = kit === 'medieval' ? 0.35 : kit === 'ruined' ? 0 : 1;
  const costKey = String(game.option('building.cost'));
  const mult = costKey === 'free' ? 0 : costKey === 'cheap' ? 0.3 : 1;
  const raw = def.hirePrice * goods * mult;
  return raw < 50 ? Math.round(raw) : Math.round(raw / 5) * 5;
}

const houseCenter = (h: { at: { x: number; z: number }; frame: Frame; draft: Frame }) => {
  const b = frameBounds({ ...h.draft, ...h.frame });
  return { cx: h.at.x + ((b.x0 + b.x1) * UNIT) / 2, cz: h.at.z + ((b.z0 + b.z1) * UNIT) / 2 };
};

/** Machine IDs currently serving a house: parked site machines plus any nearby owned cargo vehicle with a `machineRole` (like a digger). */
export function activeMachinesOn(game: Game, h: { at: { x: number; z: number }; frame: Frame; draft: Frame; machines?: SiteMachine[] }): Id[] {
  const out = new Set<Id>((h.machines ?? []).map((m) => m.kind));
  const { cx, cz } = houseCenter(h);
  for (const cv of Object.values(cargoOf(game.world))) {
    const def = cargoDef(game, cv.kind);
    if (!def?.machineRole) continue;
    if (cv.spot && Math.hypot(cv.spot.x - cx, cv.spot.z - cz) <= 18) out.add(def.machineRole);
  }
  return [...out];
}

/** Machines a hired crew brings automatically for this world's age and the current stage of the house. */
export function crewMachineKindsForWorld(world: World, h: { frame: Frame; draft: Frame; buildingClass?: string }): Id[] {
  const ord = currentOrder(world);
  const all = Object.values({ ...h.draft, ...h.frame });
  const hasDraftFooting = Object.values(h.draft).some((p) => p.kind === 'footing');
  const hasDraftAbove = Object.values(h.draft).some((p) => p.kind !== 'footing');
  const maxLevel = all.reduce((m, p) => Math.max(m, p.level), 0);
  const needsTowerCrane = maxLevel >= 3 || h.buildingClass === 'skyscraper' || h.buildingClass === 'factory' || h.buildingClass === 'power-plant';
  if (ageOrder(trackAgeIdOf(world, 'automation'), 60) >= ageOrder('automated', 70)) return ['builder-bot'];
  if (ord >= ageOrder('digital', 50)) {
    const hoist = needsTowerCrane ? 'tower-crane' : 'crane';
    if (hasDraftFooting) return hasDraftAbove ? ['digger', 'concrete-lorry', hoist] : ['digger', 'concrete-lorry'];
    return [hoist];
  }
  if (ord >= ageOrder('steam', 30)) {
    if (needsTowerCrane && ord >= ageOrder('electric', 40)) return hasDraftFooting ? ['steam-shovel', 'tower-crane'] : ['tower-crane'];
    if (hasDraftFooting) return hasDraftAbove ? ['steam-shovel', 'steam-crane'] : ['steam-shovel'];
    return ['steam-crane'];
  }
  if (ord >= ageOrder('ancient', 10)) return ['hand-crane'];
  return [];
}

export function crewMachineKinds(_game: Game, h: { frame: Frame; draft: Frame }): Id[] {
  return crewMachineKindsForWorld(_game.world, h);
}

export function registerMachines(api: ModApi): void {
  const reg = api.defineRegistry<MachineDef>('building-machines');
  for (const m of MACHINES) reg.add(m);
}

// Kerbal-lite multi-stage rockets, arcane aether-vessels, mission staging, surface surveys & lazy Sol solar-system bootstrap.
// Runs entirely on event-sourced world flags so `Game.replay(content, log)` reproduces every launch, stage burn, landing & survey identically.
import { money, type District, type Game, type Id, type LoreEntry, type ModApi, type Place, type World } from '@lifesim/engine';
import {
  ageNamed,
  airSupplyOf,
  groundAt,
  groundOfDistrict,
  GROUNDS,
  groundsOf,
  knowsTrack,
  MONEY,
  pay,
  setWorldPosition,
  trackAgeOf,
  type AirSupply,
  type Ground,
  type Star,
} from '@lifesim/mod-core-life';
import { choicesBetween, pathOf, planetAt } from './orbits';
import { colonistBoostOf, colonyResidentsOf, portalCrewOf } from './crew';
import { netMissionFuelCost } from './isru';
import { builtSpaceSitesOf, DYNAMIC_PORTS, groundOfPort, portsOf, type PortDef } from './ports';
import { ownsRoverKind, roverKindForGround, roversOnGround } from './rovers';

export interface RocketStage {
  id: string;
  label: string;
  propellant: string;
  /** Delta-v contributed by this stage, km/s (or arcane equivalent). */
  dv: number;
  /** Propellant / charge cost in money. */
  fuelCost: number;
  /** Burn duration in seconds (display telemetry). */
  burnSec: number;
}

export interface RocketVehicleDef {
  id: Id;
  label: string;
  description: string;
  kind: 'chemical' | 'nuclear' | 'arcane';
  minAge: Id;
  magic?: boolean;
  reusable?: boolean;
  grantsAirWard?: boolean;
  crewCap: number;
  cost: number;
  stages: readonly RocketStage[];
}

export const ROCKET_VEHICLES: readonly RocketVehicleDef[] = [
  {
    id: 'orbital-capsule',
    label: 'Orbital Capsule',
    description: 'Two-stage liquid-fuelled rocket built for Low Earth Orbit station rendezvous and orbital science.',
    kind: 'chemical',
    minAge: 'digital',
    crewCap: 3,
    cost: 160,
    stages: [
      { id: 'booster', label: 'Booster Core', propellant: 'RP-1 / LOX', dv: 4.8, fuelCost: 55, burnSec: 150 },
      { id: 'upper', label: 'Orbital Upper Stage', propellant: 'LH2 / LOX', dv: 5.4, fuelCost: 40, burnSec: 210 },
    ],
  },
  {
    id: 'lunar-lander',
    label: 'Heavy Lunar Stack',
    description: 'Three-stage heavy lifter with trans-lunar injection stage and dedicated descent/ascent lander.',
    kind: 'chemical',
    minAge: 'digital',
    crewCap: 3,
    cost: 320,
    stages: [
      { id: 's1', label: 'Heavy Lift First Stage', propellant: 'RP-1 / LOX', dv: 5.2, fuelCost: 85, burnSec: 165 },
      { id: 'tli', label: 'TLI Transfer Stage', propellant: 'LH2 / LOX', dv: 5.8, fuelCost: 70, burnSec: 360 },
      { id: 'lander', label: 'Descent & Ascent Lander', propellant: 'Hypergolic', dv: 5.0, fuelCost: 50, burnSec: 420 },
    ],
  },
  {
    id: 'reusable-shuttle',
    label: 'Reusable Orbital Shuttle',
    description: 'Flyback booster paired with a winged reusable orbiter for lower-cost crew and cargo missions.',
    kind: 'chemical',
    minAge: 'connected',
    reusable: true,
    crewCap: 6,
    cost: 280,
    stages: [
      { id: 'flyback', label: 'Flyback Booster', propellant: 'Methalox', dv: 5.6, fuelCost: 50, burnSec: 145 },
      { id: 'orbiter', label: 'Winged Shuttle Orbiter', propellant: 'Methalox', dv: 8.6, fuelCost: 60, burnSec: 310 },
    ],
  },
  {
    id: 'deep-cruiser',
    label: 'Nuclear Thermal Cruiser',
    description: 'Solid-core nuclear transfer drive built for interplanetary Mars and outer-system expeditions.',
    kind: 'nuclear',
    minAge: 'automated',
    reusable: true,
    crewCap: 6,
    cost: 480,
    stages: [
      { id: 'heavy', label: 'Heavy Ascent Booster', propellant: 'Methalox', dv: 6.5, fuelCost: 80, burnSec: 170 },
      { id: 'ntr', label: 'NTR Transfer Drive', propellant: 'LH2 Nuclear', dv: 16.5, fuelCost: 100, burnSec: 640 },
      { id: 'lander', label: 'Aerocapture Lander', propellant: 'Methalox', dv: 10.0, fuelCost: 65, burnSec: 380 },
    ],
  },
  {
    id: 'aether-vessel',
    label: 'Arcane Aether-Barque',
    description: 'Timber-and-brass skyship lifted by sigil rings and sealed in a breathable crystal air-ward envelope.',
    kind: 'arcane',
    minAge: 'renaissance',
    magic: true,
    grantsAirWard: true,
    reusable: true,
    crewCap: 4,
    cost: 210,
    stages: [
      { id: 'sigil', label: 'Lift-Sigil Ring', propellant: 'Aether Salt', dv: 6.0, fuelCost: 35, burnSec: 120 },
      { id: 'sail', label: 'Ley-Sail Drift', propellant: 'Moonlight Vial', dv: 8.0, fuelCost: 40, burnSec: 280 },
      { id: 'ward', label: 'Air-Ward Hull', propellant: 'Crystal Charge', dv: 5.5, fuelCost: 25, burnSec: 200 },
    ],
  },
];

export const totalDvOf = (v: RocketVehicleDef): number => Math.round(v.stages.reduce((s, st) => s + st.dv, 0) * 10) / 10;
export const totalFuelCostOf = (v: RocketVehicleDef): number => v.stages.reduce((s, st) => s + st.fuelCost, 0);

export const SPACE_MISSION = 'spaceMission';
export const SPACE_SURVEYS = 'spaceSurveys';
export const COMPLETED_MISSIONS = 'completedMissions';
export const AETHER_WARD_CHARM = 'aether-ward-charm';
const LAUNCHPAD_DISCOUNT = 0.75;

export type MissionPhase = 'prep' | 'fueled' | 'ascent' | 'orbit' | 'transfer' | 'landed';

export interface SpaceMission {
  id: string;
  vehicleId: Id;
  vehicleLabel: string;
  kind: RocketVehicleDef['kind'];
  originGround: Id;
  originPlace: Id;
  targetGround: Id;
  targetName: string;
  targetPortId: Id;
  targetPlace: Id;
  phase: MissionPhase;
  stageIndex: number;
  stageCount: number;
  requiredDv: number;
  vehicleDv: number;
  fuelCost: number;
  fuelPaid: boolean;
  startedAt: number;
  stageLog: string[];
  grantsAirWard?: boolean;
  /** Accompanying NPC crew IDs riding aboard this mission (excluding the player pilot). */
  crewIds?: Id[];
  /** Local ISRU / Aether Charge credits applied when fueling this mission. */
  isruFuelUsed?: number;
}

export interface SurfaceSurvey {
  groundId: Id;
  name: string;
  at: number;
  sample: string;
  note: string;
}

export interface CompletedMissionRecord {
  id: string;
  vehicleLabel: string;
  targetName: string;
  completedAt: number;
}

export interface MissionTarget {
  ground: Ground;
  portId: Id;
  landingPlace: Id;
  dv: number;
  bestDv: number;
  bestDepart: number;
  windowOptimal: boolean;
  minutes: number;
  path: { x: number; y: number }[];
  surveyed: boolean;
  air: string;
  pull: number;
}

export const missionOf = (world: World): SpaceMission | null => (world.flags[SPACE_MISSION] as unknown as SpaceMission | undefined) ?? null;
export const surveysOf = (world: World): Record<Id, SurfaceSurvey> =>
  (world.flags[SPACE_SURVEYS] as unknown as Record<Id, SurfaceSurvey> | undefined) ?? {};
export const completedMissionsOf = (world: World): CompletedMissionRecord[] =>
  (world.flags[COMPLETED_MISSIONS] as unknown as CompletedMissionRecord[] | undefined) ?? [];

export function isMagicSpaceEnabled(game: Game): boolean {
  if (game.world.flags.magicLevel === 'rare' || game.world.flags.magicLevel === 'common') return true;
  if (!game.content.isLoaded('magic') || !game.content.worldOptions.has('magic.level')) return false;
  const chosen = game.option<string>('magic.level');
  if (chosen === 'rare' || chosen === 'common') return true;
  if (chosen === 'none') return false;
  const themeId = typeof game.world.flags.magicTheme === 'string' ? game.world.flags.magicTheme : undefined;
  const theme = themeId ? game.content.customRegistry<{ id: string; rarity: string }>('magic-themes')?.get(themeId) : undefined;
  return !!theme && theme.rarity !== 'none';
}

export function vehiclesFor(game: Game): RocketVehicleDef[] {
  const reg = game.content.customRegistry<RocketVehicleDef>('rocket-vehicles')?.all() ?? ROCKET_VEHICLES;
  const transportOrd = trackAgeOf(game.world, 'transport', game).order;
  const buildingOrd = trackAgeOf(game.world, 'building', game).order;
  const magic = isMagicSpaceEnabled(game);
  return reg.filter((v) => {
    const need = ageNamed(game, v.minAge)?.order ?? 0;
    if (v.magic) return magic && buildingOrd >= need;
    return transportOrd >= need;
  });
}

export function hasLocalLaunchpad(game: Game, districtId: Id): boolean {
  if (Object.values(builtSpaceSitesOf(game.world)).some((s) => s.kind === 'launch-pad' && s.district === districtId)) return true;
  return Object.values(game.world.places).some((p) => p.district === districtId && p.tags.includes('launch-site'));
}

export function missionControlAvailable(game: Game): boolean {
  if (!game.content.isLoaded('spacecraft')) return false;
  return (
    Object.keys(groundsOf(game.world)).length > 1 ||
    portsOf(game).length > 0 ||
    knowsTrack(game, 'transport', 'digital') ||
    (isMagicSpaceEnabled(game) && knowsTrack(game, 'building', 'renaissance')) ||
    Object.keys(builtSpaceSitesOf(game.world)).length > 0
  );
}

const SOL: Star = { name: 'Sol', mass: 1, color: '#fff0c2' };
const SOL_GROUNDS: readonly Ground[] = [
  {
    id: 'earth',
    name: 'Earth',
    about: 'Blue oceans, breathable air and your homeworld beneath Sol.',
    kit: 'modern',
    air: 'open',
    pull: 1,
    size: 6371,
    orbit: { around: SOL, far: 149_600_000, turn: 0.12 },
    seen: { color: '#4d87c8' },
  },
  {
    id: 'leo-station',
    name: 'LEO Orbital Station',
    about: 'A pressurized docking ring circling 400 km above Earth.',
    kit: 'station',
    air: 'kept',
    adrift: true,
    pull: 0.05,
    orbit: { around: 'earth', far: 6_771 },
    sky: {
      top: '#050711',
      low: '#0e1630',
      day: 0,
      light: 0.72,
      globes: [{ color: '#4d87c8', size: 0.65, way: 3.1, up: 0.18 }],
    },
  },
  {
    id: 'luna',
    name: 'Luna',
    about: 'Cratered grey regolith, sharp shadows and Earth suspended over the horizon.',
    kit: 'lunar',
    air: 'none',
    pull: 0.17,
    size: 1737,
    orbit: { around: 'earth', far: 384_400, turn: 0.35 },
    sky: {
      top: '#04050b',
      low: '#0a0d18',
      day: 0,
      light: 0.75,
      globes: [{ color: '#4d87c8', size: 0.32, way: 2.2, up: 0.42 }],
    },
    land: {
      grass: '#8b909a',
      leaves: ['#7c818b', '#989ca6'],
      stem: '#686d76',
      walls: ['#cfd5dc', '#9ea6b0'],
      grows: 'none',
      builds: 'domes',
      craters: true,
      wild: [],
    },
    seen: { color: '#c4c7cf' },
  },
  {
    id: 'ares',
    name: 'Ares (Mars)',
    about: 'Rust-red basins, thin cold carbon-dioxide air and distant twin moons.',
    kit: 'martian',
    air: 'thin',
    pull: 0.38,
    size: 3390,
    orbit: { around: SOL, far: 227_900_000, turn: 0.22 },
    sky: {
      top: '#5a3228',
      low: '#c97e5d',
      day: 0.85,
    },
    land: {
      grass: '#a95b3c',
      leaves: ['#8e4b32', '#be6d4c'],
      stem: '#6d3b28',
      walls: ['#c98766', '#9d6248'],
      grows: 'none',
      builds: 'domes',
      craters: true,
      wild: [],
    },
    seen: { color: '#c86846' },
  },
];

/** Lazily bootstrap Earth, LEO Station, Luna, and Ares (Mars) on single-ground worlds via replay-safe events. */
export function ensureLaunchSystem(game: Game): boolean {
  const existing = groundsOf(game.world);
  if (Object.keys(existing).length >= 2) return false;

  const currentPlace = game.world.places[game.player.location];
  const homeDistrict = currentPlace?.district ?? Object.keys(game.world.districts)[0] ?? 'earth-landing';
  const homeStop = currentPlace?.id ?? game.player.homeId ?? Object.keys(game.world.places)[0] ?? homeDistrict;

  game.emit('spacecraft.bind-ground', { ground: 'earth' });
  const nextGrounds: Record<Id, Ground> = { ...existing };
  for (const g of SOL_GROUNDS) nextGrounds[g.id] = g;
  game.emit('flag.set', { key: GROUNDS, value: nextGrounds as never });

  const offworldDistricts: District[] = [
    {
      id: 'leo-dock',
      name: 'Orbital Ring',
      ground: 'leo-station',
      x: 16,
      y: 0,
      description: 'Docking trusses, solar wings and observation ports 400 km above Earth.',
    },
    {
      id: 'luna-tranquility',
      name: 'Mare Tranquillitatis',
      ground: 'luna',
      x: 20,
      y: 0,
      description: 'Ancient basalt flats ringed by crater rims under a star-filled black sky.',
    },
    {
      id: 'ares-jezero',
      name: 'Jezero Crater',
      ground: 'ares',
      x: 24,
      y: 0,
      description: 'Dry river delta sediments, rusted boulders and thin salmon skies.',
    },
  ];
  for (const district of offworldDistricts) {
    if (!game.world.districts[district.id]) game.emit('district.add', { district });
  }

  const offworldPlaces: Place[] = [
    {
      id: 'leo.concourse',
      name: 'Orbital Concourse',
      district: 'leo-dock',
      kind: 'office',
      viewpoint: 'interior',
      tags: ['launch-site', 'breathers', 'safe-house'],
      public: true,
      description: 'Cupola windows frame the curved blue limb of Earth silently rotating beneath you.',
      rooms: [
        {
          id: 'deck',
          name: 'Observation Deck',
          kind: 'hall',
          description: 'Cupola windows over Earth and telemetry consoles.',
          tags: ['launch-site'],
        },
        { id: 'airlock', name: 'Docking Airlock', kind: 'hall', description: 'Pressurized hatchway with vacuum suit racks.', tags: ['breathers'] },
      ],
    },
    {
      id: 'luna.landing',
      name: 'Tranquility Base',
      district: 'luna-tranquility',
      kind: 'park',
      viewpoint: 'exterior',
      tags: ['outdoors', 'park', 'launch-site', 'breathers', 'safe-house'],
      public: true,
      description: 'Footprints stay crisp in fine grey regolith; Earth hangs unblinking above the horizon.',
    },
    {
      id: 'ares.landing',
      name: 'Jezero Crater Outpost',
      district: 'ares-jezero',
      kind: 'park',
      viewpoint: 'exterior',
      tags: ['outdoors', 'park', 'launch-site', 'breathers', 'safe-house'],
      public: true,
      description: 'A shallow rusted delta bed warmed by pale sunlight through thin dusty air.',
    },
  ];
  for (const place of offworldPlaces) {
    if (!game.world.places[place.id]) game.emit('place.add', { place });
  }

  const prevDyn = (game.world.flags[DYNAMIC_PORTS] as unknown as PortDef[] | undefined) ?? [];
  const nextDyn = [...prevDyn];
  const additions: PortDef[] = [
    {
      id: 'earth',
      label: 'Earth Launch Complex',
      district: homeDistrict,
      stop: homeStop,
      arriving: 'Chutes billow open against blue sky. Welcome back to Earth.',
    },
    {
      id: 'leo-station',
      label: 'LEO Orbital Station',
      district: 'leo-dock',
      stop: 'leo.concourse',
      arriving: 'Docking clamps lock with a quiet metallic thud. Weightlessness takes hold.',
    },
    {
      id: 'luna',
      label: 'Luna — Tranquility Base',
      district: 'luna-tranquility',
      stop: 'luna.landing',
      arriving: 'Dust lifts and falls in slow arcs. Contact light — engine stop on Luna.',
    },
    {
      id: 'ares',
      label: 'Ares — Jezero Crater',
      district: 'ares-jezero',
      stop: 'ares.landing',
      arriving: 'Retro-thrusters hush across the red delta. Gravity settles at 0.38 g.',
    },
  ];
  for (const p of additions) {
    if (!nextDyn.some((e) => e.id === p.id)) nextDyn.push(p);
  }
  game.emit('flag.set', { key: DYNAMIC_PORTS, value: nextDyn as never });
  return true;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Shape compatible with `Chart` in `SpaceChart.svelte`, independent of `spacecraft.travel` drive mode. */
export function systemPreviewOf(game: Game, at = game.world.time) {
  const world = game.world;
  const grounds = Object.values(groundsOf(world));
  if (!grounds.some((g) => g.orbit)) return null;
  const portOn = new Map(portsOf(game).map((p) => [groundOfPort(world, p)?.id, p.id]));
  const planets: { id: Id; name: string; color: string; ring?: string; far: number; x: number; y: number; port?: Id }[] = [];
  const stations: { id: Id; name: string; around: Id; port?: Id }[] = [];
  let star: Star | undefined;
  for (const g of grounds) {
    const around = g.orbit?.around;
    if (!around) continue;
    const port = portOn.get(g.id);
    if (typeof around === 'string') {
      stations.push({ id: g.id, name: g.name, around, port });
      continue;
    }
    star ??= around;
    const { x, y } = planetAt(g, around, at);
    planets.push({ id: g.id, name: g.name, color: '#8f9bb8', ...g.seen, far: g.orbit!.far, x, y, port });
  }
  if (!star) return null;
  const here = groundAt(world, game.player.location)?.id ?? null;
  return { star, planets, stations, here, voyage: null as null };
}

/** Coming down on an airless moon takes fuel of its own. */
const landingBonus = (to: Ground): number =>
  to.orbit && typeof to.orbit.around === 'string' && !to.adrift && (to.air ?? 'open') === 'none'
    ? round1(Math.sqrt(2 * (to.pull ?? 0.17) * 9.80665e-3 * (to.size ?? 1737)) * 0.78)
    : 0;

/** Realistic delta-v, timing, and path between two grounds (powered descent added for airless moons). */
export function missionDeltaV(world: World, from: Ground, to: Ground, at = world.time) {
  const lunarLandingBonus = landingBonus(to);
  const choices = choicesBetween(world, from, to, at, 60);
  if (choices && (choices.now || choices.best)) {
    const picked = choices.now ?? choices.best!;
    const best = choices.best ?? picked;
    const dv = round1(picked.dv + lunarLandingBonus);
    const bestDv = round1(best.dv + lunarLandingBonus);
    const windowOptimal = !!choices.now && choices.now.dv <= best.dv * 1.15;
    const path = pathOf(world, from, to, picked.depart, picked.minutes);
    return { dv, bestDv, bestDepart: best.depart, windowOptimal, minutes: picked.minutes, path };
  }
  const dist = Math.hypot((from.at?.x ?? 0) - (to.at?.x ?? 1), (from.at?.y ?? 0) - (to.at?.y ?? 0));
  const dv = round1(Math.min(18, Math.max(8.5, 8.5 + dist * 0.8 + lunarLandingBonus)));
  return { dv, bestDv: dv, bestDepart: at, windowOptimal: true, minutes: 360, path: [] as { x: number; y: number }[] };
}

/** Where a rocket could go from here, without any sums: menus ask all the time. */
function placesToGo(game: Game): { origin: Ground; to: { port: PortDef; ground: Ground }[] } | null {
  const grounds = groundsOf(game.world);
  if (Object.keys(grounds).length < 2) return null;
  const origin = groundAt(game.world, game.player.location) ?? grounds.earth ?? Object.values(grounds)[0]!;
  const seen = new Set<Id>();
  const to: { port: PortDef; ground: Ground }[] = [];
  for (const p of portsOf(game)) {
    const g = groundOfPort(game.world, p);
    if (!g || g.id === origin.id || g.id === 'open-space' || seen.has(g.id)) continue;
    seen.add(g.id);
    to.push({ port: p, ground: g });
  }
  return { origin, to };
}

/** What each of them takes, leaving now. */
function fuelToGo(game: Game): { ground: Ground; dv: number }[] {
  const go = placesToGo(game);
  if (!go) return [];
  return go.to.map(({ ground }) => {
    const choices = choicesBetween(game.world, go.origin, ground, game.world.time, 60);
    return { ground, dv: choices?.now ? round1(choices.now.dv + landingBonus(ground)) : missionDeltaV(game.world, go.origin, ground).dv };
  });
}

export function missionTargetsOf(game: Game, at = game.world.time): MissionTarget[] {
  const go = placesToGo(game);
  if (!go) return [];
  const surveys = surveysOf(game.world);
  const out: MissionTarget[] = [];
  for (const { port: p, ground: g } of go.to) {
    const calc = missionDeltaV(game.world, go.origin, g, at);
    out.push({
      ground: g,
      portId: p.id,
      landingPlace: p.stop,
      dv: calc.dv,
      bestDv: calc.bestDv,
      bestDepart: calc.bestDepart,
      windowOptimal: calc.windowOptimal,
      minutes: calc.minutes,
      path: calc.path,
      surveyed: !!surveys[g.id],
      air: g.air ?? 'open',
      pull: g.pull ?? 1,
    });
  }
  return out;
}

const SAMPLE_BY_AIR: Record<string, { sample: string; note: string; grant: number }> = {
  none: { sample: 'Anorthosite basalt core', note: 'Crisp unweathered regolith and micro-impact glass beads sealed for return study.', grant: 80 },
  thin: { sample: 'Ferric delta siltstone', note: 'Layered mineral veins hinting at ancient flowing basins under thin dusty air.', grant: 90 },
  kept: { sample: 'Orbital micrometeoroid plate', note: 'Collected dust streaks and solar-wind readings from outside the docking ring.', grant: 55 },
  open: { sample: 'Biosphere soil & pollen jar', note: 'Atmospheric spectrograph readings paired with native surface sediment.', grant: 65 },
};

function currentOrigin(game: Game): { groundId: Id; placeId: Id } {
  const g = groundAt(game.world, game.player.location);
  const first = Object.values(groundsOf(game.world))[0];
  return { groundId: g?.id ?? first?.id ?? 'earth', placeId: game.player.location };
}

function advanceMission(game: Game, who: Id, m: SpaceMission): void {
  const now = game.world.time;
  const isLocalHop = (() => {
    const grounds = groundsOf(game.world);
    const o = grounds[m.originGround];
    const t = grounds[m.targetGround];
    return !!(o && t && (o.orbit?.around === t.id || t.orbit?.around === o.id));
  })();
  const isStation = groundsOf(game.world)[m.targetGround]?.adrift === true;
  if (m.phase === 'ascent') {
    const nextPhase: MissionPhase = isStation ? 'landed' : 'orbit';
    const nextLog = isStation
      ? [...m.stageLog, `Orbital circularization complete. Docked at ${m.targetName}.`]
      : [...m.stageLog, `Stage ${Math.min(2, m.stageCount)} SECO. Stable parking orbit achieved.`];
    const next: SpaceMission = {
      ...m,
      phase: nextPhase,
      stageIndex: Math.min(m.stageCount, Math.max(m.stageIndex, 2)),
      stageLog: nextLog,
    };
    game.emit('spacecraft.mission', { mission: next });
    if (nextPhase === 'landed') finishArrival(game, who, next);
    else game.narrate(`Upper stage cuts out cleanly. ${m.vehicleLabel} coasts in silent parking orbit above ${m.originGround}.`, 'scene');
    return;
  }
  if (m.phase === 'orbit') {
    const next: SpaceMission = {
      ...m,
      phase: 'transfer',
      stageIndex: Math.min(m.stageCount, Math.max(m.stageIndex, 2)),
      stageLog: [...m.stageLog, `${isLocalHop ? 'Transfer' : 'Interplanetary'} injection burn complete. Coasting toward ${m.targetName}.`],
    };
    game.emit('spacecraft.mission', { mission: next });
    game.narrate(`Injection burn nominal — ${m.vehicleLabel} arcs outward toward ${m.targetName}.`, 'scene');
    return;
  }
  if (m.phase === 'transfer') {
    const next: SpaceMission = {
      ...m,
      phase: 'landed',
      stageIndex: m.stageCount,
      stageLog: [...m.stageLog, `Descent burn complete (${Math.round((now - m.startedAt) / 60)}h elapsed). Touchdown at ${m.targetName}.`],
    };
    game.emit('spacecraft.mission', { mission: next });
    finishArrival(game, who, next);
  }
}

function finishArrival(game: Game, who: Id, m: SpaceMission): void {
  const g = groundsOf(game.world)[m.targetGround];
  game.emit('move', { who, to: m.targetPlace });
  if (who === game.world.playerId) setWorldPosition(game, null);
  const crewNotes: string[] = [];
  for (const cid of m.crewIds ?? []) {
    if (!game.world.characters[cid]) continue;
    game.emit('move', { who: cid, to: m.targetPlace });
    if ((g?.air === 'none' || g?.air === 'thin') && !airSupplyOf(game, cid, g.air)) {
      const itemId = m.grantsAirWard ? AETHER_WARD_CHARM : 'vac-suit';
      if (game.content.items.has(itemId)) game.give(cid, itemId, 1);
    }
    game.relate(who, cid, { 'rel.familiarity': 6, 'rel.affection': 4 });
    game.remember(cid, [who], `Landed on ${m.targetName} aboard ${m.vehicleLabel}.`, { kind: 'life', salience: 8 });
    crewNotes.push(game.world.characters[cid]?.name ?? cid);
  }
  const preferredRover = roverKindForGround(game, g ?? null);
  const roverBayNote =
    g && ownsRoverKind(game.world, who, preferredRover) && roversOnGround(game.world, g.id, who).length === 0
      ? ` Your ${preferredRover === 'ley-carriage' ? 'Ley-Carriage' : 'Surface Rover'} bay is ready to deploy.`
      : '';
  const pullText = g?.pull !== undefined ? `${g.pull.toFixed(2)} g` : '1.00 g';
  const airText = g?.air === 'none' ? 'vacuum outside' : g?.air === 'thin' ? 'thin dusty air' : g?.air === 'kept' ? 'kept station air' : 'open air';
  game.as(who, () => {
    game.narrate(
      `Touchdown at ${m.targetName} (${pullText}, ${airText}).${crewNotes.length ? ` Crew aboard: ${crewNotes.join(', ')}.` : ''} ${m.grantsAirWard ? 'Your arcane air-ward shimmers steadily around you.' : 'Check your suit seals before stepping clear.'}${roverBayNote}`,
      'scene',
    );
    game.interrupt(`Landed at ${m.targetName}.`);
    game.remember(who, m.crewIds ?? [], `Landed on ${m.targetName} aboard ${m.vehicleLabel}.`, { kind: 'life', salience: 8 });
  });
}

export function registerRockets(api: ModApi): void {
  api.defineRegistry<RocketVehicleDef>('rocket-vehicles');
  for (const v of ROCKET_VEHICLES) api.registry<RocketVehicleDef>('rocket-vehicles').add(v);

  api.item({
    id: AETHER_WARD_CHARM,
    label: 'Aether Air-Ward Charm',
    price: 30,
    tags: ['air:none', 'magic:ward'],
    description: 'An inscribed brass-and-quartz pendant sustaining a breathable bubble even in vacuum.',
  });

  api.registry<AirSupply>('air-supplies').add({
    id: 'aether-envelope',
    label: 'Arcane air-ward envelope',
    copes: 'none',
    has(game, who) {
      const m = missionOf(game.world);
      return !!m?.grantsAirWard && m.phase === 'landed' && groundAt(game.world, game.char(who).location)?.id === m.targetGround;
    },
  });

  api.event<{ ground: Id }>({
    id: 'spacecraft.bind-ground',
    reduce(world, d) {
      for (const dist of Object.values(world.districts)) {
        if (!dist.ground) dist.ground = d.ground;
      }
    },
  });
  api.event<{ mission: SpaceMission | null }>({
    id: 'spacecraft.mission',
    reduce(world, d) {
      if (d.mission) world.flags[SPACE_MISSION] = structuredClone(d.mission) as never;
      else delete world.flags[SPACE_MISSION];
    },
  });
  api.event<{ record: CompletedMissionRecord }>({
    id: 'spacecraft.mission-complete',
    reduce(world, d) {
      world.flags[COMPLETED_MISSIONS] = [...completedMissionsOf(world), d.record] as never;
    },
  });
  api.event<SurfaceSurvey>({
    id: 'spacecraft.survey',
    reduce(world, d) {
      world.flags[SPACE_SURVEYS] = { ...surveysOf(world), [d.groundId]: structuredClone(d) } as never;
    },
  });

  api.action({
    id: 'spacecraft.bootstrap-program',
    label: 'Establish space program',
    category: 'Travel',
    description: 'Chart Earth, Low Earth Orbit, Luna, and Ares (Mars) so rockets and missions can launch.',
    visible: (ctx) => !!ctx.actor.isPlayer && missionControlAvailable(ctx.game) && Object.keys(groundsOf(ctx.world)).length < 2,
    minutes: 20,
    perform(ctx) {
      const added = ensureLaunchSystem(ctx.game);
      if (added) {
        ctx.game.narrate('Tracking dishes align on Sol. Low Earth Orbit, Luna, and Ares (Mars) are now plotted in Mission Control.', 'good');
      }
    },
  });

  api.action({
    id: 'spacecraft.launch-prep',
    label: 'Prepare rocket mission',
    category: 'Travel',
    description: 'Stack a vehicle on the pad and verify its delta-v budget for a chosen world.',
    visible: (ctx) => !!ctx.actor.isPlayer && missionControlAvailable(ctx.game) && !missionOf(ctx.world) && !!placesToGo(ctx.game)?.to.length,
    variants(ctx) {
      const vehicles = vehiclesFor(ctx.game);
      const targets = fuelToGo(ctx.game);
      const discount = hasLocalLaunchpad(ctx.game, ctx.place.district) ? LAUNCHPAD_DISCOUNT : 1;
      const out: { key: string; label: string; description: string }[] = [];
      for (const v of vehicles) {
        const vDv = totalDvOf(v);
        const cost = Math.round(totalFuelCostOf(v) * discount);
        for (const t of targets) {
          if (vDv < t.dv) continue;
          out.push({
            key: `${v.id}~${t.ground.id}`,
            label: `${v.label} → ${t.ground.name}`,
            description: `${vDv.toFixed(1)} / ${t.dv.toFixed(1)} km/s Δv · ${money(cost)} propellant${discount < 1 ? ' (pad discount)' : ''}.`,
          });
        }
      }
      return out;
    },
    available(ctx) {
      if (!ctx.variant?.key) return 'Pick a vehicle and destination.';
      const [vid, tid] = ctx.variant.key.split('~');
      const v = vehiclesFor(ctx.game).find((x) => x.id === vid);
      const t = fuelToGo(ctx.game).find((x) => x.ground.id === tid);
      if (!v || !t) return 'Vehicle or destination is not available.';
      if (totalDvOf(v) < t.dv) return `Needs ${t.dv.toFixed(1)} km/s Δv (${totalDvOf(v).toFixed(1)} available).`;
      return true;
    },
    minutes: 15,
    perform(ctx) {
      const [vid, tid] = (ctx.variant?.key ?? '').split('~');
      const v = vehiclesFor(ctx.game).find((x) => x.id === vid);
      const t = missionTargetsOf(ctx.game).find((x) => x.ground.id === tid);
      if (!v || !t) return;
      const origin = currentOrigin(ctx.game);
      const discount = hasLocalLaunchpad(ctx.game, ctx.place.district) ? LAUNCHPAD_DISCOUNT : 1;
      const fuelCost = Math.round(totalFuelCostOf(v) * discount);
      const mission: SpaceMission = {
        id: `m-${ctx.game.world.time}-${v.id}-${t.ground.id}`,
        vehicleId: v.id,
        vehicleLabel: v.label,
        kind: v.kind,
        originGround: origin.groundId,
        originPlace: origin.placeId,
        targetGround: t.ground.id,
        targetName: t.ground.name,
        targetPortId: t.portId,
        targetPlace: t.landingPlace,
        phase: 'prep',
        stageIndex: 0,
        stageCount: v.stages.length,
        requiredDv: t.dv,
        vehicleDv: totalDvOf(v),
        fuelCost,
        fuelPaid: false,
        startedAt: ctx.game.world.time,
        stageLog: [`${v.label} rolled out for ${t.ground.name} (${totalDvOf(v).toFixed(1)} / ${t.dv.toFixed(1)} km/s Δv budget).`],
        ...(v.grantsAirWard ? { grantsAirWard: true } : {}),
      };
      ctx.game.emit('spacecraft.mission', { mission });
      ctx.game.narrate(`${v.label} stands ready on the pad for ${t.ground.name}. Fuel and check stages when ready.`, 'info');
    },
  });

  api.action({
    id: 'spacecraft.fuel-stage',
    label: 'Fuel & check stages',
    category: 'Travel',
    description: 'Load propellant (applying local ISRU / Aether Charge credits first) and verify life-support gear before launch.',
    visible: (ctx) => !!ctx.actor.isPlayer && missionOf(ctx.world)?.phase === 'prep',
    available(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return 'No active mission.';
      const { cash } = netMissionFuelCost(ctx.world, m.originGround, m.fuelCost);
      return ctx.game.stat(ctx.actor.id, MONEY) >= cash ? true : `Needs ${money(cash)} for remaining propellant.`;
    },
    minutes: 20,
    perform(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return;
      const { isruCredit, cash } = netMissionFuelCost(ctx.world, m.originGround, m.fuelCost);
      if (isruCredit > 0) {
        ctx.game.emit('spacecraft.isru-reserve', { groundId: m.originGround, delta: -isruCredit });
      }
      if (cash > 0) {
        pay(ctx.game, ctx.actor.id, -cash, { with: 'Launch Operations', category: 'transport', note: `${m.vehicleLabel} propellant` });
      }
      const targetAir = groundsOf(ctx.world)[m.targetGround]?.air;
      let kitNote = '';
      const issueTo = [ctx.actor.id, ...(m.crewIds ?? [])];
      if (targetAir === 'none' || targetAir === 'thin') {
        const itemId = m.grantsAirWard ? AETHER_WARD_CHARM : 'vac-suit';
        let issued = 0;
        for (const who of issueTo) {
          if (!ctx.game.world.characters[who] || airSupplyOf(ctx.game, who, targetAir)) continue;
          if (ctx.game.content.items.has(itemId)) {
            ctx.game.give(who, itemId, 1);
            issued++;
          }
        }
        if (issued > 0) {
          kitNote = m.grantsAirWard ? ` Issued ${issued}× Aether Air-Ward Charm.` : ` Issued ${issued}× vacuum suit.`;
        }
      }
      const fuelText = isruCredit > 0 ? `ISRU covered ${money(isruCredit)}, cash ${money(cash)}` : money(m.fuelCost);
      ctx.game.emit('spacecraft.mission', {
        mission: {
          ...m,
          phase: 'fueled',
          fuelPaid: true,
          isruFuelUsed: isruCredit,
          stageLog: [...m.stageLog, `Propellant loaded (${fuelText}). All ${m.stageCount} stages green.${kitNote}`],
        },
      });
      ctx.game.narrate(`${m.vehicleLabel} is fueled (${fuelText}), pressurized, and cleared for ignition.${kitNote}`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.launch-mission',
    label: 'Ignite & launch',
    category: 'Travel',
    primary: true,
    description: 'Ignite Stage 1 and lift off toward orbit.',
    visible: (ctx) => !!ctx.actor.isPlayer && missionOf(ctx.world)?.phase === 'fueled',
    minutes: 15,
    perform(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return;
      const msg =
        m.kind === 'arcane'
          ? 'Lift-sigils ring clear, brass stays hum, and the vessel climbs cleanly above the clouds.'
          : 'Main engine ignition — liftoff! Max-Q cleared; Stage 1 MECO nominal.';
      ctx.game.emit('spacecraft.mission', {
        mission: {
          ...m,
          phase: 'ascent',
          stageIndex: 1,
          startedAt: ctx.game.world.time,
          stageLog: [...m.stageLog, msg],
        },
      });
      ctx.game.narrate(msg, 'scene');
    },
  });

  api.action({
    id: 'spacecraft.advance-stage',
    label: 'Execute next stage',
    category: 'Travel',
    primary: true,
    description: 'Perform the next orbital insertion, transfer burn, or powered touchdown.',
    visible: (ctx) => {
      const p = missionOf(ctx.world)?.phase;
      return !!ctx.actor.isPlayer && (p === 'ascent' || p === 'orbit' || p === 'transfer');
    },
    minutes(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return 15;
      if (m.phase === 'ascent') return 30;
      if (m.phase === 'orbit') return 60;
      const grounds = groundsOf(ctx.world);
      const local = grounds[m.originGround]?.orbit?.around === m.targetGround || grounds[m.targetGround]?.orbit?.around === m.originGround;
      return local ? 180 : 360;
    },
    perform(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return;
      advanceMission(ctx.game, ctx.actor.id, m);
    },
  });

  api.action({
    id: 'spacecraft.survey-body',
    label: 'Survey surface',
    category: 'Travel',
    description: 'Collect surface samples, record telemetry in the Lore Codex, and claim a science grant.',
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g || g.id === 'earth' || g.id === 'open-space' || surveysOf(ctx.world)[g.id]) return false;
      const m = missionOf(ctx.world);
      return (!!m && m.phase === 'landed' && m.targetGround === g.id) || Object.keys(groundsOf(ctx.world)).length > 1;
    },
    minutes: 45,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const spec = SAMPLE_BY_AIR[g.air ?? 'open'] ?? SAMPLE_BY_AIR.open!;
      const colBoost = colonistBoostOf(ctx.world, g.id);
      const hasRover = roversOnGround(ctx.world, g.id, ctx.actor.id).length > 0;
      const m = missionOf(ctx.world);
      const hasCrew = !!m && m.phase === 'landed' && m.targetGround === g.id && (m.crewIds?.length ?? 0) > 0;
      const grant = Math.round(spec.grant * colBoost * (hasRover || hasCrew ? 1.15 : 1));
      const survey: SurfaceSurvey = {
        groundId: g.id,
        name: g.name,
        at: ctx.game.world.time,
        sample: spec.sample,
        note: spec.note,
      };
      ctx.game.emit('spacecraft.survey', survey);
      const entry: LoreEntry = {
        id: `survey:${g.id}`,
        title: `Planetary Survey: ${g.name}`,
        category: 'Exploration',
        body: `${spec.sample} (${(g.pull ?? 1).toFixed(2)} g, air: ${g.air ?? 'open'}). ${spec.note}`,
        t: ctx.game.world.time,
      };
      ctx.game.emit('lore.add', { entry });
      pay(ctx.game, ctx.actor.id, grant, { with: 'Survey Archive', category: 'other', note: `${g.name} samples` });
      if (ctx.game.content.stats.has('skill.spacewalking')) ctx.game.addStats(ctx.actor.id, { 'skill.spacewalking': 6 });
      const bonusNote = [colBoost > 1 ? `×${colBoost.toFixed(2)} colony` : '', hasRover ? 'rover' : hasCrew ? 'crew' : '']
        .filter(Boolean)
        .join(' + ');
      ctx.game.narrate(
        `Logged ${spec.sample} from ${g.name} into the Lore Codex (+${money(grant)} grant${bonusNote ? `, ${bonusNote}` : ''}).`,
        'good',
      );
    },
  });

  api.action({
    id: 'spacecraft.return-home',
    label: 'Return home',
    category: 'Travel',
    description: 'Fire the ascent and return burn back to your launch origin.',
    visible: (ctx) => !!ctx.actor.isPlayer && missionOf(ctx.world)?.phase === 'landed',
    minutes: 120,
    perform(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return;
      const residents = colonyResidentsOf(ctx.world);
      const returningCrew: string[] = [];
      for (const cid of m.crewIds ?? []) {
        if (!ctx.game.world.characters[cid]) continue;
        if (residents[cid]?.groundId === m.targetGround) continue;
        ctx.game.emit('move', { who: cid, to: m.originPlace });
        returningCrew.push(ctx.game.world.characters[cid]?.name ?? cid);
      }
      ctx.game.emit('move', { who: ctx.actor.id, to: m.originPlace });
      if (ctx.actor.id === ctx.game.world.playerId) setWorldPosition(ctx.game, null);
      ctx.game.emit('spacecraft.mission-complete', {
        record: { id: m.id, vehicleLabel: m.vehicleLabel, targetName: m.targetName, completedAt: ctx.game.world.time },
      });
      ctx.game.emit('spacecraft.mission', { mission: null });
      ctx.game.narrate(
        `Return burn complete. ${m.vehicleLabel} brings you${returningCrew.length ? ` and ${returningCrew.join(', ')}` : ''} safely back from ${m.targetName}.`,
        'good',
      );
    },
  });

  api.action({
    id: 'spacecraft.abort-mission',
    label: 'Stand down mission',
    category: 'Travel',
    description: 'Cancel pre-launch preparations and refund any propellant already loaded.',
    visible: (ctx) => {
      const p = missionOf(ctx.world)?.phase;
      return !!ctx.actor.isPlayer && (p === 'prep' || p === 'fueled');
    },
    minutes: 5,
    perform(ctx) {
      const m = missionOf(ctx.world);
      if (!m) return;
      const isruRefund = m.isruFuelUsed ?? 0;
      const cashRefund = Math.max(0, m.fuelCost - isruRefund);
      if (m.fuelPaid) {
        if (isruRefund > 0) ctx.game.emit('spacecraft.isru-reserve', { groundId: m.originGround, delta: isruRefund });
        if (cashRefund > 0) pay(ctx.game, ctx.actor.id, cashRefund, { with: 'Launch Operations', category: 'transport', note: 'Propellant refund' });
      }
      ctx.game.emit('spacecraft.mission', { mission: null });
      ctx.game.narrate(
        `Mission to ${m.targetName} stood down.${m.fuelPaid ? ` Refunded ${money(cashRefund)}${isruRefund > 0 ? ` and restored ${money(isruRefund)} ISRU reserve` : ''}.` : ''}`,
        'info',
      );
    },
  });

  api.action({
    id: 'spacecraft.realm-gate',
    label: 'Step through Realm Portal',
    category: 'Travel',
    primary: true,
    description: 'Cross through the resonant stone archway to another linked realm or world.',
    visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.includes('realm-portal') && isMagicSpaceEnabled(ctx.game),
    variants(ctx) {
      if (Object.keys(groundsOf(ctx.world)).length < 2) {
        return [
          {
            key: 'bootstrap',
            label: 'Attune portal to distant worlds',
            description: 'Link the gateway across Sol and off-world landing grounds.',
          },
        ];
      }
      const here = groundAt(ctx.world, ctx.place.id)?.id;
      const seen = new Set<Id>();
      return portsOf(ctx.game)
        .filter((p) => {
          const g = groundOfPort(ctx.world, p);
          if (!g || g.id === here || g.id === 'open-space' || seen.has(g.id)) return false;
          seen.add(g.id);
          return true;
        })
        .map((p) => ({
          key: p.id,
          label: `Step through to ${p.label}`,
          description: p.arriving ?? `Instant arcane crossing to ${p.label}.`,
        }));
    },
    available(ctx) {
      if (!ctx.variant?.key) return 'Choose a destination through the arch.';
      if (ctx.variant.key === 'bootstrap') return true;
      return portsOf(ctx.game).some((p) => p.id === ctx.variant?.key) ? true : 'That gateway link is quiet.';
    },
    minutes: 5,
    perform(ctx) {
      if (ctx.variant?.key === 'bootstrap') {
        const added = ensureLaunchSystem(ctx.game);
        if (added) {
          ctx.game.narrate('The ley-rings brighten and lock onto distant shores — Earth, LEO, Luna, and Ares (Mars) now answer the arch.', 'good');
        }
        return;
      }
      const port = portsOf(ctx.game).find((p) => p.id === ctx.variant?.key);
      if (!port) return;
      const g = groundOfPort(ctx.world, port);
      const originGround = groundAt(ctx.world, ctx.place.id)?.id ?? null;
      let wardNote = '';
      if ((g?.air === 'none' || g?.air === 'thin') && !airSupplyOf(ctx.game, ctx.actor.id, g.air)) {
        if (ctx.game.content.items.has(AETHER_WARD_CHARM)) {
          ctx.game.give(ctx.actor.id, AETHER_WARD_CHARM, 1);
          wardNote = ' A fresh air-ward charm chimes gently at your collar.';
        }
      }
      const crossedNames: string[] = [];
      for (const cid of portalCrewOf(ctx.world)) {
        const ch = ctx.game.world.characters[cid];
        if (!ch || ch.flags.dead) continue;
        const cGround = groundAt(ctx.world, ch.location)?.id ?? null;
        if (originGround && cGround && cGround !== originGround) continue;
        ctx.game.emit('move', { who: cid, to: port.stop });
        if ((g?.air === 'none' || g?.air === 'thin') && !airSupplyOf(ctx.game, cid, g.air) && ctx.game.content.items.has(AETHER_WARD_CHARM)) {
          ctx.game.give(cid, AETHER_WARD_CHARM, 1);
        }
        ctx.game.remember(cid, [ctx.actor.id], `Crossed the Realm Portal to ${port.label}.`, { kind: 'life', salience: 7 });
        crossedNames.push(ch.name);
      }
      ctx.game.emit('move', { who: ctx.actor.id, to: port.stop });
      if (ctx.actor.id === ctx.game.world.playerId) setWorldPosition(ctx.game, null);
      ctx.game.narrate(
        `${port.arriving ?? `You step through the luminous archway into ${port.label}.`}${crossedNames.length ? ` (${crossedNames.join(', ')} step${crossedNames.length > 1 ? '' : 's'} through beside you.)` : ''}${wardNote}`,
        'scene',
      );
      ctx.game.remember(ctx.actor.id, portalCrewOf(ctx.world), `Crossed the Realm Portal to ${port.label}.`, { kind: 'life', salience: 7 });
    },
  });
}

// Alternate-history technology timelines: decouple a world's visual kit (`worldKit`), base era (`techAge`),
// magic level, and individual domain tracks (power, water, gas, comms, materials, transport, building, medicine, automation).
// Mods and JSON packs may register custom timelines via the `tech-timelines` registry or override individual tracks via
// `world.flags.techTracks` without touching engine code.
import type { Game, Id, ModApi, World } from '@lifesim/engine';
import { ageIdOf, ageNamed, agesOf, TECH_AGES, type TechAge } from './ages';
import { registerEraProgression } from './era-progression';

export const TECH_TRACKS = ['power', 'water', 'gas', 'comms', 'materials', 'transport', 'building', 'medicine', 'automation'] as const;
export type TechTrack = (typeof TECH_TRACKS)[number];

export interface TechTimeline {
  id: Id;
  label: string;
  /** Short badge shown on pack pickers and building headers when non-standard. */
  badge?: string;
  about: string;
  defaultKit?: Id;
  defaultAge?: Id;
  magic?: 'none' | 'low' | 'high';
  /** Per-domain tech age overrides. Unspecified tracks inherit the world's `techAge`. */
  tracks: Partial<Record<TechTrack, Id>>;
  /** Style tags matched by alternate-history parts, methods, and fitting techniques. */
  tags?: readonly string[];
}

export const TECH_TIMELINES: readonly TechTimeline[] = [
  {
    id: 'standard',
    label: 'Standard history',
    about: 'Earth historical progression from stone tools through the four industrial revolutions to starfaring.',
    tracks: {},
    tags: [],
  },
  {
    id: 'steampunk',
    label: 'Steampunk (Brass & Steam)',
    badge: 'Steampunk',
    about: 'High-pressure steam, coal gas, brass clockwork, telegraph lines and airships — with no digital electronics or silicon.',
    defaultAge: 'steam',
    tracks: {
      power: 'steam',
      gas: 'steam',
      comms: 'steam',
      water: 'electric',
      materials: 'electric',
      transport: 'steam',
      building: 'steam',
      medicine: 'electric',
      automation: 'steam',
    },
    tags: ['steampunk'],
  },
  {
    id: 'solarpunk',
    label: 'Solarpunk (Bio-Industrial)',
    badge: 'Solarpunk',
    about: 'Clean solar, wind and hydro microgrids, local mesh comms, mass timber and living roofs with low heavy industry.',
    defaultAge: 'connected',
    tracks: {
      power: 'connected',
      gas: 'primitive',
      comms: 'connected',
      water: 'connected',
      materials: 'connected',
      transport: 'connected',
      building: 'connected',
      medicine: 'connected',
      automation: 'connected',
    },
    tags: ['solarpunk'],
  },
  {
    id: 'arcane-industrial',
    label: 'Arcane-Industrial',
    badge: 'Arcane-Industrial',
    about: 'Medieval and Renaissance masonry paired with crystal-conduit lighting, rune-warmed hearths and guild-run arcane lifts.',
    defaultAge: 'renaissance',
    magic: 'high',
    tracks: {
      power: 'electric',
      gas: 'medieval',
      comms: 'steam',
      water: 'renaissance',
      materials: 'renaissance',
      transport: 'medieval',
      building: 'renaissance',
      medicine: 'electric',
      automation: 'steam',
    },
    tags: ['arcane', 'arcane-industrial'],
  },
  {
    id: 'salvage',
    label: 'Salvage & Regression',
    badge: 'Salvage',
    about: 'Mixed remnants of higher-era power and electronics pieced together with low-era hand tools and craft.',
    defaultAge: 'medieval',
    tracks: {
      power: 'digital',
      gas: 'primitive',
      comms: 'steam',
      water: 'medieval',
      materials: 'medieval',
      transport: 'steam',
      building: 'medieval',
      medicine: 'steam',
      automation: 'primitive',
    },
    tags: ['salvage'],
  },
];

const STANDARD = TECH_TIMELINES[0]!;
const FALLBACK_AGE = TECH_AGES.find((a) => a.id === 'connected')!;

const timelinesOf = (game?: Game): readonly TechTimeline[] => game?.content.customRegistry<TechTimeline>('tech-timelines')?.all() ?? TECH_TIMELINES;

/** Active timeline id from `world.flags.techTimeline`, falling back to the world option (if non-default) or `'standard'`. */
export const timelineIdOf = (world: World): Id => {
  if (typeof world.flags.techTimeline === 'string' && world.flags.techTimeline) return world.flags.techTimeline;
  const opt = world.options?.['core-life.tech-timeline'];
  if (typeof opt === 'string' && opt && opt !== 'world') return opt;
  return 'standard';
};

/** Resolve the world's active `TechTimeline` definition. */
export const timelineOf = (world: World, game?: Game): TechTimeline => {
  const id = timelineIdOf(world);
  return timelinesOf(game).find((t) => t.id === id) ?? STANDARD;
};

/** Tags active for alternate-history building parts, methods, and fitting techniques. */
export function timelineTagsOf(world: World, game?: Game): readonly string[] {
  const tl = timelineOf(world, game);
  const extra = world.flags.techTags;
  const list = [...(tl.tags ?? []), ...(Array.isArray(extra) ? extra.filter((x): x is string => typeof x === 'string') : [])];
  return [...new Set(list)];
}

/** Resolve the effective age id for one technology domain track. */
export function trackAgeIdOf(world: World, track: TechTrack, game?: Game): Id {
  const overrides = world.flags.techTracks as Record<string, unknown> | undefined;
  const custom = overrides && typeof overrides === 'object' ? overrides[track] : undefined;
  if (typeof custom === 'string' && custom) return custom;
  const tl = timelineOf(world, game);
  return tl.tracks[track] ?? ageIdOf(world);
}

/** Resolve the effective `TechAge` object for one technology domain track. */
export function trackAgeOf(world: World, track: TechTrack, game?: Game): TechAge {
  const id = trackAgeIdOf(world, track, game);
  return agesOf(game).find((a) => a.id === id) ?? FALLBACK_AGE;
}

/** Whether people in this world have reached `ageId` on the given domain track. Unknown ages are never reached. */
export const knowsTrack = (game: Game, track: TechTrack, ageId: Id): boolean =>
  trackAgeOf(game.world, track, game).order >= (ageNamed(game, ageId)?.order ?? Infinity);

export interface TimelineSummary {
  age: TechAge;
  timeline: TechTimeline;
  isAlternate: boolean;
  tracks: Record<TechTrack, TechAge>;
  label: string;
  detail: string;
}

/** Compact summary of a world's active era, timeline, and resolved domain tracks for UI badges and tooltips. */
export function timelineSummary(world: World, game?: Game): TimelineSummary {
  const age = agesOf(game).find((a) => a.id === ageIdOf(world)) ?? FALLBACK_AGE;
  const timeline = timelineOf(world, game);
  const hasTrackOverrides = !!(
    world.flags.techTracks &&
    typeof world.flags.techTracks === 'object' &&
    Object.keys(world.flags.techTracks).length > 0
  );
  const isAlternate = timeline.id !== 'standard' || hasTrackOverrides;
  const tracks = Object.fromEntries(TECH_TRACKS.map((t) => [t, trackAgeOf(world, t, game)])) as Record<TechTrack, TechAge>;
  const badge = timeline.badge ?? (timeline.id !== 'standard' ? timeline.label : undefined);
  const label = badge ? `${age.label} · ${badge}` : age.label;
  const detail = timeline.id !== 'standard' ? timeline.about : age.about;
  return { age, timeline, isAlternate, tracks, label, detail };
}

export function registerTimelines(api: ModApi): void {
  const reg = api.defineRegistry<TechTimeline>('tech-timelines');
  for (const tl of TECH_TIMELINES) reg.add(tl);
  api.worldOption({
    id: 'core-life.tech-timeline',
    label: 'Technology timeline',
    type: 'select',
    default: 'world',
    description: 'Use the game pack’s own era and timeline, or override it with an alternate history.',
    options: [
      { value: 'world', label: 'Pack default' },
      { value: 'standard', label: 'Standard history' },
      { value: 'steampunk', label: 'Steampunk (Brass & Steam)' },
      { value: 'solarpunk', label: 'Solarpunk (Bio-Industrial)' },
      { value: 'arcane-industrial', label: 'Arcane-Industrial' },
      { value: 'salvage', label: 'Salvage & Regression' },
    ],
  });
  api.on('player.set', (_ev, game) => {
    if (!game.content.worldOptions.has('core-life.tech-timeline')) return;
    const chosen = game.option<string>('core-life.tech-timeline');
    if (chosen && chosen !== 'world' && game.world.flags.techTimeline !== chosen) {
      game.emit('flag.set', { key: 'techTimeline', value: chosen });
    }
  });
  registerEraProgression(api);
}

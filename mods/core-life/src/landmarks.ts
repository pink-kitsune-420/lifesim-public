// Explorable surface landmarks & projected History Simulator ruins.
// Pure deterministic placement from `(world.seed, ground, world.flags.worldHistory.ruins)` paired with
// replay-safe discovery state in `world.flags.discoveredLandmarks` and unique Lore Codex entries (`lore.add`).
import { money, type Game, type Id, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { groundAt, groundsOf, type Ground } from './grounds';
import { pay } from './ledger';
import { registerActionCategory } from './navigation';

export type SurfaceLandmarkKind =
  'impact-crater' | 'ice-vent' | 'basalt-ridge' | 'crystal-monolith' | 'ley-stone' | 'derelict-probe' | 'history-ruin';

export interface SurfaceLandmarkSpec {
  id: Id;
  kind: SurfaceLandmarkKind;
  name: string;
  description: string;
  groundId: Id | null;
  /** Chunk-local coordinates in map units (0..512), kept clear of roads and utility plots. */
  x: number;
  y: number;
  /** Procedural prop kind rendered in 2D, 2.5D, and 3D views. */
  prop: string;
  sampleItem: Id;
  sampleLabel: string;
  reward: number;
  loreTitle: string;
  loreBody: string;
  formerFaction?: string;
  fellYear?: number;
}

export interface DiscoveredLandmark {
  id: Id;
  name: string;
  kind: SurfaceLandmarkKind;
  groundId: Id | null;
  sampleLabel: string;
  discoveredAt: number;
}

export const DISCOVERED_LANDMARKS = 'discoveredLandmarks';

interface HistoryRuinLite {
  id: string;
  name: string;
  formerFaction: string;
  fellYear: number;
  bodyId: string;
  summary: string;
}

function hashStr(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const LANDMARK_ITEMS: readonly { id: Id; label: string; price: number; description: string }[] = [
  {
    id: 'sample.lunar-core',
    label: 'Lunar regolith core',
    price: 45,
    description: 'Sealed titanium tube holding unweathered grey basalt dust and impact glass beads.',
  },
  {
    id: 'sample.martian-ice',
    label: 'Martian ice core',
    price: 50,
    description: 'Cold-sealed cylinder of iron-tinted sediment laced with ancient subsurface frost.',
  },
  {
    id: 'sample.basalt-shard',
    label: 'Ferric basalt shard',
    price: 38,
    description: 'Layered volcanic rock carved smooth by thin dusty winds.',
  },
  {
    id: 'sample.crystal-shard',
    label: 'Resonant crystal shard',
    price: 55,
    description: 'Pale translucent prism that hums softly when held near a light source.',
  },
  {
    id: 'sample.ley-rubbing',
    label: 'Ley-stone rubbing',
    price: 42,
    description: 'Charcoal parchment tracing ancient concentric grooves from a standing stone.',
  },
  {
    id: 'sample.probe-blackbox',
    label: 'Derelict probe telemetry',
    price: 68,
    description: 'Radiation-hardened memory spool salvaged from an old silent beacon.',
  },
  {
    id: 'sample.history-relic',
    label: 'Historical site relic',
    price: 60,
    description: 'Stamped bronze seal and weathered masonry fragment recovered from a fallen hall.',
  },
];

const OUTPOST_ANCHORS: readonly (readonly [number, number])[] = [
  [146, 152],
  [384, 146],
  [134, 372],
  [388, 376],
  [296, 134],
  [108, 314],
];

const FEY_ANCHORS: readonly (readonly [number, number])[] = [
  [336, 168],
  [132, 356],
  [372, 356],
  [118, 112],
  [394, 112],
  [336, 396],
];

export const discoveredLandmarksOf = (world: World): Record<Id, DiscoveredLandmark> =>
  (world.flags[DISCOVERED_LANDMARKS] as unknown as Record<Id, DiscoveredLandmark> | undefined) ?? {};

function baseTemplatesForGround(ground: Ground): Omit<SurfaceLandmarkSpec, 'id' | 'groundId' | 'x' | 'y'>[] {
  if (ground.adrift) return [];
  const kit = ground.kit ?? '';
  if (kit === 'lunar' && ground.land?.grows === 'crystals') {
    return [
      {
        kind: 'crystal-monolith',
        name: 'Singing Quartz Monolith',
        description: 'A tall pale spire vibrating quietly in thin moonlight.',
        prop: 'standing-crystal',
        sampleItem: 'sample.crystal-shard',
        sampleLabel: 'Resonant crystal shard',
        reward: 80,
        loreTitle: `Monolith Survey: ${ground.name}`,
        loreBody: `A faceted quartz monolith on ${ground.name} holds steady harmonic charge even across the cold lunar terminator.`,
      },
      {
        kind: 'ley-stone',
        name: 'Harmonic Ley-Stone',
        description: 'An etched sanctum marker aligned toward the homeworld above.',
        prop: 'ley-stone',
        sampleItem: 'sample.ley-rubbing',
        sampleLabel: 'Ley-stone rubbing',
        reward: 65,
        loreTitle: `Ley-Stone Inscription: ${ground.name}`,
        loreBody: `Concentric silvered runes cut into pale stone chart the tidal crossing back from ${ground.name}.`,
      },
      {
        kind: 'impact-crater',
        name: 'Ancient Crater Rim',
        description: 'A shadowed bowl rimmed with glassed ejecta and faint frost.',
        prop: 'crater',
        sampleItem: 'sample.lunar-core',
        sampleLabel: 'Lunar regolith core',
        reward: 70,
        loreTitle: `Crater Basin: ${ground.name}`,
        loreBody: `Deep core samples from the rim of ${ground.name} reveal fine impact spherules fused beneath crystal dust.`,
      },
    ];
  }
  if (kit === 'lunar') {
    return [
      {
        kind: 'impact-crater',
        name: 'Ejecta Impact Crater',
        description: 'A sharp-rimmed regolith bowl lined with glittering micro-glass.',
        prop: 'crater',
        sampleItem: 'sample.lunar-core',
        sampleLabel: 'Lunar regolith core',
        reward: 75,
        loreTitle: `Crater Core: ${ground.name}`,
        loreBody: `Unweathered anorthosite and impact breccia sampled along the crater terrace on ${ground.name}.`,
      },
      {
        kind: 'ice-vent',
        name: 'Shadowed Ice Vent',
        description: 'A cold subsurface seam venting glittering micro-frost into vacuum.',
        prop: 'ice-vent',
        sampleItem: 'sample.martian-ice',
        sampleLabel: 'Martian ice core',
        reward: 85,
        loreTitle: `Cold Trap Vent: ${ground.name}`,
        loreBody: `Volatile water-ice crystals preserved in permanent shadow beneath the regolith crust of ${ground.name}.`,
      },
      {
        kind: 'derelict-probe',
        name: 'Derelict Surveyor Probe',
        description: 'A weathered gold-foil descent probe resting silently on bent legs.',
        prop: 'derelict-probe',
        sampleItem: 'sample.probe-blackbox',
        sampleLabel: 'Derelict probe telemetry',
        reward: 95,
        loreTitle: `Silent Probe: ${ground.name}`,
        loreBody: `Recovered telemetry reels from an early automated scout that mapped the landing flats of ${ground.name}.`,
      },
    ];
  }
  if (kit === 'martian') {
    return [
      {
        kind: 'basalt-ridge',
        name: 'Ochre Basalt Ridge',
        description: 'A wind-scoured volcanic outcrop striped with rusted sediment.',
        prop: 'basalt-mesa',
        sampleItem: 'sample.basalt-shard',
        sampleLabel: 'Ferric basalt shard',
        reward: 75,
        loreTitle: `Basalt Stratigraphy: ${ground.name}`,
        loreBody: `Cross-bedded ferric dust and vesicular basalt ridges expose ancient flood strata across ${ground.name}.`,
      },
      {
        kind: 'ice-vent',
        name: 'Subsurface Ice Vent',
        description: 'A pale frost fissure steaming faintly under low atmospheric pressure.',
        prop: 'ice-vent',
        sampleItem: 'sample.martian-ice',
        sampleLabel: 'Martian ice core',
        reward: 85,
        loreTitle: `Delta Ice Core: ${ground.name}`,
        loreBody: `Trapped brine-ice seams beneath ${ground.name} point to long-vanished seasonal rivers.`,
      },
      {
        kind: 'derelict-probe',
        name: 'Dust-Buried Descent Probe',
        description: 'A tilted relay lander half-covered in iron-oxide drift.',
        prop: 'derelict-probe',
        sampleItem: 'sample.probe-blackbox',
        sampleLabel: 'Derelict probe telemetry',
        reward: 95,
        loreTitle: `Buried Relay: ${ground.name}`,
        loreBody: `Atmospheric barometric logs preserved inside an early descent beacon resting in the red basin of ${ground.name}.`,
      },
    ];
  }
  if (kit === 'fey') {
    return [
      {
        kind: 'ley-stone',
        name: 'Elder Ley-Stone Circle',
        description: 'Moss-draped monoliths humming in tune with the twilight moons.',
        prop: 'ley-stone',
        sampleItem: 'sample.ley-rubbing',
        sampleLabel: 'Ley-stone rubbing',
        reward: 65,
        loreTitle: `Ley-Circle of ${ground.name}`,
        loreBody: `Ancient carved arcs across ${ground.name} align cleanly with the dual-moon solstice crossing.`,
      },
      {
        kind: 'crystal-monolith',
        name: 'Moonlit Quartz Monolith',
        description: 'A bioluminescent teal spire rising from damp moss.',
        prop: 'standing-crystal',
        sampleItem: 'sample.crystal-shard',
        sampleLabel: 'Resonant crystal shard',
        reward: 75,
        loreTitle: `Quartz Spire: ${ground.name}`,
        loreBody: `Luminous teal crystal sampled inside ${ground.name} stores pale ambient starlight long after dusk.`,
      },
      {
        kind: 'ice-vent',
        name: 'Whispering Star-Cairn',
        description: 'Stacked pale stones breathing cool mist through luminous reeds.',
        prop: 'ruin-monolith',
        sampleItem: 'sample.history-relic',
        sampleLabel: 'Historical site relic',
        reward: 70,
        loreTitle: `Star-Cairn of ${ground.name}`,
        loreBody: `Wayfarer offerings and etched river stones mark an ancient meeting clearing inside ${ground.name}.`,
      },
    ];
  }
  if (kit === 'otherworld' || ground.air === 'none' || ground.air === 'thin') {
    return [
      {
        kind: 'crystal-monolith',
        name: 'Xenomineral Monolith',
        description: 'An unfamiliar crystalline column catching strange horizon light.',
        prop: 'standing-crystal',
        sampleItem: 'sample.crystal-shard',
        sampleLabel: 'Resonant crystal shard',
        reward: 80,
        loreTitle: `Mineral Monolith: ${ground.name}`,
        loreBody: `Unusual layered mineral veins sampled along the outer plateau of ${ground.name}.`,
      },
      {
        kind: 'derelict-probe',
        name: 'Drifting Relay Beacon',
        description: 'An old survey beacon pinging faintly across the clearing.',
        prop: 'derelict-probe',
        sampleItem: 'sample.probe-blackbox',
        sampleLabel: 'Derelict probe telemetry',
        reward: 90,
        loreTitle: `Relay Log: ${ground.name}`,
        loreBody: `Short-range meteorological beacons preserved inside a weathered probe left on ${ground.name}.`,
      },
      {
        kind: 'impact-crater',
        name: 'Shallow Basin Crater',
        description: 'A quiet rimmed hollow layered in pale sediment.',
        prop: 'crater',
        sampleItem: 'sample.lunar-core',
        sampleLabel: 'Lunar regolith core',
        reward: 70,
        loreTitle: `Basin Core: ${ground.name}`,
        loreBody: `Compact core readings revealing the layered surface history of ${ground.name}.`,
      },
    ];
  }
  return [];
}

/** Deterministic explorable surface landmarks & projected History Simulator ruins for one ground. */
export function surfaceLandmarksForGround(world: World, groundId: Id | null): SurfaceLandmarkSpec[] {
  const grounds = groundsOf(world);
  const hasMultipleGrounds = Object.keys(grounds).length > 0;
  const ground = groundId ? grounds[groundId] : undefined;
  const anchors = ground?.kit === 'fey' ? FEY_ANCHORS : OUTPOST_ANCHORS;
  const out: SurfaceLandmarkSpec[] = [];

  if (ground) {
    const templates = baseTemplatesForGround(ground);
    templates.forEach((tpl, i) => {
      const id = `lm:${ground.id}:${tpl.kind}:${i}`;
      const h = hashStr(`${world.seed}|${id}`);
      const [ax, ay] = anchors[i % anchors.length]!;
      out.push({
        ...tpl,
        id,
        groundId: ground.id,
        x: ax + ((h % 19) - 9),
        y: ay + (((h >>> 8) % 19) - 9),
      });
    });
  }

  const history = world.flags.worldHistory as { ruins?: HistoryRuinLite[] } | undefined;
  const ruins = (history?.ruins ?? []).filter((r) => (!hasMultipleGrounds ? true : r.bodyId === groundId));
  ruins.forEach((r, idx) => {
    const id = `ruin:${r.id}`;
    const h = hashStr(`${world.seed}|${id}`);
    const slot = (out.length + idx) % anchors.length;
    const [ax, ay] = anchors[slot]!;
    out.push({
      id,
      kind: 'history-ruin',
      name: r.name,
      description: r.summary,
      groundId: groundId ?? null,
      x: ax + ((h % 15) - 7),
      y: ay + (((h >>> 8) % 15) - 7),
      prop: 'ruin-monolith',
      sampleItem: 'sample.history-relic',
      sampleLabel: 'Historical site relic',
      reward: 90,
      loreTitle: `Excavated: ${r.name}`,
      loreBody: `${r.summary} Artifacts recovered from the fallen ${r.formerFaction} confirm the site’s age.`,
      formerFaction: r.formerFaction,
      fellYear: r.fellYear,
    });
  });

  return out;
}

/** Replay-safe discovery of a surface landmark or History Simulator ruin. */
export function discoverLandmark(game: Game, actorId: Id, lm: SurfaceLandmarkSpec): boolean {
  if (discoveredLandmarksOf(game.world)[lm.id]) return false;
  const record: DiscoveredLandmark = {
    id: lm.id,
    name: lm.name,
    kind: lm.kind,
    groundId: lm.groundId,
    sampleLabel: lm.sampleLabel,
    discoveredAt: game.world.time,
  };
  game.emit('core-life.landmark-discover', { landmark: record });
  if (game.content.items.has(lm.sampleItem)) {
    game.give(actorId, lm.sampleItem, 1);
  }
  const entry: LoreEntry = {
    id: `landmark:${lm.id}`,
    title: lm.loreTitle,
    category: lm.kind === 'history-ruin' ? 'Ruins' : 'Exploration',
    body: lm.loreBody,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  pay(game, actorId, lm.reward, { with: 'Field Archive', category: 'other', note: `${lm.name} sample` });
  const xpStat =
    (lm.kind === 'ley-stone' || lm.kind === 'crystal-monolith') && game.content.stats.has('skill.magic')
      ? 'skill.magic'
      : game.content.stats.has('skill.spacewalking')
        ? 'skill.spacewalking'
        : game.content.stats.has('skill.fitness')
          ? 'skill.fitness'
          : null;
  if (xpStat) game.addStats(actorId, { [xpStat]: 4 });
  game.as(actorId, () => {
    game.narrate(`Explored ${lm.name}: collected ${lm.sampleLabel}, logged to the Lore Codex (+${money(lm.reward)} grant).`, 'good');
    game.remember(actorId, [], `Explored ${lm.name} and catalogued ${lm.sampleLabel}.`, { kind: 'life', salience: 6 });
  });
  return true;
}

export function registerLandmarks(api: ModApi): void {
  registerActionCategory(api, {
    id: 'Explore',
    group: 'living',
    order: 126,
    description: 'Survey nearby landmarks, ruins, and planetary features',
  });
  for (const item of LANDMARK_ITEMS) {
    api.item({ ...item, tags: ['sample', 'salvage', 'landmark'] });
  }

  api.event<{ landmark: DiscoveredLandmark }>({
    id: 'core-life.landmark-discover',
    reduce(world, d) {
      world.flags[DISCOVERED_LANDMARKS] = {
        ...discoveredLandmarksOf(world),
        [d.landmark.id]: structuredClone(d.landmark),
      } as never;
    },
  });

  api.action({
    id: 'core-life.explore-landmark',
    label: 'Explore surface landmark',
    category: 'Explore',
    description: 'Survey nearby planetary features, crystal monoliths, or historical ruins for samples and Lore Codex entries.',
    visible: (ctx) => !!ctx.actor.isPlayer && surfaceLandmarksForGround(ctx.world, groundAt(ctx.world, ctx.place.id)?.id ?? null).length > 0,
    variants(ctx) {
      const done = discoveredLandmarksOf(ctx.world);
      return surfaceLandmarksForGround(ctx.world, groundAt(ctx.world, ctx.place.id)?.id ?? null).map((lm) => ({
        key: lm.id,
        label: done[lm.id] ? `${lm.name} (explored)` : `Explore ${lm.name}`,
        description: done[lm.id] ? `Already logged in the Lore Codex.` : `${lm.description} Yields ${lm.sampleLabel} (+${money(lm.reward)}).`,
      }));
    },
    available(ctx) {
      const key = ctx.variant?.key;
      if (!key) return 'Choose a landmark to explore.';
      const here = surfaceLandmarksForGround(ctx.world, groundAt(ctx.world, ctx.place.id)?.id ?? null);
      if (!here.some((lm) => lm.id === key)) return 'That landmark is not on this ground.';
      if (discoveredLandmarksOf(ctx.world)[key]) return 'Already explored and logged in the Lore Codex.';
      return true;
    },
    minutes: 25,
    perform(ctx) {
      const key = ctx.variant?.key;
      if (!key) return;
      const lm = surfaceLandmarksForGround(ctx.world, groundAt(ctx.world, ctx.place.id)?.id ?? null).find((x) => x.id === key);
      if (lm) discoverLandmark(ctx.game, ctx.actor.id, lm);
    },
  });
}

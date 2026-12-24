import type { Game, Id, Place, RoomDef, World } from '@lifesim/engine';
import { WILD_PLACE } from '@lifesim/mod-core-life';

// Caves you can walk into. The land decides where one opens (countryside.ts); what is inside follows from the same
// seed. It becomes a real place the first time somebody goes in, and from then on it is saved like any other.

/** What makes a part of a cave worth finding. Rooms carry it as a tag. */
export type CaveFeature = 'cave-pool' | 'glow-worms' | 'crystals' | 'glowcaps' | 'old-camp';

const NAMES = ['Hollow', 'Den', 'Deep', 'Cave', 'Grotto', 'Vault'];
const AFTER = ['Raven', 'Fox', 'Badger', 'Echo', 'Lantern', 'Whisper', 'Thorn', 'Wolf', 'Ember', 'Frost', 'Moss', 'Hermit', 'Owl', 'Silver', 'Adder'];

const PARTS: Record<CaveFeature, { name: string; description: string }> = {
  'cave-pool': { name: 'Still pool', description: 'Water so clear and still that you hear each drop land in it.' },
  'glow-worms': { name: 'Glow-worm hall', description: 'Threads of blue light hang from the roof like a low, quiet sky.' },
  crystals: { name: 'Crystal hollow', description: 'Crystals as long as your arm lean out of the walls and catch any light you bring.' },
  glowcaps: { name: 'Mushroom cellar', description: 'Pale mushrooms grow in rings on the damp floor, with a faint green light of their own.' },
  'old-camp': { name: 'Old camp', description: 'A ring of stones with cold ash in it. Someone sheltered here, long ago.' },
};

export const caveId = (cx: number, cy: number): Id => `wild.cave.${cx}.${cy}`;

/** The map tile a wild place lies on, or null for places in town. */
export function wildTileOf(placeId: Id): { cx: number; cy: number } | null {
  const m = /^wild\.cave\.(-?\d+)\.(-?\d+)$/.exec(placeId);
  return m ? { cx: Number(m[1]), cy: Number(m[2]) } : null;
}

function dice(key: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** The cave that opens on a tile: always the same one in the same world. `district` is the nearest part of town. */
export function cavePlace(world: World, cx: number, cy: number, district: Id): Place {
  const rnd = dice(`${world.seed}|cave|${cx}|${cy}`);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(rnd() * from.length)]!;
  const spots = (seat: number): RoomDef['spots'] => [
    { id: 'middle', name: 'Open floor', posture: 'stand', rx: 0.5, ry: 0.6, capacity: 3, tags: ['entry'] },
    { id: 'rock', name: 'Flat rock', posture: 'sit', rx: seat, ry: 0.36, capacity: 2, tags: ['rest'] },
  ];
  const features = (Object.keys(PARTS) as CaveFeature[])
    .map((f) => [rnd(), f] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, f]) => f);
  const found = features.slice(0, 1 + Math.floor(rnd() * 3));
  const rooms: RoomDef[] = [
    {
      id: 'mouth',
      name: 'Cave mouth',
      kind: 'cave',
      description: 'Daylight reaches a little way in over dry stone and drifted leaves.',
      tags: ['cave', 'cave-mouth'],
      spots: spots(0.72),
    },
    ...found.map((f, i) => ({ id: `part-${i + 1}`, kind: 'cave', ...PARTS[f], tags: ['cave', f], spots: spots(i % 2 ? 0.72 : 0.28) })),
  ];
  return {
    id: caveId(cx, cy),
    name: `${pick(AFTER)} ${pick(NAMES)}`,
    district,
    kind: 'cave',
    viewpoint: 'interior',
    tags: [WILD_PLACE, 'cave', 'nature', 'quiet'],
    description: 'A cave in the hillside, cool and dark, going further back than it looks.',
    public: true,
    // Found on foot, not on a list of destinations.
    hidden: true,
    ambience: [
      { from: 0, to: 1440, text: 'Water drips somewhere further in.' },
      { from: 0, to: 1440, text: 'Your footsteps come back to you a moment late.' },
      { from: 0, to: 1440, text: 'A breath of cold air moves past you, from nowhere you can see.' },
    ],
    rooms,
  };
}

/** Make a wild place part of the game the first time someone goes there. Null when nothing opens on that tile. */
export function discoverPlace(game: Game, place: Place | null): Place | null {
  if (!place) return null;
  if (!game.world.places[place.id]) game.emit('place.add', { place });
  return game.world.places[place.id] ?? null;
}

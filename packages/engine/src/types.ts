// Plain-data world state. Everything here is JSON-serializable: a save is this object plus the event log.
// Behaviour (actions, systems, reducers) lives in mod code and is looked up by id, never stored.

export type Id = string;
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Pronouns = 'she' | 'he' | 'they';

/** Minutes of the day. `close <= open` means the place closes after midnight. `days`: 0 = Monday. */
export interface Hours {
  open: number;
  close: number;
  days?: number[];
}

export interface AmbienceLine {
  from: number;
  to: number;
  text: string;
}

export interface District {
  id: Id;
  name: string;
  /** Kilometres on a flat city map; used for travel times. */
  x: number;
  y: number;
  /** Which map tile it takes up, counted east and south from the middle of the map. Without one it gets the next free. */
  tile?: { cx: number; cy: number };
  /** The street plan it follows, by name, in worlds built from a kit that has several. */
  layout?: string;
  /** Which piece of ground it is on, when not all of them can be walked between. */
  ground?: Id;
  description: string;
}

export type RoomSpotPosture = 'sit' | 'stand' | 'lie';

export interface RoomSpotDef {
  id: string;
  name: string;
  posture: RoomSpotPosture;
  /** Relative horizontal position inside the room (0.14..0.86). */
  rx: number;
  /** Relative vertical position inside the room (0.18..0.78). */
  ry: number;
  /** How many characters can comfortably share this spot (e.g. 2 on a sofa or booth). */
  capacity?: number;
  /** Optional semantic tags linking actions or NPC roles to this spot (e.g. ['cook'], ['order'], ['work'], ['bed']). */
  tags?: string[];
}

export interface RoomDef {
  id: string;
  name: string;
  /** Visual painting & AI prompt motif (e.g. 'living', 'kitchen', 'bedroom', 'bathroom', 'study', 'counter', 'bar', 'lounge', 'patio', 'stacks', 'weights', 'locker', 'aisles'). */
  kind: string;
  description: string;
  /** Optional action/feature tags associated with this room (e.g. ['kitchen'], ['bed'], ['shower'], ['tv']). */
  tags?: string[];
  /** Optional interactive seats and standing positions inside this room; synthesized by kind if omitted. */
  spots?: RoomSpotDef[];
  /** Which storey it is on: 0 or nothing for the ground floor, 1 and up above it, -1 and down below ground. */
  level?: number;
  /** The room, one storey nearer the ground, that a flight of stairs leads here from. One room on each storey has stairs without asking. */
  stairs?: string;
  /** Where it is on its storey, in metres from the back left corner of the building. Left out, rooms are laid out by themselves. */
  at?: { x: number; z: number; w: number; d: number };
}

export interface Place {
  id: Id;
  name: string;
  district: Id;
  kind: string;
  viewpoint?: 'interior' | 'exterior' | 'mixed';
  /** What the place affords. Actions check tags, never place ids, so content packs stay swappable. */
  tags: string[];
  description: string;
  hours?: Hours;
  /** Anyone may go there. Private places are reachable only by their owner. */
  public: boolean;
  /** Never listed as a destination (NPC homes, off-screen spots). */
  hidden?: boolean;
  owner?: Id;
  /** Players who live here too, with everything the owner may do. */
  sharers?: Id[];
  ambience?: AmbienceLine[];
  /** Optional explicit interior rooms; interior places without explicit rooms receive sensible defaults by kind/tags. */
  rooms?: RoomDef[];
}

/** Where an NPC is during a weekly time window. `days`: 0 = Monday; `to <= from` wraps past midnight. */
export interface RoutineBlock {
  days: number[];
  from: number;
  to: number;
  at: Id;
  /** What a visitor sees them doing ("working the counter"). */
  doing?: string;
  /** On the clock: friendly but brief, less open to long talks. */
  busy?: boolean;
  /** What they mostly do there, as an activity id a mod understands ("exercise", "read"). */
  act?: Id;
}

export interface Activity {
  action: string;
  label: string;
  from: number;
  until: number;
}

export interface Character {
  id: Id;
  name: string;
  /** How a stranger sees them, before they know the name. */
  descriptor: string;
  pronouns: Pronouns;
  age: number;
  isPlayer?: boolean;
  /** Level of detail: 'full' characters have needs simulated every tick; 'abstract' ones only follow routines. */
  lod: 'full' | 'abstract';
  location: Id;
  homeId?: Id;
  stats: Record<string, number>;
  inventory: Record<Id, number>;
  /** Condition id -> game minute it ends. */
  conditions: Record<Id, number>;
  traits: Id[];
  routine?: RoutineBlock[];
  activity?: Activity;
  flags: Record<string, Json>;
  bio?: string;
}

export interface Relation {
  axes: Record<string, number>;
  flags: Record<string, Json>;
}

export interface Memory {
  t: number;
  who: Id;
  about: Id[];
  text: string;
  kind: string;
  /** 1 (trivial) .. 10 (life-changing). Used later to pick what an AI prompt gets to see. */
  salience: number;
  place?: Id;
}

export interface World {
  format: 'lifesim-world';
  version: 1;
  scenario: Id;
  seed: number;
  mods: { id: string; version: string }[];
  /** Game minutes since Monday 00:00 of day 1. */
  time: number;
  playerId: Id;
  districts: Record<Id, District>;
  places: Record<Id, Place>;
  characters: Record<Id, Character>;
  /** relations[from][to]: how `from` sees `to`. Directed on purpose. */
  relations: Record<Id, Record<Id, Relation>>;
  memories: Memory[];
  flags: Record<string, Json>;
  /** With several players: who was here first, alone. What happened before the others came is theirs. */
  founder?: Id;
  /** With several players: the own flags of everyone but `playerId`, whose are in `flags` (see seats.ts). */
  seats?: Record<Id, Record<string, Json>>;
  /** Players who aren't playing at the moment. Nothing happens to them, and nobody meets them. */
  away?: Id[];
  /** World options chosen at creation (T-701); absent means every option at its default. */
  options?: Record<string, string | number | boolean>;
}

export interface GameEvent<T = any> {
  seq: number;
  t: number;
  type: string;
  data: T;
  /** With several players: who was in the player's seat (see `Game.mine`). */
  seat?: Id;
}

export function emptyWorld(scenario = ''): World {
  return {
    format: 'lifesim-world',
    version: 1,
    scenario,
    seed: 0,
    mods: [],
    time: 0,
    playerId: '',
    districts: {},
    places: {},
    characters: {},
    relations: {},
    memories: [],
    flags: {},
  };
}

// Engine-level event types: the primitive changes every mod builds on. Mods add their own with api.event().

import type { Content } from './content';
import { assertAdultCharacter, assertAdultWorld, romanceAllowed } from './safety';
import type { ModDefinition } from './mods';
import { takeSeat, type Newcomer } from './seats';
import type { Activity, Character, District, Id, Json, Memory, Place, RoutineBlock, World } from './types';

const round2 = (v: number) => Math.round(v * 100) / 100;

export function clampStat(content: Content, id: string, value: number): number {
  const def = content.stats.get(id);
  let v = value;
  if (def?.min !== undefined) v = Math.max(def.min, v);
  if (def?.max !== undefined) v = Math.min(def.max, v);
  return round2(v);
}

export function initialStat(content: Content, id: string): number {
  return content.stats.get(id)?.initial ?? 0;
}

function char(world: World, id: Id): Character {
  const c = world.characters[id];
  if (!c) throw new Error(`No character "${id}"`);
  return c;
}

export function relationOf(world: World, from: Id, to: Id) {
  const row = (world.relations[from] ??= {});
  return (row[to] ??= { axes: {}, flags: {} });
}

const isPlayer = (world: World, who: Id) => world.playerId === who;
const nameOf = (world: World, who: Id) => (isPlayer(world, who) ? 'You' : (world.characters[who]?.name ?? who));

export interface NarrateData {
  text: string;
  kind?: 'scene' | 'info' | 'good' | 'warn' | 'bad';
  /** Place it happened at; the UI can dim lines from elsewhere. */
  at?: Id;
  /** What kind of line it is, for UIs and metrics ('moment', 'arrival', 'approach'...). Free text; mods choose. */
  tag?: string;
  /** Who the line is about, besides the player. */
  who?: Id[];
  /** With several players: whose line it is. Nobody else is shown it. */
  to?: Id;
}

export interface NarrateReviseData {
  /** The `narrate` event retold. */
  seq: number;
  text: string;
}

export const builtinMod: ModDefinition = {
  id: 'engine',
  name: 'Engine',
  version: '0.1.0',
  setup(api) {
    api.event<{ scenario: Id; seed: number; mods: { id: string; version: string }[]; options?: Record<string, string | number | boolean> }>({
      id: 'world.start',
      noise: true,
      reduce(world, d) {
        world.scenario = d.scenario;
        world.seed = d.seed;
        world.mods = d.mods;
        if (d.options && Object.keys(d.options).length) world.options = d.options;
      },
    });
    api.event<{ id: Id }>({
      id: 'player.set',
      noise: true,
      reduce(world, d) {
        world.playerId = d.id;
      },
    });
    // With several players, whose turn it is to be "the player". What they do and what happens to them follows.
    api.event<{ who: Id }>({
      id: 'seat.take',
      noise: true,
      reduce: (world, d, content) => takeSeat(world, d.who, content.personal),
    });
    // Someone new to play, with what is theirs from the start.
    api.event<Newcomer>({
      id: 'seat.join',
      noise: true,
      reduce(world, d) {
        assertAdultCharacter(d.character);
        const { id } = d.character;
        world.characters[id] = structuredClone(d.character);
        (world.seats ??= {})[id] = structuredClone(d.flags);
        for (const [from, row] of Object.entries(d.relations)) world.relations[from] = { ...world.relations[from], ...structuredClone(row) };
        world.memories.push(...structuredClone(d.memories));
        // They live where lives here start: with whoever has it now, or on their own.
        const home = world.places[d.character.homeId ?? ''];
        if (home?.owner) home.sharers = [...(home.sharers ?? []), id];
        else if (home) {
          home.owner = id;
          home.hidden = false;
        }
      },
    });
    api.event<{ who: Id; away: boolean }>({
      id: 'seat.away',
      noise: true,
      reduce(world, d) {
        const away = (world.away ?? []).filter((id) => id !== d.who);
        if (d.away) away.push(d.who);
        if (away.length) world.away = away;
        else delete world.away;
      },
    });
    api.event<{ district: District }>({
      id: 'district.add',
      noise: true,
      reduce(world, d) {
        world.districts[d.district.id] = structuredClone(d.district);
      },
    });
    api.event<{ place: Place }>({
      id: 'place.add',
      noise: true,
      reduce(world, d) {
        world.places[d.place.id] = structuredClone(d.place);
      },
    });
    api.event<{ id: Id; patch: Partial<Place> }>({
      id: 'place.update',
      noise: true,
      reduce(world, d) {
        const p = world.places[d.id];
        if (p) Object.assign(p, structuredClone(d.patch));
      },
    });
    api.event<{ character: Character }>({
      id: 'character.add',
      noise: true,
      reduce(world, d) {
        // Adults only: a character under 18 is refused before it ever enters the world.
        assertAdultCharacter(d.character);
        world.characters[d.character.id] = structuredClone(d.character);
      },
    });
    api.event<{ who: Id; deltas: Record<string, number> }>({
      id: 'stats.add',
      noise: true,
      reduce(world, d, content) {
        const c = char(world, d.who);
        for (const [k, delta] of Object.entries(d.deltas)) {
          c.stats[k] = clampStat(content, k, (c.stats[k] ?? initialStat(content, k)) + delta);
        }
      },
    });
    api.event<{ who: Id; values: Record<string, number> }>({
      id: 'stats.set',
      noise: true,
      reduce(world, d, content) {
        const c = char(world, d.who);
        for (const [k, v] of Object.entries(d.values)) c.stats[k] = clampStat(content, k, v);
      },
    });
    api.event<{ who: Id; to: Id }>({
      id: 'move',
      noise: true,
      reduce(world, d) {
        char(world, d.who).location = d.to;
      },
    });
    api.event<{ who: Id; item: Id; qty: number }>({
      id: 'item.add',
      reduce(world, d) {
        const inv = char(world, d.who).inventory;
        const n = (inv[d.item] ?? 0) + d.qty;
        if (n > 0) inv[d.item] = n;
        else delete inv[d.item];
      },
      describe: (d, world) => (isPlayer(world, d.who) ? `${d.qty > 0 ? '+' : ''}${d.qty} ${d.item}` : null),
    });
    api.event<{ who: Id; id: Id; until: number }>({
      id: 'condition.add',
      noise: true,
      reduce(world, d) {
        const c = char(world, d.who);
        c.conditions[d.id] = Math.max(c.conditions[d.id] ?? 0, d.until);
      },
    });
    api.event<{ who: Id; id: Id }>({
      id: 'condition.remove',
      noise: true,
      reduce(world, d) {
        delete char(world, d.who).conditions[d.id];
      },
    });
    api.event<{ who: Id; id: Id }>({
      id: 'trait.add',
      reduce(world, d) {
        const c = char(world, d.who);
        if (!c.traits.includes(d.id)) c.traits.push(d.id);
      },
      describe: (d, world) => (isPlayer(world, d.who) ? `Developed trait: ${d.id}` : null),
    });
    api.event<{ who: Id; id: Id }>({
      id: 'trait.remove',
      reduce(world, d) {
        const c = char(world, d.who);
        c.traits = c.traits.filter((t) => t !== d.id);
      },
      describe: (d, world) => (isPlayer(world, d.who) ? `Lost trait: ${d.id}` : null),
    });
    api.event<{ from: Id; to: Id; deltas: Record<string, number> }>({
      id: 'relation.add',
      noise: true,
      reduce(world, d, content) {
        const rel = relationOf(world, d.from, d.to);
        for (const [axis, delta] of Object.entries(d.deltas)) {
          // Age guard: romantic axes never move when a minor is involved.
          if (content.stats.get(axis)?.romantic && !romanceAllowed(world, d.from, d.to)) continue;
          rel.axes[axis] = clampStat(content, axis, (rel.axes[axis] ?? initialStat(content, axis)) + delta);
        }
      },
    });
    api.event<{ from: Id; to: Id; key: string; value: Json }>({
      id: 'relation.flag',
      noise: true,
      reduce(world, d) {
        const rel = relationOf(world, d.from, d.to);
        if (d.value === null) delete rel.flags[d.key];
        else rel.flags[d.key] = structuredClone(d.value);
      },
    });
    api.event<{ who?: Id; key: string; value: Json }>({
      id: 'flag.set',
      noise: true,
      reduce(world, d) {
        const flags = d.who ? char(world, d.who).flags : world.flags;
        if (d.value === null) delete flags[d.key];
        else flags[d.key] = structuredClone(d.value);
      },
    });
    api.event<{ id: Id; value: string | number | boolean }>({
      id: 'option.set',
      reduce(world, d) {
        world.options = { ...world.options, [d.id]: d.value };
      },
    });
    api.event<{ memory: Memory }>({
      id: 'memory.add',
      reduce(world, d) {
        world.memories.push(structuredClone(d.memory));
      },
      describe: (d, world) => `${nameOf(world, d.memory.who)} will remember: ${d.memory.text}`,
    });
    api.event<{ who: Id; routine: RoutineBlock[] }>({
      id: 'routine.set',
      noise: true,
      reduce(world, d) {
        char(world, d.who).routine = structuredClone(d.routine);
      },
    });
    api.event<{ who: Id; activity: Activity | null }>({
      id: 'activity.set',
      noise: true,
      reduce(world, d) {
        const c = char(world, d.who);
        if (d.activity) c.activity = structuredClone(d.activity);
        else delete c.activity;
      },
    });
    api.event<NarrateData>({
      id: 'narrate',
      reduce() {},
      describe: (d) => d.text,
      lines: (d) => [d.text],
    });
    // A later telling of an earlier narration (`seq`), e.g. a model's (T-1301): UIs show it in that line's place.
    api.event<NarrateReviseData>({
      id: 'narrate.revise',
      reduce() {},
      describe: (d) => d.text,
      lines: (d) => [d.text],
    });
    api.event<{ world: World; reason: string }>({
      id: 'world.checkpoint',
      noise: true,
      reduce(world, d) {
        // Replace the whole world: everything before this event is folded into it (migrations, compaction).
        assertAdultWorld(d.world);
        for (const key of Object.keys(world)) delete (world as unknown as Record<string, unknown>)[key];
        Object.assign(world, structuredClone(d.world));
      },
    });
    api.event<{ to: number }>({
      id: 'time.advance',
      noise: true,
      reduce(world, d) {
        world.time = d.to;
      },
    });

    api.system({
      id: 'engine.conditions',
      run(game) {
        const now = game.world.time;
        for (const c of Object.values(game.world.characters)) {
          for (const [id, until] of Object.entries(c.conditions)) {
            if (until <= now) game.emit('condition.remove', { who: c.id, id });
          }
        }
      },
    });
  },
};

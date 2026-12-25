// The part of a pack that lists its groups: `factions`. Plain data in, checked data out.
import type { Id, ModApi } from '@lifesim/engine';
import { KINDS, type FactionDef, type FactionTask, type RankDef } from '@lifesim/mod-factions';

type Raw = Record<string, unknown>;
type Err = (where: string, what: string) => void;

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const num = (v: unknown, min: number, max: number): number | undefined => (typeof v === 'number' && v >= min && v <= max ? v : undefined);
const HEX = /^#[0-9a-f]{6}$/i;

const objects = (v: unknown, where: string, err: Err): Raw[] => {
  if (v === undefined) return [];
  if (Array.isArray(v) && v.every(isObj)) return v;
  err(where, 'must be a list of objects');
  return [];
};

export function readPackFactions(
  list: readonly Raw[],
  ownId: (where: string, v: unknown) => string,
  own: { places: ReadonlySet<Id>; people: ReadonlySet<Id>; prefix: string },
  err: Err,
): FactionDef[] {
  const ids = new Set(list.map((f) => f.id));
  const known = (where: string, id: Id, of: ReadonlySet<Id>, what: string) => {
    if (id.startsWith(own.prefix) && !of.has(id)) err(where, `"${id}" isn't one of this pack's ${what}`);
  };
  return list.map((raw, i): FactionDef => {
    const where = `factions[${i}]`;
    const id = ownId(where, raw.id);
    const name = text(raw.name, 60) ?? '';
    if (!name) err(`${where}.name`, 'is required');
    const about = text(raw.about, 400) ?? '';
    if (!about) err(`${where}.about`, 'is required: a line about what they do');
    const kind = text(raw.kind) ?? 'club';
    const ranks = objects(raw.ranks, `${where}.ranks`, err).map((r, j): RankDef => {
      const [rid, label] = [text(r.id, 40), text(r.label, 40)];
      if (!rid || !label) err(`${where}.ranks[${j}]`, 'needs an "id" and a "label"');
      return {
        id: rid ?? '',
        label: label ?? '',
        ...(num(r.at, 0, 100) ? { at: num(r.at, 0, 100)! } : {}),
        ...(r.leads === true ? { leads: true as const } : {}),
        ...(r.admits === true ? { admits: true as const } : {}),
        ...(num(r.pay, 0, 10000) ? { pay: num(r.pay, 0, 10000)! } : {}),
      };
    });
    const usual = KINDS.find((k) => k.id === kind);
    if (!usual && !ranks.length) err(`${where}.kind`, `must be one of ${KINDS.map((k) => k.id).join(', ')}, or the group needs "ranks" of its own`);
    const rankIds = new Set((ranks.length ? ranks : (usual?.ranks ?? [])).map((r) => r.id));
    const members: Record<Id, Id> = {};
    for (const [who, rank] of Object.entries(isObj(raw.members) ? raw.members : {})) {
      known(`${where}.members`, who, own.people, 'people');
      if (typeof rank !== 'string' || !rankIds.has(rank)) err(`${where}.members`, `"${who}" needs a rank: ${[...rankIds].join(', ')}`);
      else members[who] = rank;
    }
    const toward: Record<Id, number> = {};
    for (const [other, n] of Object.entries(isObj(raw.toward) ? raw.toward : {})) {
      if (other.startsWith(own.prefix) && !ids.has(other)) err(`${where}.toward`, `"${other}" isn't one of this pack's factions`);
      const v = num(n, -100, 100);
      if (v === undefined) err(`${where}.toward`, `"${other}" must be a number from -100 to 100`);
      else toward[other] = v;
    }
    const seat = text(raw.seat);
    if (seat) known(`${where}.seat`, seat, own.places, 'places');
    const tasks = objects(raw.tasks, `${where}.tasks`, err).map((t, j): FactionTask => {
      const at = `${where}.tasks[${j}]`;
      const [tid, label, says, minutes] = [text(t.id, 40), text(t.label, 80), text(t.says, 300), num(t.minutes, 1, 600)];
      if (!tid || !label || !says || !minutes) err(at, 'needs "id", "label", "minutes" and "says"');
      const n = isObj(t.needs) ? t.needs : undefined;
      if (n && (!text(n.label) || !(text(n.tag) || text(n.item)))) err(`${at}.needs`, 'needs a "label", and a "tag" or an "item"');
      return {
        id: tid ?? '',
        label: label ?? '',
        minutes: minutes ?? 60,
        says: says ?? '',
        ...(text(t.at) ? { at: text(t.at)! } : {}),
        ...(n
          ? {
              needs: {
                label: text(n.label) ?? '',
                ...(text(n.item) ? { item: text(n.item)! } : { tag: text(n.tag) ?? '' }),
                n: Math.round(num(n.n, 1, 99) ?? 1),
              },
            }
          : {}),
        ...(text(t.skill) ? { skill: text(t.skill)! } : {}),
        ...(num(t.standing, 0, 20) !== undefined ? { standing: num(t.standing, 0, 20)! } : {}),
        ...(num(t.pay, 0, 10000) ? { pay: num(t.pay, 0, 10000)! } : {}),
        ...(text(t.against) ? { against: text(t.against)! } : {}),
      };
    });
    const colors = isObj(raw.colors) ? raw.colors : undefined;
    if (colors && !(HEX.test(String(colors.main)) && HEX.test(String(colors.trim))))
      err(`${where}.colors`, 'must be { "main": "#rrggbb", "trim": "#rrggbb" }');
    const never = isObj(raw.joins) ? text(raw.joins.never) : undefined;
    if (raw.joins !== undefined && raw.joins !== 'open' && raw.joins !== 'asked' && !never)
      err(`${where}.joins`, 'must be "open", "asked" or { "never": "why not" }');
    return {
      id,
      name,
      about,
      kind,
      ...(text(raw.called, 60) ? { called: text(raw.called, 60)! } : {}),
      ...(raw.many === true ? { many: true } : {}),
      ...(colors ? { colors: { main: String(colors.main), trim: String(colors.trim) } } : {}),
      ...(seat ? { seat } : {}),
      members,
      ...(ranks.length ? { ranks } : {}),
      toward,
      purse: num(raw.purse, 0, 1e7) ?? 0,
      ...(num(raw.dues, 0, 10000) ? { dues: num(raw.dues, 0, 10000)! } : {}),
      joins: never ? { never } : raw.joins === 'open' ? 'open' : 'asked',
      ...(num(raw.wants, -100, 100) !== undefined ? { wants: num(raw.wants, -100, 100)! } : {}),
      ...(tasks.length ? { tasks } : {}),
      ...(raw.secret === true ? { secret: true } : {}),
    };
  });
}

/** Only in worlds that have the pack's own places: its groups belong to them. */
export function registerPackFactions(api: ModApi, list: readonly FactionDef[]): void {
  for (const f of list)
    api.registry<FactionDef>('factions').add({
      ...f,
      heard: (game) => (f.seat ? !!game.world.places[f.seat] : Object.keys(f.members ?? {}).some((id) => !!game.world.characters[id])),
    });
}

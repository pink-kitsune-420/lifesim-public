// The part of a pack that says what can be made: `crafting` lists recipes for the bench, `salvage` what things come
// apart into. (`recipes` is for the kitchen.) Plain data in, checked data out.
import type { Id, ModApi } from '@lifesim/engine';
import type { CraftingRecipe, Need, SalvageDef } from '@lifesim/mod-crafting';

type Raw = Record<string, unknown>;
type Err = (where: string, what: string) => void;
export interface PackMaking {
  recipes: CraftingRecipe[];
  salvage: SalvageDef[];
}

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const whole = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

function needsFrom(v: unknown, where: string, err: Err): Need[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) {
    err(where, 'must be a list like [{ "tag": "material:wood", "n": 2 }]');
    return [];
  }
  return v.flatMap((raw, i): Need[] => {
    const at = `${where}[${i}]`;
    if (!isObj(raw)) {
      err(at, 'must be an object');
      return [];
    }
    const [item, tag] = [text(raw.item), text(raw.tag)];
    if (!item === !tag) err(at, 'needs either "item" (one particular thing) or "tag" (anything of that kind)');
    if (raw.n !== undefined && !whole(raw.n, 1, 99)) err(`${at}.n`, 'must be a whole number from 1 to 99');
    return [
      {
        ...(item ? { item } : { tag: tag ?? '' }),
        ...(raw.n ? { n: raw.n as number } : {}),
        ...(text(raw.label) ? { label: text(raw.label)! } : {}),
      },
    ];
  });
}

export function readPackMaking(
  crafting: readonly Raw[],
  salvage: readonly Raw[],
  ownId: (where: string, v: unknown) => string,
  /** The pack's own things, and the start of their ids. */
  own: { prefix: string; items: ReadonlySet<Id> },
  err: Err,
): PackMaking {
  const known = (where: string, id: Id) => {
    if (id.startsWith(own.prefix) && !own.items.has(id)) err(where, `"${id}" isn't in this pack's items`);
  };
  const recipes = crafting.map((raw, i): CraftingRecipe => {
    const where = `crafting[${i}]`;
    const id = ownId(where, raw.id);
    const label = text(raw.label, 80) ?? '';
    if (!label) err(`${where}.label`, 'is required');
    const makes = isObj(raw.makes) ? { item: text(raw.makes.item) ?? '', n: raw.makes.n === undefined ? 1 : whole(raw.makes.n, 1, 99) } : null;
    if (!makes?.item) err(`${where}.makes`, 'must say what comes of it, like { "item": "bandage", "n": 2 }');
    else known(`${where}.makes`, makes.item);
    if (makes && !makes.n) err(`${where}.makes.n`, 'must be a whole number from 1 to 99');
    const needs = needsFrom(raw.needs, `${where}.needs`, err);
    if (!needs.length) err(`${where}.needs`, 'must list at least one thing');
    const tools = needsFrom(raw.tools, `${where}.tools`, err);
    for (const n of [...needs, ...tools]) if (n.item) known(`${where}.needs`, n.item);
    const minutes = whole(raw.minutes, 1, 1440);
    if (!minutes) err(`${where}.minutes`, 'must be a whole number from 1 to 1440');
    if (raw.hard !== undefined && whole(raw.hard, 0, 100) === undefined) err(`${where}.hard`, 'must be a whole number from 0 to 100');
    const at = Array.isArray(raw.at) ? raw.at.filter((t): t is string => typeof t === 'string') : [];
    return {
      id,
      label,
      ...(text(raw.description) ? { description: text(raw.description)! } : {}),
      ...(text(raw.group, 40) ? { group: text(raw.group, 40)! } : {}),
      needs,
      ...(tools.length ? { tools } : {}),
      ...(at.length ? { at } : {}),
      makes: { item: makes?.item ?? '', n: makes?.n ?? 1 },
      minutes: minutes ?? 1,
      ...(text(raw.skill) ? { skill: text(raw.skill)! } : {}),
      ...(raw.hard === undefined ? {} : { hard: raw.hard as number }),
      ...(text(raw.says, 300) ? { says: text(raw.says, 300)! } : {}),
    };
  });
  const apart = salvage.map((raw, i): SalvageDef => {
    const where = `salvage[${i}]`;
    const id = ownId(where, raw.id);
    const [item, tag] = [text(raw.item), text(raw.tag)];
    if (!item === !tag) err(where, 'needs either "item" or "tag"');
    const gives = Object.fromEntries(Object.entries(isObj(raw.gives) ? raw.gives : {}).filter((e): e is [string, number] => !!whole(e[1], 1, 99)));
    if (!Object.keys(gives).length) err(`${where}.gives`, 'must say what is left, like { "scrap-metal": 2 }');
    for (const g of [...Object.keys(gives), ...(item ? [item] : [])]) known(where, g);
    const tools = needsFrom(raw.tools, `${where}.tools`, err);
    return { id, ...(item ? { item } : { tag: tag ?? '' }), gives, ...(tools.length ? { tools } : {}), minutes: whole(raw.minutes, 1, 600) ?? 20 };
  });
  return { recipes, salvage: apart };
}

/** Put them on the bench. A recipe for something this world doesn't have is left out. */
export function registerPackMaking(api: ModApi, making: PackMaking): void {
  const has = (id: Id) => api.content.items.has(id);
  for (const r of making.recipes) if (has(r.makes.item)) api.registry<CraftingRecipe>('crafting-recipes').add(r);
  for (const s of making.salvage) if (Object.keys(s.gives).every(has)) api.registry<SalvageDef>('salvage').add(s);
}

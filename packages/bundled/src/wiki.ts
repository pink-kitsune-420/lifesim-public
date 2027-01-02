// The wiki, worked out from the game itself: what there is, where it is, and how one thing leads to another. Nothing in
// here is written by hand, so it can't fall behind, and whatever a pack or a mod adds is in it as well. The website
// (`npm run wiki`) asks it about every world; the game can ask it about the one being played.
import {
  fmtClock,
  fmtDuration,
  fmtHours,
  formatMoney,
  Game,
  loadMods,
  resolveCurrency,
  type Id,
  type ItemDef,
  type ModDefinition,
  type RecipeDef,
  type ScenarioDef,
} from '@lifesim/engine';
import type { CraftingRecipe, Need, SalvageDef } from '@lifesim/mod-crafting';
import { APPLIANCE_LABELS, fragilityOf, liquidOf, liquidOfItem, materialOfItem, ofThisAge, SMALL_THING } from '@lifesim/mod-core-life';
import type { CropKind } from '@lifesim/mod-farming';
import type { Habitat, WildPlant } from '@lifesim/mod-foraging';
import type { JobDef } from '@lifesim/mod-work';
import { storeCatalogForPlace } from './shopping';
import { genreOf, modsForSetting, packEraOf, settingScenarios, settingsIn } from './worlds';

export type WikiKind = 'worlds' | 'places' | 'jobs' | 'items' | 'recipes';
/** Words, or words that lead to another entry. */
export type WikiText = string | { to: string; text: string };
export interface WikiFact {
  label: string;
  /** One line for each thing there is to say. */
  lines: WikiText[][];
  /** Kept covered until a reader asks for it. */
  spoiler?: boolean;
}
export interface WikiEntry {
  /** `kind/id`, unique in the wiki. Links point here. */
  id: string;
  kind: WikiKind;
  title: string;
  /** Heading it is listed under. */
  group: string;
  about?: string;
  facts: WikiFact[];
  /** Ids of the worlds it is found in. */
  worlds: Id[];
  spoiler?: boolean;
}
export interface WikiWorld {
  mod: ModDefinition;
  game: Game;
  starts: ScenarioDef[];
}

export const WIKI_KINDS: readonly { id: WikiKind; label: string; one: string; about: string }[] = [
  { id: 'worlds', label: 'Worlds', one: 'World', about: 'Every world you can start a life in, from a river camp to a station in the dark.' },
  { id: 'places', label: 'Places', one: 'Place', about: 'Where you can go, when it is open, and what you can buy or earn there.' },
  { id: 'jobs', label: 'Jobs', one: 'Job', about: 'What each job pays, when you work, what it asks of you and where it leads.' },
  { id: 'items', label: 'Items', one: 'Item', about: 'Everything you can carry, wear, eat, plant or put to use, and how to come by it.' },
  { id: 'recipes', label: 'Recipes', one: 'Recipe', about: 'What you can cook and what you can make, and everything that goes into it.' },
];

/** A fresh life in every setting among `mods`, to ask about. `usual` are the mods that are on. */
export function wikiWorlds(mods: ModDefinition[], usual: string[]): WikiWorld[] {
  return settingsIn(mods).map((mod) => {
    const { content } = loadMods(mods, modsForSetting(mods, mod.id, usual));
    const starts = settingScenarios(content, mod.id);
    return { mod, starts, game: Game.create(content, starts[0]!.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } }) };
  });
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const key = (kind: WikiKind, id: Id) => `${kind}/${id}`;
const SIZES: Record<string, string> = {
  tiny: 'Tiny: fits any pocket',
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
  bulky: 'Bulky: needs a vehicle or a delivery',
};
/** The first one that fits is the heading an item goes under. */
const ITEM_GROUPS: readonly (readonly [string, readonly string[]])[] = [
  ['Ingredients', ['ingredient']],
  ['Food and drink', ['food', 'served', 'snack', 'drink', 'groceries', 'ration']],
  ['Seeds and saplings', ['seeds', 'sapling']],
  ['Medicine and care', ['medicine', 'supplement', 'care', 'personal-care', 'health']],
  ['Clothes and bags', ['garment', 'outfit', 'shoulder-bag']],
  ['Weapons and armour', ['arms', 'firearm', 'ammunition', 'armour']],
  ['Furniture', ['furniture']],
  ['Magic', ['magic']],
  ['Phones and devices', ['pocket-device', 'device', 'drone']],
  ['Tools and gear', ['tool', 'equipment', 'gear', 'fitness-gear', 'drawing']],
  ['Animals', ['animal-feed']],
  ['Materials and goods', ['material', 'salvage', 'fuel', 'building-material', 'terrain']],
  ['Out of the wild', ['wild', 'fish', 'flowers', 'sea-find', 'landmark']],
  ['Games, gifts and keepsakes', ['table-game', 'gift', 'keepsake']],
];
const groupOf = (item: ItemDef) => ITEM_GROUPS.find(([, tags]) => tags.some((t) => item.tags.includes(t)))?.[0] ?? 'Everything else';

/** Facts gathered about one thing from several worlds: the same line is said once. */
class Draft {
  readonly facts = new Map<string, { lines: Map<string, WikiText[]>; spoiler?: boolean }>();
  readonly worlds = new Set<Id>();
  /** Where somebody can come by it. */
  readonly got = new Set<Id>();
  constructor(readonly entry: Omit<WikiEntry, 'facts' | 'worlds'>) {}
  say(label: string, line: WikiText[] | string | undefined, spoiler?: boolean): void {
    if (!line?.length) return;
    const text = typeof line === 'string' ? [line] : line;
    let fact = this.facts.get(label);
    if (!fact) this.facts.set(label, (fact = { lines: new Map(), ...(spoiler ? { spoiler } : {}) }));
    fact.lines.set(JSON.stringify(text), text);
  }
}

/** Everything there is to look up in `worlds`. */
export function wikiOf(worlds: readonly WikiWorld[]): WikiEntry[] {
  const drafts = new Map<string, Draft>();
  const draft = (
    kind: WikiKind,
    id: Id,
    world: Id,
    make: () => Pick<WikiEntry, 'title' | 'group'> & Partial<Pick<WikiEntry, 'about' | 'spoiler'>>,
  ) => {
    const k = key(kind, id);
    let d = drafts.get(k);
    if (!d) drafts.set(k, (d = new Draft({ id: k, kind, ...make() })));
    d.worlds.add(world);
    return d;
  };

  for (const { mod, game, starts } of worlds) {
    const { content, world } = game;
    const here = mod.id;
    const all = <T extends { id: string }>(name: string): T[] => content.customRegistry<T>(name)?.all() ?? [];
    const currency = resolveCurrency(content);
    const cash = (n: number) => formatMoney(n, currency);
    const statName = (id: Id) => content.stats.get(id)?.label ?? id;
    const items = content.items.all().filter((it) => ofThisAge(game, it) && !it.tags.includes(SMALL_THING));
    const known = new Set(items.map((it) => it.id));
    const link = (kind: WikiKind, id: Id, text: string): WikiText => ({ to: key(kind, id), text });
    const thing = (id: Id, n = 1): WikiText[] => {
      const label = content.items.get(id)?.label ?? id;
      return [...(n > 1 ? [`${n} × `] : []), known.has(id) ? link('items', id, label) : label];
    };
    const itemDraft = (id: Id) => (known.has(id) ? drafts.get(key('items', id)) : undefined);
    /** A way to come by something here. */
    const comes = (id: Id, label: string, line: WikiText[] | string, spoiler?: boolean) => {
      const d = itemDraft(id);
      d?.say(label, line, spoiler);
      d?.got.add(here);
    };

    // ---- the world
    const era = packEraOf(mod);
    const rules = all<{ id: string; loreSummary?: string }>('world-rules')[0];
    const w = draft('worlds', here, here, () => ({ title: mod.name, group: genreOf(mod).label, about: rules?.loreSummary ?? mod.description ?? '' }));
    w.say('Age', `${era.ageLabel}, ${era.years}${era.timelineBadge ? ` (${era.timelineLabel})` : ''}`);
    w.say('What to expect', era.summary);
    w.say('Money', `${currency.name}, as in ${cash(12)}`);
    for (const s of starts) w.say('Ways to start', `${s.label}: ${s.description}`);

    // ---- what there is to have
    for (const it of items) {
      const d = draft('items', it.id, here, () => ({ title: it.label, group: groupOf(it), ...(it.description ? { about: it.description } : {}) }));
      if (it.size) d.say('Size', SIZES[it.size] ?? upper(it.size));
      if (it.weightKg) d.say('Weight', `${it.weightKg} kg`);
      const does = Object.entries(it.effects?.stats ?? {}).map(([id, n]) => `${statName(id)} ${n > 0 ? '+' : '−'}${Math.abs(n)}`);
      const state = it.effects?.condition && content.conditions.get(it.effects.condition.id);
      if (state) does.push(`${state.label} for ${fmtDuration(it.effects!.condition!.hours * 60)}`);
      if (does.length) d.say('What it does', does.join(', '));
      if (it.minutes) d.say('Takes', fmtDuration(it.minutes));
      const mat = materialOfItem(game, it);
      const frag = mat ? fragilityOf(game, mat) : undefined;
      if (frag?.breaksAt !== undefined) d.say('Fragile', `${frag.label} (breaks if dropped hard)`);
      const liqId = liquidOfItem(game, it);
      const liq = liqId ? liquidOf(game, liqId) : undefined;
      if (liq) d.say('Spills', upper(liq.label));
    }

    // ---- where things are
    const districts = new Map(Object.entries(world.districts ?? {}));
    const jobs = all<JobDef>('jobs').filter((j) => world.places[j.placeId]);
    for (const p of Object.values(world.places)) {
      if (p.hidden || (!p.public && p.owner !== world.playerId)) continue;
      const d = draft('places', p.id, here, () => ({ title: p.name, group: mod.name, about: p.description }));
      const district = districts.get(p.district)?.name;
      d.say('Where', [...(district ? [`${district}, `] : []), link('worlds', here, mod.name)]);
      d.say('Open', p.public ? upper(fmtHours(p.hours)) : 'Your own home when you start here');
      w.say(district ?? 'Places', [link('places', p.id, p.name)]);
      for (const { item } of storeCatalogForPlace(game, p.id)) {
        d.say('Sells', [...thing(item.id), ` ${cash(item.price ?? 0)}`]);
        comes(item.id, 'Sold at', [link('places', p.id, p.name), `, ${mod.name}: ${cash(item.price ?? 0)}`]);
      }
      const served = new Set(p.tags.filter((t) => t.startsWith('shop:')).map((t) => `sold:${t.slice(5)}`));
      for (const it of items) {
        if (it.price === undefined || !it.tags.includes('served') || !it.tags.some((t) => served.has(t))) continue;
        d.say('Serves', [...thing(it.id), ` ${cash(it.price)}`]);
        comes(it.id, 'Served at', [link('places', p.id, p.name), `, ${mod.name}: ${cash(it.price)}`]);
      }
    }

    // ---- work
    for (const j of jobs) {
      const place = world.places[j.placeId]!;
      const d = draft('jobs', j.id, here, () => ({ title: j.title, group: mod.name, about: j.description }));
      const at = drafts.get(key('places', place.id));
      d.say('Where', [at ? link('places', place.id, place.name) : place.name, ', ', link('worlds', here, mod.name)]);
      at?.say('Jobs', [link('jobs', j.id, j.title), ` ${cash(j.wagePerHour)} an hour`]);
      w.say('Jobs', [link('jobs', j.id, j.title)]);
      d.say('Pay', `${cash(j.wagePerHour)} an hour`);
      for (const s of j.shifts) d.say('Hours', `${s.days.map((n) => DAYS[n]).join(' ')}, ${fmtClock(s.from)} to ${fmtClock(s.to)}`);
      if (j.skill) d.say('Grows', statName(j.skill));
      for (const r of j.requires ?? []) d.say('You need', upper(r.label));
      if (j.hireable === false) d.say('How to get it', 'Only by promotion');
      const next = j.promotion && jobs.find((x) => x.id === j.promotion!.to);
      if (next) {
        const { days, performance, skill } = j.promotion!;
        d.say('Leads to', [
          link('jobs', next.id, next.title),
          ` after ${days} days, with performance at ${performance} or more${skill ? ` and ${skill.label}` : ''}`,
        ]);
        draft('jobs', next.id, here, () => ({ title: next.title, group: mod.name, about: next.description })).say('Comes after', [
          link('jobs', j.id, j.title),
        ]);
      }
    }

    // ---- cooking
    for (const r of all<RecipeDef>('recipes')) {
      const parts = Object.entries(r.ingredients);
      if (!parts.every(([id]) => known.has(id))) continue;
      const d = draft('recipes', `cook.${r.id}`, here, () => ({ title: r.label, group: `Cooking: ${r.category}`, about: r.description }));
      for (const [id, n] of parts) {
        d.say('Ingredients', thing(id, n));
        itemDraft(id)?.say('Used to cook', [link('recipes', `cook.${r.id}`, r.label)]);
      }
      d.say('Cooked with', APPLIANCE_LABELS[r.appliance ?? 'appliance:stovetop'] ?? 'Home Stovetop');
      d.say('Takes', fmtDuration(r.minutes));
      d.say('Difficulty', `${r.difficulty} of 100`);
      const gives = [`${statName('need.food')} +${r.food}`];
      if (r.fun) gives.push(`${statName('need.fun')} +${r.fun}`);
      if (r.energy) gives.push(`${statName('need.energy')} +${r.energy}`);
      d.say('What it does', gives.join(', '));
      if ((r.portions ?? 1) > 1) d.say('Portions', `${r.portions}`);
    }

    // ---- making
    const kit = String(world.flags.worldKit ?? 'modern');
    const withTag = (tag: string) => items.filter((it) => it.tags.includes(tag));
    const need = (n: Need): WikiText[] => {
      if (n.item) return thing(n.item, n.n);
      const fits = withTag(n.tag!);
      const many = (n.n ?? 1) > 1 ? `${n.n} × ` : '';
      if (fits.length === 1) return thing(fits[0]!.id, n.n);
      const name = n.label ?? n.tag!.split(':').pop()!.replace(/-/g, ' ');
      if (!fits.length || fits.length > 6) return [`${many}${name}`];
      return [`${many}${name}: `, ...fits.flatMap((it, i) => [...(i ? [i === fits.length - 1 ? ' or ' : ', '] : []), ...thing(it.id)])];
    };
    for (const r of all<CraftingRecipe>('crafting-recipes')) {
      if (!known.has(r.makes.item) || (r.kits && !r.kits.includes(kit))) continue;
      const d = draft('recipes', `make.${r.id}`, here, () => ({
        title: r.label,
        group: `Making: ${r.group ?? 'Other things'}`,
        ...(r.description ? { about: r.description } : {}),
        ...(r.secret ? { spoiler: true } : {}),
      }));
      d.say('Makes', thing(r.makes.item, r.makes.n));
      for (const n of r.needs) d.say('Uses up', need(n));
      for (const n of r.tools ?? []) d.say('Tools', need(n));
      d.say('Takes', fmtDuration(r.minutes));
      d.say('Skill', `${statName(r.skill ?? 'skill.making')}${r.hard ? `, never fails from ${r.hard}` : ''}`);
      const to = link('recipes', `make.${r.id}`, r.label);
      comes(r.makes.item, 'Made with', [to], r.secret);
      for (const id of new Set(r.needs.flatMap((n) => (n.item ? [n.item] : withTag(n.tag!).map((it) => it.id))))) {
        itemDraft(id)?.say('Used to make', [to], r.secret);
      }
    }
    for (const s of all<SalvageDef>('salvage')) {
      const from = s.item ? items.filter((it) => it.id === s.item) : s.tag ? withTag(s.tag) : [];
      for (const it of from) {
        for (const [id, n] of Object.entries(s.gives)) {
          itemDraft(it.id)?.say('Comes apart into', thing(id, n));
          comes(id, 'Taken out of', thing(it.id));
        }
      }
    }

    // ---- growing and finding
    for (const c of all<CropKind>('crops')) {
      for (const y of c.yields) comes(y.item, 'Grown from', `${c.label}, ready in ${c.days} ${c.days === 1 ? 'day' : 'days'}`);
    }
    const plants = all<WildPlant>('wild-plants');
    for (const p of plants) {
      if (!p.gives || p.poison) continue;
      for (const [where, when] of Object.entries(p.grows)) {
        comes(p.gives.item, 'Found wild', `${p.label}: ${GROUND[where as Habitat]}, ${(when ?? []).join(', ')}`);
      }
      const twin = p.twin && plants.find((x) => x.id === p.twin);
      if (twin) itemDraft(p.gives.item)?.say('Easily taken for', `${twin.label}${twin.poison ? ', which is poisonous' : ''}`, true);
    }
  }

  return [...drafts.values()].map(({ entry, facts, worlds: found, got }) => ({
    ...entry,
    facts: [...facts].map(([label, { lines, spoiler }]) => ({ label, lines: [...lines.values()], ...(spoiler ? { spoiler } : {}) })),
    worlds: [...(got.size ? got : found)],
  }));
}
const GROUND: Record<Habitat, string> = {
  town: 'in town',
  meadow: 'in meadows',
  wood: 'in woods',
  moor: 'on moors',
  marsh: 'in marshes',
  hill: 'on hills',
};

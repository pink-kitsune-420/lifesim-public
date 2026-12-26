// Era-matched barns & paddocks, livestock health & veterinary care, pasture grazing condition,
// manure -> farm-compost conversion, and deterministic adult livestock breeding/stock acquisition.
// Zero `game.rng` mutations; all state flows through `animals.husbandry`.
import { dayOf, type Game, type Id, type Json, type World } from '@lifesim/engine';
import { groundOfDistrict, MONEY, pay } from '@lifesim/mod-core-life';
import { animalsOf, kindOf, saveAnimal, tend, type Animal } from './animals';

export const HUSBANDRY_STATE = 'husbandry';
export type BarnEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';

export interface BarnTheme {
  name: string;
  wall: string;
  roof: string;
  fence: string;
  glow: string;
}

export const BARN_THEMES: Readonly<Record<BarnEra, BarnTheme>> = {
  medieval: { name: 'Timber Barn & Paddock', wall: '#78350f', roof: '#92400e', fence: '#a16207', glow: '#fbbf24' },
  industrial: { name: 'Brick Stable & Byre', wall: '#7f1d1d', roof: '#374151', fence: '#475569', glow: '#fb923c' },
  modern: { name: 'Modern Dairy Barn', wall: '#b91c1c', roof: '#475569', fence: '#f8fafc', glow: '#fde047' },
  arcane: { name: 'Ley-Meadow Fold', wall: '#312e81', roof: '#4c1d95', fence: '#c4b5fd', glow: '#67e8f9' },
  scifi: { name: 'Bio-Dome Pasture', wall: '#e2e8f0', roof: '#0284c7', fence: '#38bdf8', glow: '#22d3ee' },
};

export interface PaddockState {
  id: Id;
  district: Id;
  placeId: Id;
  era: BarnEra;
  name: string;
  pastureQuality: number;
  manureStored: number;
  lastDay: number;
}

export type AnimalAilment = 'hoof-rot' | 'chill' | 'fatigue';

export interface AnimalHealthRecord {
  health: number;
  ailment?: AnimalAilment;
  lastVetDay?: number;
  lastBredDay?: number;
}

export interface HusbandryWorldState {
  paddocks: Record<Id, PaddockState>;
  health: Record<Id, AnimalHealthRecord>;
  lastDay: number;
}

const EMPTY_HUSBANDRY: HusbandryWorldState = { paddocks: {}, health: {}, lastDay: -1 };

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export function inferBarnEra(world: World, district?: Id): BarnEra {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const era = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const tag = `${kit} ${era}`;
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') return 'arcane';
  if (/\b(station|lunar|martian|sci-?fi|space|future|orbit|colony|cyber)\b/.test(tag)) return 'scifi';
  if (/\b(medieval|feudal|ancient|village|aldermere|shire|castle)\b/.test(tag)) return 'medieval';
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge)\b/.test(tag)) return 'industrial';
  return 'modern';
}

export function husbandryOf(world: World): HusbandryWorldState {
  const raw = world.flags[HUSBANDRY_STATE] as unknown as Partial<HusbandryWorldState> | undefined;
  if (!raw || typeof raw !== 'object') return EMPTY_HUSBANDRY;
  return {
    paddocks: raw.paddocks ?? {},
    health: raw.health ?? {},
    lastDay: typeof raw.lastDay === 'number' ? raw.lastDay : -1,
  };
}

export function paddocksOf(world: World): PaddockState[] {
  return Object.values(husbandryOf(world).paddocks).sort((a, b) => a.id.localeCompare(b.id));
}

export function animalHealthOf(world: World, animalId: Id): AnimalHealthRecord {
  return husbandryOf(world).health[animalId] ?? { health: 92 };
}

function saveHusbandry(game: Game, next: HusbandryWorldState): void {
  game.emit('animals.husbandry', { state: next });
}

/** Deterministically initialize at least one era-matched barn/paddock per farm/rural district. */
export function ensureHusbandrySites(game: Game): boolean {
  const cur = husbandryOf(game.world);
  const paddocks = { ...cur.paddocks };
  let changed = false;
  const day = dayOf(game.world.time);
  const places = Object.values(game.world.places).filter((p) => p.public && !p.hidden && p.district && p.kind !== 'street');
  const farmLike = places.filter((p) => p.tags.some((t) => /farm|green|pasture|cottage|park|stable/.test(t)));
  const candidates = farmLike.length ? farmLike : places.slice(0, 1);

  for (const p of candidates) {
    const id = `barn:${p.district}`;
    if (paddocks[id]) continue;
    const era = inferBarnEra(game.world, p.district);
    paddocks[id] = {
      id,
      district: p.district,
      placeId: p.id,
      era,
      name: BARN_THEMES[era].name,
      pastureQuality: 82,
      manureStored: 4,
      lastDay: day,
    };
    changed = true;
  }
  if (changed) saveHusbandry(game, { ...cur, paddocks });
  return changed;
}

/** Daily grazing, pasture recovery, manure buildup, and animal health update. Zero `game.rng`. */
export function stepHusbandry(game: Game): boolean {
  ensureHusbandrySites(game);
  const cur = husbandryOf(game.world);
  const day = dayOf(game.world.time);
  if (day <= cur.lastDay) return false;

  const paddocks: Record<Id, PaddockState> = {};
  const allAnimals = Object.values(animalsOf(game.world));
  for (const [id, pd] of Object.entries(cur.paddocks)) {
    const grazing = allAnimals.filter((a) => a.home === pd.placeId || game.world.places[a.at]?.district === pd.district).length;
    const delta = grazing > 0 ? -grazing * 4 + 3 : 6;
    const pastureQuality = Math.max(20, Math.min(100, pd.pastureQuality + delta));
    const manureStored = Math.min(40, pd.manureStored + Math.max(1, grazing));
    paddocks[id] = { ...pd, pastureQuality, manureStored, lastDay: day };
  }

  const health: Record<Id, AnimalHealthRecord> = { ...cur.health };
  for (const a of allAnimals) {
    const prev = health[a.id] ?? { health: 92 };
    const roll = stableHash(`${game.world.seed}|vet|${a.id}|${day}`) % 100;
    let nextHealth = Math.max(25, Math.min(100, prev.health + (prev.ailment ? -6 : 2)));
    let ailment = prev.ailment;
    if (!ailment && roll < 8) {
      ailment = (['hoof-rot', 'chill', 'fatigue'] as const)[roll % 3];
      nextHealth = Math.max(40, nextHealth - 12);
    }
    health[a.id] = { ...prev, health: nextHealth, ...(ailment ? { ailment } : { ailment: undefined }) };
  }

  saveHusbandry(game, { paddocks, health, lastDay: day });
  return true;
}

/** Veterinary treatment: restores animal health, clears ailments, and builds trust. */
export function treatAnimal(game: Game, animalId: Id, actorId: Id): { ok: boolean; reason?: string } {
  const a = animalsOf(game.world)[animalId];
  if (!a) return { ok: false, reason: 'Animal not found.' };
  const cost = 12;
  if (game.stat(actorId, MONEY) < cost) return { ok: false, reason: `Need ${cost} for veterinary salve & care.` };
  pay(game, actorId, -cost, { with: 'Veterinary Care', category: 'health', note: `Treated ${a.name}` });
  const cur = husbandryOf(game.world);
  saveHusbandry(game, {
    ...cur,
    health: {
      ...cur.health,
      [animalId]: { health: 100, lastVetDay: dayOf(game.world.time) },
    },
  });
  tend(game, a, actorId, { bond: 6, needs: { rest: 20, coat: 10 } });
  game.narrate(`You treated ${a.name}; health is back to 100% and spirits are high.`, 'good');
  return { ok: true };
}

/** Convert stored barn manure into `farm-compost` usable on farming beds. */
export function collectManureCompost(game: Game, paddockId: Id, actorId: Id): { ok: boolean; qty: number; reason?: string } {
  const cur = husbandryOf(game.world);
  const pd = cur.paddocks[paddockId];
  if (!pd || pd.manureStored < 2) return { ok: false, qty: 0, reason: 'Not enough manure stored to compost yet.' };
  const qty = Math.min(4, Math.floor(pd.manureStored / 2));
  saveHusbandry(game, {
    ...cur,
    paddocks: { ...cur.paddocks, [paddockId]: { ...pd, manureStored: pd.manureStored - qty * 2 } },
  });
  if (game.content.items.has('farm-compost')) game.give(actorId, 'farm-compost', qty);
  game.narrate(`Turned barn manure into ${qty} sack${qty === 1 ? '' : 's'} of rich farm compost.`, 'good');
  return { ok: true, qty };
}

/** Deterministic adult livestock acquisition / breeding at a paddock. */
export function acquireLivestock(
  game: Game,
  ownerId: Id,
  kind: 'cow' | 'sheep' | 'horse' | 'chicken',
  paddockId: Id,
  name?: string,
): { ok: boolean; animal?: Animal; reason?: string } {
  const pd = husbandryOf(game.world).paddocks[paddockId];
  if (!pd) return { ok: false, reason: 'Barn or paddock not found.' };
  if (!kindOf(game, { kind })) return { ok: false, reason: `Species "${kind}" not available in this world.` };
  const id = `livestock.${kind}.${pd.district}.${Object.keys(animalsOf(game.world)).length + 1}`;
  const coats = ['chestnut', 'spotted', 'cream', 'dapple', 'russet'];
  const animal: Animal = {
    id,
    kind,
    name: name ?? `${kind[0]!.toUpperCase()}${kind.slice(1)} ${Object.keys(animalsOf(game.world)).length + 1}`,
    coat: coats[stableHash(id) % coats.length]!,
    owner: ownerId,
    home: pd.placeId,
    at: pd.placeId,
    needs: { food: 85, coat: 82, rest: 100, company: 75 },
    since: game.world.time,
    bonds: { [ownerId]: { v: 60, day: dayOf(game.world.time), today: 0 } },
  };
  saveAnimal(game, animal);
  game.narrate(`Welcomed healthy adult ${kind} "${animal.name}" to ${pd.name}.`, 'good');
  return { ok: true, animal };
}

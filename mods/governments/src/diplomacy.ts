// Inter-area diplomacy, trade treaties, dynamic market prices, and cached civic street snapshots
// consumed by both simulation systems and the 2D/2.5D/3D street renderer. Setting-free.
import { dayOf, type Game, type Id, type Json, type LoreEntry, type ModApi, type World } from '@lifesim/engine';
import { groundOfDistrict, type PriceModifier } from '@lifesim/mod-core-life';
import { standingOf } from '@lifesim/mod-factions';
import { areaOf, areasAt, areasOf, governmentOf, headOf, lawIn, lawsOf, type AreaDef } from './areas';

export const AREA_DIPLOMACY = 'areaDiplomacy';
export const CIVIC_STREETS = 'civicStreets';

export type TreatyStatus = 'trade-pact' | 'neutral' | 'tariff' | 'embargo';
export type CivicEraStyle = 'medieval' | 'industrial' | 'arcane' | 'scifi' | 'modern';

export interface AreaTreaty {
  pairKey: string;
  a: Id;
  b: Id;
  bName: string;
  status: TreatyStatus;
  changedDay: number;
}

export interface DistrictCivicSnapshot {
  district: Id;
  areaId: Id;
  areaName: string;
  works: 'none' | 'some' | 'well';
  order: 'mild' | 'fair' | 'strict';
  arms: 'free' | 'fair' | 'banned';
  curfew: 'none' | 'night';
  factionId?: Id;
  factionName?: string;
  factionColor?: { main: string; trim: string };
  tradePacts: number;
  marketFactor: number;
  eraStyle: CivicEraStyle;
  updatedAt: number;
}

export const TREATY_FACTOR: Readonly<Record<TreatyStatus, number>> = {
  'trade-pact': 0.85,
  neutral: 1,
  tariff: 1.2,
  embargo: 1.35,
};

export const TREATY_LABEL: Readonly<Record<TreatyStatus, string>> = {
  'trade-pact': 'Trade Pact',
  neutral: 'Neutral',
  tariff: 'Tariff',
  embargo: 'Embargo',
};

const CANONICAL_PARTNERS: readonly { id: Id; name: string }[] = [
  { id: 'port-meridian', name: 'Port Meridian' },
  { id: 'highland-league', name: 'Highland League' },
];

export const treatyPairKey = (a: Id, b: Id): string => (a <= b ? `${a}::${b}` : `${b}::${a}`);

export const diplomacyOf = (world: World): Record<string, AreaTreaty> =>
  (world.flags[AREA_DIPLOMACY] as unknown as Record<string, AreaTreaty> | undefined) ?? {};

export function treatyBetween(world: World, a: Id, b: Id): AreaTreaty | undefined {
  return diplomacyOf(world)[treatyPairKey(a, b)];
}

export function treatiesForArea(world: World, areaId: Id): AreaTreaty[] {
  return Object.values(diplomacyOf(world))
    .filter((t) => t.a === areaId || t.b === areaId)
    .sort((x, y) => x.pairKey.localeCompare(y.pairKey));
}

export function diplomaticPartnersOf(game: Game, area: AreaDef): { id: Id; name: string }[] {
  const peers = areasOf(game)
    .filter((a) => a.id !== area.id && !a.silent && !a.within && a.id !== area.within)
    .map((a) => ({ id: a.id, name: a.name }));
  const all = peers.length
    ? peers
    : areasOf(game)
        .filter((a) => a.id !== area.id && !a.silent)
        .map((a) => ({ id: a.id, name: a.name }));
  if (all.length >= 1) return all;
  return [...CANONICAL_PARTNERS];
}

/** Price multiplier from active treaties at a place (`embargo` 1.35, `tariff` 1.20, `trade-pact` 0.85, else 1.0). */
export function marketPriceFactor(game: Game, placeId: Id): number {
  const chain = areasAt(game, placeId).filter((a) => !a.silent);
  if (!chain.length) return 1;
  const treaties = Object.values(diplomacyOf(game.world));
  if (!treaties.length) return 1;
  let worst = 1;
  let best = 1;
  for (const a of chain) {
    for (const t of treaties) {
      if (t.a !== a.id && t.b !== a.id) continue;
      const f = TREATY_FACTOR[t.status] ?? 1;
      if (f > worst) worst = f;
      if (f < best) best = f;
    }
  }
  return worst > 1 ? worst : best;
}

export const marketPriceLabel = (factor: number): string | null => {
  if (factor >= 1.34) return `Embargo +${Math.round((factor - 1) * 100)}%`;
  if (factor >= 1.15) return `Tariff +${Math.round((factor - 1) * 100)}%`;
  if (factor <= 0.9) return `Trade Pact −${Math.round((1 - factor) * 100)}%`;
  return null;
};

export function inferCivicEraStyle(world: World, district?: Id): CivicEraStyle {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const era = String(world.flags.era ?? '').toLowerCase();
  const tag = `${kit} ${era}`;
  if (/\b(station|lunar|martian|sci-?fi|space|future|orbit|colony|cyber|otherworld)\b/.test(tag)) return 'scifi';
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag)) return 'arcane';
  if (/\b(medieval|feudal|ancient|village|aldermere|shire|castle)\b/.test(tag)) return 'medieval';
  if (/\b(steam|industrial|victorian|gaslight|188\d|189\d|190\d|191\d|brass|electric)\b/.test(tag)) return 'industrial';
  return 'modern';
}

export const civicStreetsOf = (world: World): Record<Id, DistrictCivicSnapshot> =>
  (world.flags[CIVIC_STREETS] as unknown as Record<Id, DistrictCivicSnapshot> | undefined) ?? {};

export function civicStreetOf(world: World, district: Id | undefined): DistrictCivicSnapshot | null {
  if (!district) return null;
  return civicStreetsOf(world)[district] ?? null;
}

const sameSnapshot = (a: DistrictCivicSnapshot | undefined, b: DistrictCivicSnapshot): boolean =>
  !!a &&
  a.areaId === b.areaId &&
  a.areaName === b.areaName &&
  a.works === b.works &&
  a.order === b.order &&
  a.arms === b.arms &&
  a.curfew === b.curfew &&
  a.factionId === b.factionId &&
  a.factionName === b.factionName &&
  a.factionColor?.main === b.factionColor?.main &&
  a.factionColor?.trim === b.factionColor?.trim &&
  a.tradePacts === b.tradePacts &&
  a.marketFactor === b.marketFactor &&
  a.eraStyle === b.eraStyle;

/** Recompute per-district civic street snapshots and emit `government.civic-sync` only when changed. */
export function syncCivicStreets(game: Game): void {
  const prev = civicStreetsOf(game.world);
  const next: Record<Id, DistrictCivicSnapshot> = {};
  const allLaws = lawsOf(game);
  const pickChoice = (a: AreaDef, lawId: string, fallback: string): string => {
    const def = allLaws.find((l) => l.id === lawId);
    return def ? lawIn(game, a, def).id : fallback;
  };
  let changed = false;

  for (const districtId of Object.keys(game.world.districts).sort()) {
    const a = areasOf(game).find((x) => !x.silent && x.districts?.includes(districtId));
    if (!a) continue;
    const f = governmentOf(game, a);
    const treaties = treatiesForArea(game.world, a.id);
    const tradePacts = treaties.filter((t) => t.status === 'trade-pact').length;
    const placeInDistrict = Object.values(game.world.places).find((p) => p.district === districtId);
    const marketFactor = placeInDistrict ? marketPriceFactor(game, placeInDistrict.id) : 1;
    const worksRaw = pickChoice(a, 'works', 'some');
    const orderRaw = pickChoice(a, 'order', 'fair');
    const armsRaw = pickChoice(a, 'arms', 'fair');
    const curfewRaw = pickChoice(a, 'curfew', 'none');
    const snap: DistrictCivicSnapshot = {
      district: districtId,
      areaId: a.id,
      areaName: a.name,
      works: worksRaw === 'none' || worksRaw === 'well' ? worksRaw : 'some',
      order: orderRaw === 'mild' || orderRaw === 'strict' ? orderRaw : 'fair',
      arms: armsRaw === 'free' || armsRaw === 'banned' ? armsRaw : 'fair',
      curfew: curfewRaw === 'night' ? 'night' : 'none',
      ...(f ? { factionId: f.id, factionName: f.name, ...(f.colors ? { factionColor: { ...f.colors } } : {}) } : {}),
      tradePacts,
      marketFactor,
      eraStyle: inferCivicEraStyle(game.world, districtId),
      updatedAt: game.world.time,
    };
    if (!sameSnapshot(prev[districtId], snap)) changed = true;
    next[districtId] = sameSnapshot(prev[districtId], snap) ? prev[districtId]! : snap;
  }

  if (Object.keys(prev).length !== Object.keys(next).length) changed = true;
  if (changed) game.emit('government.civic-sync', { streets: next });
}

export function setTreaty(game: Game, area: AreaDef, partnerId: Id, partnerName: string, status: TreatyStatus): AreaTreaty {
  const pairKey = treatyPairKey(area.id, partnerId);
  const treaty: AreaTreaty = {
    pairKey,
    a: area.id <= partnerId ? area.id : partnerId,
    b: area.id <= partnerId ? partnerId : area.id,
    bName: partnerName,
    status,
    changedDay: dayOf(game.world.time),
  };
  game.emit('government.diplomacy', { treaty });
  const label = TREATY_LABEL[status];
  const entry: LoreEntry = {
    id: `treaty:${pairKey}`,
    title: `${area.name} & ${partnerName}: ${label}`,
    category: 'Politics',
    body: `${area.name} enacted a ${label.toLowerCase()} with ${partnerName}. Local market prices now reflect ${
      status === 'trade-pact'
        ? 'a 15% trade discount and open market stalls'
        : status === 'tariff'
          ? 'a 20% import surcharge'
          : status === 'embargo'
            ? 'a 35% embargo scarcity surge'
            : 'standard neutral rates'
    }.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  syncCivicStreets(game);
  return treaty;
}

const STATUSES: readonly TreatyStatus[] = ['trade-pact', 'neutral', 'tariff', 'embargo'];

export function registerDiplomacy(api: ModApi): void {
  api.event<{ treaty: AreaTreaty }>({
    id: 'government.diplomacy',
    reduce(world, d) {
      const prev = diplomacyOf(world);
      world.flags[AREA_DIPLOMACY] = { ...prev, [d.treaty.pairKey]: structuredClone(d.treaty) } as unknown as Json;
    },
    describe: (d) => `${d.treaty.bName}: ${TREATY_LABEL[d.treaty.status]}`,
  });

  api.event<{ streets: Record<Id, DistrictCivicSnapshot> }>({
    id: 'government.civic-sync',
    reduce(world, d) {
      world.flags[CIVIC_STREETS] = structuredClone(d.streets) as unknown as Json;
    },
    describe: () => null,
  });

  api.registry<PriceModifier>('price-modifiers').add({
    id: 'governments.diplomacy',
    factor: (game, place) => marketPriceFactor(game, place),
  });

  api.action({
    id: 'governments.diplomacy',
    label: 'Broker trade treaty',
    category: 'Government',
    minutes: 45,
    visible: (ctx) => {
      if (!ctx.actor.isPlayer) return false;
      return areasAt(ctx.game, ctx.place.id).some((a) => {
        const f = governmentOf(ctx.game, a);
        if (!f || a.silent) return false;
        const atSeat = f.seat === ctx.place.id;
        const leads = headOf(ctx.game, a) === ctx.actor.id;
        const standing = standingOf(ctx.game, f, ctx.actor.id);
        return (atSeat || leads) && (leads || standing >= 40);
      });
    },
    variants(ctx) {
      const areas = areasAt(ctx.game, ctx.place.id).filter((a) => {
        const f = governmentOf(ctx.game, a);
        if (!f || a.silent) return false;
        return headOf(ctx.game, a) === ctx.actor.id || standingOf(ctx.game, f, ctx.actor.id) >= 40;
      });
      return areas.flatMap((a) =>
        diplomaticPartnersOf(ctx.game, a).flatMap((partner) => {
          const cur = treatyBetween(ctx.game.world, a.id, partner.id)?.status ?? 'neutral';
          return STATUSES.filter((s) => s !== cur).map((status) => ({
            key: `${a.id}~${partner.id}~${status}`,
            label: `${partner.name}: ${TREATY_LABEL[status]} (${a.name})`,
            description: `Changes local prices to ${Math.round(TREATY_FACTOR[status] * 100)}% of base (${TREATY_LABEL[cur]} now).`,
          }));
        }),
      );
    },
    available(ctx) {
      return !!ctx.variant?.key || false;
    },
    perform(ctx) {
      const [areaId, partnerId, rawStatus] = (ctx.variant?.key ?? '').split('~');
      const area = areaOf(ctx.game, areaId ?? '');
      const status = rawStatus as TreatyStatus;
      if (!area || !partnerId || !STATUSES.includes(status)) return;
      const partner = diplomaticPartnersOf(ctx.game, area).find((p) => p.id === partnerId) ?? { id: partnerId, name: partnerId };
      setTreaty(ctx.game, area, partner.id, partner.name, status);
      const pct = Math.round(TREATY_FACTOR[status] * 100);
      ctx.game.narrate(
        `Signed ${TREATY_LABEL[status]} between ${area.name} and ${partner.name}. Market prices now stand at ${pct}% of base.`,
        status === 'trade-pact' ? 'good' : status === 'embargo' ? 'warn' : 'info',
      );
    },
  });
}

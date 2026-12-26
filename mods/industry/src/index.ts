// @lifesim/mod-industry — Real supply chains, immersive shop stockrooms, warehouses, mining/oil/lumber
// processing, and persistent era-themed workers across medieval, industrial, modern, arcane & sci-fi worlds.
import { type ActionCtx, type Id, type Json, type ModDefinition } from '@lifesim/engine';
import {
  registerActionCategory,
  registerDialogueContextHook,
  shopStockOf,
  worldPositionOf,
  type PriceModifier,
  type ShopStockHook,
  type TradeGoods,
} from '@lifesim/mod-core-life';
import {
  acquireBusiness,
  availableBusinessListings,
  businessAt,
  businessById,
  businessMarkupFactor,
  businessesStateOf,
  externalShopStockOf,
  playerBusinessesOf,
  reduceBusinessFire,
  reduceBusinessHire,
  reduceBusinessPolicy,
  stepOwnedBusinesses,
  workOwnerShift,
  type BusinessesWorldState,
  type BusinessPolicyPatch,
  type BusinessStaff,
} from './businesses';
import { activeCaravansOf, escortCaravan, stepCaravans, tradeWithCaravan, type CaravansWorldState } from './caravans';
import { INDUSTRY_ITEMS, recipesForFacility, type FacilityKind } from './catalog';
import {
  adjustShopStock,
  deliverPalletToShop,
  ensureIndustryWorld,
  facilitiesOf,
  facilityOf,
  industryOf,
  runFacilityProcess,
  shopStockStateOf,
  stepIndustrySupply,
  supplyModeOf,
  supplyPriceFactor,
  supplyStatusLabel,
  type IndustryWorldState,
  type ShopStockState,
} from './supply';

export * from './businesses';
export * from './caravans';
export * from './catalog';
export * from './supply';

const besideFacilities = (ctx: ActionCtx): Id[] => {
  const pos = worldPositionOf(ctx.game.world, ctx.actor.id);
  const tokens = (pos?.beside ?? []).filter((b) => b.startsWith('industry:')).map((b) => b.slice(9));
  const atPlace = facilitiesOf(ctx.game.world)
    .filter((f) => {
      const tags = ctx.place.tags;
      if (f.kind === 'warehouse' && (tags.includes('warehouse') || ctx.place.kind === 'warehouse')) return true;
      if (f.kind === 'sawmill' && (tags.includes('mill') || tags.includes('lumber') || tags.includes('camp'))) return true;
      if (f.kind === 'factory' && (tags.includes('factory') || tags.includes('workshop') || tags.includes('smithy'))) return true;
      return false;
    })
    .map((f) => f.id);
  return [...new Set([...tokens, ...atPlace])];
};

export const industry: ModDefinition = {
  id: 'industry',
  name: 'Industry & Supply Chains',
  version: '0.1.0',
  description: 'Era-themed extraction, oil refining, sawmills, manufacturing, warehouses, real shop stockrooms, and persistent workers.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['economy', 'industry', 'jobs'],
  setup(api) {
    api.worldOption({
      id: 'economy.supply',
      anytime: true,
      label: 'Supply chains & shop stock',
      type: 'select',
      default: 'living',
      description: 'Living: shops track stock and raise prices during shortages. Strict: out-of-stock blocks purchases. Abundant: always full stock.',
      options: [
        { value: 'living', label: 'Living (balanced)' },
        { value: 'strict', label: 'Strict (hard stock-outs)' },
        { value: 'abundant', label: 'Abundant (always full)' },
      ],
    });

    registerActionCategory(api, {
      id: 'Industry',
      group: 'purpose',
      order: 28,
      description: 'Extraction, oil refining, sawmills, manufacturing, and warehouse deliveries',
    });

    for (const item of INDUSTRY_ITEMS) api.item(item);

    const tradeGoods = api.registry<TradeGoods>('trade-goods');
    for (const item of INDUSTRY_ITEMS) {
      if (item.tags.includes('industry:raw') || item.tags.includes('industry:processed') || item.tags.includes('industry:goods')) {
        tradeGoods.add({ id: item.id, buyers: ['warehouse', 'factory', 'workshop', 'smithy', 'shop:gear', 'shop:hardware', 'shop:groceries'] });
      }
    }

    api.event<{ state: IndustryWorldState }>({
      id: 'industry.sync',
      reduce(world, d) {
        world.flags.industry = structuredClone(d.state) as unknown as Json;
      },
      describe: () => null,
    });
    api.event<{ facilityId: Id; stock: Record<Id, number> }>({
      id: 'industry.facility-stock',
      reduce(world, d) {
        const cur = industryOf(world);
        const f = cur.facilities[d.facilityId];
        if (!f) return;
        world.flags.industry = {
          ...cur,
          facilities: { ...cur.facilities, [d.facilityId]: { ...f, stock: structuredClone(d.stock) } },
        } as unknown as Json;
      },
      describe: () => null,
    });
    api.event<{ placeId: Id; shop: ShopStockState }>({
      id: 'industry.shop-stock',
      reduce(world, d) {
        const cur = industryOf(world);
        world.flags.industry = {
          ...cur,
          shops: { ...cur.shops, [d.placeId]: structuredClone(d.shop) },
        } as unknown as Json;
      },
      describe: () => null,
    });
    api.event<{ state: BusinessesWorldState }>({
      id: 'industry.businesses',
      reduce(world, d) {
        world.flags.businesses = structuredClone(d.state) as unknown as Json;
      },
      describe: () => null,
    });
    api.event<{ state: CaravansWorldState }>({
      id: 'industry.caravans',
      reduce(world, d) {
        world.flags.caravans = structuredClone(d.state) as unknown as Json;
      },
      describe: () => null,
    });
    api.event<{ businessId: Id; member: BusinessStaff }>({
      id: 'business.hire',
      reduce(world, d) {
        reduceBusinessHire(world, d.businessId, d.member);
      },
      describe: () => null,
    });
    api.event<{ businessId: Id; npcId: Id }>({
      id: 'business.fire',
      reduce(world, d) {
        reduceBusinessFire(world, d.businessId, d.npcId);
      },
      describe: () => null,
    });
    api.event<{ businessId: Id; patch: BusinessPolicyPatch }>({
      id: 'business.set-policy',
      reduce(world, d) {
        reduceBusinessPolicy(world, d.businessId, d.patch);
      },
      describe: () => null,
    });

    api.registry<PriceModifier>('price-modifiers').add({
      id: 'industry.supply',
      factor: (game, place) => Math.round(supplyPriceFactor(game, place) * businessMarkupFactor(game, place) * 1000) / 1000,
    });

    api.registry<ShopStockHook>('shop-stock').add({
      id: 'industry.stock',
      stockOf(game, place, item) {
        if (supplyModeOf(game) === 'abundant') return null;
        const ext = externalShopStockOf(game, place, item.id);
        if (ext !== null) return ext;
        const s = shopStockStateOf(game.world, place);
        if (!s || !(item.id in s.items)) return null;
        return s.items[item.id]!;
      },
      blockReason(game, place, item) {
        if (supplyModeOf(game) !== 'strict') return null;
        const ext = externalShopStockOf(game, place, item.id);
        if (ext !== null) return ext <= 0 ? 'Out of stock.' : null;
        const s = shopStockStateOf(game.world, place);
        if (!s || !(item.id in s.items)) return null;
        return s.items[item.id]! <= 0 ? 'Out of stock — wait for warehouse delivery or sell one here.' : null;
      },
      onTrade(game, place, item, delta) {
        if (supplyModeOf(game) === 'abundant') return;
        adjustShopStock(game, place, item, delta);
      },
    });

    api.system({
      id: 'industry.tick',
      every: 60,
      run(game) {
        ensureIndustryWorld(game);
        stepIndustrySupply(game);
        stepOwnedBusinesses(game);
        stepCaravans(game);
      },
    });

    api.action({
      id: 'industry.work-facility',
      label: 'Work supply chain',
      category: 'Industry',
      minutes: 40,
      visible: (ctx) => !!ctx.actor.isPlayer && besideFacilities(ctx).length > 0,
      variants: (ctx) =>
        besideFacilities(ctx).flatMap((fid) => {
          const f = facilityOf(ctx.game.world, fid);
          if (!f) return [];
          return recipesForFacility(f.kind, f.era).map((r) => ({
            key: `${f.id}~${r.id}`,
            label: `${r.label} (${f.name})`,
            description: `${r.description} (+${r.pay} pay)`,
          }));
        }),
      available(ctx) {
        const [fid, rid] = (ctx.variant?.key ?? '').split('~');
        const f = facilityOf(ctx.game.world, fid);
        if (!f) return false;
        if (f.status === 'no-power') return `${f.name} is offline (no power).`;
        if (f.status === 'damaged') return `${f.name} is halted by fire.`;
        return !!rid || false;
      },
      perform(ctx) {
        const [fid, rid] = (ctx.variant?.key ?? '').split('~');
        if (!fid || !rid) return;
        const res = runFacilityProcess(ctx.game, fid, rid, ctx.actor.id);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not run process.', 'warn');
      },
    });

    api.action({
      id: 'industry.deliver-stock',
      label: 'Deliver shop restock',
      category: 'Industry',
      minutes: 15,
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        !!shopStockStateOf(ctx.game.world, ctx.place.id) &&
        ((ctx.actor.inventory['supply-pallet'] ?? 0) > 0 || (ctx.actor.inventory['packaged-goods'] ?? 0) > 0),
      perform(ctx) {
        deliverPalletToShop(ctx.game, ctx.place.id, ctx.actor.id);
      },
    });

    api.action({
      id: 'industry.inspect-supply',
      label: 'Inspect supply stock',
      category: 'Industry',
      minutes: 5,
      visible: (ctx) => !!ctx.actor.isPlayer && (!!shopStockStateOf(ctx.game.world, ctx.place.id) || besideFacilities(ctx).length > 0),
      variants: (ctx) => {
        const out: { key: string; label: string }[] = [];
        if (shopStockStateOf(ctx.game.world, ctx.place.id)) out.push({ key: `shop:${ctx.place.id}`, label: `Check ${ctx.place.name} stockroom` });
        for (const fid of besideFacilities(ctx)) {
          const f = facilityOf(ctx.game.world, fid);
          if (f) out.push({ key: `fac:${f.id}`, label: `Check ${f.name} yard` });
        }
        return out;
      },
      perform(ctx) {
        const key = ctx.variant?.key ?? '';
        if (key.startsWith('shop:')) {
          const pid = key.slice(5);
          const s = shopStockStateOf(ctx.game.world, pid);
          if (!s) return;
          const label = supplyStatusLabel(ctx.game.world, pid) ?? 'Normal';
          ctx.game.narrate(
            `${ctx.place.name} stockroom: ${Math.round(s.fullness * 100)}% full (${label}). ${Object.keys(s.items).length} tracked SKUs.`,
            'info',
          );
          return;
        }
        const fid = key.startsWith('fac:') ? key.slice(4) : besideFacilities(ctx)[0];
        const f = facilityOf(ctx.game.world, fid);
        if (!f) return;
        const summary = Object.entries(f.stock)
          .filter(([, q]) => q > 0)
          .map(([id, q]) => `${ctx.game.content.items.get(id)?.label ?? id} ×${q}`)
          .join(', ');
        ctx.game.narrate(`${f.name} (${f.status}) — Yard stock: ${summary || 'Empty'}.`, 'info');
      },
    });

    api.action({
      id: 'industry.manage-business',
      label: 'Manage business',
      category: 'Industry',
      minutes: 15,
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (!!businessAt(ctx.game.world, ctx.place.id) ||
          availableBusinessListings(ctx.game).some((l) => l.placeId === ctx.place.id) ||
          (worldPositionOf(ctx.game.world, ctx.actor.id)?.beside ?? []).some((b) => b.startsWith('business:'))),
      variants: (ctx) => {
        const out: { key: string; label: string; description?: string }[] = [];
        const tokens = (worldPositionOf(ctx.game.world, ctx.actor.id)?.beside ?? []).filter((b) => b.startsWith('business:')).map((b) => b.slice(9));
        const biz = businessAt(ctx.game.world, ctx.place.id) ?? tokens.map((id) => businessById(ctx.game.world, id)).find((b) => !!b);
        if (biz) {
          out.push({
            key: `shift:${biz.id}`,
            label: `Work owner shift at ${biz.name}`,
            description: 'Boost shelf stock and earn immediate revenue.',
          });
          return out;
        }
        const listing = availableBusinessListings(ctx.game).find((l) => l.placeId === ctx.place.id);
        if (listing) {
          out.push({ key: `lease:${listing.id}`, label: `Lease ${listing.name} (${listing.leaseDaily}/day)` });
          out.push({ key: `buy:${listing.id}`, label: `Buy ${listing.name} (${listing.buyPrice})` });
        }
        return out;
      },
      perform(ctx) {
        const key = ctx.variant?.key ?? '';
        if (key.startsWith('shift:')) {
          workOwnerShift(ctx.game, key.slice(6), ctx.actor.id);
          return;
        }
        if (key.startsWith('lease:')) {
          const r = acquireBusiness(ctx.game, ctx.actor.id, key.slice(6), 'leased');
          if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not lease business.', 'warn');
          return;
        }
        if (key.startsWith('buy:')) {
          const r = acquireBusiness(ctx.game, ctx.actor.id, key.slice(4), 'owned');
          if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not purchase business.', 'warn');
          return;
        }
        const own = playerBusinessesOf(ctx.game, ctx.actor.id)[0];
        if (own) workOwnerShift(ctx.game, own.id, ctx.actor.id);
      },
    });

    api.action({
      id: 'industry.trade-caravan',
      label: 'Trade with caravan',
      category: 'Industry',
      minutes: 15,
      visible: (ctx) => !!ctx.actor.isPlayer && activeCaravansOf(ctx.game.world).length > 0,
      variants: (ctx) => activeCaravansOf(ctx.game.world).map((c) => ({ key: c.id, label: `Buy wholesale bundle from ${c.label} (18)` })),
      perform(ctx) {
        const id = ctx.variant?.key ?? activeCaravansOf(ctx.game.world)[0]?.id;
        if (!id) return;
        const r = tradeWithCaravan(ctx.game, id, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not trade with caravan.', 'warn');
      },
    });

    api.action({
      id: 'industry.escort-caravan',
      label: 'Escort trade caravan',
      category: 'Industry',
      minutes: 45,
      visible: (ctx) => !!ctx.actor.isPlayer && activeCaravansOf(ctx.game.world).some((c) => c.escortOffered),
      variants: (ctx) =>
        activeCaravansOf(ctx.game.world)
          .filter((c) => c.escortOffered)
          .map((c) => ({ key: c.id, label: `Escort ${c.label} to ${c.toDistrict} (+${c.escortReward})` })),
      perform(ctx) {
        const id = ctx.variant?.key ?? activeCaravansOf(ctx.game.world).find((c) => c.escortOffered)?.id;
        if (!id) return;
        const r = escortCaravan(ctx.game, id, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'No escort contract available.', 'warn');
      },
    });

    api.action({
      id: 'industry.owner-shift',
      label: 'Run owner shift',
      category: 'Industry',
      minutes: 45,
      visible: (ctx) => !!ctx.actor.isPlayer && !!businessAt(ctx.game.world, ctx.place.id),
      available: (ctx) => {
        const biz = businessAt(ctx.game.world, ctx.place.id);
        if (!biz) return false;
        return biz.ownerId === ctx.actor.id || 'Only the owner can run a manager shift.';
      },
      perform(ctx) {
        const biz = businessAt(ctx.game.world, ctx.place.id);
        if (biz) workOwnerShift(ctx.game, biz.id, ctx.actor.id);
      },
    });

    registerDialogueContextHook({
      id: 'industry',
      resolve({ game, speakerId }) {
        if (!game.content.isLoaded('industry')) return null;
        const c = game.world.characters[speakerId];
        if (!c) return null;
        const staff = c.flags.businessStaff as { businessId?: Id; businessName?: string; role?: string; shift?: string } | undefined;
        if (staff?.businessId) {
          const biz = businessById(game.world, staff.businessId) ?? businessesStateOf(game.world).businesses[staff.businessId];
          const bName = biz?.name ?? staff.businessName ?? 'a local business';
          return { sceneNotes: [`You work the ${staff.shift ?? 'day'} shift as a ${staff.role ?? 'clerk'} at ${bName}.`] };
        }
        const worker = c.flags.industryWorker as { facilityId?: Id; role?: string } | undefined;
        if (worker?.facilityId) {
          const f = facilityOf(game.world, worker.facilityId);
          if (f) return { sceneNotes: [`You work as a ${worker.role ?? 'worker'} at ${f.name} (currently ${f.status}).`] };
        }
        const s = shopStockStateOf(game.world, c.location);
        if (s && s.fullness < 0.4) {
          return { sceneNotes: [`Local shelves are running low (${Math.round(s.fullness * 100)}% full); warehouse deliveries are behind.`] };
        }
        return null;
      },
    });
  },
};

export { shopStockOf, type FacilityKind };

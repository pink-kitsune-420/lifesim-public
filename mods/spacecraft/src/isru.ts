// In-Situ Resource Utilization (ISRU) refinery & Crystal-Aether Crucible.
// Converts surface feedstock and landmark samples into local propellant credits, O2 / Air-Ward canisters,
// and sintered hull / crystal repair seals. Entirely event-sourced for deterministic replay.
import { money, type Game, type Id, type ModApi, type Place, type World } from '@lifesim/engine';
import { groundAt, type Ground } from '@lifesim/mod-core-life';
import { colonistBoostOf, colonistsOnGround, habitatDomesOnGround } from './crew';
import { isMagicSpaceEnabled } from './rockets';
import { roversOnGround } from './rovers';

export const ISRU_RESERVES = 'isruReserves';

const FEEDSTOCK_FUEL_BASE = 35;
const SAMPLE_FUEL_CREDITS: Readonly<Record<Id, number>> = {
  'sample.lunar-core': 60,
  'sample.martian-ice': 70,
  'sample.basalt-shard': 50,
  'sample.crystal-shard': 70,
  'sample.ley-rubbing': 55,
  'sample.probe-blackbox': 80,
  'sample.history-relic': 75,
};

export const isruReservesOf = (world: World): Record<Id, number> => (world.flags[ISRU_RESERVES] as unknown as Record<Id, number> | undefined) ?? {};

export const isruReserveOf = (world: World, groundId: Id | null): number => (groundId ? (isruReservesOf(world)[groundId] ?? 0) : 0);

export function isArcaneIsruGround(game: Game, ground: Ground | null): boolean {
  if (!ground) return false;
  if (ground.kit === 'fey') return true;
  if (ground.kit === 'lunar' && ground.land?.grows === 'crystals') return true;
  return isMagicSpaceEnabled(game) && ground.land?.grows === 'crystals';
}

export function isruAvailableHere(game: Game, place: Place): boolean {
  const g = groundAt(game.world, place.id);
  if (!g || g.id === 'earth' || g.id === 'open-space' || g.adrift) return false;
  return (
    place.tags.includes('launch-site') ||
    place.tags.includes('pressurized') ||
    place.tags.includes('realm-portal') ||
    g.kit === 'lunar' ||
    g.kit === 'martian' ||
    g.kit === 'fey' ||
    g.kit === 'otherworld' ||
    habitatDomesOnGround(game.world, g.id).length > 0
  );
}

export function netMissionFuelCost(world: World, originGround: Id, grossFuelCost: number): { gross: number; isruCredit: number; cash: number } {
  const reserve = isruReserveOf(world, originGround);
  const isruCredit = Math.min(Math.max(0, grossFuelCost), reserve);
  return { gross: grossFuelCost, isruCredit, cash: Math.max(0, grossFuelCost - isruCredit) };
}

function feedstockOptionsFor(game: Game, actorId: Id): { itemId: Id; label: string; baseCredit: number }[] {
  const inv = game.world.characters[actorId]?.inventory ?? {};
  const out: { itemId: Id; label: string; baseCredit: number }[] = [];
  for (const id of ['regolith-ore', 'aether-dust']) {
    if ((inv[id] ?? 0) > 0) {
      out.push({ itemId: id, label: game.content.items.get(id)?.label ?? id, baseCredit: FEEDSTOCK_FUEL_BASE });
    }
  }
  for (const [id, credit] of Object.entries(SAMPLE_FUEL_CREDITS)) {
    if ((inv[id] ?? 0) > 0) {
      out.push({ itemId: id, label: game.content.items.get(id)?.label ?? id, baseCredit: credit });
    }
  }
  return out;
}

export function registerIsru(api: ModApi): void {
  api.item({
    id: 'regolith-ore',
    label: 'Raw Regolith & Ice',
    price: 12,
    tags: ['space:isru', 'space:feedstock'],
    description: 'Crushed lunar or Martian regolith laced with volatile water ice, ready for electrolysis.',
  });
  api.item({
    id: 'aether-dust',
    label: 'Luminous Aether Dust',
    price: 12,
    tags: ['space:isru', 'space:feedstock', 'magic:ward'],
    description: 'Fine shimmering powder swept from crystal spires and moonlit soil for crucible distillation.',
  });
  api.item({
    id: 'o2-canister',
    label: 'Pressurized O₂ Canister',
    price: 35,
    tags: ['air:none', 'space:isru'],
    description: 'Compact high-pressure oxygen tank distilled from local regolith ice for safe surface excursions.',
  });
  api.item({
    id: 'aether-ward-vial',
    label: 'Distilled Air-Ward Vial',
    price: 35,
    tags: ['air:none', 'magic:ward', 'space:isru'],
    description: 'Stoppered crystal phial releasing a breathable silver mist in thin or airless realms.',
  });
  api.item({
    id: 'hull-patch',
    label: 'Sintered Hull Patch',
    price: 45,
    tags: ['space:repair', 'material:metal'],
    description: 'Microwave-sintered alloy plate shaped to weld micrometeoroid breaches in habitat domes.',
  });
  api.item({
    id: 'crystal-seal',
    label: 'Fused Crystal Seal',
    price: 45,
    tags: ['space:repair', 'magic:ward'],
    description: 'Tempered resonant pane that bonds instantly across cracked sanctum or habitat hulls.',
  });

  api.event<{ groundId: Id; delta: number }>({
    id: 'spacecraft.isru-reserve',
    reduce(world, d) {
      const prev = isruReserveOf(world, d.groundId);
      const next = Math.max(0, Math.round(prev + d.delta));
      world.flags[ISRU_RESERVES] = { ...isruReservesOf(world), [d.groundId]: next } as never;
    },
  });

  api.action({
    id: 'spacecraft.isru-harvest',
    label: 'Collect regolith & ice',
    category: 'Travel',
    description: 'Harvest raw regolith/ice (or luminous aether dust on arcane grounds). Boosted by rovers and colonists.',
    visible: (ctx) => !!ctx.actor.isPlayer && isruAvailableHere(ctx.game, ctx.place),
    minutes: 25,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const arcane = isArcaneIsruGround(ctx.game, g);
      const hasRover = roversOnGround(ctx.world, g.id, ctx.actor.id).length > 0;
      const colonists = colonistsOnGround(ctx.world, g.id).length;
      const qty = Math.min(5, 2 + (hasRover ? 1 : 0) + colonists);
      const itemId = arcane ? 'aether-dust' : 'regolith-ore';
      const itemLabel = ctx.game.content.items.get(itemId)?.label ?? itemId;
      ctx.game.give(ctx.actor.id, itemId, qty);
      const notes = [hasRover ? 'rover bonus' : '', colonists ? `${colonists} colonist${colonists > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
      ctx.game.narrate(`Collected ${qty}× ${itemLabel} on ${g.name}${notes ? ` (${notes})` : ''}.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.isru-propellant',
    label: 'Refine propellant credit',
    category: 'Travel',
    description: 'Process feedstock or landmark samples into local propellant (or Aether Charge) credits deducted automatically at launch.',
    visible: (ctx) => !!ctx.actor.isPlayer && isruAvailableHere(ctx.game, ctx.place),
    variants(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      const boost = colonistBoostOf(ctx.world, g?.id ?? null);
      return feedstockOptionsFor(ctx.game, ctx.actor.id).map((opt) => ({
        key: opt.itemId,
        label: `Refine ${opt.label}`,
        description: `Yields +${money(Math.round(opt.baseCredit * boost))} local launch reserve${boost > 1 ? ` (×${boost.toFixed(2)} colonist boost)` : ''}.`,
      }));
    },
    available(ctx) {
      const opts = feedstockOptionsFor(ctx.game, ctx.actor.id);
      if (!opts.length) return 'Collect regolith/aether dust or a landmark sample first.';
      const key = ctx.variant?.key;
      if (key && !opts.some((o) => o.itemId === key)) return 'You do not have that feedstock.';
      return true;
    },
    minutes: 25,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const opt = feedstockOptionsFor(ctx.game, ctx.actor.id).find((o) => o.itemId === ctx.variant?.key);
      if (!opt) return;
      const boost = colonistBoostOf(ctx.world, g.id);
      const credit = Math.round(opt.baseCredit * boost);
      ctx.game.give(ctx.actor.id, opt.itemId, -1);
      ctx.game.emit('spacecraft.isru-reserve', { groundId: g.id, delta: credit });
      const total = isruReserveOf(ctx.game.world, g.id);
      const arcane = isArcaneIsruGround(ctx.game, g);
      ctx.game.narrate(
        arcane
          ? `Distilled ${opt.label} in the Aether Crucible (+${money(credit)} charge; reserve now ${money(total)} on ${g.name}).`
          : `Refined ${opt.label} in the ISRU unit (+${money(credit)} propellant credit; reserve now ${money(total)} on ${g.name}).`,
        'good',
      );
    },
  });

  api.action({
    id: 'spacecraft.isru-air',
    label: 'Synthesize O₂ / Air-Ward',
    category: 'Travel',
    description: 'Distill a breathable O₂ Canister (or Air-Ward Vial) from local feedstock or ice/crystal samples.',
    visible: (ctx) => !!ctx.actor.isPlayer && isruAvailableHere(ctx.game, ctx.place),
    available(ctx) {
      const inv = ctx.actor.inventory ?? {};
      const has = ['regolith-ore', 'aether-dust', 'sample.martian-ice', 'sample.crystal-shard'].some((id) => (inv[id] ?? 0) > 0);
      return has ? true : 'Needs 1 regolith/aether dust or an ice/crystal sample.';
    },
    minutes: 20,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const inv = ctx.actor.inventory ?? {};
      const input = ['regolith-ore', 'aether-dust', 'sample.martian-ice', 'sample.crystal-shard'].find((id) => (inv[id] ?? 0) > 0);
      if (!input) return;
      const arcane = isArcaneIsruGround(ctx.game, g);
      const output = arcane ? 'aether-ward-vial' : 'o2-canister';
      ctx.game.give(ctx.actor.id, input, -1);
      ctx.game.give(ctx.actor.id, output, 1);
      ctx.game.narrate(`Synthesized 1× ${ctx.game.content.items.get(output)?.label ?? output}.`, 'good');
    },
  });

  api.action({
    id: 'spacecraft.isru-patch',
    label: 'Sinter hull patch / seal',
    category: 'Travel',
    description: 'Fabricate a Sintered Hull Patch (or Fused Crystal Seal) to mend off-world habitat breaches.',
    visible: (ctx) => !!ctx.actor.isPlayer && isruAvailableHere(ctx.game, ctx.place),
    available(ctx) {
      const inv = ctx.actor.inventory ?? {};
      const hasPair = (inv['regolith-ore'] ?? 0) >= 2 || (inv['aether-dust'] ?? 0) >= 2;
      const hasSample = Object.keys(SAMPLE_FUEL_CREDITS).some((id) => (inv[id] ?? 0) > 0);
      return hasPair || hasSample ? true : 'Needs 2 regolith/aether dust or 1 landmark sample.';
    },
    minutes: 30,
    perform(ctx) {
      const g = groundAt(ctx.world, ctx.place.id);
      if (!g) return;
      const inv = ctx.actor.inventory ?? {};
      if ((inv['regolith-ore'] ?? 0) >= 2) ctx.game.give(ctx.actor.id, 'regolith-ore', -2);
      else if ((inv['aether-dust'] ?? 0) >= 2) ctx.game.give(ctx.actor.id, 'aether-dust', -2);
      else {
        const sample = Object.keys(SAMPLE_FUEL_CREDITS).find((id) => (inv[id] ?? 0) > 0);
        if (!sample) return;
        ctx.game.give(ctx.actor.id, sample, -1);
      }
      const arcane = isArcaneIsruGround(ctx.game, g);
      const output = arcane ? 'crystal-seal' : 'hull-patch';
      ctx.game.give(ctx.actor.id, output, 1);
      ctx.game.narrate(`Fabricated 1× ${ctx.game.content.items.get(output)?.label ?? output}.`, 'good');
    },
  });
}

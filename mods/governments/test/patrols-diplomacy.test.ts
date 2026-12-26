import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, hm, loadMods, minuteOfDay, type Content } from '@lifesim/engine';
import { chargeOf } from '@lifesim/mod-combat';
import { effectiveItemPrice, MONEY } from '@lifesim/mod-core-life';
import { AXES } from '@lifesim/mod-social';
import {
  areasAt,
  areasOf,
  checkPatrolEncounter,
  civicStreetOf,
  diplomaticPartnersOf,
  ensurePatrolGuards,
  marketPriceFactor,
  patrolGuardsInArea,
  patrolMetaOf,
  patrolWarningsOf,
  setLaw,
  setTreaty,
  syncCivicStreets,
} from '../src';

const contents: Record<string, Content> = {};
const start = (setting = 'city', seed = 7): Game => {
  const content = (contents[setting] ??= loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  return Game.create(content, settingScenarios(content, setting)[0]!.id, {
    seed,
    player: { name: 'Elena', pronouns: 'she', age: 29 },
  });
};
const replays = (g: Game) => expect(Game.replay(g.content, g.log).world).toEqual(g.world);

describe('persistent patrol guards, warn-first encounters & inter-area diplomacy', () => {
  it('spawns deterministic era-matched patrol guards without perturbing game.rng and adds a 2nd on strict order', () => {
    const g = start('aldermere', 11);
    const rngBefore = g.rng.snapshot();
    ensurePatrolGuards(g);
    expect(g.rng.snapshot()).toEqual(rngBefore);

    const area = areasOf(g).find((a) => !a.silent && a.districts?.length)!;
    const guards1 = patrolGuardsInArea(g.world, area.id);
    expect(guards1.length).toBe(1);
    expect(patrolMetaOf(guards1[0])?.role).toBe('Town Watch');
    expect(guards1[0]!.routine!.length).toBeGreaterThanOrEqual(4);

    setLaw(g, area, 'order', 'strict');
    ensurePatrolGuards(g);
    const guards2 = patrolGuardsInArea(g.world, area.id);
    expect(guards2.length).toBe(2);
    expect(g.rng.snapshot()).toEqual(rngBefore);
    replays(g);
  });

  it('uses warn-first curfew enforcement with friendly pass and escalation after grace period', () => {
    const g = start('city', 5);
    const area = areasOf(g).find((a) => !a.silent && a.government && a.districts?.length)!;
    const pubPlace = Object.values(g.world.places).find(
      (p) => area.districts!.includes(p.district) && p.public && !p.hidden && p.id !== g.player.homeId,
    )!;
    g.emit('move', { who: g.player.id, to: pubPlace.id });
    setLaw(g, area, 'curfew', 'night');
    ensurePatrolGuards(g);

    // Move clock to 23:30
    const curMin = minuteOfDay(g.world.time);
    const delta = (hm(23, 30) - curMin + 1440) % 1440;
    g.emit('time.advance', { to: g.world.time + delta });

    // First encounter: warning only, no fine/charge
    checkPatrolEncounter(g, g.player.id);
    expect(patrolWarningsOf(g.world)[g.player.id]?.reason).toBe('curfew');
    expect(chargeOf(g, g.player.id)).toBeNull();

    // Still lingering 30 min later: escalates to citation
    g.emit('time.advance', { to: g.world.time + 30 });
    checkPatrolEncounter(g, g.player.id);
    expect(chargeOf(g, g.player.id)?.what).toMatch(/curfew/i);

    // Befriended guard lets a player go without warning/citation
    const g2 = start('city', 5);
    const area2 = areasOf(g2).find((a) => !a.silent && a.government && a.districts?.length)!;
    const pub2 = Object.values(g2.world.places).find(
      (p) => area2.districts!.includes(p.district) && p.public && !p.hidden && p.id !== g2.player.homeId,
    )!;
    g2.emit('move', { who: g2.player.id, to: pub2.id });
    setLaw(g2, area2, 'curfew', 'night');
    ensurePatrolGuards(g2);
    const guard = patrolGuardsInArea(g2.world, area2.id)[0]!;
    g2.relate(guard.id, g2.player.id, { [AXES.familiarity]: 55, [AXES.affection]: 40 });
    const d2 = (hm(23, 30) - minuteOfDay(g2.world.time) + 1440) % 1440;
    g2.emit('time.advance', { to: g2.world.time + d2 });
    checkPatrolEncounter(g2, g2.player.id);
    expect(patrolWarningsOf(g2.world)[g2.player.id]).toBeUndefined();
    expect(chargeOf(g2, g2.player.id)).toBeNull();

    replays(g);
    replays(g2);
  });

  it('brokers trade treaties, adjusts core-life.buy prices, logs lore, syncs civicStreets, and updates governments.here panel', () => {
    const g = start('city', 13);
    g.emit('stats.set', { who: g.player.id, values: { [MONEY]: 1000 } });
    const area = areasOf(g).find((a) => !a.silent && a.government && a.districts?.length)!;
    const shop = Object.values(g.world.places).find(
      (p) => area.districts!.includes(p.district) && p.tags.some((t) => t.startsWith('shop:')) && g.isOpen(p),
    )!;
    const cat = shop.tags.find((t) => t.startsWith('shop:'))!.slice(5);
    const item = g.content.items.all().find((it) => it.price !== undefined && it.price > 0 && it.tags.includes(`sold:${cat}`))!;
    const basePrice = item.price!;
    const partner = diplomaticPartnersOf(g, area)[0]!;

    // Trade pact → 15% discount
    setTreaty(g, area, partner.id, partner.name, 'trade-pact');
    expect(marketPriceFactor(g, shop.id)).toBeCloseTo(0.85, 5);
    expect(effectiveItemPrice(g, shop.id, item)).toBeCloseTo(Math.round(basePrice * 0.85 * 100) / 100, 2);
    expect(civicStreetOf(g.world, shop.district)?.tradePacts).toBeGreaterThanOrEqual(1);

    const lore = (g.world.flags.lore as { id: string }[] | undefined) ?? [];
    expect(lore.some((l) => l.id.startsWith('treaty:'))).toBe(true);

    // Buying through core-life.buy charges the discounted price
    g.emit('move', { who: g.player.id, to: shop.id });
    const beforeBuy = g.stat(g.player.id, MONEY);
    const buyOpt = g.options(g.player.id, { action: 'core-life.buy' }).find((o) => o.key === `core-life.buy||${item.id}`);
    expect(buyOpt?.enabled).toBe(true);
    g.perform(buyOpt!.key);
    expect(g.stat(g.player.id, MONEY)).toBeCloseTo(beforeBuy - effectiveItemPrice(g, shop.id, item), 2);

    // Embargo → +35% surcharge
    setTreaty(g, area, partner.id, partner.name, 'embargo');
    expect(marketPriceFactor(g, shop.id)).toBeCloseTo(1.35, 5);
    expect(effectiveItemPrice(g, shop.id, item)).toBeCloseTo(Math.round(basePrice * 1.35 * 100) / 100, 2);

    // Ensure governments.here panel includes Patrols, Market, and Treaties rows (without changing panel ID)
    ensurePatrolGuards(g);
    syncCivicStreets(g);
    const homeArea = areasAt(g, g.player.homeId ?? shop.id)[0];
    expect(homeArea).toBeTruthy();
    const panel = g.content.panels.get('governments.here')!;
    const view = panel.render(g, { viewer: g.player.id });
    expect(view).not.toBeNull();
    const rowLabels = view!.blocks.flatMap((b) => (b.type === 'rows' ? b.rows.map((r) => r.label) : []));
    expect(rowLabels).toContain('Patrols');
    expect(rowLabels).toContain('Market');
    expect(rowLabels).toContain('Treaties');

    replays(g);
  });
});

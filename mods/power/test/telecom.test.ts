import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { cableCutAt, cableCutIn, hasCable, hasPower, hasTelegraph, telegraphCutIn } from '@lifesim/mod-core-life';
import { breakCableLine, breakLine, breakTelegraphLine, mendLines, poleHazard, telecomEraOf, telegramsOf } from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never' };
const start = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 7, player, options: { ...OPTIONS, ...options } });
const home = (g: Game) => g.world.places[g.player.homeId!]!;

describe('telecom eras, cable/internet, telegraph & pole hazards', () => {
  it('classifies telecomEraOf across primitive/medieval, industrial, and modern tech ages', () => {
    const g = start();
    expect(telecomEraOf(g.world)).toBe('cable');
    g.world.flags.techAge = 'steam' as never;
    expect(telecomEraOf(g.world)).toBe('telegraph');
    g.world.flags.techAge = 'electric' as never;
    expect(telecomEraOf(g.world)).toBe('telegraph');
    g.world.flags.techAge = 'medieval' as never;
    expect(telecomEraOf(g.world)).toBe('none');
    g.world.flags.techAge = 'digital' as never;
    expect(telecomEraOf(g.world)).toBe('cable');
  });

  it('cable outage blocks TV and Online actions while power stays on, and clears when mended', () => {
    const g = start();
    const d = home(g).district;
    expect(hasPower(g.world, home(g).id)).toBe(true);
    expect(hasCable(g.world, home(g).id)).toBe(true);

    breakCableLine(g, d, 'storm', { hours: 5 });
    expect(hasPower(g.world, home(g).id)).toBe(true);
    expect(cableCutIn(g.world, d)).not.toBeNull();
    expect(cableCutAt(g.world, home(g).id)).not.toBeNull();
    expect(hasCable(g.world, home(g).id)).toBe(false);

    const tvOpt = g.options(g.player.id).find((o) => o.actionId === 'core-life.tv');
    if (tvOpt) {
      expect(tvOpt.enabled).toBe(false);
      expect(tvOpt.reason).toMatch(/cable/i);
    }
    const onlineOpt = g.options(g.player.id).find((o) => o.category === 'Online');
    if (onlineOpt) {
      expect(onlineOpt.enabled).toBe(false);
      expect(onlineOpt.reason).toMatch(/cable|internet/i);
    }

    const report = g.options(g.player.id).find((o) => o.actionId === 'power.report-cable');
    expect(report?.enabled).toBe(true);
    if (report) g.perform(report.key);

    mendLines(g, [`cable:${d}`]);
    expect(hasCable(g.world, home(g).id)).toBe(true);
  });

  it('downing a street power mains line in a storm also knocks out lower-rack cable in cable era', () => {
    const g = start();
    const d = home(g).district;
    breakLine(g, `mains:${d}`, 'storm', { hours: 4 });
    expect(hasPower(g.world, home(g).id)).toBe(false);
    expect(hasCable(g.world, home(g).id)).toBe(false);
  });

  it('industrial telegraph sends telegrams & reads bulletins, and disables when wire is down', () => {
    const g = start();
    g.world.flags.techAge = 'steam' as never;
    g.setStats(g.player.id, { money: 20 });
    const d = home(g).district;
    expect(telecomEraOf(g.world)).toBe('telegraph');
    expect(hasTelegraph(g.world, d)).toBe(true);

    const opts = g.options(g.player.id).filter((o) => o.actionId === 'power.telegraph');
    expect(opts.length).toBeGreaterThanOrEqual(1);
    const bulletin = opts.find((o) => o.variant === 'bulletin');
    expect(bulletin?.enabled).toBe(true);
    if (bulletin) g.perform(bulletin.key);
    expect(telegramsOf(g.world).length).toBe(1);

    breakTelegraphLine(g, d, 'storm', { hours: 3 });
    expect(hasTelegraph(g.world, d)).toBe(false);
    expect(telegraphCutIn(g.world, d)).not.toBeNull();
    const blocked = g.options(g.player.id).find((o) => o.actionId === 'power.telegraph' && o.variant === 'bulletin');
    expect(blocked?.enabled).toBe(false);
    expect(blocked?.reason).toMatch(/telegraph wire is down/i);
  });

  it('poleHazard applies deterministic injuries and replays cleanly via Game.replay', () => {
    const g = start();
    const beforeEnergy = g.stat(g.player.id, 'need.energy');
    const shock = poleHazard(g, g.player.id, 'shock', 6.5);
    expect(shock).toBe('shocked');
    expect(g.stat(g.player.id, 'need.energy')).toBeLessThan(beforeEnergy);

    const fall = poleHazard(g, g.player.id, 'fall', 6.0);
    expect(['hurt', 'landed']).toContain(fall);

    const replayed = Game.replay(content, g.log);
    expect(replayed.unknown).toEqual([]);
    expect(replayed.world.characters[g.player.id]!.stats['need.energy']).toBe(g.stat(g.player.id, 'need.energy'));
    expect(replayed.world.flags.mains).toEqual(g.world.flags.mains);
  });
});

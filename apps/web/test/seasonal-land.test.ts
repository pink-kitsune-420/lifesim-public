import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { WorldController } from '../src/lib/world/world-controller';
import { snowAround } from '../src/lib/world/rain';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const street = (season: string, snow = false) => {
  const g = Game.create(content, 'city.new-in-town', {
    seed: 11,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
    options: { 'world.season-days': '0', 'world.first-season': season },
  });
  g.setFlag(undefined, 'weather', { id: snow ? 'snow' : 'cloudy', label: '', line: '', ...(snow ? { lying: true } : {}) });
  const c = new WorldController(g);
  c.stepOutside();
  return { g, c, open: c.getOpenWorld() };
};
const brightness = (c: string) => [1, 3, 5].reduce((n, i) => n + parseInt(c.slice(i, i + 2), 16), 0) / 765;

describe('the land through the year', () => {
  it('changes colour and nothing else', () => {
    const [spring, autumn, winter] = [street('spring'), street('autumn'), street('winter', true)].map(({ open, c }) =>
      open.chunkAt(c.getPlayer().x, c.getPlayer().z),
    );
    const shape = (o: typeof spring) => o!.objects.map((x) => [x.id, x.kind, x.x, x.z, x.solid]);
    expect(shape(autumn)).toEqual(shape(spring));
    expect(shape(winter)).toEqual(shape(spring));
    expect(winter!.solids).toEqual(spring!.solids);
    expect(autumn!.ground.map((p) => p.c)).not.toEqual(spring!.ground.map((p) => p.c));
    const mean = (o: typeof spring) => o!.ground.reduce((n, p) => n + brightness(p.c), 0) / o!.ground.length;
    expect(mean(winter)).toBeGreaterThan(mean(spring));
  });

  it('is repainted when snow falls, without moving anybody', () => {
    const { g, c, open } = street('winter');
    const { x, z } = c.getPlayer();
    const [was, version] = [open.chunkAt(x, z), open.version];
    g.setFlag(undefined, 'weather', { id: 'snow', label: 'Snow', line: '', lying: true });
    expect(open.refresh()).toBe(false);
    expect(open.version).toBe(version + 1);
    expect(open.chunkAt(x, z)).not.toBe(was);
    expect(c.getPlayer()).toMatchObject({ x, z });
  });

  it('has snow that comes down slowly round whoever is watching', () => {
    const patch = { wide: 10, deep: 8, high: 5 };
    const at = { x: 400, z: -90 };
    const [a, b] = [snowAround(at, 10, patch, 60), snowAround(at, 10.1, patch, 60)];
    for (const f of a) {
      expect(Math.abs(f.x - at.x)).toBeLessThanOrEqual(5);
      expect(f.y).toBeGreaterThanOrEqual(0);
    }
    const fell = a.map((f, i) => f.y - b[i]!.y).filter((d) => d > 0);
    expect(fell.length).toBeGreaterThan(50);
    expect(Math.max(...fell)).toBeLessThan(0.3);
  });
});

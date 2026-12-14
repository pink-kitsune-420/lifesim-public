import { beforeEach, describe, expect, it } from 'vitest';
import { Game, loadMods, MINUTES_PER_DAY, hm, SLOTS } from '@lifesim/engine';
import { portraitRequest, portraitStore } from '@lifesim/mod-portraits';
import { BUNDLED_MODS, DEFAULT_MODS } from '../src';

// T-703: portraits are an optional mod. Off, everyone keeps their initials; on, pictures arrive and follow looks.
const player = { name: 'Alex', pronouns: 'they' as const, age: 24, appearance: { hair: 'short-dark', look: 'denim' } };
const withPortraits = (source = 'placeholder') =>
  loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'portraits'], { settings: { portraits: { source } } }).content;
const day = (n: number, h: number) => n * MINUTES_PER_DAY + hm(h);

beforeEach(() => portraitStore.reset());

describe('portraits', () => {
  it('off by default: no picture source, initials everywhere', () => {
    const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
    expect(content.mods.some((m) => m.id === 'portraits')).toBe(false);
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player });
    expect(g.avatarOf('mara')).toBeUndefined();
    expect(g.content.avatars.all()).toEqual([]);
  });

  it('on (placeholders): a picture arrives for each person asked about, and the UI is told', async () => {
    const g = Game.create(withPortraits(), 'city.new-in-town', { seed: 1, player });
    let told = 0;
    const off = g.content.avatars.all()[0]!.onChange!(() => told++);
    expect(g.avatarOf('mara')).toBeUndefined();
    await portraitStore.idle();
    expect(g.avatarOf('mara')).toMatch(/^data:image\/svg\+xml,/);
    expect(told).toBe(1);
    expect(g.avatarOf('player')).toBeUndefined();
    await portraitStore.idle();
    expect(g.avatarOf('player')).not.toBe(g.avatarOf('mara'));
    off();
    // Pictures never enter the world or the save.
    expect(JSON.stringify(g.save())).not.toContain('data:image');
  });

  it('a new look draws a new picture with the same seed; the old look is not drawn again', async () => {
    const g = Game.create(withPortraits(), 'city.new-in-town', { seed: 1, player });
    g.avatarOf('player');
    await portraitStore.idle();
    const before = portraitRequest(g, 'player', 'placeholder')!;
    const firstPic = g.avatarOf('player');
    g.advance(day(0, 10) - g.world.time);
    g.emit('stats.set', { who: 'player', values: { money: 100 } });
    const dye = g.options().find((o) => o.actionId === 'style.hair' && o.variant === 'long-red');
    expect(dye?.enabled, dye?.reason).toBe(true);
    g.perform(dye!.key);
    expect(g.char('player').descriptor).toBe('someone with long red hair and a denim jacket');
    expect(g.stat('player', 'money')).toBe(85);
    const after = portraitRequest(g, 'player', 'placeholder')!;
    expect(after.key).not.toBe(before.key);
    expect(after.seed).toBe(before.seed);
    expect(after.prompt).toContain('long red hair');
    expect(g.avatarOf('player')).toBeUndefined();
    await portraitStore.idle();
    expect(g.avatarOf('player')).not.toBe(firstPic);
    expect(portraitStore.drawn).toBe(2);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('nobody under 18 gets a picture', async () => {
    const g = Game.create(withPortraits(), 'city.new-in-town', { seed: 1, player });
    const teen = Object.values(g.world.characters).find((c) => c.age < 18);
    if (teen) {
      expect(portraitRequest(g, teen.id, 'placeholder')).toBeUndefined();
      expect(g.avatarOf(teen.id)).toBeUndefined();
    }
    // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
    g.world.characters.kid = { ...structuredClone(g.char('mara')), id: 'kid', name: 'Kid', age: 15 };
    expect(g.avatarOf('kid')).toBeUndefined();
    await portraitStore.idle();
    expect(portraitStore.status().ready).toBe(0);
  });

  it('ComfyUI without a checkpoint: initials, and the Game tab says why', () => {
    const g = Game.create(withPortraits('comfyui'), 'city.new-in-town', { seed: 1, player });
    expect(g.avatarOf('mara')).toBeUndefined();
    expect(portraitStore.status().waiting).toBe(0);
    const panel = JSON.stringify(g.panels(SLOTS.game, { viewer: 'player' }).find((p) => p.id === 'portraits.status'));
    expect(panel).toContain('No checkpoint set yet');
    expect(panel).toContain('Nobody under 18');
  });
});

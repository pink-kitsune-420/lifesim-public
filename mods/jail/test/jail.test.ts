import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Content, type Json } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, draftWorldPackOffline, modsForSetting, packToMod } from '@lifesim/bundled';
import { animalsOf, needsOf } from '@lifesim/mod-animals';
import { chargeOf, keeperOf, layCharge } from '@lifesim/mod-combat';
import { whyNoWayOut } from '@lifesim/mod-core-life';
import { heldOf, jailer, jailOf, jailPlace, owedOf, staysOf } from '../src';

const SETTINGS = BUNDLED_MODS.filter((m) => m.tags?.includes('setting')).map((m) => m.id);
const contents = new Map<string, Content>();
const contentOf = (setting: string): Content => {
  if (!contents.has(setting))
    contents.set(setting, loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content);
  return contents.get(setting)!;
};
const start = (setting: string, more: { options?: Record<string, string | boolean> } = {}) => {
  const content = contentOf(setting);
  const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === setting)!;
  return Game.create(content, sc.id, { seed: 5, player: { name: 'Robin', pronouns: 'they', age: 30 }, options: more.options ?? {} });
};
const go = (g: Game, hours: number) => {
  layCharge(g, g.player.id, { what: 'a beating', fine: 40, hours }, 'Somebody has shouted.');
  const o = g.options(g.player.id, { action: 'combat.cell' })[0]!;
  return { label: o.label, done: g.perform(o.key) };
};
const act = (g: Game, id: string, variant = '') => g.perform(`${id}||${variant}`);

describe('jails', () => {
  it('stand in every world, on the map, with somebody to keep them', () => {
    for (const s of SETTINGS) {
      const g = start(s);
      const j = jailOf(g);
      expect(jailPlace(g), s).toBeTruthy();
      if (j.long.as === 'cell') {
        expect(
          jailPlace(g)!.rooms!.map((r) => r.id),
          s,
        ).toContain(j.long.room);
        // Nobody of the town until you come there.
        expect(jailer(g), s).toBeUndefined();
        g.emit('move', { who: g.player.id, to: jailPlace(g)!.id });
        expect(!!jailer(g), s).toBe(!!j.keeper);
        if (j.keeper) expect(jailer(g)!.age).toBeGreaterThanOrEqual(18);
      }
    }
  });

  it('take you there, keep your things, feed you, let you go and give it all back', () => {
    for (const s of SETTINGS) {
      const g = start(s);
      const me = g.player.id;
      g.give(me, 'chalk', 2);
      const { done } = go(g, 72);
      expect(done.ok, s).toBe(true);
      const h = heldOf(g.world, me)!;
      expect(h, s).toBeTruthy();
      expect(g.player.location).toBe(h.place);
      expect(whyNoWayOut(g, me), s).toContain('to go');
      expect(g.options(me, { action: 'core-life.travel' }), s).toHaveLength(0);
      if (h.as === 'cell') expect(g.has(me, 'chalk')).toBe(0);
      const before = g.world.time;
      expect(act(g, 'jail.wait', 'out').ok, s).toBe(true);
      expect(heldOf(g.world, me), s).toBeNull();
      expect(g.world.time - before).toBeLessThanOrEqual(72 * 60);
      expect(g.has(me, 'chalk')).toBe(2);
      expect(whyNoWayOut(g, me), s).toBeNull();
      expect(staysOf(g.world, me)).toMatchObject([{ what: 'a beating', hours: 72 }]);
      expect(g.stat(me, 'need.food')).toBeGreaterThan(20);
    }
  });

  it('leave only what there is in there to do, and people to talk to', () => {
    const g = start('city');
    go(g, 24);
    const offered = new Set(g.options().map((o) => o.category));
    for (const no of ['Travel', 'Phone', 'Work', 'Shop', 'Arms', 'Needs', 'Building', 'Crafting']) expect([...offered]).not.toContain(no);
    expect(offered.has('Jail')).toBe(true);
    expect(g.perform(`core-life.travel||walk:${g.player.homeId}`).ok).toBe(false);
  });

  it('are never for anybody under 18', () => {
    const g = start('city');
    // The engine lets nobody that young into a life; this holds even if something else did.
    g.player.age = 17;
    layCharge(g, g.player.id, { what: 'chalk', fine: 5, hours: 3 }, 'Seen.');
    expect(g.options(g.player.id, { action: 'combat.cell' })).toHaveLength(0);
    expect(heldOf(g.world, g.player.id)).toBeNull();
  });

  it('can be switched off: then they take what money there is, and that is all', () => {
    const g = start('city', { options: { 'jail.on': false } });
    layCharge(g, g.player.id, { what: 'a beating', fine: 1e6, hours: 24 }, 'Seen.');
    expect(g.options(g.player.id, { action: 'combat.cell' })).toHaveLength(0);
    expect(act(g, 'combat.fine').ok).toBe(true);
    expect(g.stat(g.player.id, 'money')).toBe(0);
    expect(chargeOf(g, g.player.id)).toBeNull();
  });

  it('last as long as the world says', () => {
    const label = (length: string) => go(start('city', { options: { 'jail.length': length } }), 24).label;
    expect(label('short')).toContain('12 hours');
    expect(label('usual')).toContain('24 hours');
    expect(label('severe')).toContain('4 days');
  });

  it('open for somebody who is carried out of there', () => {
    const g = start('city');
    g.give(g.player.id, 'chalk', 1);
    go(g, 48);
    g.emit('move', { who: g.player.id, to: g.player.homeId! });
    g.advance(20);
    expect(heldOf(g.world, g.player.id)).toBeNull();
    expect(g.has(g.player.id, 'chalk')).toBe(1);
  });

  it('come to worlds from before there were any, and a stay goes through a save', () => {
    const g = start('city');
    const id = jailPlace(g)!.id;
    delete g.world.places[id];
    delete g.world.characters[jailer(g)?.id ?? `keeper.${jailOf(g).id}`];
    g.advance(60);
    expect(jailPlace(g)).toBeTruthy();
    go(g, 24);
    expect(jailer(g)).toBeTruthy();
    const { game } = Game.load(contentOf('city'), JSON.parse(JSON.stringify(g.save())) as never);
    expect(heldOf(game.world, game.player.id)).toEqual(heldOf(g.world, g.player.id) as unknown as Json);
  });
});

describe('small things', () => {
  it('are answered for as is usual there', () => {
    const seen = Object.fromEntries(
      SETTINGS.map((s) => {
        const g = start(s);
        const { label } = go(g, 3);
        return [s, { label, as: heldOf(g.world, g.player.id)?.as ?? (owedOf(g.world, g.player.id) ? 'work' : 'none') }];
      }),
    );
    if (process.env.SHOW)
      console.log(
        Object.entries(seen)
          .map(([s, x]) => `${s}: ${x.as} — ${x.label}`)
          .join('\n'),
      );
    for (const [s, x] of Object.entries(seen)) expect(x.as, s).not.toBe('none');
  });

  it('can be work, which is done and forgotten, or not done and remembered', () => {
    const g = start('sunreach');
    const me = g.player.id;
    go(g, 5);
    expect(heldOf(g.world, me)).toBeNull();
    expect(owedOf(g.world, me)).toMatchObject({ hours: 3 });
    g.emit('move', { who: me, to: 'greenbelt.market' });
    for (let i = 0; i < 3; i++) expect(act(g, 'jail.work').ok).toBe(true);
    expect(owedOf(g.world, me)).toBeNull();
    expect(act(g, 'jail.work').ok).toBe(false);
    go(g, 5);
    g.advance(3 * 1440 + 30);
    expect(owedOf(g.world, me)).toBeNull();
    expect(chargeOf(g, me)?.what).toContain('not putting it right');
  });

  it('sends your animals home and has them fed while you are in there', () => {
    const g = start('aldermere');
    const me = g.player.id;
    const dog = Object.values(animalsOf(g.world)).find((a) => a.kind === 'dog')!;
    g.emit('animals.set', { animal: { ...dog, owner: me, follows: me } });
    go(g, 72);
    g.advance(15);
    const now = () => animalsOf(g.world)[dog.id]!;
    expect(now().follows).toBeUndefined();
    expect(now().at).toBe(dog.home);
    let least = 100;
    for (let i = 0; i < 60 && heldOf(g.world, me); i++) {
      g.advance(60);
      least = Math.min(least, needsOf(g, now()).food);
    }
    expect(least).toBeGreaterThan(5);
    expect(g.world.time).toBeGreaterThan(1440 * 2);
  });

  it('stay out of a world somebody made until they are needed there', () => {
    const built = packToMod(draftWorldPackOffline('Rainy cyberpunk port with credits').pack);
    if (!built.ok) throw new Error('no pack');
    const { mod } = built;
    const all = [...BUNDLED_MODS, mod];
    const { content } = loadMods(all, [...modsForSetting(all, mod.id, DEFAULT_MODS, DEFAULT_MODS), mod.id]);
    const sc = content.scenarios.all().find((x) => content.scenarios.ownerOf(x.id) === mod.id)!;
    const g = Game.create(content, sc.id, { seed: 5, player: { name: 'Robin', pronouns: 'they', age: 30 } });
    g.advance(120);
    expect(jailPlace(g)).toBeUndefined();
    expect(go(g, 72).done.ok).toBe(true);
    expect(heldOf(g.world, g.player.id)?.as).toBe('cell');
    expect(g.player.location).toBe(jailPlace(g)!.id);
    expect(jailer(g)).toBeTruthy();
  });

  it('send somebody for you who belongs in that world', () => {
    const who = Object.fromEntries(SETTINGS.map((s) => [s, keeperOf(start(s)).called]));
    expect(who['stone-hearth']).toBe('two of the elders');
    expect(who['ironbridge']).toBe('two constables');
    expect(who['city']).toBe('two officers');
    expect(who['aldermere']).toMatch(/guard/);
  });
});

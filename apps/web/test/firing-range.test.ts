import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, startBout, STRAW } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { Duel } from '../src/lib/world/duel';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { SwordPlay } from '../src/lib/world/sword-play';
import { WorldController } from '../src/lib/world/world-controller';
import { Wildlife } from '../src/lib/world/wildlife';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const RANGE = 'eastfield.range';
function atRange() {
  const game = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  while (game.world.time % 1440 < 660) game.advance(15);
  game.emit('move', { who: game.player.id, to: RANGE });
  const ctrl = new WorldController(game);
  ctrl.syncFromGame(true);
  ctrl.stepOutside();
  const go = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 30) ctrl.step(1 / 30, {});
  };
  return { game, ctrl, go };
}
const pistol = { harm: { cut: 0, pierce: 48, blunt: 6 }, ammo: 'pistol-round', size: 0.2, draw: 0.35, load: 1.6, holds: 12, between: 0.4, speed: 360, good: 15, tires: 0 }; // prettier-ignore

describe('the firing range', () => {
  it('has a line to stand on, with nothing between it and the target', () => {
    const { ctrl } = atRange();
    const target = ctrl.foeSpot(null)!;
    expect(target.stand).toBeDefined();
    const far = Math.hypot(target.x - target.stand!.x, target.z - target.stand!.z);
    expect(far).toBeGreaterThan(8);
    expect(far).toBeLessThan(30);
    expect(ctrl.between(target.stand!, target)).toBe(0);
  });

  it('offers a target, not a straw man, and a gun to shoot at it with', () => {
    const { game, ctrl, go } = atRange();
    const target = ctrl.foeSpot(null)!;
    Object.assign(ctrl.getPlayer(), target.stand);
    go(0.1);
    const offer = interactablesNear(game, ctrl, true).find((i) => i.kind === 'spar' && i.target === STRAW);
    expect(offer?.label).toBe('Target');
    expect(offer?.detail).toMatch(/pistol|rifle|shotgun/i);
    expect(startBout(game, game.player.id, STRAW)).toBeTruthy();
  });

  it('is walked up to before the first shot, and the pose outlasts whatever else changes', () => {
    const { game, ctrl, go } = atRange();
    const at = ctrl.foeSpot(null)!;
    const play = new SwordPlay({
      reach: 0.45,
      skill: 50,
      straw: true,
      legs: 1,
      breath: () => ({ you: 100, them: 100 }),
      land: () => null as never,
      shooting: {
        with: { you: pistol },
        loaded: () => true,
        empty: () => false,
        full: () => true,
        loose: () => null,
        arrive: () => null as never,
        ready: () => undefined,
        sidearm: () => undefined,
        cover: () => 0,
      },
    });
    const weapon = { look: 'steel' as const, reach: 0.45, shoots: { size: 0.2 } };
    const duel = new Duel({
      foe: STRAW,
      at,
      stand: at.stand,
      straw: true,
      play,
      weapons: { you: weapon, them: weapon },
      holds: { you: 'pistol', them: 'pistol' },
    });
    ctrl.beginDuel(duel);
    go(14);
    const me = ctrl.getPlayer();
    expect(duel.on).toBe(true);
    expect(Math.hypot(me.x - at.stand!.x, me.z - at.stand!.z)).toBeLessThan(0.6);
    expect(me.stance).toBeDefined();
    ctrl.setTension(null);
    expect(me.stance).toBeDefined();
    expect(game.player.location).toBe(RANGE);
  });

  it('sends the birds up at the first shot', () => {
    const { game, ctrl } = atRange();
    const open = new OpenWorld(game.world);
    const at = { x: ctrl.getPlayer().x, z: ctrl.getPlayer().z };
    const wild = new Wildlife(() => 0.4);
    wild.step(0.1, open, { ...at, speed: 0 }, [], 12);
    const birds = () => wild.list().filter((c) => c.id.startsWith('b:'));
    expect(birds().length).toBeGreaterThan(0);
    wild.startle(at, 200);
    for (let i = 0; i < 10; i++) wild.step(0.1, open, { ...at, speed: 0 }, [], 12);
    for (const b of birds()) expect(b.up).toBeGreaterThan(0.5);
  });
});

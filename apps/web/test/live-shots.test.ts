import { AMMUNITION, LAUNCHERS, type Blow, type Shot } from '@lifesim/bundled';
import { describe, expect, it } from 'vitest';
import { Duel } from '../src/lib/world/duel';
import { fightBody, type Stance } from '../src/lib/world/fight-body';
import { FightFx } from '../src/lib/world/fight-fx';
import { launcherRods } from '../src/lib/world/fight-shoot';
import { SwordPlay, type PlaySetup, type Shooting } from '../src/lib/world/sword-play';

const shoots = (id: string) => LAUNCHERS.find((w) => w.id === id)!.shoots!;
const hit = (over: Partial<Blow> = {}): Blow =>
  ({ by: 'you', stroke: 'thrust', guard: 'none', touch: true, outcome: 'landed', zone: 'chest', through: 5, kind: 'pierce', severity: 1, shock: 3, opened: false, ...over }) as Blow; // prettier-ignore

function field(who: { you?: string; them?: string }, over: Partial<PlaySetup> = {}, arrow: Partial<Blow> = {}) {
  const log: string[] = [];
  const loaded = { you: true, them: true };
  const ammo = { you: 5, them: 5 };
  const sh: Shooting = {
    with: { you: who.you ? shoots(who.you) : undefined, them: who.them ? shoots(who.them) : undefined },
    loaded: (s) => loaded[s],
    empty: (s) => ammo[s] === 0,
    loose(by, aim) {
      log.push(`${by} looses ${aim}`);
      ammo[by]--;
      loaded[by] = !sh.with[by]!.spans;
      return { by, aim, draw: 1, ammo: 'arrow', steady: 1, weapon: 'longbow' } satisfies Shot;
    },
    arrive(shot, guard) {
      log.push(`${shot.by} hits ${guard}`);
      return hit({ by: shot.by, ...arrow });
    },
    ready: (s) => (log.push(`${s} ready`), (loaded[s] = true)),
    sidearm: () => (log.push('sidearm'), (sh.with.them = undefined)),
    cover: () => 0,
  };
  const p = new SwordPlay(
    {
      reach: 0.85,
      skill: 50,
      straw: false,
      legs: 1,
      breath: () => ({ you: 100, them: 100 }),
      land: () => hit({ touch: false }),
      shooting: sh,
      ...over,
    },
    () => 0.5,
  );
  let gap = 14;
  const run = (seconds: number, at?: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      const go = p.step(1 / 60, at ?? gap);
      gap = at ?? Math.max(0.9, gap + go.them / 60);
    }
    return gap;
  };
  return { p, log, run, sh, ammo };
}

describe('shooting live', () => {
  it('draws, holds for as long as the button is down, and gets there a moment after it is let go', () => {
    const { p, log, run } = field({ you: 'longbow' }, { straw: true });
    p.strike('thrust', true);
    run(2, 15);
    expect(p.you.phase).toBe('aim');
    expect(log).toEqual([]);
    p.release();
    run(0.05, 15);
    expect(log).toEqual(['you looses thrust']);
    run(0.4, 15);
    expect(log).toEqual(['you looses thrust', 'you hits none']);
  });

  it('looses by itself at full draw when only tapped, never before', () => {
    const { p, log, run } = field({ you: 'longbow' }, { straw: true });
    p.strike('low');
    run(0.95, 15);
    expect(log).toEqual([]);
    run(0.2, 15);
    expect(log).toEqual(['you looses low']);
  });

  it('has a crossbow made ready again while standing still, which takes its time', () => {
    const { p, log, run } = field({ you: 'crossbow' }, { straw: true });
    p.strike('thrust');
    run(1, 15);
    expect(log).toEqual(['you looses thrust', 'you hits none']);
    p.strike('thrust');
    run(2, 15);
    expect(p.you.phase).toBe('load');
    run(2.6, 15);
    expect(log.at(-1)).toBe('you ready');
  });

  it('lets you drop everything and jump aside', () => {
    const { p, log, run } = field({ you: 'longbow' }, { straw: true });
    p.strike('thrust', true);
    run(0.6, 15);
    p.hop();
    expect(p.you.phase).toBe('step');
    expect(log).toEqual([]);
  });

  it('has a swordsman run at someone who shoots, and an archer keep away', () => {
    const run = field({ you: 'longbow' });
    expect(run.run(2)).toBeLessThan(9);
    const away = field({ them: 'hunting-bow' });
    for (let i = 0; i < 60; i++) away.p.step(1 / 60, 5);
    expect(away.p.step(1 / 60, 5).them).toBeGreaterThan(0);
  });

  it('has them shoot back, and take up something else when you are on them or the quiver is empty', () => {
    const far = field({ them: 'hunting-bow' }, {}, { touch: false, outcome: 'missed' });
    far.run(9, 14);
    expect(far.log.filter((l) => l === 'them looses thrust').length).toBeGreaterThan(1);
    const near = field({ them: 'hunting-bow' });
    near.run(1, 1.8);
    expect(near.log).toEqual(['sidearm']);
    const out = field({ them: 'hunting-bow' });
    out.ammo.them = 0;
    out.run(1, 14);
    expect(out.log).toEqual(['sidearm']);
  });

  it('begins at once in earnest, and with pacing apart when it is practice', () => {
    const duel = (real: boolean) => {
      const { p } = field({ you: 'longbow' }, { real });
      const w = { look: 'wood', reach: 0.7 } as const;
      return new Duel({ foe: 'x', at: { x: 0, z: 0, yawRad: 0 }, straw: false, play: p, weapons: { you: w, them: w } });
    };
    const move = (_: unknown, to: { x: number; z: number }) => to;
    const real = duel(true);
    real.step(1 / 60, { x: 0, z: 9 }, 0, move);
    expect(real.on).toBe(true);
    const spar = duel(false);
    const me = { x: 0, z: 2 };
    for (let i = 0; i < 60 * 8 && !spar.on; i++) {
      spar.step(1 / 60, me, 0, move);
      me.z += spar.shove.z;
    }
    expect(spar.on).toBe(true);
    expect(spar.gap(me)).toBeGreaterThan(10);
  });
});

describe('what a bow looks like', () => {
  const look = AMMUNITION[0]!.look;
  const st = (hold: 'bow' | 'crossbow', phase: Stance['phase'], k: number, loaded: boolean): Stance => ({
    phase,
    k,
    stroke: 'thrust',
    guard: 'none',
    up: 0,
    stride: 0,
    pace: 0,
    weapon: { look: 'wood', reach: 0.7, shoots: { size: 1.5 }, arrow: look },
    shield: false,
    hold,
    loaded, // prettier-ignore
  });
  const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  it('has the hands far apart at full draw, the front one toward the mark, and the string in the other', () => {
    const drawn = fightBody(st('bow', 'aim', 1, true));
    expect(dist(drawn.strap, drawn.grip)).toBeGreaterThan(0.5);
    expect(drawn.strap.z).toBeGreaterThan(0.5);
    expect(Math.abs(drawn.grip.x - drawn.strap.x)).toBeLessThan(0.12);
    const rods = launcherRods({ ...drawn.shooter!, left: drawn.strap, right: drawn.grip }, st('bow', 'aim', 1, true).weapon, false);
    const string = rods.filter((r) => r.r < 0.004);
    expect(string).toHaveLength(2);
    for (const s of string) expect(dist(s.b, drawn.grip)).toBeLessThan(0.001);
  });

  it('never leaps from one moment to the next', () => {
    for (const hold of ['bow', 'crossbow'] as const) {
      const frames = (['aim', 'loose', 'load'] as const).flatMap((phase) =>
        [...Array(41).keys()].map((i) => fightBody(st(hold, phase, i / 40, phase === 'aim'))),
      );
      frames.push(fightBody(st(hold, 'ready', 0, true)));
      for (let i = 1; i < frames.length; i++) {
        expect(dist(frames[i]!.grip, frames[i - 1]!.grip), `${hold} ${i} right`).toBeLessThan(0.13);
        expect(dist(frames[i]!.strap, frames[i - 1]!.strap), `${hold} ${i} left`).toBeLessThan(0.13);
      }
    }
  });

  it('flies, and stays where it lands', () => {
    const fx = new FightFx();
    fx.shoot({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 0.02, z: 20 }, look, 0.4, { sticks: true });
    fx.step(0.2);
    const tip = Math.max(...fx.rods().map((r) => r.b.z));
    expect(tip).toBeGreaterThan(9);
    expect(tip).toBeLessThan(11);
    fx.step(0.3);
    expect(fx.busy).toBe(false);
    expect(Math.max(...fx.rods().map((r) => r.b.z))).toBeCloseTo(20, 1);
    fx.clear();
    expect(fx.rods()).toEqual([]);
  });
});

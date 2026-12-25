import { AMMUNITION, LAUNCHERS, type Blow, type Shot } from '@lifesim/bundled';
import { secondHand } from '../src/lib/world/fight-gear';
import { describe, expect, it } from 'vitest';
import { Duel } from '../src/lib/world/duel';
import { fightBody, type Stance } from '../src/lib/world/fight-body';
import { FightFx } from '../src/lib/world/fight-fx';
import { launcherRods, shooterPose } from '../src/lib/world/fight-shoot';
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
    full: () => true,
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
    const rods = launcherRods({ ...drawn.shooter!, left: drawn.strap, right: drawn.grip }, st('bow', 'aim', 1, true).weapon, 'bow');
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

describe('a gun, live', () => {
  const pistol = { harm: { cut: 0, pierce: 48, blunt: 6 }, ammo: 'pistol-round', size: 0.2, draw: 0.35, load: 1.6, holds: 3, between: 0.4, speed: 360, good: 15, tires: 0 }; // prettier-ignore
  const range = (o: { them?: boolean } = {}) => {
    const log: { what: string; at: number; still?: number }[] = [];
    const mag = { you: 3, them: 3 };
    let now = 0;
    const p = new SwordPlay(
      {
        reach: 0.45,
        skill: 50,
        straw: !o.them,
        legs: 1,
        real: true,
        breath: () => ({ you: 100, them: 100 }),
        land: () => hit({ touch: false }),
        shooting: {
          with: o.them ? { them: pistol } : { you: pistol },
          loaded: (s) => mag[s] > 0,
          empty: () => false,
          full: (s) => mag[s] === 3,
          loose(by, aim, _rested, still) {
            mag[by]--;
            log.push({ what: 'shot', at: now, still });
            return { by, aim, draw: 1, ammo: 'pistol-round', steady: 1, weapon: 'pistol' };
          },
          arrive: (shot) => hit({ by: shot.by, outcome: 'missed', touch: false }),
          ready: (s) => (log.push({ what: 'loaded', at: now }), (mag[s] = 3)),
          sidearm: () => undefined,
          cover: () => 0,
        },
      },
      () => 0.5,
    );
    const run = (seconds: number, each?: () => void) => {
      for (let t = 0; t < seconds; t += 0.02) (each?.(), p.step(0.02, 12), (now += 0.02));
    };
    return { p, log, mag, run };
  };

  it('stays up for the next shot, which comes quicker and less steady', () => {
    const { p, log, run } = range();
    p.strike('thrust');
    run(0.8);
    expect(log).toHaveLength(1);
    expect(p.stance('you', { look: 'steel', reach: 0.45 }, 'pistol', false).raised).toBe(1);
    p.strike('thrust');
    run(0.3);
    expect(log).toHaveLength(2);
    expect(log[1]!.still).toBeLessThan(1);
    // Down again once nothing more is asked of it.
    run(1.35);
    expect(p.you.raised).toBeLessThan(1);
  });

  it('is loaded again by itself when it is empty, and by hand before that', () => {
    const { p, log, mag, run } = range();
    p.strike('thrust');
    run(1);
    expect(mag.you).toBe(2);
    p.reload();
    run(1.8);
    expect(mag.you).toBe(3);
    p.reload();
    expect(p.you.phase).toBe('ready');
    for (let i = 0; i < 3; i++) (p.strike('thrust'), run(0.9));
    run(2);
    expect(log.filter((l) => l.what === 'shot')).toHaveLength(4);
    expect(mag.you).toBe(3);
  });

  it('is shot by someone else a few at a time, with a pause to load', () => {
    const { log, run } = range({ them: true });
    run(12);
    const what = log.map((l) => l.what).join(' ');
    expect(what).toMatch(/shot shot shot loaded shot/);
    const shots = log.filter((l) => l.what === 'shot');
    expect(shots[1]!.at - shots[0]!.at).toBeGreaterThanOrEqual(0.4);
  });

  it('is held out in front with both hands, or into the shoulder with one under the barrel', () => {
    const st = (hold: 'pistol' | 'rifle', phase: Stance['phase'], k: number, raised = 0): Stance => ({ phase, k, stroke: 'thrust', guard: 'none', up: 0, stride: 0, pace: 0, weapon: { look: 'steel', reach: 0.5, shoots: { size: hold === 'rifle' ? 1.1 : 0.2 } }, shield: false, hold, loaded: true, raised }); // prettier-ignore
    const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const aimed = fightBody(st('pistol', 'aim', 1));
    expect(dist(aimed.grip, aimed.strap)).toBeLessThan(0.12);
    expect(aimed.grip.z).toBeGreaterThan(0.4);
    const shouldered = fightBody(st('rifle', 'aim', 1));
    expect(dist(shouldered.grip, shouldered.strap)).toBeGreaterThan(0.22);
    for (const hold of ['pistol', 'rifle'] as const) {
      const frames = [
        ...[...Array(41).keys()].map((i) => st(hold, 'aim', i / 40)),
        ...[...Array(41).keys()].map((i) => st(hold, 'loose', i / 40, 1)),
        ...[...Array(41).keys()].map((i) => st(hold, 'ready', 0, 1 - i / 40)),
        ...[...Array(41).keys()].map((i) => st(hold, 'load', i / 40)),
        st(hold, 'ready', 0),
      ].map(fightBody);
      for (let i = 1; i < frames.length; i++)
        for (const hand of ['grip', 'strap'] as const)
          expect(dist(frames[i]![hand], frames[i - 1]![hand]), `${hold} ${i} ${hand}`).toBeLessThan(0.14);
    }
  });
});

describe('a blaster, live', () => {
  const blaster = { harm: { cut: 0, pierce: 0, blunt: 4, burn: 48 }, ammo: 'cell-charge', size: 0.24, draw: 0.35, load: 2.2, between: 0.3, heats: 0.4, cools: 0.1, speed: 85, good: 17, tires: 0 }; // prettier-ignore
  const st = (hold: 'pistol' | 'rifle', over: Partial<Stance> = {}): Stance => ({ phase: 'aim', k: 1, stroke: 'thrust', guard: 'none', up: 0, stride: 0, pace: 0, weapon: { look: 'steel', reach: 0.5, shoots: { size: 0.5, heats: 0.2 }, arrow: { length: 0.9, shaft: '#eafcff', feathers: '#46d3ff', glow: '#46d3ff' } }, shield: false, hold, loaded: true, ...over }); // prettier-ignore

  it('shoots until it is too hot, and vents by itself before the next', () => {
    const log: string[] = [];
    let heat = 0;
    const p = new SwordPlay(
      {
        reach: 0.45,
        skill: 50,
        straw: true,
        legs: 1,
        breath: () => ({ you: 100, them: 100 }),
        land: () => hit({ touch: false }),
        shooting: {
          with: { you: blaster },
          loaded: () => heat < 1,
          empty: () => false,
          full: () => heat === 0,
          heat: () => heat,
          loose(by, aim) {
            heat = Math.min(1, heat + 0.4);
            log.push('shot');
            return { by, aim, draw: 1, ammo: 'cell-charge', steady: 1, weapon: 'blaster' };
          },
          arrive: (shot) => hit({ by: shot.by, outcome: 'missed', touch: false }),
          ready: () => (log.push('vented'), (heat = 0)),
          sidearm: () => undefined,
          cover: () => 0,
        },
      },
      () => 0.5,
    );
    for (let i = 0; i < 4; i++) {
      p.strike('thrust');
      for (let t = 0; t < 0.8; t += 0.02) p.step(0.02, 12);
    }
    for (let t = 0; t < 3; t += 0.02) p.step(0.02, 12);
    expect(log.slice(0, 4)).toEqual(['shot', 'shot', 'shot', 'vented']);
    expect(p.stance('you', st('pistol').weapon, 'pistol', false).heat).toBe(heat);
  });

  it('glows its own colour cool and orange hot, and opens up to vent', () => {
    const rods = (heat: number, cocked = true) => {
      const s = st('pistol');
      const body = fightBody(s);
      return launcherRods({ ...body.shooter!, cocked, left: body.strap, right: body.grip }, s.weapon, 'pistol', heat);
    };
    const light = (list: ReturnType<typeof rods>) => list.find((r) => r.glow)!.c;
    expect(light(rods(0))).toBe('#46d3ff');
    expect(light(rods(1))).toBe('#ff5a2a');
    expect(rods(1, false).map((r) => r.a.y)).not.toEqual(rods(1).map((r) => r.a.y));
  });

  it('sends a streak of light, not an arrow, and leaves nothing standing in the target', () => {
    const fx = new FightFx();
    fx.shoot({ x: 0, y: 1.4, z: 0 }, { x: 0, y: 1.2, z: 12 }, st('pistol').weapon.arrow!, 0.14, { sticks: true });
    fx.step(0.07);
    const [rod, ...more] = fx.rods();
    expect(more).toEqual([]);
    expect(rod).toMatchObject({ glow: true });
    expect(Math.hypot(rod!.a.z - rod!.b.z, rod!.a.y - rod!.b.y)).toBeCloseTo(0.9, 1);
    expect(fx.blobs().every((b) => b.glow)).toBe(true);
    expect(fx.blobs().length).toBeGreaterThan(3);
    fx.step(0.2);
    expect(fx.rods()).toEqual([]);
    expect(fx.busy).toBe(false);
  });
});

describe('the second hand on something long', () => {
  it('is put where the barrel is, whatever the arms came to, and lets go to reload', () => {
    const s = (over: Partial<Stance>): Stance => ({ phase: 'aim', k: 1, stroke: 'thrust', guard: 'none', up: 0, stride: 0, pace: 0, weapon: { look: 'steel', reach: 0.7, shoots: { size: 1.1 } }, shield: false, hold: 'rifle', loaded: true, ...over }); // prettier-ignore
    const joints = { rWrist: { x: -0.1, y: 1.3, z: 0.2 }, lWrist: { x: 0, y: 1.1, z: 0.4 } } as never;
    const at = { x: 0, y: 0, z: 0, yawRad: 0 };
    const hand = (stance: Stance) => secondHand({ stance, body: fightBody(stance), joints, at });
    // Aimed at the body, the barrel is level.
    expect(Math.abs(hand(s({}))!.y - 1.3)).toBeLessThan(0.02);
    expect(hand(s({ phase: 'load', k: 0.5 }))).toBeNull();
    expect(hand(s({ hold: 'pistol' }))).toBeNull();
    expect(hand(s({ phase: 'fall' }))).toBeNull();
  });
});

describe('a long gun going off', () => {
  it('kicks against the shoulder, not out through the back', () => {
    for (const shoots of [{ size: 1.1 }, { size: 0.96, heats: 0.3 }])
      for (let k = 0; k <= 1; k += 0.05) {
        const s: Stance = { phase: 'loose', k, stroke: 'high', guard: 'none', up: 0, stride: 0, pace: 0, weapon: { look: 'steel', reach: 0.7, shoots }, shield: false, hold: 'rifle', loaded: true }; // prettier-ignore
        const gun = shooterPose(s)!;
        const rods = launcherRods({ ...gun, left: gun.left, right: gun.right }, s.weapon, 'rifle');
        // Measured from the base of the neck; a back is about this deep.
        expect(Math.min(...rods.flatMap((r) => [r.a.z, r.b.z]))).toBeGreaterThan(-0.11);
      }
  });
});

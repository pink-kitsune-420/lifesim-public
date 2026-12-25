import { describe, expect, it } from 'vitest';
import {
  boutOf,
  BREATH_A_SECOND,
  BUNDLED_MODS,
  DEFAULT_MODS,
  modsForSetting,
  partnerOf,
  startBout,
  strike,
  swordSkillOf,
  type Blow,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { Duel } from '../src/lib/world/duel';
import { fallenJoints } from '../src/lib/world/fallen-pose';
import { adriftBody, fightBody, outOf, type FightPhase, type Stance } from '../src/lib/world/fight-body';
import { interactablesNear } from '../src/lib/world/interactables';
import { WorldController } from '../src/lib/world/world-controller';
import { guardTiming, SwordPlay, type PlaySetup } from '../src/lib/world/sword-play';

const touch = (over: Partial<Blow> = {}): Blow =>
  ({ by: 'you', stroke: 'side', guard: 'none', touch: true, outcome: 'landed', zone: 'chest', through: 5, kind: 'blunt', severity: 0, shock: 3, opened: false, ...over }) as Blow; // prettier-ignore
type Landed = Parameters<PlaySetup['land']>;
function play(over: Partial<PlaySetup> = {}, roll = () => 0.5) {
  const landed: Landed[] = [];
  const p = new SwordPlay(
    {
      reach: 0.85,
      skill: 50,
      straw: false,
      legs: 1,
      breath: () => ({ you: 100, them: 100 }),
      land: (...a) => (landed.push(a), touch({ by: a[0], touch: false, outcome: 'blocked' })),
      ...over,
    },
    roll,
  );
  const run = (seconds: number, gap = 1.3, each?: () => void) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      p.step(1 / 60, gap);
      each?.();
    }
  };
  return { p, landed, run };
}
const stance = (over: Partial<Stance> = {}): Stance => ({
  phase: 'ready',
  k: 0,
  stroke: 'side',
  guard: 'none',
  up: 0,
  stride: 0,
  pace: 0,
  weapon: { look: 'wood', reach: 0.85 },
  shield: true,
  ...over,
});

describe('a live stroke', () => {
  it('takes a moment to get there, and only gets there within reach', () => {
    const near = play({ straw: true });
    near.p.strike('high');
    near.run(0.2);
    expect(near.landed).toHaveLength(0);
    near.run(0.4);
    expect(near.landed.map((l) => l.slice(0, 2))).toEqual([['you', 'high']]);
    const far = play({ straw: true });
    far.p.strike('high');
    far.run(1, 2.4);
    expect(far.landed).toHaveLength(0);
  });

  it('comes from them too, slower and easier to read from a beginner', () => {
    const windup = (skill: number) => {
      const { p, run } = play({ skill });
      let seen = 0;
      run(6, 1.3, () => (seen = p.them.phase === 'windup' ? Math.max(seen, p.them.t) : seen));
      return seen;
    };
    expect(windup(10)).toBeGreaterThan(windup(90) + 0.2);
    const straw = play({ straw: true });
    straw.run(6);
    expect(straw.landed).toHaveLength(0);
  });

  it('never comes when they are hit first', () => {
    const landed: Landed[] = [];
    const { p, run } = play({ land: (...a) => (landed.push(a), touch({ by: a[0] })) });
    let struck = false;
    let after = '';
    run(3.4, 1.3, () => {
      if (!struck && p.them.phase === 'windup' && p.them.t < 0.1) {
        struck = true;
        p.strike('thrust');
      }
      if (landed.length === 1 && !after) after = p.them.phase;
    });
    expect(struck).toBe(true);
    expect(after).toBe('reel');
    expect(landed[0]!.slice(0, 3)).toEqual(['you', 'thrust', 'none']);
  });
});

describe('being pulled apart', () => {
  it('stops both, with nobody going down', () => {
    let blows = 0;
    const { p, run } = play({ real: true, land: () => (blows++, touch({ ending: 'parted' })) });
    p.strike('side');
    run(0.6);
    expect(p.done).toBe(true);
    run(6, 1.3, () => p.strike('high'));
    expect(blows).toBe(1);
    expect(p.lies).toBeNull();
  });
});

describe('guards', () => {
  it('are best raised just before the blow', () => {
    expect(guardTiming('shield-high', 0.02)).toBeLessThan(0.2);
    expect(guardTiming('shield-high', 0.2)).toBe(1);
    expect(guardTiming('shield-high', 2)).toBeCloseTo(0.45);
    expect(guardTiming('none', 1)).toBe(0);
  });

  it('come down to swing and go back up while held', () => {
    const { p, run } = play({ straw: true });
    p.guard('shield-high');
    run(0.3);
    expect([p.you.guard, p.you.up]).toEqual(['shield-high', 1]);
    p.strike('low');
    run(0.1);
    expect(p.you.guard).toBe('none');
    run(1);
    expect(p.you.guard).toBe('shield-high');
  });

  it('a hop back carries them about a metre, less on a bad leg', () => {
    const hop = (legs: number) => {
      const { p } = play({ legs, straw: true });
      p.hop();
      let m = 0;
      for (let t = 0; t < 1; t += 1 / 60) m += p.step(1 / 60, 1.3).you / 60;
      return m;
    };
    expect(hop(1)).toBeGreaterThan(0.8);
    expect(hop(1)).toBeLessThan(1.3);
    expect(hop(0.4)).toBeLessThan(hop(1) * 0.75);
  });
});

describe('two people on the ground', () => {
  const free = (_: unknown, to: { x: number; z: number }) => to;
  it('close in, keep facing each other, never overlap, and go back afterwards', () => {
    const { p } = play();
    const w = { look: 'wood' as const, reach: 0.85 };
    const duel = new Duel({ foe: 'edda', at: { x: 0, z: 8, yawRad: 0 }, straw: false, play: p, weapons: { you: w, them: w } });
    const me = { x: 0, z: 0 };
    for (let t = 0; t < 12; t += 1 / 60) {
      duel.step(1 / 60, me, 0, free);
      me.x += duel.shove.x;
      me.z += duel.shove.z;
      if (duel.on) expect(duel.gap(me)).toBeGreaterThan(0.75);
    }
    expect(duel.on).toBe(true);
    expect(duel.gap(me)).toBeLessThan(2.4);
    expect(Math.cos(duel.foe.yawRad - Math.atan2(me.x - duel.foe.x, me.z - duel.foe.z))).toBeCloseTo(1);
    duel.leaving = true;
    let back = false;
    for (let t = 0; t < 12 && !back; t += 1 / 60) back = duel.step(1 / 60, me, 0, free);
    expect(back).toBe(true);
    expect(Math.hypot(duel.foe.x, duel.foe.z - 8)).toBeLessThan(0.2);
  });
});

describe('the body in a fight', () => {
  const far = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  it('keeps its bones, its feet on the ground and the sword in its hand all the way through', () => {
    let last: ReturnType<typeof fightBody> | null = null;
    for (const stroke of ['high', 'side', 'low', 'thrust'] as const) {
      last = null;
      for (const phase of ['windup', 'swing', 'recover'] as FightPhase[])
        for (let k = 0; k <= 1; k += 0.05) {
          const b = fightBody(stance({ phase, k, stroke }));
          const j = b.joints as unknown as Record<string, { x: number; y: number; z: number }>;
          expect(far(j.rShoulder!, j.rElbow!)).toBeCloseTo(0.275, 2);
          expect(far(j.rElbow!, j.rWrist!)).toBeCloseTo(0.245, 2);
          expect(Math.min(j.lAnkle!.y, j.rAnkle!.y)).toBeLessThan(0.12);
          expect(Math.hypot(b.blade.x, b.blade.y, b.blade.z)).toBeCloseTo(1);
          // No jumps from one part of the stroke to the next.
          if (last) expect(far(last.grip, b.grip)).toBeLessThan(0.16);
          last = b;
        }
    }
  });

  it('turns the shoulders into the blow and pushes off the back foot', () => {
    const facing = (k: number, phase: FightPhase, stroke: 'high' | 'side') => {
      const { lShoulder: l, rShoulder: r } = fightBody(stance({ phase, k, stroke })).joints as Record<string, { x: number; z: number }>;
      return Math.atan2(r!.z - l!.z, l!.x - r!.x);
    };
    for (const stroke of ['high', 'side'] as const) expect(facing(1, 'swing', stroke) - facing(1, 'windup', stroke)).toBeGreaterThan(0.8);
    const ready = fightBody(stance({}));
    const home = fightBody(stance({ phase: 'swing', k: 1 }));
    expect(home.joints.lAnkle!.z).toBeGreaterThan(ready.joints.lAnkle!.z + 0.1);
    expect(home.toes.r!.y).toBeLessThan(-0.4);
  });

  it('goes down in one piece, and ends up lying exactly as they are found', () => {
    for (const prone of [false, true]) {
      let last: ReturnType<typeof fightBody> | null = null;
      for (let k = 0; k <= 1.0001; k += 1 / 60) {
        const b = fightBody(stance({ phase: 'fall', k, prone }));
        const j = b.joints as unknown as Record<string, { x: number; y: number; z: number }>;
        for (const [a, c, long] of [
          ['lHip', 'lKnee', 0.43],
          ['rKnee', 'rAnkle', 0.42],
          ['lShoulder', 'lElbow', 0.275],
        ] as const)
          expect(Math.abs(far(j[a]!, j[c]!) - long)).toBeLessThan(0.05);
        expect(Math.min(...Object.values(j).map((p) => p.y))).toBeGreaterThan(0);
        if (last) for (const key of Object.keys(j)) expect(far(j[key]!, (last.joints as unknown as typeof j)[key]!)).toBeLessThan(0.14);
        last = b;
      }
      const lies = fallenJoints(prone);
      for (const [key, p] of Object.entries(lies)) expect(far(p, (last!.joints as unknown as typeof lies)[key as 'neck'])).toBeLessThan(0.03);
    }
  });

  it('puts the blade out in front when it lands, and the shield where the guard says', () => {
    for (const stroke of ['high', 'side', 'low', 'thrust'] as const) {
      const b = fightBody(stance({ phase: 'swing', k: 1, stroke }));
      expect(b.grip.z + b.blade.z * 0.85).toBeGreaterThan(1.15);
    }
    const high = fightBody(stance({ guard: 'shield-high', up: 1 }));
    const low = fightBody(stance({ guard: 'shield-low', up: 1 }));
    expect(high.strap.y).toBeGreaterThan(low.strap.y + 0.4);
    expect(outOf({ x: 0, y: 1, z: 1 }, { x: 5, y: 0, z: 5, yawRad: Math.PI / 2 }).x).toBeCloseTo(6);
  });
});

describe('someone who has turned', () => {
  const lean = (b: ReturnType<typeof adriftBody>) => b.joints.head!;
  it('sways on their feet, each in their own way, with both feet on the ground', () => {
    // Upright on loose knees, not down in a fighter's stance.
    for (const id of ['mara', 'tomas', 'callum']) {
      const { lHip, lKnee, rKnee, lAnkle, rAnkle } = adriftBody(id, 1).joints as Record<string, { x: number; y: number; z: number }>;
      expect(lHip!.y).toBeGreaterThan(0.85);
      for (const knee of [lKnee!, rKnee!]) expect(Math.abs(knee.z)).toBeLessThan(0.2);
      expect(Math.abs(lAnkle!.z - rAnkle!.z)).toBeLessThan(0.2);
    }
    const [a, b] = [adriftBody('mara', 3), adriftBody('tomas', 3)];
    expect(lean(a).x).not.toBeCloseTo(lean(b).x, 2);
    let far = 0;
    for (let t = 0; t < 12; t += 0.25) {
      const now = adriftBody('mara', t);
      far = Math.max(far, Math.abs(lean(now).x - lean(a).x));
      for (const ankle of [now.joints.lAnkle!, now.joints.rAnkle!]) expect(ankle.y).toBeLessThan(0.12);
      // Arms down, not up in a guard.
      expect(Math.max(now.joints.lWrist!.y, now.joints.rWrist!.y)).toBeLessThan(1.25);
    }
    expect(far).toBeGreaterThan(0.03);
  });

  it('reaches with both arms, and puts the head into a bite', () => {
    const at = (phase: 'ready' | 'swing', k: number) => fightBody({ ...swordless, hold: 'clutch', phase, k, stroke: 'thrust' } as never).joints;
    const ready = at('ready', 0);
    expect(ready.lWrist!.z).toBeGreaterThan(0.35);
    expect(ready.rWrist!.z).toBeGreaterThan(0.35);
    expect(at('swing', 1).head!.z - ready.head!.z).toBeGreaterThan(0.12);
  });
});
const swordless = { guard: 'none', up: 0, stride: 0, pace: 0, weapon: { look: 'none', reach: 0.5 }, shield: false };

describe('a bout in the open world', () => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
  const yard = () => {
    const game = Game.create(content, 'aldermere.cottage', { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    while (game.world.time % 1440 < 600) game.advance(15);
    for (const who of [game.player.id, 'edda']) game.emit('move', { who, to: 'castle.yard' });
    const ctrl = new WorldController(game);
    ctrl.syncFromGame(true);
    ctrl.stepOutside();
    const go = (seconds: number, input = {}) => {
      for (let t = 0; t < seconds; t += 1 / 30) ctrl.step(1 / 30, input);
    };
    return { game, ctrl, go };
  };

  it('offers lessons from a book indoors only, not from the doorstep', () => {
    const { game } = yard();
    game.emit('move', { who: game.player.id, to: 'market.scriptorium' });
    const ctrl = new WorldController(game);
    ctrl.syncFromGame(true);
    const books = () => interactablesNear(game, ctrl, true).filter((i) => i.kind === 'teach');
    expect(books().map((i) => i.target)).toContain('aldermere.chained-book');
    ctrl.stepOutside();
    expect(books()).toEqual([]);
  });

  it('offers the straw man and whoever is there, and nothing else to fight once it has begun', () => {
    const { game, ctrl, go } = yard();
    go(0.2);
    const spar = () => interactablesNear(game, ctrl, true).filter((i) => i.kind === 'spar');
    expect(spar().map((i) => i.target)).toEqual(expect.arrayContaining(['edda', 'straw-man']));
    expect(spar().find((i) => i.target === 'edda')!.label).not.toContain('Edda');
    startBout(game, game.player.id, 'edda');
    expect(boutOf(game.world)?.foe).toBe('edda');
    expect(spar()).toEqual([]);
    // Names come first, and show at once.
    expect(ctrl.getNpcsInRoom().find((n) => n.id === 'edda')!.name).toContain('Edda');
  });

  it('brings the two together face to face with swords in hand, and lets go of them after', () => {
    const { ctrl, go } = yard();
    go(0.2);
    const at = ctrl.foeSpot('edda')!;
    expect(ctrl.foeSpot(null)).not.toBeNull();
    const w = { look: 'wood' as const, reach: 0.85 };
    ctrl.beginDuel(new Duel({ foe: 'edda', at, straw: false, play: play().p, weapons: { you: w, them: w } }));
    go(40);
    const me = ctrl.getPlayer();
    const edda = ctrl.getNpcsInRoom().find((n) => n.id === 'edda')!;
    expect(ctrl.getRival()).not.toBeNull();
    expect(Math.hypot(edda.x - me.x, edda.z - me.z)).toBeLessThan(2.5);
    expect(me.stance && edda.stance).toBeTruthy();
    expect(Math.cos(me.yawRad - edda.yawRad)).toBeLessThan(-0.9);
    ctrl.endDuel();
    expect(ctrl.getRival()).toBeNull();
    go(40);
    expect(ctrl.duel).toBeNull();
    expect(ctrl.getPlayer().stance).toBeUndefined();
  });

  it('puts people face to face before a fight, and residents at each other, and lets go of both', () => {
    const { game, ctrl } = yard();
    ctrl.syncFromGame();
    const them = ctrl.getNpcsInRoom().find((n) => n.id === 'edda')!;
    const step = (n: number) => {
      for (let i = 0; i < n; i++) ctrl.step(1 / 30, { moveX: 0, moveZ: 0 });
    };
    ctrl.setTension({ kind: 'faced', with: ['edda'], mood: 'angry', look: true });
    step(40);
    const me = ctrl.getPlayer();
    const turnedTo = (a: { x: number; z: number; yawRad: number }, b: { x: number; z: number }) =>
      Math.cos(a.yawRad - Math.atan2(b.x - a.x, b.z - a.z));
    expect(me.stance?.hold).toBe('fists');
    expect(turnedTo(me, them)).toBeGreaterThan(0.99);
    expect(ctrl.getNpcsInRoom().find((n) => n.id === 'edda')!.stance).toBeDefined();
    expect(ctrl.getRival()).toMatchObject({ x: them.x, z: them.z });
    // Someone who wants none of it doesn't put their fists up.
    ctrl.setTension({ kind: 'faced', with: ['edda'], mood: 'scared', look: true });
    expect(ctrl.getNpcsInRoom().find((n) => n.id === 'edda')!.stance).toBeUndefined();
    ctrl.setTension(null);
    expect(ctrl.getPlayer().stance).toBeUndefined();

    game.emit('move', { who: 'tibalt', to: 'castle.yard' });
    ctrl.syncFromGame();
    ctrl.setTension({ kind: 'brawl', with: ['edda', 'tibalt'], look: false });
    step(120);
    const [a, b] = ['edda', 'tibalt'].map((id) => ctrl.getNpcsInRoom().find((n) => n.id === id)!);
    expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeCloseTo(1, 1);
    expect(turnedTo(a!, b!)).toBeGreaterThan(0.99);
    expect([a!.stance, b!.stance].every(Boolean)).toBe(true);
    expect(ctrl.getRival()).toBeNull();
    ctrl.setTension(null);
    expect(ctrl.getNpcsInRoom().some((n) => n.stance)).toBe(false);
  });
  it('walks more slowly on a hurt leg', () => {
    const walked = (pace: number) => {
      const { ctrl, go } = yard();
      ctrl.pace = pace;
      const from = { ...ctrl.getPlayer() };
      go(1, { moveZ: 1 });
      return Math.hypot(ctrl.getPlayer().x - from.x, ctrl.getPlayer().z - from.z);
    };
    expect(walked(0.5)).toBeLessThan(walked(1) * 0.65);
  });

  it('goes to whoever fights better: swinging wildly loses to the captain, reading her and practice win', () => {
    const { game } = yard();
    let seed = 7;
    const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wins = (foe: string, reads: boolean, every: number, bouts = 10) => {
      let won = 0;
      for (let n = 0; n < bouts; n++) {
        startBout(game, game.player.id, foe);
        let [t, since, next, gap, winner] = [0, 0, 1, 1.6, ''];
        const breath = () => {
          const b = boutOf(game.world)!;
          const back = Math.min(8, t - since) * BREATH_A_SECOND;
          return { you: Math.min(100, b.you.breath + back), them: Math.min(100, b.them.breath + back) };
        };
        const land: PlaySetup['land'] = (...a) => {
          const b = strike(game, ...a);
          since = t;
          winner = b?.winner ?? '';
          return b;
        };
        const p = new SwordPlay({ reach: 0.85, skill: swordSkillOf(game, foe), likes: partnerOf(game, foe)?.likes, straw: false, legs: 1, breath, land }, roll); // prettier-ignore
        while (!winner && t < 180) {
          const go = p.step(1 / 30, gap);
          gap = Math.max(0.85, gap + (go.you + go.them) / 30 - (gap > 1.35 ? 0.04 : 0));
          t += 1 / 30;
          const coming = reads && (p.them.phase === 'swing' || (p.them.phase === 'windup' && p.them.t > 0.2)) ? p.them.stroke : null;
          p.guard(coming ? (coming === 'low' ? 'shield-low' : 'shield-high') : 'none');
          if (t > next && !coming && breath().you > 15) {
            p.strike((['high', 'side', 'low', 'thrust'] as const)[Math.floor(roll() * 4)]!);
            next = t + every * (0.7 + roll() * 0.6);
          }
        }
        if (winner === 'you') won++;
        game.emit('combat.bout', { bout: null });
      }
      return won;
    };
    expect(wins('edda', false, 0.75)).toBeLessThanOrEqual(4);
    expect(wins('tibalt', false, 0.75)).toBeGreaterThanOrEqual(4);
    game.addStats(game.player.id, { 'skill.blades': 70 });
    expect(wins('edda', true, 1.2)).toBeGreaterThanOrEqual(7);
  });
});

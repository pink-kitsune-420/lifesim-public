import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, BUNDLED_MODS, currentRoomOf, DEFAULT_MODS, roomsOfPlace } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { shortActorLabel } from '../src/components/world/world-stage-state';
import { actProps } from '../src/lib/world/act-props';
import { actPlaceFor, roomForAct, type RigPropKind } from '../src/lib/world/player-act';
import { jointsFromPose } from '../src/lib/world/pose-joints';
import { WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const home = () => Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });

function settle(ctrl: WorldController): void {
  for (let i = 0; i < 80 && !ctrl.getActPerch(); i++) ctrl.step(0.05, {});
  for (let i = 0; i < 30; i++) ctrl.step(0.05, {});
}

describe('hands-on activities in the world', () => {
  it('goes to the kitchen and stands at the worktop to cook, whatever keys are pressed', () => {
    const game = home();
    const ctrl = new WorldController(game);
    const before = ctrl.getZone().room.id;
    const place = actPlaceFor('skillet');
    const kitchen = roomForAct(place, roomsOfPlace(game.world.places[game.player.location]!), before);
    expect(kitchen).not.toBeNull();
    ctrl.setAct(place);
    settle(ctrl);
    const perch = ctrl.getActPerch()!;
    expect(ctrl.isOutside ? currentRoomOf(game)?.id : ctrl.getZone().room.id).toBe(kitchen!.id);
    expect(perch.on).toBeDefined();
    // On the hob, not on the cooker hood above it.
    expect(perch.on!.surface).toBeLessThan(1.1);
    expect(ctrl.getPlayer().motion).toBe('cooking');
    const { x, z } = ctrl.getPlayer();
    for (let i = 0; i < 10; i++) ctrl.step(0.05, { moveX: 1, moveZ: 1 });
    expect(Math.hypot(ctrl.getPlayer().x - x, ctrl.getPlayer().z - z)).toBeLessThan(0.05);

    ctrl.setAct(null);
    expect(ctrl.getActPerch()).toBeNull();
    expect(ctrl.getPlayer().motion).toBeUndefined();
    const from = ctrl.getPlayer().x;
    for (let i = 0; i < 10; i++) ctrl.step(0.05, { moveX: from > 0 ? -1 : 1, moveZ: 0 });
    expect(Math.abs(ctrl.getPlayer().x - from)).toBeGreaterThan(0.1);
  });

  it('finds clear floor for a workout where there is no equipment', () => {
    const ctrl = new WorldController(home());
    ctrl.setAct(actPlaceFor('barbell'));
    settle(ctrl);
    const perch = ctrl.getActPerch()!;
    const plan = ctrl.getZone().plan;
    if (plan) {
      for (const p of plan.props.filter((q) => !q.wall && q.h > 0.3 && q.y < 1.8))
        expect(Math.abs(perch.x - p.x) < p.w / 2 && Math.abs(perch.z - p.z) < p.d / 2, p.kind).toBe(false);
    } else {
      const me = ctrl.getPlayer();
      const bAt = ctrl.getOpenWorld().buildingAt(me.x, me.z, me.y);
      const obj = bAt?.obj;
      const flip = obj?.blueprint?.front === 'north';
      const aabbs = obj?.lod?.interiorBuilder?.().placedAABBs.filter((a) => a.roomId === bAt?.room.roomId) ?? [];
      for (const a of aabbs) {
        const minX = (obj?.x ?? 0) + (flip ? -a.maxX : a.minX);
        const maxX = (obj?.x ?? 0) + (flip ? -a.minX : a.maxX);
        const minZ = (obj?.z ?? 0) + (flip ? -a.maxZ : a.minZ);
        const maxZ = (obj?.z ?? 0) + (flip ? -a.minZ : a.maxZ);
        expect(perch.x > minX && perch.x < maxX && perch.z > minZ && perch.z < maxZ, a.id).toBe(false);
      }
    }
  });

  it('gives every activity finite, sensibly placed things to hold', () => {
    const props: RigPropKind[] = [
      'barbell',
      'pullup-bar',
      'heavy-bag',
      'track',
      'mat',
      'board',
      'skillet',
      'simmer',
      'oven',
      'sink',
      'desk',
      'broom',
    ];
    const pose = BUILTIN_POSES['cook-prep'];
    const j = jointsFromPose(pose);
    for (const prop of props) {
      const act = { pose, prop, value: 0.5, active: true, items: [{ color: '#fff', accent: '#000', done: true }] };
      const { held, worktop } = actProps(act, { l: j.lWrist!, r: j.rWrist! }, null, 1);
      for (const part of [...held, ...worktop])
        for (const v of [part.x, part.y, part.z, part.w, part.h, part.d]) {
          expect(Number.isFinite(v), prop).toBe(true);
          expect(Math.abs(v), prop).toBeLessThan(4);
        }
    }
    const bar = { pose, prop: 'barbell' as const, value: 0, active: false, items: [] };
    expect(actProps(bar, { l: j.lWrist!, r: j.rWrist! }, null, 0).held.length).toBeGreaterThan(0);
  });
});

describe('held poses', () => {
  it('keeps feet or hands on the floor and lowers a seated or squatting body', () => {
    const lowest = (id: keyof typeof BUILTIN_POSES) => Math.min(...Object.values(jointsFromPose(BUILTIN_POSES[id])).map((v) => v!.y));
    for (const id of ['studio-stand', 'squat-deep', 'sit-desk-write', 'pushup-low'] as const) expect(lowest(id), id).toBeGreaterThan(-0.01);
    const head = (id: keyof typeof BUILTIN_POSES) => jointsFromPose(BUILTIN_POSES[id]).head!.y;
    expect(head('squat-deep')).toBeLessThan(head('studio-stand') - 0.15);
    expect(head('pushup-low')).toBeLessThan(head('studio-stand') - 0.5);
  });
});

describe('name tags', () => {
  it('shortens people you know to a first name and never cuts a stranger off mid-word', () => {
    expect(shortActorLabel('Sam Rivers', true)).toBe('Sam');
    const label = shortActorLabel('A tall stranger with a very long description', false);
    expect('A tall stranger with a very long description'.split(' ')).toEqual(expect.arrayContaining(label.replace(/…$/, '').trim().split(' ')));
  });
});

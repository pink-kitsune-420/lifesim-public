import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { WorldHost, loadMods } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { WorldMultiplayerClient } from '../src/lib/world/multiplayer-client';

function makeHost() {
  const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
  const host = WorldHost.begin(content, 'city.new-in-town', { name: 'Kai', age: 26, pronouns: 'they' }, { seed: 42 });
  const who = host.game.player.id;
  host.enter(who);
  return { host, who };
}

describe('Step 8: multiplayer physics, hands & room-arrangement validation', () => {
  it('accepts valid home.arrange and rejects oversized or non-finite layouts in WorldHost.change', () => {
    const { host, who } = makeHost();
    const place = host.game.player.homeId!;

    const ok = host.change(who, {
      n: 1,
      minutes: 0,
      events: [
        {
          type: 'home.arrange',
          data: {
            place,
            room: 'living',
            layout: { w: 7, d: 6, pieces: [{ key: 'table', of: 'table', x: 1, z: -1, w: 1.2, d: 0.8, h: 0.75, turn: 0 }] },
          },
        },
      ],
    });
    expect(ok).toBe(true);

    const tooMany = host.change(who, {
      n: 2,
      minutes: 0,
      events: [
        {
          type: 'home.arrange',
          data: {
            place,
            room: 'living',
            layout: { w: 7, d: 6, pieces: Array.from({ length: 129 }, (_, i) => ({ key: `k${i}`, of: 'chair', x: 0, z: 0 })) },
          },
        },
      ],
    });
    expect(tooMany).toBe(false);

    const badCoord = host.change(who, {
      n: 3,
      minutes: 0,
      events: [
        {
          type: 'home.arrange',
          data: { place, room: 'living', layout: { w: 7, d: 6, pieces: [{ key: 't', of: 'table', x: Number.NaN, z: 0 }] } },
        },
      ],
    });
    expect(badCoord).toBe(false);
  });

  it('rejects extreme/non-finite world.thing physics values in WorldHost.change', () => {
    const { host, who } = makeHost();
    const place = host.game.player.homeId!;

    const badVel = host.change(who, {
      n: 1,
      minutes: 0,
      events: [{ type: 'world.thing.break', data: { place, room: 'living', x: 0, z: 0, vx: 999 } }],
    });
    expect(badVel).toBe(false);

    const okBreak = host.change(who, {
      n: 2,
      minutes: 0,
      events: [
        {
          type: 'world.thing.break',
          data: { place, room: 'living', x: 0.5, z: 0.2, r: 0.2, material: 'china', color: '#ffffff', label: 'Mug' },
        },
      ],
    });
    expect(okBreak).toBe(true);
  });

  it('tracks room arrangements and settled loose things cleanly on WorldMultiplayerClient', () => {
    const client = new WorldMultiplayerClient();
    client.sendRoomArrangeSync({
      roomId: 'living',
      place: 'home',
      room: 'living',
      kind: 'home.arrange',
      rev: 2,
      layout: { w: 6, d: 6, pieces: [{ key: 'sofa', of: 'sofa', x: 0, z: -1, w: 2, d: 0.9, h: 0.85, turn: 0 }] },
    });
    expect(client.getRoomArrange('living')?.rev).toBe(2);

    client.sendThingPhysicsSync({
      roomId: 'living',
      id: 'mug-7',
      action: 'settle',
      x: 1,
      y: 0.75,
      z: 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
    });
    expect(client.getRoomThings('living')).toHaveLength(1);
    expect(client.getRoomThings('living')[0]?.id).toBe('mug-7');

    client.sendThingPhysicsSync({
      roomId: 'living',
      id: 'mug-7',
      action: 'pickup',
      x: 1,
      y: 0.75,
      z: 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
    });
    expect(client.getRoomThings('living')).toHaveLength(0);
  });
});

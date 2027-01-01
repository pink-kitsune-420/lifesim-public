import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { plainPiece, setDraft } from '../src/lib/world/arranged-room';
import { boxJoins } from '../src/lib/world/box-joins';
import { OpenWorld } from '../src/lib/world/open-world';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { box } from '../src/lib/world/prop-parts';
import { emblemOf, hasStreetSigns, signLook, streetSignPost } from '../src/lib/world/sign-painting';
import { StreetScene } from '../src/lib/world/street-scene';
import { alongRide } from '../src/lib/world/teams';
import { RIDES } from '../src/lib/world/vehicles';
import { WorldController } from '../src/lib/world/world-controller';

const start = (setting: string) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  return Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
};

describe('boxes that meet', () => {
  it('leave out the faces that are buried, and the line across one flat wall', () => {
    // Two halves of a wall side by side, and a sill on it.
    const parts = [box(-1, 0, 0, 2, 3, 0.2, '#aaa'), box(1, 0, 0, 2, 3, 0.2, '#aaa'), box(-1, 1, 0.15, 1, 0.1, 0.1, '#fff')];
    const [left, right, sill] = boxJoins(parts)!;
    expect(left!.buried & (1 << 3)).toBeTruthy();
    expect(right!.buried & 1).toBeTruthy();
    // The back of the sill lies on the wall; the wall itself still shows round it.
    expect(sill!.buried & (1 << 2)).toBeTruthy();
    expect(left!.buried & (1 << 5)).toBeFalsy();
    const drawn = left!.outline!;
    for (let i = 0; i < drawn.length; i += 6) expect(drawn[i] === 0 && drawn[i + 3] === 0, 'a line up the seam').toBe(false);
  });

  it('are left alone when they stand apart', () => {
    const [a] = boxJoins([box(0, 0, 0, 1, 1, 1, '#aaa'), box(5, 0, 0, 1, 1, 1, '#aaa')])!;
    expect(a).toBeNull();
  });
});

describe('signs', () => {
  it('look like the world they hang in, and always the same at the same place', () => {
    expect(signLook('medieval', 5)).toBe(signLook('medieval', 5));
    expect(signLook('medieval', 5).lit).toBe(false);
    for (let i = 0; i < 6; i++) expect(signLook('modern', i, true).lit).toBe(false);
    expect(emblemOf('pub', 'medieval')).toBe('mug');
    expect(emblemOf('home', 'medieval')).toBeNull();
  });

  it('give the street a post with both names, written on both plates', () => {
    for (const kit of ['modern', 'medieval', 'industrial', 'steampunk', 'arcane', 'solarpunk']) {
      expect(hasStreetSigns(kit)).toBe(true);
      const { parts, plates } = streetSignPost(kit, 'Candle Lane', 'Well Row');
      expect(plates.map((p) => p.text)).toEqual(['Candle Lane', 'Well Row']);
      // Nobody knocks their head on them.
      for (const p of plates) expect(p.y).toBeGreaterThan(2.1);
      expect(parts.length).toBeLessThan(6);
    }
    expect(hasStreetSigns('station')).toBe(false);
  });

  it('stand at corners in town with the names from the map on them', () => {
    for (const setting of ['city', 'aldermere', 'ironbridge']) {
      const { world } = start(setting);
      const open = new OpenWorld(world);
      let posts = 0;
      for (const c of worldMapChunkDb.curatedChunks(world)) {
        const names = new Set(c.roads.map((r) => r.name));
        for (const o of open.chunk(c.cx, c.cy).objects.filter((q) => q.id.includes(':street-sign:'))) {
          posts++;
          for (const p of o.plates!) expect(names.has(p.text), p.text).toBe(true);
        }
      }
      expect(posts, setting).toBeGreaterThan(3);
    }
  });
});

describe('the lettering on street posts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is hung up in the drawn street, not only planned', () => {
    const { world } = start('city');
    const open = new OpenWorld(world);
    const post = worldMapChunkDb
      .curatedChunks(world)
      .flatMap((c) => open.chunk(c.cx, c.cy).objects)
      .find((o) => o.id.includes(':street-sign:'))!;
    // A canvas that takes every stroke, and remembers the words.
    const written: string[] = [];
    const pen: object = new Proxy(
      {},
      {
        get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : (...a: unknown[]) => (k === 'fillText' && written.push(String(a[0])), pen)),
        set: () => true,
      },
    );
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) });
    street.update(open, post.x, post.z);
    const hung = street.group.getObjectByName('street_signs')!.children.find((m) => m.position.x === post.x && m.position.z === post.z);
    expect(hung?.children).toHaveLength(2);
    const said = written.join('').replaceAll(' ', '').toLowerCase();
    for (const p of post.plates!) expect(said).toContain(p.text.replaceAll(' ', '').toLowerCase());
    street.dispose();
    mats.dispose();
  });
});

describe('a house in front of what you drive', () => {
  const cart = RIDES['ox-cart']!;
  it('counts the whole cart and the ox before it', () => {
    const spots = alongRide({ spec: cart, state: { x: 10, z: 20, yawRad: Math.PI / 2 } });
    const xs = spots.map((s) => s.x);
    expect(Math.min(...xs)).toBeLessThan(10 - cart.d / 2 + 0.1);
    // The ox walks well ahead of the front of the cart.
    expect(Math.max(...xs)).toBeGreaterThan(10 + cart.d / 2 + 1);
    for (const s of spots) expect(s.z).toBeCloseTo(20, 5);
  });

  it('makes way when it hides only the horse', () => {
    const { world } = start('aldermere');
    const open = new OpenWorld(world);
    const c = worldMapChunkDb.curatedChunks(world)[0]!;
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    const house = open.chunk(c.cx, c.cy).objects.find((o) => o.kind === 'building' && o.blueprint && o.h > 4)!;
    // Behind the house and past its corner: the person is clear of it, what is three metres on is not.
    const me = { x: house.x - house.w / 2 - 2.5, z: house.z - house.d / 2 - 2 };
    street.update(open, me.x, me.z);
    const cam = new THREE.Vector3(me.x, 14, me.z + 60);
    const at = new THREE.Vector3(me.x, 1, me.z);
    const hidden = () => {
      let n = 0;
      street.group.traverse((o) => void (o.visible || n++));
      return n;
    };
    street.revealPlayer(cam, at, { cutaway: true, occlude: true });
    const alone = hidden();
    expect(street.stands(house.x, house.z)).toBe(true);
    street.revealPlayer(cam, at, { cutaway: true, occlude: true, along: [me, { x: me.x + 6, z: me.z }] });
    expect(hidden()).toBeGreaterThan(alone);
    // And with a house its smoke goes.
    expect(street.stands(house.x, house.z)).toBe(false);
    expect(street.stands(me.x, me.z)).toBe(true);
    street.dispose();
    mats.dispose();
  });
});

describe('the inside of a town home', () => {
  it('is drawn again when a room is arranged, though nobody takes a step', () => {
    const game = start('city');
    const ctrl = new WorldController(game);
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    const { place, room, mid, w, d, standing } = ctrl.getRoomNow()!;
    const open = ctrl.getOpenWorld();
    street.update(open, mid.x, mid.z);
    const [cam, at] = [new THREE.Vector3(mid.x, mid.y + 9, mid.z + 6), new THREE.Vector3(mid.x, mid.y + 1, mid.z)];
    const drawn = () => {
      for (let i = 0; i < 20 && street.revealPlayer(cam, at); i++);
      const ids: string[] = [];
      street.group.traverse((o) => void (o instanceof THREE.Mesh && ids.push(o.geometry.uuid)));
      return ids.join();
    };
    const first = drawn();
    expect(drawn()).toBe(first);
    setDraft(game.world, { place, room, arrangement: { w, d, pieces: standing.slice(1).map(plainPiece) }, lifted: new Map() });
    const second = drawn();
    expect(second).not.toBe(first);
    expect(drawn()).toBe(second);
    setDraft(game.world, null);
    street.dispose();
    mats.dispose();
  });
});

describe('cars at the kerb', () => {
  it('have their insides round the player and are simple further off, each drawn once', () => {
    const { world } = start('city');
    const open = new OpenWorld(world);
    const c = worldMapChunkDb.curatedChunks(world)[0]!;
    const mats = createWorldMaterials({ cel: true, ink: '#24242c' });
    const street = new StreetScene(mats);
    const parked = open.chunk(c.cx, c.cy).objects.filter((o) => o.kind === 'car');
    const [a, b] = [
      parked[0]!,
      [...parked].sort((p, q) => Math.hypot(q.x - parked[0]!.x, q.z - parked[0]!.z) - Math.hypot(p.x - parked[0]!.x, p.z - parked[0]!.z))[0]!,
    ];
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(90);
    /** Whether car windows are drawn at a spot: only cars with an inside have tinted glass. */
    const inside = (o: { x: number; z: number }) => {
      let n = 0;
      street.group.traverseVisible((m) => {
        if ((m as THREE.Mesh).material !== mats.glass || m.renderOrder !== 3) return;
        const at = (m as THREE.Mesh).geometry.getAttribute('position');
        for (let i = 0; i < at.count; i++) if (Math.abs(at.getX(i) - o.x) < 2.2 && Math.abs(at.getZ(i) - o.z) < 2.2) n++;
      });
      return n;
    };
    const walk = (to: { x: number; z: number }) => {
      for (let i = 0; i < 40; i++) street.update(open, to.x, to.z);
    };
    walk(a);
    expect(inside(a)).toBeGreaterThan(0);
    expect(inside(b)).toBe(0);
    const once = inside(a);
    walk(b);
    expect(inside(b)).toBeGreaterThan(0);
    expect(inside(a)).toBe(0);
    walk(a);
    expect(inside(a)).toBe(once);
    // And once there, nothing changes any more.
    expect(street.update(open, a.x, a.z)).toBe(false);
    street.dispose();
    mats.dispose();
  });
});

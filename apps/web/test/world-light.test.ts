import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { breakLine, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { skyOver } from '../src/lib/sky';
import { computeOrthoFrustum, shadowMarks, shadowReach, tooSlowForShadows } from '../src/lib/world/illustrated-2d-renderer';
import { OpenWorld } from '../src/lib/world/open-world';
import { hangRoomLamp, LampLight, lampUniforms, noLamps, standInLampLight } from '../src/lib/world/lamp-light';
import { buildPartsMesh, createWorldMaterials } from '../src/lib/world/prop-mesh';
import { aimSun, shadowDepth, sunlightAt } from '../src/lib/world/sunlight';
import { paneNumber, roomLampOver, windowLightAt } from '../src/lib/world/window-light';

const city = () => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS));
  return Game.create(content, settingScenarios(content, 'city')[0]!.id, {
    seed: 3,
    player: { name: 'Wren', pronouns: 'she', age: 27 },
    options: { 'power.cuts': 'never', 'world.weather': 'clear' },
  });
};
const at = (h: number, m = 0) => h * 60 + m;

describe('the sun and the moon', () => {
  it('goes from east to west, high at midday and low in the evening', () => {
    const [morning, noon, evening] = [sunlightAt(at(7)), sunlightAt(at(12, 30)), sunlightAt(at(18, 30))];
    expect(morning.x).toBeGreaterThan(0.6);
    expect(evening.x).toBeLessThan(-0.6);
    expect(noon.y).toBeGreaterThan(0.8);
    expect(evening.y).toBeLessThan(0.45);
    expect(evening.warm).toBeGreaterThan(0.5);
    expect(noon.warm).toBe(0);
  });

  it('is always above the ground, one long, and fades where the sun and moon change over', () => {
    for (let m = 0; m < 1440; m++) {
      const s = sunlightAt(m);
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(1, 5);
      expect(s.y).toBeGreaterThan(0.15);
      const next = sunlightAt(m + 1);
      // A jump is only allowed in the dark between the two.
      const jump = Math.hypot(s.x - next.x, s.y - next.y, s.z - next.z);
      if (jump > 0.03) expect(Math.min(s.strength, next.strength), String(m)).toBeLessThan(0.1);
    }
  });

  it('puts the moonlight where the moon hangs', () => {
    const g = city();
    g.world.time = at(23);
    const moon = skyOver(g.world).globes?.[0];
    expect(moon).toBeDefined();
    const s = sunlightAt(at(23));
    expect(s.moon).toBe(true);
    expect(Math.atan2(s.x, s.z)).toBeCloseTo(Math.atan2(Math.sin(moon!.way), Math.cos(moon!.way)), 1);
  });

  it('hangs still where there is no day, and throws faint shadows under cloud', () => {
    expect(sunlightAt(at(8), 0)).toEqual(sunlightAt(at(20), 0));
    expect(shadowDepth(0.3)).toBe(1);
    expect(shadowDepth(1)).toBeLessThan(0.4);
  });

  it('moves the shadows in whole dots, so that edges stand still as you walk', () => {
    const light = new THREE.DirectionalLight();
    light.shadow.mapSize.set(1024, 1024);
    const sun = sunlightAt(at(10));
    aimSun(light, sun, { x: 3.001, y: 0, z: 8 }, 20);
    const first = light.target.position.clone();
    aimSun(light, sun, { x: 3.002, y: 0, z: 8 }, 20);
    expect(light.target.position.distanceTo(first)).toBeLessThan(0.045);
    expect(light.target.position.distanceTo(new THREE.Vector3(3, 0, 8))).toBeLessThan(0.05);
    expect(
      light.position
        .clone()
        .sub(light.target.position)
        .normalize()
        .dot(new THREE.Vector3(sun.x, sun.y, sun.z)),
    ).toBeCloseTo(1, 5);
  });

  it('spreads the shadows of a drawn view over what is in the picture', () => {
    expect(shadowReach(computeOrthoFrustum(1280, 760, 640, 380, 40, 0.5, 0.86), 0.86)).toBeGreaterThanOrEqual(16);
    expect(shadowReach(computeOrthoFrustum(1280, 760, 640, 380, 2, 0.5, 0.86), 0.86)).toBe(44);
  });
});

describe('drawing the shadows of a flat view again', () => {
  const middle = { x: 10, y: 0, z: 5 };
  const marks = (over: { sun?: string; x?: number; who?: { x: number; z: number; yawDeg?: number }[] } = {}) =>
    shadowMarks(over.sun ?? '600', { ...middle, x: over.x ?? middle.x }, 20, over.who ?? [{ x: 11, z: 5, yawDeg: 0 }], 'style', 4);

  it('waits until the sun, the view or somebody in it moves', () => {
    expect(marks()).toBe(marks());
    expect(marks({ sun: '602' })).not.toBe(marks());
    expect(marks({ x: 11 })).not.toBe(marks());
    expect(marks({ who: [{ x: 11.5, z: 5, yawDeg: 0 }] })).not.toBe(marks());
    expect(marks({ who: [{ x: 11, z: 5, yawDeg: 90 }] })).not.toBe(marks());
  });

  it('goes without them where a picture takes too long, unless they were asked for', () => {
    expect(tooSlowForShadows(17, 'medium')).toBe(false);
    expect(tooSlowForShadows(95, 'medium')).toBe(true);
    expect(tooSlowForShadows(95, 'high')).toBe(false);
  });

  it('takes no notice of what goes on far away', () => {
    const near = { x: 11, z: 5, yawDeg: 0 };
    expect(marks({ who: [near, { x: 400, z: 5 }] })).toBe(marks({ who: [near, { x: 402, z: 5 }] }));
  });
});

describe('lights behind windows', () => {
  it('come on at dusk, thin out towards midnight, and are off by day', () => {
    expect(windowLightAt(at(12), 1).share).toBe(0);
    const [evening, late, night] = [windowLightAt(at(20), 0.18).share, windowLightAt(at(23, 30), 0.18).share, windowLightAt(at(3), 0.18).share];
    expect(evening).toBeGreaterThan(0.6);
    expect(late).toBeLessThan(evening);
    expect(night).toBeLessThan(late);
    expect(night).toBeGreaterThan(0);
    expect(windowLightAt(at(20), 0.18, true).share).toBeLessThan(evening);
  });

  it('gives a pane the same number from near and far, and other panes other ones', () => {
    expect(paneNumber(1.4, 1.25, 4.02, 1.2, 0.045)).toBe(paneNumber(1.4, 1.25, 4.1, 1.2, 0.03));
    const all = [-3, -1, 1, 3].flatMap((x) => [1.25, 4.35].map((y) => paneNumber(x, y, 4, 1.2, 0.04)));
    expect(new Set(all).size).toBe(8);
    expect(Math.min(...all)).toBeGreaterThan(0);
  });

  it('go out in a power cut, near and far, but for a candle here and there', () => {
    const g = city();
    const lit = () => {
      const open = new OpenWorld(g.world);
      open.refresh();
      const houses = open.near(270, -141, 60).flatMap((c) => c.objects.filter((o) => o.kind === 'building' && o.lod?.nearBuilder));
      const count = (parts: { pane?: number }[]) => parts.filter((p) => p.pane).length;
      return { mid: houses.reduce((n, o) => n + count(o.lod!.mid), 0), near: houses.reduce((n, o) => n + count(o.lod!.nearBuilder!()), 0) };
    };
    const before = lit();
    expect(before.mid).toBeGreaterThan(10);
    expect(before.near).toBeGreaterThan(10);
    breakLine(g, 'mains:eastfield', 'storm');
    const after = lit();
    expect(after.mid).toBeLessThan(before.mid / 2);
    expect(after.near).toBeLessThan(before.near / 2);
  });

  it('leaves you a lamp in your own room after dark, and a candle in a power cut', () => {
    const g = city();
    const home = { placeId: g.player.location };
    expect(roomLampOver(g.world, home, 1).level).toBe(0);
    expect(roomLampOver(g.world, home, 0.18).level).toBe(1);
    breakLine(g, `mains:${g.world.places[g.player.location]!.district}`, 'storm');
    expect(roomLampOver(g.world, home, 0.18).level).toBeLessThan(0.5);
    expect(roomLampOver(g.world, home, 0.18).level).toBeGreaterThan(0);
  });

  it('marks only the corners of windows', () => {
    const mats = createWorldMaterials({ cel: true, ink: null });
    const wall = { s: 'box' as const, x: 0, y: 0, z: 0, w: 4, h: 3, d: 1, c: '#888888' };
    const build = (parts: (typeof wall & { pane?: number })[]) =>
      (buildPartsMesh([{ x: 0, y: 0, z: 0, parts }], mats).children[0] as THREE.Mesh).geometry;
    expect(build([wall]).getAttribute('aPane')).toBeUndefined();
    const geo = build([wall, { ...wall, z: 1, d: 0.05, pane: 0.5 }, wall]);
    const panes = [...(geo.getAttribute('aPane').array as Float32Array)];
    expect(panes).toHaveLength(geo.getAttribute('position').count);
    const third = panes.length / 3;
    expect(panes.slice(0, third).every((v) => v === 0)).toBe(true);
    expect(panes.slice(third, third * 2).every((v) => v > 0)).toBe(true);
    expect(panes.slice(third * 2).every((v) => v === 0)).toBe(true);
    mats.dispose();
  });
});

describe('street lamps on walls and people', () => {
  it('light what is near them after dark, the nearest first, and nothing by day', () => {
    const light = new LampLight();
    light.over(Array.from({ length: 12 }, (_, i) => ({ x: i * 5, y: 0, z: 0 })));
    const cam = new THREE.PerspectiveCamera();
    light.setDaylight(1);
    light.shine(cam, { x: 0, z: 0 });
    expect(lampUniforms.uLampCount.value).toBe(0);
    light.setDaylight(0.18);
    light.shine(cam, { x: 0, z: 0 });
    expect(lampUniforms.uLampCount.value).toBe(4);
    const weights = lampUniforms.uLampAt.value.map((v) => v.w);
    expect(weights[0]).toBe(1);
    expect(weights[3]).toBeLessThanOrEqual(1);
    expect(light.brightAt(0, 0)).toBeGreaterThan(light.brightAt(2.5, 0));
    expect(light.brightAt(0, 40)).toBe(0);
    light.dispose();
    expect(lampUniforms.uLampCount.value).toBe(0);
  });

  it('leave the lamp of your room to its own place, and it goes out with them', () => {
    hangRoomLamp(new THREE.PerspectiveCamera(), { x: 1, y: 2, z: 3, level: 0.5, colour: '#ffffff' });
    expect(lampUniforms.uRoomAt.value.toArray()).toEqual([1, 2, 3, 0.5]);
    noLamps();
    expect(lampUniforms.uRoomAt.value.w).toBe(0);
  });

  it('are added once to whoever stands in them', () => {
    const m = new THREE.MeshStandardMaterial();
    const root = new THREE.Mesh(new THREE.BoxGeometry(), m);
    standInLampLight(root);
    const key = m.customProgramCacheKey();
    standInLampLight(root);
    expect(m.customProgramCacheKey()).toBe(key);
    expect(key).toContain('lamps');
  });
});

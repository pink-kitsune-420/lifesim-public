import { describe, expect, it } from 'vitest';
import { CameraSense, CornerSense, framingFor, leadFor, type Around } from '../src/lib/world/camera-sense';

const still: Around = { x: 0, z: 0, vx: 0, vz: 0, rideM: 0, room: null, people: [] };
const ring = (n: number, r: number) => Array.from({ length: n }, (_, i) => ({ x: Math.sin(i) * r, z: Math.cos(i) * r }));

describe('the camera', () => {
  it('comes in close in a small room and steps back in a big or crowded one', () => {
    const small = framingFor({ ...still, room: { w: 2.4, d: 2.4 } });
    const usual = framingFor({ ...still, room: { w: 5.5, d: 5 } });
    const hall = framingFor({ ...still, room: { w: 14, d: 11 } });
    expect(small).toBeLessThan(0.9);
    expect(usual).toBeCloseTo(1, 1);
    expect(hall).toBeGreaterThan(1.2);
    expect(framingFor({ ...still, room: { w: 5.5, d: 5 }, people: ring(6, 3) })).toBeGreaterThan(usual * 1.12);
    // One friend is not a crowd.
    expect(framingFor({ ...still, room: { w: 5.5, d: 5 }, people: ring(1, 3) })).toBeCloseTo(usual, 5);
  });

  it('looks further ahead the faster you go, and only ahead', () => {
    const walk = leadFor({ ...still, vx: 1.6 });
    const drive = leadFor({ ...still, vx: 12, rideM: 4 });
    expect(walk.x).toBeGreaterThan(0.5);
    expect(drive.x).toBeGreaterThan(walk.x * 3);
    expect(drive.z).toBe(0);
    expect(leadFor(still)).toEqual({ x: 0, z: 0 });
  });

  it('eases into place, comes to rest, and never lurches when you are set down elsewhere', () => {
    const cam = new CameraSense();
    let x = 0;
    let before = cam.wide;
    let biggest = 0;
    const go = (mps: number, secs: number) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        cam.step({ x: (x += mps / 60), z: 0, rideM: 4, room: null, people: [] }, 1 / 60, 'smart');
        biggest = Math.max(biggest, Math.abs(cam.wide - before));
        before = cam.wide;
      }
    };
    go(14, 5);
    expect(cam.lead.x).toBeGreaterThan(6);
    expect(cam.wide).toBeGreaterThan(1.5);
    go(0, 6);
    expect(Math.abs(cam.lead.x)).toBeLessThan(0.05);
    expect(biggest).toBeLessThan(0.02);
    expect(cam.step({ x, z: 0, rideM: 4, room: null, people: [] }, 1 / 60, 'smart')).toBe(false);
    cam.step({ x: 900, z: 40, rideM: 0, room: null, people: [] }, 1 / 60, 'smart');
    expect(cam.lead).toEqual({ x: 0, z: 0 });
  });

  it('left on steady, stays put on foot', () => {
    const cam = new CameraSense();
    for (let i = 0; i < 200; i++) cam.step({ x: i * 0.03, z: 0, rideM: 0, room: { w: 14, d: 14 }, people: ring(8, 3) }, 1 / 60, 'steady');
    expect(cam.wide).toBeCloseTo(1, 5);
    expect(cam.lead.x).toBeCloseTo(0, 5);
  });

  it('turns the side view for someone who keeps going into the picture, not for a wobble', () => {
    const c = new CornerSense();
    let turned = 0;
    for (let i = 0; i < 60; i++) turned ||= c.step(0.1, i % 2 ? 0.05 : -0.05, 5);
    expect(turned).toBe(0);
    let steps = 0;
    while (!turned && steps++ < 200) turned = c.step(0.01, -0.05, 5);
    expect(steps).toBeCloseTo(100, -1);
    // Whoever was walking away now goes on to the right.
    expect(turned).toBe(-1);
  });
});

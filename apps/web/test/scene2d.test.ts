import { describe, expect, it } from 'vitest';
import { initial, at, place, layer, key, resize, spriteIndex, readProject } from '../src/lib/scene2d/project';

describe('Scene Studio', () => {
  it('tweens spatial values, holds gestures and replaces the key at the playhead', () => {
    const p = initial(),
      keys = p.camera;
    place(keys, { ...key(10, 70, 80), angle: 50, action: 'talking' });
    expect(at(keys, 5)).toMatchObject({ x: 60, y: 65, angle: 25, action: 'idle' });
    place(keys, { ...key(10), action: 'walk' });
    expect(keys).toHaveLength(2);
    expect(at(keys, 25).action).toBe('walk');
    resize(p, 10);
    expect(p.camera).toHaveLength(1);
    expect(p.layers.every((l) => l.keys.length === 1)).toBe(true);
  });
  it('respects holds and avoids repeating endpoints on a return trip', () => {
    const l = layer(3, 'image');
    l.cols = l.count = 3;
    l.rate = 6;
    l.holds = [1, 2, 1];
    const frames = () => Array.from({ length: 7 }, (_, i) => spriteIndex(l, i / 6));
    expect(frames()).toEqual([0, 1, 1, 2, 0, 1, 1]);
    l.cycle = 'once';
    expect(frames()).toEqual([0, 1, 1, 2, 2, 2, 2]);
    l.cycle = 'ping-pong';
    expect(frames()).toEqual([0, 1, 1, 2, 1, 1, 0]);
    l.cycle = 'reverse';
    expect(frames()).toEqual([2, 1, 1, 0, 2, 1, 1]);
  });
  it('allows only embedded rasters and valid rig references and discards unknown settings', () => {
    const p = initial(),
      l = layer(3, 'image');
    p.layers.push(l);
    l.parent = 1;
    l.src = 'data:image/png;base64,AA==';
    const read = () => readProject(JSON.stringify({ ...p, apiKey: 'secret', endpoint: 'https://invalid.example' }));
    expect(read()).toEqual(p);
    l.parent = 3;
    expect(read).toThrow();
    l.parent = 1;
    for (const s of ['data:image/svg+xml;base64,AA==', 'https://invalid.example/image.png', 'blob:example']) {
      l.src = s;
      expect(read).toThrow();
    }
    p.layers.pop();
    p.camera.push(key(0));
    expect(read).toThrow();
  });
});

import { styleLibrary, modelShapes, readStylePack } from '@lifesim/images';
import { stylize } from '../src/lib/scene2d/finish';
describe('style effects', () => {
  it('retains older scenes and reconstructs portable styles', () => {
    const p = initial();
    delete p.pack;
    expect(readProject(JSON.stringify(p))).toEqual(p);
    for (const pack of styleLibrary()) {
      p.pack = pack;
      p.style = pack.base;
      expect(readProject(JSON.stringify(p))).toEqual(p);
    }
  });
  it('keeps alpha, reproduces static texture and distinct finishes, with zero strength as a bypass', () => {
    const pixels = Uint8ClampedArray.from({ length: 8 * 8 * 4 }, (_, i) => i);
    const outputs = new Set<string>();
    for (const pack of styleLibrary().filter((p) => p.finish.technique !== 'original')) {
      const draw = () => {
        const a = pixels.slice();
        stylize(a, 8, 8, pack, new Uint8Array(64));
        return a;
      };
      const out = draw();
      outputs.add(out.join(','));
      expect(out).toEqual(draw());
      for (let i = 3; i < pixels.length; i += 4) expect(out[i]).toBe(pixels[i]);
      pack.finish.strength = 0;
      expect(draw()).toEqual(pixels);
    }
    expect(outputs.size).toBe(5);
  });
});

import { modes, sceneMode } from '../src/lib/scene2d/project';
it('stores independent drawing methods and only accepts registered renderer names', () => {
  const p = initial();
  for (const mode of modes) {
    p.layers[0]!.mode = mode;
    expect(readProject(JSON.stringify(p)).layers.map((l) => l.mode)).toEqual([mode, 'model']);
    expect(sceneMode(mode)).toBe(mode);
  }
  expect(sceneMode('flat')).toBe('model');
  expect(sceneMode('unknown')).toBe('model');
  expect(() => readProject(JSON.stringify({ ...p, layers: [{ ...p.layers[0], mode: 'unknown' }] }))).toThrow();
});

it('round trips vector designs and rejects unsafe or incomplete proportions', () => {
  const p = initial();
  const pack = p.pack!;
  for (const shape of Object.values(modelShapes)) {
    pack.shape = { ...shape };
    expect(readStylePack(pack)).toEqual(pack);
    expect(readProject(JSON.stringify(p))).toEqual(p);
  }
  for (const shape of [
    null,
    {},
    { ...pack.shape, volume: Infinity },
    { ...pack.shape, eyes: '1' },
    { ...pack.shape, head: 2 },
    { ...pack.shape, taper: -1 },
  ]) {
    expect(() => readStylePack({ ...pack, shape })).toThrow();
  }
});

import { actorStyle, shaders, pixelFinish } from '../src/lib/scene2d/project';
import { ensembles } from '../src/lib/rig2d/vector-parts';
it('remembers styles independently and accepts earlier scenes without parts and shaders', () => {
  const p = initial();
  const old = JSON.parse(JSON.stringify(p));
  delete old.layers[0].parts;
  delete old.layers[0].shader;
  delete old.layers[0].pixelSize;
  expect(readProject(JSON.stringify(old))).toEqual(p);
  const a = p.layers[0]!;
  const [base, other] = styleLibrary();
  a.style2D = base!;
  a.style3D = other!;
  for (const shader of shaders) {
    a.shader = shader.id;
    for (const kit of Object.values(ensembles)) {
      a.parts = kit;
      const saved = readProject(JSON.stringify(p));
      const first = saved.layers[0]!;
      expect(saved).toEqual(p);
      expect(actorStyle(first)).toEqual(other);
      first.mode = 'cel';
      expect(actorStyle(first)).toEqual(base);
      expect(actorStyle(saved.layers[1])).toBeUndefined();
    }
  }
  const bad = (patch: object) => readProject(JSON.stringify({ ...p, layers: [{ ...a, ...patch }] }));
  for (const patch of [
    { shader: 'constructor' },
    { pixelSize: 1 },
    { pixelSize: '3' },
    { parts: { ...a.parts, eyes: 'typo' } },
    { parts: null },
    { style3D: {} },
    { style2D: { ...base, render: null } },
  ])
    expect(() => bad(patch)).toThrow();
});

import { eyeProjection } from '../src/lib/rig2d/eye-projection';
it('keeps both mirrored eye drawings looking forward for a neutral gaze', () => {
  for (const yaw of [-1, -0.8, -0.4, 0.4, 0.8, 1]) {
    for (const side of [-1, 1]) {
      const { offset, width } = eyeProjection(yaw, side, 0);
      expect(offset * side).toBeGreaterThan(0);
      expect(width).toBeGreaterThan(0.5);
      expect(width).toBeLessThan(1);
      const gaze = eyeProjection(yaw, side, 0.7).offset - offset;
      expect(gaze * side * Math.sign(yaw)).toBeGreaterThan(0);
    }
  }
});

it('keeps flat colors uniform in Pocket Arcade and uses one grid for a pixel finish', () => {
  const scene = initial();
  const actor = scene.layers[0]!;
  actor.mode = 'pixel';
  actor.pixelSize = 3;
  const arcade = styleLibrary().find((s) => s.label === 'Pocket Arcade')!;
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < 64; i++) data.set([48, 112, 80, 255], i * 4);
  stylize(data, 8, 8, arcade, new Uint8Array(64));
  expect(new Set(new Uint32Array(data.buffer)).size).toBe(1);
  expect(pixelFinish(actor, arcade)).toBe(true);
  actor.style2D = arcade;
  expect(pixelFinish(actor)).toBe(true);
  actor.style2D.finish.strength = 0;
  expect(pixelFinish(actor)).toBe(false);
  expect(readProject(JSON.stringify(scene)).layers[0]?.pixelSize).toBe(3);
});

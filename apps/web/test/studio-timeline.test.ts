import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { StudioDocument } from '../src/lib/studio/document';
import { characterRegistry, axes, prefix } from '../src/lib/studio/character';
import { Registry } from '../src/lib/studio/registry';
import { readClip, exportClip, sample, clock, appendClip, insertKey, tween, defaultPlayback, type Timeline } from '../src/lib/studio/timeline';
import { captureKey, framePatch, legacyClip, readAppearance } from '../src/lib/studio/appearance';
import { readSequence, writeSequence, readSceneTrack } from '../src/lib/rig3d/scene-file';
import { createSceneTimelinePlayer } from '../src/lib/rig3d/scene-interaction';
import type { Rig3DInstance } from '../src/lib/rig3d/rig3d-types';

const reg = characterRegistry([]);
const file = (name: string) => JSON.parse(readFileSync(new URL('../../../examples/body-mods/' + name + '.timeline.json', import.meta.url), 'utf8'));
const outfit = () => readClip(file('outfit'), reg);
const fit = prefix + 'garmentEasePct';
const style = prefix + 'topStyle';
const scene = {
  id: 'example',
  title: 'Scenes',
  loop: false,
  keyframes: [
    { id: 'one', label: 'First', durationSec: 1, expression: 'calm' },
    { id: 'two', label: 'Second', durationSec: 3, expression: 'happy' },
  ],
};
describe('Shared appearance timeline', () => {
  it('maps uneven intervals, overshoot, reverse and looping to the same ruler', () => {
    const line = outfit(),
      t = clock(line);
    expect(t.starts).toEqual([0, 1, 4]);
    for (const i of [0, 0.2, 1, 1.5, 2]) expect(t.position(t.time(i))).toBeCloseTo(i);
    expect(t.advance(2, 3.5, -1)).toEqual({ position: 0.5, done: false });
    expect(t.advance(1, 8, 1)).toEqual({ position: 2, done: true });
    line.playback.loop = true;
    expect(t.advance(0, 8.5, 1)).toEqual({ position: 0.5, done: false });
    expect(t.advance(0, 0.75, -1).position).toBeCloseTo(1.75);
  });
  it('respects held choices, discrete steps, muted and missing tracks', () => {
    const line = outfit();
    expect(sample(line, 0.5, reg)).toMatchObject({ [fit]: 6, [style]: 'tee' });
    expect(sample(line, 1, reg)[style]).toBe('hoodie');
    expect(tween(5, 25, 0.28, 'linear', 5, 5)).toBe(10);
    expect(tween(false, true, 0.5, 'smooth')).toBe(true);
    line.playback.tracks[fit] = 'off';
    delete line.points[0]!.fields[style];
    expect(sample(line, 0.7, reg)[fit]).toBeUndefined();
    expect(sample(line, 0.7, reg)[style]).toBeUndefined();
    expect(() => sample(line, NaN, reg)).toThrow();
  });
  it('restores an inherited value and leaves unrelated fields alone', () => {
    const start = { [style]: 'tee' };
    expect(framePatch({ [fit]: 0 }, start, { [fit]: 0 }, { ...start, [fit]: 23 })).toStrictEqual({ [fit]: undefined });
    expect(framePatch({ [fit]: 2 }, start, { [fit]: 0 }, start)).toStrictEqual({ [fit]: 2 });
  });
  it('round trips all axes, named choices and seeded defaults without identity or traits', () => {
    const look = { hairStyle: 'long', topStyle: 'hoodie', heightPct: '108' };
    const key = captureKey('First', reg, { look, fields: {}, traits: { bodyFrame: 'curvy' } }, rigPaletteFromVisualSpec(look), []);
    for (const k of axes) expect(key.fields[prefix + k]).toEqual(expect.any(Number));
    expect(key.fields[style]).toBe('hoodie');
    expect(key.fields[prefix + 'hairBack']).toBeTruthy();
    expect(key.fields['lifesim.trait.bodyFrame']).toBeUndefined();
    const line = { points: [key], playback: { ...defaultPlayback(), tracks: { [fit]: 'late' as const } } };
    expect(readClip(JSON.parse(JSON.stringify(exportClip(line, reg))), reg)).toEqual(line);
    const old = legacyClip(line, reg, []);
    expect(readAppearance(old, reg, []).playback).toEqual(line.playback);
    delete old.points[0]!.shape.heightPct;
    const legacy = readAppearance({ ...old, version: 1 }, reg, []).points[0]!;
    expect(legacy.fields[prefix + 'heightPct']).toBeUndefined();
    expect(legacy.fields[style]).toBeUndefined();
  });
  it('migrates versioned provider data and strips private tracks and settings', () => {
    const r = new Registry(),
      id = 'test.mod:size';
    const unregister = r.register({
      id,
      owner: 'test.mod',
      type: 'number',
      version: 2,
      default: 10,
      animatable: true,
      label: 'Size',
      category: 'Test',
      private: true,
      migrate: (v) => Number(v) * 2,
    });
    const line: Timeline = { points: [{ label: 'A', fields: { [id]: 12 } }], playback: { ...defaultPlayback(), tracks: { [id]: 'smooth' } } };
    expect(JSON.stringify(exportClip(line, r))).not.toContain(id);
    const data = exportClip(line, r, true);
    expect(readClip(data, r)).toEqual(line);
    data.versions[id] = 1;
    expect(readClip(data, r).points[0]!.fields[id]).toBe(24);
    unregister();
    expect(() => readClip(data, r)).toThrow(/unavailable/);
  });
  it.each([
    { seconds: 0 },
    { label: 123 },
    { fields: { [fit]: 200 } },
    { fields: { [style]: 'invalid' } },
    { fields: { 'lifesim.trait.bodyFrame': 'abc' } },
    { fields: { 'mod.test:missing': 1 } },
  ])('rejects invalid keys %j', (bad) => {
    const data = file('fit');
    Object.assign(data.points[1], bad);
    expect(() => readClip(data, reg)).toThrow();
  });
  it('rejects incompatible files, missing extensions and overflow before append', () => {
    expect(() => readClip(file('companion'), reg)).toThrow(/unavailable/);
    const data = file('fit');
    expect(() => readClip({ ...data, versions: { [fit]: 999 } }, reg)).toThrow();
    data.playback.tracks[fit] = 'invalid';
    expect(() => readClip(data, reg)).toThrow();
    const line = outfit(),
      full = { ...line, points: Array(32).fill(line.points[0]) };
    expect(() => appendClip(full, line)).toThrow();
    expect(() => insertKey(full, 0, line.points[0]!)).toThrow();
    expect(full.points).toHaveLength(32);
  });
  it('groups line and pose edits with validated patches without serializing transient state', () => {
    const d = new StudioDocument(reg),
      first = outfit(),
      last = readClip(file('fit'), reg);
    let line = first;
    const set = (v: Timeline) => (line = v);
    expect(() => d.editState('Invalid', first, last, set, { [fit]: 101 })).toThrow();
    expect(line).toBe(first);
    d.editState('Swap', first, last, set, { [fit]: 64 });
    expect(d.history.undo).toBe(1);
    expect(d.current).toEqual({ [fit]: 64 });
    expect(line).toBe(last);
    d.undo();
    expect(d.current).toEqual({});
    expect(line).toBe(first);
    d.redo();
    expect(line).toBe(last);
    d.begin('Keep');
    for (let i = 0; i <= 100; i++) d.preview(sample(last, i / 100, reg));
    d.cancel();
    expect(d.current[fit]).toBe(64);
    expect(d.history.undo).toBe(1);
  });
});
describe('Pose transport', () => {
  it('seeks in seconds, resumes from a pause and reapplies on rig replacement', () => {
    const setExpression = vi.fn(),
      rig = { setExpression } as unknown as Rig3DInstance;
    const t = createSceneTimelinePlayer(scene);
    t.play();
    expect(t.step(1.3, rig).elapsedInStep).toBeCloseTo(0.3);
    expect(setExpression).toHaveBeenCalledWith('happy');
    t.pause();
    t.step(0.2, rig);
    expect(t.time()).toBeCloseTo(1.3);
    t.seek(2, rig);
    expect(setExpression).toHaveBeenCalledTimes(1);
    t.seek(2, { ...rig });
    expect(setExpression).toHaveBeenCalledTimes(2);
    t.resume();
    expect(t.step(3, rig).playing).toBe(false);
    expect(t.time()).toBe(4);
    t.setTrack({ ...scene, loop: true });
    t.play();
    expect(t.step(8.4, rig).activeIndex).toBe(0);
    expect(t.time()).toBeCloseTo(0.4);
    t.stop();
    expect(t.time()).toBe(0);
  });
  it('imports legacy pose files and combined files with follow settings', () => {
    expect(readSequence(writeSequence(scene, reg), reg)).toEqual({ sequence: scene });
    expect(readSequence(writeSequence(scene, reg, outfit(), true), reg)).toEqual({ sequence: scene, line: outfit(), follow: true });
    expect(() =>
      readSequence(JSON.stringify({ format: 'lifesim.sequence', version: 1, follow: true, sequence: scene, appearance: file('companion') }), reg),
    ).toThrow();
  });
  it.each([{ id: 'two' }, { durationSec: 0 }, { animation: { oral: { speechText: {} } } }, { poseId: 'constructor' }, { furnitureId: 'unknown' }])(
    'guards invalid pose data %j',
    (patch) => {
      expect(() => readSceneTrack({ ...scene, keyframes: [{ ...scene.keyframes[0], ...patch }, scene.keyframes[1]] })).toThrow();
    },
  );
});

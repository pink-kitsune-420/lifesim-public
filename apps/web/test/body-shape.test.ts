import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec, type AnatomyModExtension } from '@lifesim/bundled';
import {
  captureShape,
  editFields,
  shapeAt,
  readTimeline,
  readProgression,
  advancePosition,
  defaultPlayback,
  progress,
  limits,
} from '../src/lib/body-shape';
import { buildProceduralAnimeRig, resolveMorphWeights, resolveStyleProfile } from '../src/lib/rig3d';
import { render } from './port-test-utils';
import type { SkinnedMesh } from 'three';
const make = (n: number, frame = 31, pec = 40, topStyle = 'tee') =>
  rigPaletteFromVisualSpec(
    { chestStyle: 'balanced', chestContourPct: String(n), frameBlendPct: String(frame), pectoralPct: String(pec), topStyle },
    { age: 28, pronouns: 'they/them' },
  );
const rigWeights = (p: ReturnType<typeof make>) => resolveMorphWeights(p, render, resolveStyleProfile(render));

describe('independent visual controls', () => {
  it('keeps the frame fixed and resolves a real midpoint', () => {
    const p = make(50);
    expect(p.chestStyle).toBe('subtle');
    expect(rigWeights(p).breast_cup).toBeCloseTo(0);
    const weights = Array.from({ length: 101 }, (_, i) => rigWeights(make(i)));
    for (let i = 1; i < weights.length; i++) {
      expect(weights[i]!.breast_cup!).toBeGreaterThan(weights[i - 1]!.breast_cup!);
      expect(weights[i]!.gender_female).toBe(0.31);
    }
    for (const pronouns of ['she/her', 'he/him', 'they/them']) expect(rigWeights({ ...p, pronouns })).toEqual(rigWeights(p));
  });
  it('never stalls at the lower bound, across every size and contour pair', () => {
    const pal = make(0);
    for (let size = 75; size <= 135; size++) {
      let previous = -Infinity;
      for (let i = 0; i <= 100; i++) {
        const w = rigWeights({ ...pal, chestScale: size / 100, chestContourPct: i }).breast_cup!;
        expect(w).toBeGreaterThan(previous);
        previous = w;
      }
    }
  });
  it.each(['tee', 'tank', 'hoodie', 'basewear'])('moves and restores the fitted %s during edits', (style) => {
    const pal = make(20, -40, 10, style);
    if (style === 'basewear') pal.dressState = 'basewear';
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const geo = (rig.root.getObjectByName(style === 'basewear' ? 'underwear_top' : 'torso_clothing') as SkinnedMesh).geometry;
      const pos = geo.getAttribute('position').array;
      const before = pos.slice();
      for (const change of [
        { pectoralPct: 85 },
        { chestContourPct: 85 },
        { ribWidthPct: 90 },
        { ribDepthPct: 90 },
        { bellySoftnessPct: 85 },
        { abdominalPct: 100 },
      ]) {
        expect(rig.previewPalette!({ ...pal, ...change })).toBe(true);
        const max = Array.from(pos, (v, i) => Math.abs(v - before[i]!)).reduce((a, b) => Math.max(a, b), 0);
        expect(max).toBeGreaterThan(0.003);
        expect(rig.previewPalette!(pal)).toBe(true);
        expect(pos).toEqual(before);
      }
    } finally {
      rig.dispose();
    }
  });
  it('keeps structural defaults out of numeric drags', () => {
    const ext: AnatomyModExtension = {
      id: 'mod',
      label: 'Mod',
      fields: [
        { key: 'size', label: 'Size', kind: 'slider' },
        { key: 'layout', label: 'Layout', kind: 'select', options: [{ id: 'original', label: 'Original' }] },
      ],
      shapeSteps: { key: 'style', fields: ['size'], choices: [] },
      preserveShapeDefaults: () => ({ layout: 'original' }),
    };
    const values = { 'mod:size': 50 };
    expect(editFields([ext], {}, values, make(0), {}).values).toEqual(values);
  });
  it('restores and blends only the listed fields, including after round trip', () => {
    const exts: AnatomyModExtension[] = [
      {
        id: 'example',
        label: 'Example',
        fields: [
          { key: 'style', kind: 'select', label: 'Style', options: [{ id: 'round', label: 'Round' }] },
          { key: 'width', kind: 'slider', label: 'Width', min: 0, max: 100 },
        ],
        shapeSteps: {
          key: 'style',
          fields: ['style', 'width'],
          choices: [{ id: 'round', label: 'Round', description: 'Round', contour: 70, values: { width: 70 } }],
        },
      },
    ];
    const start = { 'example:width': 20, other: 'private' };
    const edit = editFields(exts, start, { ...start, 'example:style': 'round' }, make(10), {});
    expect(edit.look.chestContourPct).toBe('70');
    const rows = [captureShape('A', make(10), exts, start, {}), captureShape('B', make(70), exts, edit.values, {})];
    const encoded = JSON.stringify({ version: 1, points: rows });
    expect(encoded).not.toContain('private');
    const loaded = readTimeline(JSON.parse(encoded), exts);
    expect(loaded).toEqual(rows);
    expect(shapeAt(loaded, 0.5, exts, start, make(10))).toMatchObject({
      look: { chestContourPct: '40' },
      values: { 'example:width': 45, other: 'private' },
    });
    expect(shapeAt(loaded, 0, exts, edit.values, make(70)).values).toEqual(start);
    expect(() => readTimeline(JSON.parse(encoded), [])).toThrow();
    expect(() => readTimeline(JSON.parse(encoded.replace('"frameBlendPct":31', '"frameBlendPct":999')), exts)).toThrow();
  });
});

describe('whole-body progression', () => {
  const p = make(0);
  const start = captureShape('Start', p, [], {}, {});
  const end = captureShape('Finish', { ...make(100), heightScale: 1.14, abdominalPct: 100, ribWidthPct: 80, jawWidthScale: 1.2 }, [], {}, {});
  const playback = {
    seconds: 2,
    loop: false,
    tracks: { heightPct: 'off', chestContourPct: 'late', abdominalPct: 'early', ribWidthPct: 'hold', jawWidthPct: 'smooth' },
  } as const;
  const file = { version: 2, playback, points: [start, end] };
  it('evaluates independent curves from either direction, with no feedback from prior frames', () => {
    const loaded = readProgression(JSON.parse(JSON.stringify(file)), []);
    expect(loaded.playback).toEqual(playback);
    const sample = (t: number) => shapeAt(loaded.points, t, [], {}, p, loaded.playback.tracks).look;
    expect(sample(0.5)).toMatchObject({ chestContourPct: '25', abdominalPct: '75', ribWidthPct: '0', jawWidthPct: '110' });
    expect(sample(1).heightPct).toBeUndefined();
    expect(sample(1).ribWidthPct).toBe('80');
    const forward = Array.from({ length: 101 }, (_, i) => sample(i / 100));
    for (let i = 100; i >= 0; i--) expect(sample(i / 100)).toEqual(forward[i]);
    expect(progress(0.25, 'smooth')).toBeCloseTo(0.15625);
  });
  it('stops at either end and preserves fractional time at loop boundaries', () => {
    expect(advancePosition(0.1, 1, -1, 3, playback)).toEqual({ position: 0, done: true });
    expect(advancePosition(2.9, 1, 1, 3, playback)).toEqual({ position: 3, done: true });
    expect(advancePosition(0.1, 1, -1, 3, { ...playback, loop: true }).position).toBeCloseTo(2.6);
    expect(advancePosition(2.9, 1, 1, 3, { ...playback, loop: true }).position).toBeCloseTo(0.4);
  });
  it('keeps unknown proportions intact on v1 import and rejects malformed settings', () => {
    const legacy = JSON.parse(JSON.stringify({ ...file, version: 1 }));
    delete legacy.points[0].shape.heightPct;
    const loaded = readProgression(legacy, []);
    expect(loaded.playback).toEqual(defaultPlayback());
    expect(shapeAt(loaded.points, 0, [], {}, p).look.heightPct).toBeUndefined();
    for (const patch of [
      { seconds: 0 },
      { seconds: Infinity },
      { loop: 1 },
      { tracks: { jawWidthPct: 'unknown' } },
      { tracks: { identity: 'early' } },
      { tracks: { constructor: 'off' } },
    ])
      expect(() => readProgression({ ...file, playback: { ...playback, ...patch } }, [])).toThrow();
    for (const [key, [, hi]] of Object.entries(limits))
      expect(() => readTimeline({ ...file, points: [{ ...start, shape: { ...start.shape, [key]: hi + 1 } }] }, [])).toThrow();
  });
  it('allows opt-in mod sliders while excluding free text and unregistered keys', () => {
    const ext: AnatomyModExtension = {
      id: 'test',
      label: 'Ears',
      fields: [
        { key: 'size', label: 'Size', kind: 'slider', progression: true, defaultValue: 10 },
        { key: 'notes', label: 'Notes', kind: 'text', progression: true },
      ],
    };
    const point = (n: number) => captureShape('', p, [ext], { 'test:size': n, 'test:notes': 'private', identity: 'private' }, {});
    const data = { ...file, points: [point(20), point(80)] };
    expect(JSON.stringify(data)).not.toContain('private');
    expect(shapeAt(readTimeline(data, [ext]), 0.5, [ext], {}, p).values).toEqual({ 'test:size': 50 });
    expect(() => readTimeline(data, [])).toThrow();
  });
  it('separates torso relief from the frame and attenuates it with local and overall fat', () => {
    const base = rigWeights(p);
    const lean = rigWeights({ ...p, abdominalPct: 100, bodyFatPct: 12, muscleTonePct: 80 });
    const soft = rigWeights({ ...p, abdominalPct: 100, bodyFatPct: 36, muscleTonePct: 80, bellySoftnessPct: 80 });
    expect(lean.abdominal!).toBeGreaterThan(soft.abdominal!);
    expect(soft.belly_softness).toBe(0.8);
    for (const key of ['gender_female', 'breast_cup', 'pectoral', 'hip_wide', 'shoulders_broad', 'jaw_width']) expect(soft[key]).toBe(base[key]);
  });
});

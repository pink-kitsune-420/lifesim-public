import { describe, expect, it } from 'vitest';
import * as face from '../src/lib/rig2d/animal-face-2d';
import { hidesHumanEars, muzzleOutline, muzzleSpecFor } from '../src/lib/rig2d/animal-face-2d';

const span = (points: readonly (readonly [number, number])[]) => {
  const xs = points.map((p) => p[0]);
  return { min: Math.min(...xs), max: Math.max(...xs) };
};

describe('2D animal muzzles', () => {
  it('gives the furred, scaled and long-faced heads a muzzle and leaves human faces alone', () => {
    for (const head of ['muzzle-canine', 'muzzle-feline', 'muzzle-equine', 'snout-reptilian', 'snout-draconic', 'werewolf', 'mouse'])
      expect(muzzleSpecFor(head), head).not.toBeNull();
    for (const head of ['human', 'kemonomimi', 'beak-avian', 'avian-face', 'elf']) expect(muzzleSpecFor(head), head).toBeNull();
  });

  it('turns with the head: centred from the front, reaching forward in profile', () => {
    const wolf = muzzleSpecFor('muzzle-canine')!;
    const front = span(muzzleOutline(wolf, 0));
    expect(front.min).toBeCloseTo(-front.max, 5);
    const profile = span(muzzleOutline(wolf, 1));
    // In profile the snout runs from the cheek to past the face outline (about x = 87 in the head frame).
    expect(profile.max).toBeGreaterThan(110);
    expect(profile.min).toBeGreaterThan(40);
    const threeQuarter = span(muzzleOutline(wolf, Math.sin(Math.PI / 4)));
    expect(threeQuarter.max).toBeGreaterThan(front.max);
    expect(threeQuarter.max).toBeLessThan(profile.max);
  });

  it('reads longer for a horse than a cat in profile', () => {
    const reach = (head: string) => span(muzzleOutline(muzzleSpecFor(head)!, 1)).max;
    expect(reach('muzzle-equine')).toBeGreaterThan(reach('muzzle-canine'));
    expect(reach('muzzle-canine')).toBeGreaterThan(reach('muzzle-feline'));
  });

  it('drops the human ear wherever animal ears are drawn, and keeps it for human-eared species', () => {
    for (const head of ['muzzle-canine', 'muzzle-feline', 'muzzle-equine', 'snout-draconic', 'kemonomimi'])
      expect(hidesHumanEars(head), head).toBe(true);
    for (const head of ['human', 'elf', 'orc', 'beak-avian']) expect(hidesHumanEars(head), head).toBe(false);
  });

  describe('seen from the front and tilted (Phase P anthro heads)', () => {
    const MUZZLED = [
      'muzzle-canine',
      'werewolf',
      'raccoon',
      'bat',
      'muzzle-feline',
      'muzzle-equine',
      'snout-reptilian',
      'snout-draconic',
      'mouse',
      'rat',
    ];
    // The portrait's eyes: y = 4..6 in the head frame, carried by the tilt at the face's depth (84).
    const eyeY = (lift: number) => 6 * Math.sqrt(1 - lift * lift) + 84 * lift;
    const extent = (points: readonly (readonly [number, number])[]) => ({
      top: Math.min(...points.map((p) => p[1])),
      bottom: Math.max(...points.map((p) => p[1])),
      reach: Math.max(...points.map((p) => p[0])),
    });

    it('runs the bridge up between the eyes from the front, past the root section', () => {
      for (const head of MUZZLED) {
        const spec = muzzleSpecFor(head)!;
        const root = spec.sections[0]!;
        const { top } = extent(muzzleOutline(spec, 0));
        // The old outline stopped at the root section, at or below the eye line (y = 4) for all but the horse.
        expect(top, head).toBeLessThan(Math.min(4 - 8, root[1] - root[3]));
        // ...and narrow there: the bridge sits between the eyes (inner corners about 18 either side).
        const bridge = muzzleOutline(spec, 0).filter((p) => p[1] < 0);
        expect(Math.max(...bridge.map((p) => Math.abs(p[0]))), head).toBeLessThan(18);
      }
    });

    it('moves depth down the screen when the camera tilts: a longer snout from above, a shorter one from below', () => {
      // A cat's or mouse's short muzzle sits almost on the face, so it foreshortens with it; the long snouts reach out.
      for (const head of ['muzzle-canine', 'werewolf', 'muzzle-equine', 'snout-reptilian', 'snout-draconic']) {
        const spec = muzzleSpecFor(head)!;
        const drop = (lift: number) =>
          extent((muzzleOutline as (s: typeof spec, t: number, l: number) => [number, number][])(spec, 0, lift)).bottom - eyeY(lift);
        expect(drop(0.5) - drop(0), head).toBeGreaterThan(4);
        expect(drop(0) - drop(-0.4), head).toBeGreaterThan(3);
      }
    });

    it('reaches past the far cheek at the three-quarter turn for the long snouts', () => {
      const t = Math.sin((28 * Math.PI) / 180);
      for (const head of ['muzzle-canine', 'muzzle-equine', 'snout-reptilian', 'snout-draconic']) {
        const spec = muzzleSpecFor(head)!;
        const cheek = face.animalJawMap(spec, t)(81, 44)[0];
        expect(extent(muzzleOutline(spec, t)).reach, head).toBeGreaterThan(cheek + 5);
      }
    });

    it('keeps the profile outline and leaves faces without a muzzle untouched', () => {
      for (const head of MUZZLED) {
        const spec = muzzleSpecFor(head)!;
        // In profile the bridge and chin are hidden: the outline is the snout's own sections.
        const tip = spec.sections[spec.sections.length - 1]!;
        const profile = extent(muzzleOutline(spec, 1));
        expect(profile.reach, head).toBeCloseTo(tip[0], 6);
        expect(profile.top, head).toBeCloseTo(Math.min(...spec.sections.map((s) => s[1] - s[3])), 6);
        expect(face.jawOutline(spec, 1), head).toBeNull();
        expect(face.cheekTufts(spec, 1, [[80, 40]]), head).toEqual([]);
      }
      for (const head of ['human', 'kemonomimi', 'elf', 'beak-avian']) {
        const map = face.animalJawMap(muzzleSpecFor(head), 0);
        for (const [x, y] of [
          [-80, 32],
          [57, 100],
          [84, 35],
          [0, -24],
        ] as const)
          expect(map(x, y), head).toEqual([x, y]);
        expect(face.cheekTufts(muzzleSpecFor(head), 0, [[80, 40]]), head).toEqual([]);
      }
    });
  });
});

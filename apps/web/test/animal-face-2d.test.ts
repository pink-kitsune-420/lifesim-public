import { describe, expect, it } from 'vitest';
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
});

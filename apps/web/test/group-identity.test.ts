import { it, expect } from 'vitest';
import { type RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { createPairPreview, pairPalettes } from '../src/lib/rig3d/pair-preview';
import { createPairDocument, DEFAULT_EXTRA_ACTORS } from '../src/lib/studio/pair';
it('matches the named partner or actor A when the generated slot changes identity', () => {
  const palettes: RigPalette[] = [];
  const look = { hairStyle: 'buzz' as const };
  const pair = createPairPreview(pairPalettes(look, 24, 'neutral', 'Rowan'), (p) => {
    palettes.push(p);
    return buildProceduralAnimeRig(p);
  });
  const doc = createPairDocument();
  const tick = (partner: 'Alex' | 'Rowan' | 'Match') =>
    pair.step(
      {
        values: doc.current,
        paused: true,
        speed: 1,
        overlay: false,
        gesture: 'custom',
        allowA: false,
        allowB: false,
        actorCount: 3,
        extraActors: [{ ...DEFAULT_EXTRA_ACTORS[0]!, partner, allow: false }],
      },
      0,
    );
  try {
    for (const name of ['Alex', 'Rowan', 'Match'] as const) {
      tick(name);
      const p = palettes.at(-1)!;
      const expected = name === 'Match' ? palettes[0]! : pairPalettes(look, 24, 'neutral', name)[1];
      expect.soft([p.hairStyle, p.hair, p.age]).toEqual([expected.hairStyle, expected.hair, expected.age]);
    }
    expect(palettes).toHaveLength(5);
  } finally {
    pair.dispose();
    doc.dispose();
  }
}, 20000);
it('preserves explicitly supplied actors through layout changes and count restoration', () => {
  const palettes: RigPalette[] = [];
  const input = pairPalettes({ hairStyle: 'buzz' }, 24, 'neutral', 'Alex');
  const fixed = pairPalettes({ hairStyle: 'curly' }, 36, 'neutral', 'Match');
  const pair = createPairPreview([...input, ...fixed], (p) => {
    palettes.push(p);
    return buildProceduralAnimeRig(p);
  });
  const doc = createPairDocument();
  try {
    for (const n of [4, 2, 4] as const) {
      const status = pair.step(
        {
          values: doc.current,
          paused: true,
          speed: 1,
          overlay: false,
          gesture: 'custom',
          allowA: false,
          allowB: false,
          actorCount: n,
          extraActors: DEFAULT_EXTRA_ACTORS,
        },
        0,
      );
      expect(status.contact).toBe(false);
      expect(palettes).toHaveLength(4);
      expect(palettes[2]).toBe(fixed[0]);
      expect(palettes[3]).toBe(fixed[1]);
    }
  } finally {
    pair.dispose();
    doc.dispose();
  }
}, 20000);

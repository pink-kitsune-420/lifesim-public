import { describe, expect, it, vi } from 'vitest';
import * as game from '@lifesim/bundled';
import {
  drawnLimbSkin,
  drawnSkin,
  drawsSkullHead,
  faceCountershade,
  footKindFor,
  paintFaceCoatMarkings2D,
  paintLimbCoatMarkings2D,
  paintRegionCoatMarkings2D,
  paintTorsoCoatMarkings2D,
  resolveCoatMarkings2D,
  withDrawnSkin,
} from '../src/lib/rig2d/species-surface-2d';

const palette = (speciesModel: string, extra: Record<string, unknown> = {}) =>
  ({
    ...game.rigPaletteFromVisualSpec({ speciesModel, coatColor: 'match-skin' } as never, { actorId: 'fixture', age: 25 } as never),
    ...extra,
  }) as game.RigPalette;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

describe('2D species surfaces follow the 3D rig', () => {
  it('paints a slime with the gel tint instead of the human tone it carries', () => {
    const slime = palette('slime-gelatinous');
    const [r, g, b] = channels(drawnSkin(slime));
    expect(b).toBeGreaterThan(r! + 60);
    expect(g).toBeGreaterThan(r!);
    expect(withDrawnSkin(slime).skin).not.toBe(slime.skin);
  });

  it('paints a skeleton in bone and leaves its head to the skull', () => {
    const skeleton = palette('skeleton');
    expect(drawnSkin(skeleton)).toBe(game.SPECIES_PIGMENTS.skeleton.base);
    expect(drawsSkullHead(skeleton)).toBe(true);
    expect(drawsSkullHead(palette('human'))).toBe(false);
  });

  it('keeps a human palette as it is', () => {
    const human = palette('human');
    expect(withDrawnSkin(human)).toBe(human);
  });

  it('puts paws, hooves and talons where 3D does, and shoes only on feet that take them', () => {
    expect(footKindFor(palette('anthro-canine'))).toBe('paw');
    expect(footKindFor(palette('anthro-feline'))).toBe('paw');
    expect(footKindFor(palette('anthro-equine'))).toBe('hoof');
    expect(footKindFor(palette('dragonkin'))).toBe('talon');
    expect(footKindFor(palette('human'))).toBe('shoe');
    expect(footKindFor(palette('human', { shoeStyle: 'barefoot' }))).toBe('bare');
    expect(footKindFor(palette('human', { dressState: 'basewear' }))).toBe('bare');
  });

  it('carries the 3D heritage signatures: decay, bark limbs, pallor', () => {
    const zombie = channels(drawnSkin(palette('zombie')));
    const human = channels(palette('human').skin);
    // Decay pulls the warm human tone toward grey-green: red barely above green, far less warm than before.
    expect(zombie[0]! - zombie[1]!).toBeLessThan(16);
    expect(zombie[0]! - zombie[1]!).toBeLessThan((human[0]! - human[1]!) / 2);
    const dryad = withDrawnSkin(palette('dryad'));
    expect(drawnLimbSkin(dryad)).not.toBe(dryad.skin);
    const bark = channels(drawnLimbSkin(dryad));
    expect(Math.max(...bark)).toBeLessThan(Math.max(...channels(dryad.skin)));
    const vampire = channels(drawnSkin(palette('vampire')));
    // Pallor: less saturated than the human tone it starts from.
    expect(Math.max(...vampire) - Math.min(...vampire)).toBeLessThan(Math.max(...human) - Math.min(...human));
    expect(drawnLimbSkin(palette('human'))).toBe(palette('human').skin);
  });

  it('countershades shark, frog and kobold faces and no others', () => {
    expect(faceCountershade(palette('anthro-shark'))?.top).toBe('#567b94');
    expect(faceCountershade(palette('anthro-frog'))).not.toBeNull();
    expect(faceCountershade(palette('kobold'))).not.toBeNull();
    expect(faceCountershade(palette('human'))).toBeNull();
    expect(faceCountershade(palette('anthro-canine'))).toBeNull();
  });
});

describe('2D coat marking pattern parity & determinism', () => {
  const motifs = ['stripe', 'flecks', 'patch', 'countershade', 'scale', 'marble', 'leaf', 'plume', 'circuit'] as const;

  function mockCtx() {
    const ops: string[] = [];
    const rec =
      (name: string) =>
      (...args: unknown[]) => {
        ops.push(`${name}:${args.map((a) => (typeof a === 'number' ? a.toFixed(2) : String(a))).join(',')}`);
      };
    const ctx = {
      save: rec('save'),
      restore: rec('restore'),
      translate: rec('translate'),
      rotate: rec('rotate'),
      scale: rec('scale'),
      beginPath: rec('beginPath'),
      closePath: rec('closePath'),
      moveTo: rec('moveTo'),
      lineTo: rec('lineTo'),
      quadraticCurveTo: rec('quad'),
      bezierCurveTo: rec('bezier'),
      ellipse: rec('ellipse'),
      arc: rec('arc'),
      fillRect: rec('fillRect'),
      fill: rec('fill'),
      stroke: rec('stroke'),
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
    } as unknown as CanvasRenderingContext2D;
    return { ctx, ops };
  }

  it('provides valid piebald/tuxedo/roan/countershade coat types for anthro-bovine and tuxedo for anthro-feline', () => {
    const bovine = game.SPECIES_COAT_TYPES['anthro-bovine'] ?? [];
    expect(bovine.map((t) => t.id)).toEqual(expect.arrayContaining(['holstein', 'belted', 'roan', 'highland']));
    expect(bovine.some((t) => t.pattern === 'patch')).toBe(true);
    expect(bovine.some((t) => t.pattern === 'flecks')).toBe(true);
    expect(bovine.some((t) => t.pattern === 'countershade')).toBe(true);

    const feline = game.SPECIES_COAT_TYPES['anthro-feline'] ?? [];
    expect(feline.some((t) => t.id === 'tuxedo' && t.pattern === 'patch')).toBe(true);
  });

  it('resolves deterministic markings, honours none, and skips upper-body human skin on split-body species', () => {
    const style = game.resolveArtStyle('semi-realistic-anime');
    const tiger = palette('anthro-feline', {
      actorId: 'det-a',
      coatColor: 'species-palette',
      speciesPigment: { base: '#ce8951', accent: '#5c3334', motif: 'stripe' },
    });
    const m1 = resolveCoatMarkings2D(tiger, style);
    const m2 = resolveCoatMarkings2D(tiger, style);
    expect(m1).not.toBeNull();
    expect(m1).toEqual(m2);

    const plain = palette('anthro-feline', {
      coatColor: 'species-palette',
      speciesPigment: { base: '#2a2830', accent: '#4a4652', motif: 'none' },
    });
    expect(resolveCoatMarkings2D(plain, style)).toBeNull();

    const centaurDefault = palette('centaur', {
      coatColor: 'species-palette',
      upperSkin: { skin: '#d6a586', skinShade: '#b88264' },
      speciesPigment: { base: '#c58c65', accent: '#78452e', motif: 'flecks' },
    });
    expect(resolveCoatMarkings2D(centaurDefault, style)).toBeNull();

    const centaurMarked = { ...centaurDefault, coatColor: 'species-markings' as const };
    expect(resolveCoatMarkings2D(centaurMarked, style)?.motif).toBe('flecks');
  });

  it('paints non-empty, deterministic geometry across face, torso, limbs, and species regions for all 9 motifs', () => {
    const style = game.resolveArtStyle('soft-anime-cel');
    for (const motif of motifs) {
      const pal = palette('anthro-feline', {
        actorId: `motif-${motif}`,
        coatColor: 'species-palette',
        speciesPigment: { base: '#ce8951', accent: '#5c3334', motif },
      });
      const spec = resolveCoatMarkings2D(pal, style)!;
      expect(spec.motif).toBe(motif);

      const run = () => {
        const { ctx, ops } = mockCtx();
        paintFaceCoatMarkings2D(ctx, spec, { yaw: 0.25, scale: 0.4, isMuzzled: true });
        paintTorsoCoatMarkings2D(ctx, spec, {
          cx: 100,
          shY: 50,
          waistY: 100,
          hipY: 130,
          crotchY: 150,
          shHalf: 24,
          hipHalf: 22,
          yaw: 0.25,
          isBackView: false,
        });
        paintLimbCoatMarkings2D(ctx, spec, { ax: 40, ay: 60, bx: 36, by: 105, ex: 34, ey: 150, radius: 10, isLeg: false, side: 'l', yaw: 0.25 });
        paintRegionCoatMarkings2D(ctx, spec, { x: -20, y: 0, w: 40, h: 30, yaw: 0.25 });
        return ops;
      };

      const a = run();
      const b = run();
      expect(a.length, motif).toBeGreaterThan(8);
      expect(a, `${motif} must be deterministic`).toEqual(b);
      expect(
        a.some((op) => op.startsWith('fill:') || op.startsWith('stroke:')),
        motif,
      ).toBe(true);
    }
    // Unused import guard for vitest environments that tree-shake differently.
    expect(typeof vi.fn).toBe('function');
  });
});

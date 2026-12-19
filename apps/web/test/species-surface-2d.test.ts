import { describe, expect, it } from 'vitest';
import * as game from '@lifesim/bundled';
import { drawnLimbSkin, drawnSkin, drawsSkullHead, faceCountershade, footKindFor, withDrawnSkin } from '../src/lib/rig2d/species-surface-2d';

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

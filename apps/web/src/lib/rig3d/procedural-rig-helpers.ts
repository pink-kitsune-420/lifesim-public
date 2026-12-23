import { buildCharacterRamps, type RigPalette, type SkinUndertoneId } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type * as THREE from 'three';
import { createPbrEyeMaterial } from './universal-human-material';
import type { RigStyleProfile } from './style-profile';

export interface RigEyePackResult {
  material: THREE.Material;
  map: THREE.Texture;
  colors: ReturnType<typeof buildCharacterRamps>;
  pattern: string | undefined;
  shape: string | undefined;
}

/** Build a tracked PBR eye material pack with optional heterochromia tint/pattern/shape overrides. */
export function buildRigEyePack(opts: {
  pal: RigPalette;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  ramps: ReturnType<typeof buildCharacterRamps>;
  pumpFlush: number;
  pupilScale: number;
  defaultPattern: string | undefined;
  design?: string;
  tint?: string;
  shape?: string;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
}): RigEyePackResult {
  const pattern = opts.design && opts.design !== 'inherit' ? opts.design : opts.defaultPattern;
  const colors =
    opts.tint && /^#[a-f0-9]{6}$/i.test(opts.tint)
      ? buildCharacterRamps(
          { ...opts.pal, eyeColor: opts.tint },
          (opts.pal.skinUndertone as SkinUndertoneId | undefined) ?? 'neutral',
          opts.render,
          opts.pumpFlush,
        )
      : opts.ramps;
  const pack = createPbrEyeMaterial(colors, opts.render, opts.profile, opts.pupilScale, opts.pal.faceArchetype, pattern, opts.shape);
  opts.trackMat(pack.material);
  opts.trackTex(pack.map);
  return { ...pack, colors, pattern, shape: opts.shape };
}

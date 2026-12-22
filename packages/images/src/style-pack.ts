import { artStylePresets, resolveArtStyle, type ArtStyleId, type ArtStylePreset, type ArtStyleSetting, type ArtStyleRender } from './art-style';

export const techniques = ['original', 'cel', 'halftone', 'wash', 'duotone', 'pixel'] as const;
type Base = Exclude<ArtStyleId, 'custom'>;
// Shared vector model proportions. The drawing medium controls the surface treatment.
export const modelControls = [
  ['head', 'Head size', 0.88, 1.34],
  ['roundness', 'Cheek fullness', 0, 1],
  ['eyes', 'Eye openness', 0.6, 1.5],
  ['volume', 'Hair volume', 0.8, 1.35],
  ['taper', 'Limb taper', 0, 1],
] as const;
export type ModelShape = Record<(typeof modelControls)[number][0], number>;
export const modelShapes = {
  'Studio anime': { head: 1.1, roundness: 0.32, eyes: 1.08, volume: 1.05, taper: 0.57 },
  'Round cartoon': { head: 1.28, roundness: 0.98, eyes: 1.4, volume: 1.18, taper: 0.89 },
  'Graphic novel': { head: 1.01, roundness: 0.08, eyes: 0.72, volume: 0.89, taper: 0.16 },
  Natural: { head: 0.96, roundness: 0.47, eyes: 0.79, volume: 0.96, taper: 0.4 },
} satisfies Record<string, ModelShape>;
export const modelDefaults = modelShapes['Studio anime'];
export interface StylePack {
  shape?: ModelShape;
  format: 'lifesim-style-v1';
  base: Base;
  label: string;
  render: ArtStyleRender;
  ai: ArtStylePreset['ai'];
  finish: {
    technique: (typeof techniques)[number];
    strength: number;
    paper: string;
    includeBackdrop: boolean;
    pixelSize: 1 | 2 | 3 | 4;
  };
}

// Each module copies only its own controls. Style files contain values, never renderer code.
export const styleModules = {
  Ink: ['line', 'lineColor'],
  Lighting: ['shading', 'cel', 'rimLight', 'rimColor'],
  Face: ['eyeScale', 'lashes', 'irisGradient', 'catchlights', 'blush', 'nose'],
  Hair: ['hairSheen', 'hairStrands'],
  Color: ['saturation', 'warmth', 'texture', 'backdrop'],
} as const;

export function fromSetting(setting: ArtStyleSetting): StylePack {
  const { label, render, ai } = resolveArtStyle(setting);
  return {
    format: 'lifesim-style-v1',
    base: setting.id === 'custom' ? (setting.custom?.base ?? 'semi-realistic-anime') : setting.id,
    label,
    render,
    ai,
    finish: { technique: 'original', strength: 0.85, paper: '#fff1ce', includeBackdrop: true, pixelSize: 2 },
  };
}
export function packSetting(pack: StylePack): ArtStyleSetting {
  const renderStyleId = pack.render.renderStyleId;
  return {
    id: 'custom',
    ...(renderStyleId ? { renderStyleId } : {}),
    custom: { base: pack.base, label: pack.label, render: { ...pack.render }, ai: { ...pack.ai } },
  };
}
export function moduleFrom(pack: StylePack, group: keyof typeof styleModules, source: StylePack) {
  for (const k of styleModules[group]) Object.assign(pack.render, { [k]: source.render[k] });
}
export function readStylePack(input: unknown): StylePack {
  const error = () => {
    throw Error('Choose a LifeSim style file with valid colors, settings and prompts.');
  };
  const raw = input as StylePack;
  if (raw?.format !== 'lifesim-style-v1' || !artStylePresets().some((s) => s.id === raw.base) || !raw.render || !raw.ai || !raw.finish)
    return error();
  // Older pixel finishes used a fixed four-pixel grid. Preserve their framing.
  const { technique, strength, paper, includeBackdrop, pixelSize = technique === 'pixel' ? 4 : 2 } = raw.finish;
  if (
    !techniques.includes(technique) ||
    ![1, 2, 3, 4].includes(pixelSize) ||
    typeof strength !== 'number' ||
    !Number.isFinite(strength) ||
    strength < 0 ||
    strength > 1 ||
    typeof paper !== 'string' ||
    !/^#[a-f0-9]{6}$/i.test(paper) ||
    typeof includeBackdrop !== 'boolean'
  )
    return error();
  const safe = fromSetting(packSetting(raw));
  if (!safe.label || safe.label !== raw.label) return error();
  for (const [key, v] of Object.entries(safe.render)) if (raw.render[key as keyof ArtStyleRender] !== v) return error();
  for (const [key, v] of Object.entries(safe.ai)) if (raw.ai[key as keyof StylePack['ai']] !== v) return error();
  if (raw.shape !== undefined) {
    if (!raw.shape || typeof raw.shape !== 'object') return error();
    const shape = { ...modelDefaults };
    for (const [k, , min, max] of modelControls) {
      const v = raw.shape[k];
      if (!Number.isFinite(v) || v < min || v > max) return error();
      shape[k] = v;
    }
    safe.shape = shape;
  }
  return { ...safe, finish: { technique, strength, paper, includeBackdrop, pixelSize } };
}
export function styleLibrary(): StylePack[] {
  const packs = artStylePresets().map((s) => fromSetting({ id: s.id }));
  const add = (
    base: Base,
    label: string,
    technique: StylePack['finish']['technique'],
    strength: number,
    paper: string,
    render: Partial<ArtStyleRender>,
    prompt: string,
  ) => {
    const p = fromSetting({ id: base });
    p.label = label;
    Object.assign(p.render, render);
    p.finish = { technique, strength, paper, includeBackdrop: true, pixelSize: 2 };
    p.ai.positive = prompt;
    packs.push(p);
  };
  add(
    'semi-realistic-anime',
    'Golden Hour',
    'cel',
    0.76,
    '#ffdfad',
    { line: 1.2, lineColor: '#39263e', rimLight: 0.86, rimColor: '#ffdda3', cel: true, shading: 0.8, hairSheen: 0.94, saturation: 1.09 },
    'Painted anime film still, luminous amber edges, layered cel shadows, plum outlines, expressive eyes and flowing hair, grounded proportions',
  );
  add(
    'semi-realistic-illustrated',
    'Indigo Press',
    'halftone',
    0.94,
    '#ffe8be',
    { line: 1.5, lineColor: '#182044', cel: true, shading: 0.94, texture: 0.8, rimColor: '#fff1d2' },
    'Graphic novel printed on cream paper, indigo brush contours, bold planes of color, fine halftone shadow dots',
  );
  add(
    'painterly-cozy',
    'Rosewater',
    'wash',
    0.87,
    '#ffe4d3',
    { line: 0.52, lineColor: '#763844', shading: 0.62, texture: 0.7, rimColor: '#ffe8ba', hairStrands: 6 },
    'Delicate rose watercolor, luminous translucent washes, sienna pencil contours, warm textured paper',
  );
  add(
    'semi-realistic-illustrated',
    'Midnight Ink',
    'duotone',
    1,
    '#fff0cd',
    { line: 1.42, lineColor: '#13233e', cel: true, texture: 0.52, shading: 0.95 },
    'Two-color woodcut in midnight blue ink on ivory paper, sharp silhouettes, directional hatching',
  );
  add(
    'soft-anime-cel',
    'Pocket Arcade',
    'pixel',
    1,
    '#ffddb0',
    { line: 1.58, lineColor: '#221f46', shading: 0.86, saturation: 1.17, texture: 0.2 },
    'Hand-pixeled 16-bit fantasy game sprite art, crisp pixels, clustered highlights, selective outlines, limited vibrant palette',
  );
  return packs;
}

import { resolveArtStyle, type ArtStyleSetting, type ArtStyleId } from '@lifesim/bundled';
import type { ImageRequest } from '@lifesim/images';
import { raster, type ActorMode } from './project';
import { canvas, decode } from './renderer';

export const roles = { backdrop: 'Backdrop', prop: 'Cutout', sheet: 'Sprite sheet', part: 'Puppet part' };
export type Role = keyof typeof roles;
export type Artwork = { src: string; name: string; role: Role; count: number; cols: number; rows: number; chroma: number };
const modePrompt: Record<ActorMode, string> = {
  paint: 'Soft painted modeling, luminous color gradients, subtle brushwork and edges defined by light.',
  cel: 'Anime cel drawing with clean contours, crisp angular shadow shapes and bold highlights.',
  paper: 'Cut paper collage, overlapping geometric shapes, flat colored paper, layered edges and brass fasteners.',
  pixel: 'Pixel art, crisp square pixels on a consistent grid, limited palette, grouped highlights, one-pixel silhouette edges.',
  ink: 'Ink illustration with expressive tapered linework and clean curves.',
  model: 'Orthographic 3D rendering, natural material shading, soft warm edge light.',
};
export function requestFor(
  role: Role,
  subject: string,
  style: ArtStyleSetting | ArtStyleId,
  seed: number,
  cloudFormat: boolean,
  init?: string,
  mode?: ActorMode,
): ImageRequest {
  const { ai: art, render } = resolveArtStyle(style);
  const direction =
    typeof style === 'object' && style.id === 'custom'
      ? [
          render.line < 0.2 ? 'minimal contours' : (render.line >= 1.3 ? 'bold' : 'fine') + ' ' + render.lineColor + ' contour ink',
          render.cel ? 'crisp shadow planes' : 'blended shading',
          render.rimLight > 0.45 ? 'edge light ' + render.rimColor : '',
          role !== 'backdrop' && render.eyeScale >= 1.32 ? 'expressive large eyes on characters' : '',
          role !== 'backdrop' && render.hairSheen > 0.8 ? 'glossy hair highlights on characters' : '',
          render.warmth > 0.08 ? 'warm palette' : render.warmth < -0.08 ? 'cool palette' : '',
        ]
          .filter(Boolean)
          .join(', ')
      : '';
  const task = {
    backdrop: 'Wide landscape background for a side-on animated scene, clear walkable space in the lower quarter. No people, no typography.',
    prop: 'One isolated object or fully clothed adult character. Complete silhouette, centered, generous clear margin.',
    part: 'Single separate cutout for a jointed animation puppet, vertical orientation, attachment joint at top center, clean edges.',
    sheet:
      'Exact 2 by 2 sprite sheet. Four equal square cells, one successive animation pose per cell, reading left to right then top to bottom. Identical design, scale, camera, margins and baseline. No grid lines or labels.',
  }[role];
  const prompt = [
    subject.trim(),
    task,
    role === 'backdrop'
      ? ''
      : 'Flat solid pure bright green (#00ff00) background to remove later, no green in the subject. No shadows on the background.',
    mode ? modePrompt[mode] : art.positive,
    mode
      ? [
          render.warmth > 0.08 ? 'warm palette' : render.warmth < -0.08 ? 'cool palette' : '',
          render.rimLight > 0.45 ? 'light color ' + render.rimColor : '',
        ]
          .filter(Boolean)
          .join(', ')
      : direction,
  ]
    .filter(Boolean)
    .join(' ');
  const [width, height] = role === 'backdrop' ? (cloudFormat ? [1536, 1024] : [1152, 640]) : [1024, 1024];
  return {
    key: 'studio-' + seed,
    prompt,
    negative: mode ? 'blurry, watermark, captions, borders, malformed hands, extra limbs' : art.negative,
    seed,
    width: width!,
    height: height!,
    ...(init ? { init: { image: raster(init), denoise: 0.56 } } : {}),
  };
}
export function endpointURL(value: string) {
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) return '';
    return url.href.replace(/\/+$/, '');
  } catch {
    return '';
  }
}
export async function importImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12_000_000)
    throw Error('Choose a PNG, JPEG or WebP under 12 MB.');
  const src = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(Error('Could not read this file.'));
    r.readAsDataURL(file);
  });
  await decode(raster(src));
  return src;
}
export async function frameStrip(frames: string[]) {
  const images = await Promise.all(frames.map(decode));
  const w = images[0]!.width,
    h = images[0]!.height;
  if (images.some((img) => img.width !== w || img.height !== h)) throw Error('Use equal-sized frames for a sequence.');
  const cols = Math.min(4, frames.length),
    rows = Math.ceil(frames.length / cols);
  if (w * cols * h * rows > 16777216) throw Error('Use fewer frames or smaller images for this sheet.');
  const sheet = canvas(w * cols, h * rows);
  const ctx = sheet.getContext('2d')!;
  images.forEach((img, i) => ctx.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h, w, h));
  return { src: raster(sheet.toDataURL()), cols, rows };
}

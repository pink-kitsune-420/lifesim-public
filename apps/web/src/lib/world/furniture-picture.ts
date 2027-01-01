import { designStamp, type FurnitureBook, type FurnitureDesign, type WorldKitId } from '@lifesim/bundled';
import { paintParts } from '../../components/world/prop-paint-2d';
import { drawDesign } from './furniture-parts';

const known = new Map<string, string>();
/** A small picture of a design for lists, from the 2D view's painter. Empty where nothing can be painted. */
export function designPicture(design: FurnitureDesign, book?: FurnitureBook, kit?: WorldKitId | null): string {
  const key = `${designStamp(design)}:${kit ?? ''}`;
  let url = known.get(key);
  if (url !== undefined) return url;
  const canvas = document.createElement('canvas');
  const [w, h, kz, ky] = [96, 96, 0.5, 0.9];
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const d = drawDesign(design, book, kit);
    const s = Math.min((w * 0.86) / Math.max(0.1, d.w), (h * 0.86) / Math.max(0.1, d.h * ky + d.d * kz));
    const foot = h / 2 + (d.h * ky * s) / 2;
    paintParts(ctx, d.parts, 0, 0, 0, { s, ox: w / 2, oy: foot, kz, ky }, { ink: '#2b2622', daylight: 1 });
  }
  url = ctx ? canvas.toDataURL('image/png') : '';
  if (known.size > 200) known.clear();
  known.set(key, url);
  return url;
}

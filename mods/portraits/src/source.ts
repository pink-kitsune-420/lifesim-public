// Where portraits come from: a local ComfyUI server (shared with scene pictures, @lifesim/images), or placeholder
// drawings that need nothing.
import { hash32, type ImageRequest, type ImageSource } from '@lifesim/images';

export { ComfySource, hash32, type ComfyOptions } from '@lifesim/images';
export type PortraitRequest = ImageRequest;
export type PortraitSource = ImageSource;

/** A soft silhouette on a coloured ground: different per person and per look, no server needed. */
export class PlaceholderSource implements PortraitSource {
  readonly id = 'placeholder';
  async draw(req: PortraitRequest): Promise<string> {
    const bg = hash32(`${req.seed}`) % 360;
    const fg = hash32(req.prompt) % 360;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
      `<rect width="64" height="64" fill="hsl(${bg} 35% 72%)"/>` +
      `<circle cx="32" cy="26" r="12" fill="hsl(${fg} 30% 38%)"/>` +
      `<path d="M10 64c2-14 11-21 22-21s20 7 22 21z" fill="hsl(${fg} 30% 38%)"/></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }
}

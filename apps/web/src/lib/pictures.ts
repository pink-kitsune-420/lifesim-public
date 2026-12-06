// Where pictures are kept (T-806): with the saves, so the desktop app keeps them as files in its save folder and a
// phone (through phone access) sees the PC's pictures. Fresh pictures are made smaller first.
import { blobOf, type ImageCache } from '@lifesim/images';
import type { KV } from './saves';

const PREFIX = 'img:';

export function picturesIn(kv: KV): ImageCache {
  return {
    get: (key) => kv.get<string>(PREFIX + key),
    put: (key, url) => kv.setMany([[PREFIX + key, url]]),
    del: (keys) => kv.delMany(keys.map((k) => PREFIX + k)),
    keys: async (prefix) => (await kv.keys(PREFIX + prefix)).map((k) => k.slice(PREFIX.length)),
  };
}

/**
 * A picture as a JPEG no wider than `max` (a 1216-pixel PNG from ComfyUI is ~1.5 MB; this is ~150 KB). Anything that
 * can't be decoded here is kept as it is.
 */
export async function smaller(url: string, max = 1280, quality = 0.85): Promise<string> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined' || !/^data:image\/(png|jpeg|webp)/.test(url)) return url;
  const bmp = await createImageBitmap(blobOf(url));
  const scale = Math.min(1, max / bmp.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const out = canvas.toDataURL('image/jpeg', quality);
  return out.length < url.length ? out : url;
}

/** A picture file the player picked, as a data: URL no wider than 1600 pixels. */
export async function pictureFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('That file isn’t a picture.');
  const raw = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('Couldn’t read that file.'));
    r.readAsDataURL(file);
  });
  return smaller(raw, 1600, 0.88);
}

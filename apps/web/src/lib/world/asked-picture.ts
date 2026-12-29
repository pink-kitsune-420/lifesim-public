// Asking the player's own picture model for something to draw. Only when they press the button, and only the words they
// typed go out. The picture itself is let go of as soon as it has become strokes.
import {
  blobOf,
  gpu,
  hash32,
  imageSourceFromContent,
  pictureFor,
  traceStrokes,
  wontAsk,
  type ImageSource,
  type PenStroke,
  type Pixels,
  type TraceOptions,
} from '@lifesim/bundled';
import type { Content } from '@lifesim/engine';

export interface PictureServer {
  source: ImageSource;
  host: string;
  /** On this computer or in this house, so that nothing leaves it. */
  own: boolean;
}
const OWN = /^(localhost|\[::1\]|(127|10)(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|[\w-]+\.local)$/;
export const isOwn = (host: string): boolean => OWN.test(host);

/** The one set up for pictures in general, or null. */
export function pictureServer(content: Content, s: Record<string, unknown> | undefined): PictureServer | null {
  const kind = String(s?.source ?? '');
  if (!s || (kind !== 'comfyui' && kind !== 'sdapi' && kind !== 'openai')) return null;
  const endpoint = String(s.endpoint ?? '').trim();
  const source = imageSourceFromContent(content, {
    kind,
    endpoint,
    checkpoint: String(s.checkpoint ?? ''),
    apiKey: String(s.apiKey ?? ''),
    quality: s.quality === 'standard' ? 'standard' : 'turbo',
  });
  if (!source || !URL.canParse(endpoint)) return null;
  const { hostname } = new URL(endpoint);
  return { source, host: hostname, own: isOwn(hostname) };
}

const SIDE = 384;
async function pixelsOf(url: string): Promise<Pixels> {
  const image = await createImageBitmap(blobOf(url));
  const size = Math.min(1, SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.max(1, Math.round(image.width * size)), Math.max(1, Math.round(image.height * size))];
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

let times = 0;
/** Strokes for what they said. Throws with something to tell them. */
export async function drawnFor(words: string, source: ImageSource, on: TraceOptions, signal: AbortSignal): Promise<PenStroke[]> {
  const no = wontAsk(words);
  if (no) throw new Error(no);
  // Another one each time.
  const request = pictureFor(words, hash32(`${words}|${Date.now()}|${++times}`) % 2 ** 31);
  let url: string;
  try {
    url = await gpu.picture(() => (signal.aborted ? Promise.reject(new Error('stopped')) : source.draw(request, signal)), -1);
  } catch (err) {
    throw new Error(`Nothing came of it: the picture server did not answer as it should. (${(err as Error).message})`);
  }
  const pixels = await pixelsOf(url).catch(() => {
    throw new Error('What came back was not a picture.');
  });
  const strokes = traceStrokes(pixels, on);
  if (!strokes.length) throw new Error('There was nothing on it that could be drawn. Say it another way.');
  return strokes;
}

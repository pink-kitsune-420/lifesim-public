// Words for whoever would rather have a picture made up for them, by a picture model of their own. Off unless switched on;
// what comes back is traced into strokes (`trace.ts`) and drawn like anything else.
import type { ImageRequest } from '@lifesim/images';

/** The mod's own setting: kept in the player's browser, not in the world. */
export const ASKS = 'ai';
export const MOST_WORDS = 160;

const NEVER =
  /\b(nud\w*|naked|nsfw|porn\w*|hentai|erotic\w*|sex|sexy|sexual\w*|genital\w*|penis\w*|vagina\w*|nipples?|topless|gore|gory|swastikas?)\b/i;

/** What is wrong with asking for this, or null. */
export function wontAsk(words: string): string | null {
  const said = words.trim();
  if (!said) return 'Say what it should be first.';
  if (said.length > MOST_WORDS) return 'That is too long. A few words will do.';
  if (NEVER.test(said)) return 'Not that. Everybody who walks past sees it.';
  return null;
}

/** Plain, flat and with an outline: what can be drawn on a wall by hand. */
export function pictureFor(words: string, seed: number): ImageRequest {
  const said = words.trim().replace(/\s+/g, ' ');
  return {
    key: `wall|${seed}|${said}`,
    prompt: `${said}, simple flat cartoon drawing, one large subject in the middle, thick dark outlines, few plain colours, no shading, plain white background`,
    negative:
      'photo, realistic, shading, gradient, texture, background scenery, frame, border, text, letters, watermark, signature, blurry, nudity, gore',
    seed,
    width: 768,
    height: 768,
  };
}

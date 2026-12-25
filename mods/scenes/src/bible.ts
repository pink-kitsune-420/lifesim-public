// The art bible (T-806): what every picture of a world shares, so a hundred pictures look like one world.

export type Band = 'morning' | 'day' | 'evening' | 'night';
export type Sky = 'clear' | 'grey' | 'wet';

/** A world's look. A setting mod adds one to the `art-bibles` registry when the scenes mod is loaded. */
export interface ArtBible {
  /** The setting mod's id. */
  id: string;
  /** The medium and the camera: "a photograph, 35 mm, natural colour". */
  style: string;
  /** Colours and materials the world keeps coming back to. */
  palette: string;
  /** Light at each time of day. */
  light: Record<Band, string>;
  /** The sky and the streets in each weather. */
  sky: Record<Sky, string>;
  /** Things this world's pictures should never have (added to the fixed safety list). */
  avoid?: string;
}

/** For worlds that bring no bible of their own. */
export const PLAIN_BIBLE: ArtBible = {
  id: 'plain',
  style: 'documentary photograph, 35 mm lens, natural colour, eye level, quiet and lived-in',
  palette: 'everyday materials, soft contrast',
  light: {
    morning: 'low morning sun, long soft shadows',
    day: 'even daylight',
    evening: 'warm evening light, lamps coming on',
    night: 'night, artificial light from lamps and windows',
  },
  sky: { clear: 'clear sky', grey: 'overcast sky, flat light', wet: 'rain, wet surfaces and reflections' },
};

/** Never in a picture, whatever the bible or the player's settings say. People are portraits' job. */
export const ALWAYS_AVOID =
  'child, children, kid, teenager, people in focus, face, portrait, crowd, text, letters, signage text, watermark, signature, logo, deformed, blurry';
const CHARACTER_AVOID = 'child, children, kid, teenager, text, letters, signage text, watermark, signature, logo, deformed, blurry';

export function bandAt(minuteOfDay: number): Band {
  const h = minuteOfDay / 60;
  if (h >= 6 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

/** The weather mod's ids, grouped by how they look. Unknown or no weather: grey. */
export function skyOf(weather: string | undefined): Sky {
  if (weather === 'sunny' || weather === 'hot') return 'clear';
  if (weather === 'rain') return 'wet';
  return 'grey';
}

export interface PlaceView {
  viewpoint?: 'interior' | 'exterior' | 'mixed';
  kind: string;
  description: string;
  district?: string;
}

/** The words for one picture: the bible, then the place, then the moment. */
/**
 * A moment in a story (T-1605): what the storylet says the picture shows ("a heavy wardrobe on a narrow stairwell
 * landing"), in the world's style and the light of the hour. Not tied to a place or the weather, so the same moment
 * is the same picture wherever it happens, and one from an art pack fits any game of this world.
 */
export function momentPrompt(
  bible: ArtBible,
  what: string,
  band: Band,
  style = '',
  avoid = '',
  withCharacter = false,
): { prompt: string; negative: string } {
  const parts = [
    style.trim() || bible.style,
    bible.palette,
    what.trim(),
    bible.light[band],
    withCharacter ? '' : 'no faces, no people in the foreground',
  ];
  const negative = [withCharacter ? CHARACTER_AVOID : ALWAYS_AVOID, bible.avoid, avoid.trim()].filter(Boolean).join(', ');
  return {
    prompt: parts
      .filter(Boolean)
      .join(', ')
      .replace(/\.\s*,/g, ','),
    negative,
  };
}

export function scenePrompt(bible: ArtBible, place: PlaceView, band: Band, sky: Sky, style = '', avoid = ''): { prompt: string; negative: string } {
  const parts = [
    style.trim() || bible.style,
    bible.palette,
    `a ${place.kind.replace(/[-_]/g, ' ')}${place.district ? ` in ${place.district}` : ''}`,
    place.description,
    place.viewpoint === 'interior'
      ? 'camera inside the room, weather visible only through the window'
      : place.viewpoint === 'mixed'
        ? 'view across the threshold'
        : '',
    bible.light[band],
    bible.sky[sky],
    'empty of people or with only distant figures',
  ];
  const negative = [ALWAYS_AVOID, bible.avoid, avoid.trim()].filter(Boolean).join(', ');
  return {
    prompt: parts
      .filter(Boolean)
      .join(', ')
      .replace(/\.\s*,/g, ','),
    negative,
  };
}

import { sceneMoment, worldOf } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';

// Supplied by the host at build time. Source-only builds use the normal art providers.
declare const __HOSTED_ART__: {
  world: string;
  cover?: string;
  places: Record<string, Record<string, string>>;
  people: Record<string, string>;
} | null;

const gallery = __HOSTED_ART__;
const image = (key?: string) => (key && /^[\w-]+$/.test(key) ? `./world-art/${key}.webp` : undefined);

export const coverFor = (world: string | undefined) => (gallery && gallery.world === world ? image(gallery.cover) : undefined);

export function previewBackdrop(game: Game, place: string) {
  const custom = game.backdropOf(place);
  if (!gallery || worldOf(game) !== gallery.world) return custom;
  if (custom && !(custom.by === 'scenes.picture' && custom.url.startsWith('data:image/svg+xml'))) return custom;
  const { band, sky } = sceneMoment(game, place, true);
  const url = image(gallery.places[place]?.[`${band}|${sky}`]);
  return url ? { url, note: undefined, alt: undefined } : custom;
}

export function previewAvatar(game: Game, id: string) {
  const custom = game.avatarOf(id);
  if (custom || !gallery || worldOf(game) !== gallery.world || game.char(id).age < 18) return custom;
  return image(gallery.people[id]);
}

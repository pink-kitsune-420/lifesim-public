import {
  activeStory,
  assetStore,
  characterPortraitSvg,
  currentRoomOf,
  artStyleOf,
  indoorPainting,
  painting,
  roomSubjectKey,
  roomsOfPlace,
  sceneMoment,
  storylets,
  visualSpecFromCharacter,
  worldOf,
} from '@lifesim/bundled';
import type { Backdrop, Game } from '@lifesim/engine';
import { eventFallback } from './event-art';
import { session } from './session.svelte';

interface Gallery {
  world: string;
  cover?: string;
  places: Record<string, Record<string, string>>;
  people: Record<string, string>;
  appearances?: Record<string, string>;
  rooms?: Record<string, string>;
  events?: Record<string, string>;
  otherWorlds?: Record<string, Gallery>;
}
declare const __HOSTED_ART__: Gallery | null;
const gallery = __HOSTED_ART__;
const imagesFor = (world?: string) => (world && gallery ? (gallery.world === world ? gallery : gallery.otherWorlds?.[world]) : undefined);
const image = (key?: string) => (key && /^[\w-]+$/.test(key) ? './world-art/' + key + '.webp' : undefined);
export const coverFor = (world?: string) => (session.hidePictures ? undefined : image(imagesFor(world)?.cover));

export function previewBackdrop(game: Game, id: string): (Backdrop & { dim?: boolean; supplied?: boolean }) | undefined {
  if (session.hidePictures) return;
  const custom = game.backdropOf(id);
  if (custom && !(custom.by === 'scenes.picture' && custom.url.startsWith('data:image/svg+xml'))) return { ...custom, supplied: true };
  const place = game.place(id),
    gallery = imagesFor(worldOf(game)),
    { band, sky } = sceneMoment(game, id, true);
  const indoor =
    place.viewpoint === 'interior' ||
    (!place.viewpoint && ['home', 'library', 'cafe', 'pub', 'shop', 'clinic', 'office', 'hostel', 'gym', 'bank'].includes(place.kind));
  const rooms = roomsOfPlace(place);
  const activeRoom = rooms.length ? currentRoomOf(game, id) : undefined;
  if (activeRoom) {
    const generatedRoom = assetStore.get(roomSubjectKey(id, activeRoom.id));
    if (generatedRoom) return { url: generatedRoom, dim: band === 'night' || band === 'evening', supplied: true };
    const isEntryRoom = rooms[0]?.id === activeRoom.id;
    const hostedRoom = isEntryRoom ? image(gallery?.rooms?.[id]) : undefined;
    if (hostedRoom) return { url: hostedRoom, dim: band === 'night' || band === 'evening' };
    return { url: indoorPainting(activeRoom.kind, band, sky, artStyleOf(game)), note: custom?.note };
  }
  const room = image(gallery?.rooms?.[id]);
  if (room) return { url: room, dim: band === 'night' || band === 'evening' };
  if (indoor)
    return { url: indoorPainting(place.tags.includes('cottage') ? 'cottage' : place.kind, band, sky, artStyleOf(game)), note: custom?.note };
  const street = image(gallery?.places[id]?.[band + '|' + sky]);
  if (street) return { url: street };
  if (custom) return custom;
  if (['quay', 'yard', 'park'].includes(place.kind)) return { url: painting(id, band, sky, place.kind, artStyleOf(game)) };
  return undefined;
}
export function previewAvatar(game: Game, id: string) {
  const person = game.world.characters[id];
  if (session.hidePictures || !person || person.age < 18) return;
  if (typeof person.flags.customPortrait === 'string' && person.flags.customPortrait) return person.flags.customPortrait;
  const gallery = imagesFor(worldOf(game));
  const signature = JSON.stringify([person.descriptor, person.flags.appearance ?? null]);
  return (
    game.avatarOf(id) ??
    (gallery?.appearances?.[id] && gallery.appearances[id] !== signature ? undefined : image(gallery?.people[id])) ??
    characterPortraitSvg(visualSpecFromCharacter(person), person.id, person.name, artStyleOf(game))
  );
}

export function activityPicture(game: Game, key: string) {
  if (!session.hidePictures) return image(imagesFor(worldOf(game))?.events?.[key]) ?? eventFallback(key);
}

export function eventPicture(game: Game) {
  const story = activeStory(game);
  if (!story || session.hidePictures) return;
  const visual = storylets(game)?.get(story.id)?.illustration;
  if (!visual) return;
  const world = worldOf(game),
    place = game.player.location;
  const companion = visual === 'companions' && story.with ? game.world.characters[story.with] : undefined;
  const activity = visual === 'leak' ? 'leak' : (story.vars.activity ?? 'visit');
  const { band } = sceneMoment(game, place, true);
  const who = companion ? game.displayName(game.player.id, companion.id) : undefined;
  const portrait = companion ? previewAvatar(game, companion.id) : undefined;
  const key = JSON.stringify([
    world,
    place,
    story.id,
    story.step,
    activity,
    companion?.id,
    companion?.descriptor,
    companion?.flags.appearance,
    band,
    portrait,
  ]);
  return {
    key,
    activity,
    who,
    portrait,
    asset: activityPicture(game, activity),
    label:
      activity === 'leak'
        ? 'Water spraying from a broken pipe'
        : (activity === 'coffee' ? 'Coffee' : activity === 'game' ? 'Checkers' : 'Time together') + (who ? ' with ' + who : ''),
  };
}

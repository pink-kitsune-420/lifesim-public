import {
  activeStory,
  assetStore,
  characterPortraitSvg,
  currentRoomOf,
  artStyleForCharacter,
  artStyleOf,
  indoorPainting,
  painting,
  roomSubjectKey,
  roomsOfPlace,
  sceneMoment,
  storylets,
  visualSpecFromCharacter,
  worldKitOf,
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
  // The painted stand-ins are all of modern rooms and streets.
  const modern = !worldKitOf(game.world);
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
    return modern ? { url: indoorPainting(activeRoom.kind, band, sky, artStyleOf(game)), note: custom?.note } : undefined;
  }
  const room = image(gallery?.rooms?.[id]);
  if (room) return { url: room, dim: band === 'night' || band === 'evening' };
  if (indoor && modern)
    return { url: indoorPainting(place.tags.includes('cottage') ? 'cottage' : place.kind, band, sky, artStyleOf(game)), note: custom?.note };
  const street = image(gallery?.places[id]?.[band + '|' + sky]);
  if (street) return { url: street };
  if (custom && modern) return custom;
  if (modern && ['quay', 'yard', 'park', 'range'].includes(place.kind))
    return { url: painting(id, band, sky, place.kind === 'range' ? 'park' : place.kind, artStyleOf(game)) };
  return undefined;
}
/** A real picture of where the player is, for views that can draw the place themselves. Undefined means: draw it. */
export function placePicture(game: Game, id: string, onStreet: boolean): { url: string; dim?: boolean } | undefined {
  // Pictures are of rooms and venues; none of them shows the street outside.
  if (session.hidePictures || onStreet) return;
  const { band, sky } = sceneMoment(game, id, true);
  const dark = band === 'night' || band === 'evening';
  const own = game.backdropOf(id);
  const real = own && !own.url.startsWith('data:image/svg+xml') ? own : undefined;
  if (real && real.by !== 'scenes.picture') return { url: real.url };
  const gallery = imagesFor(worldOf(game));
  const rooms = roomsOfPlace(game.place(id));
  const room = rooms.length ? currentRoomOf(game, id) : undefined;
  const generated = room && assetStore.get(roomSubjectKey(id, room.id));
  if (generated) return { url: generated, dim: dark };
  // Everything left shows the place as a whole, so it only suits the room you come in by.
  if (room && rooms[0]?.id !== room.id) return;
  if (real) return { url: real.url };
  const indoors = image(gallery?.rooms?.[id]);
  if (indoors) return { url: indoors, dim: dark };
  const outdoors = rooms.length ? undefined : image(gallery?.places[id]?.[band + '|' + sky]);
  return outdoors ? { url: outdoors } : undefined;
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
    characterPortraitSvg(visualSpecFromCharacter(person), person.id, person.name, artStyleForCharacter(game, person.id, artStyleOf(game)))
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

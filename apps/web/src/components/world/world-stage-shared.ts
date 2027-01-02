// Shared helpers deduplicated across WorldStage3D.svelte and WorldStage2D.svelte.
import { roomsOfPlace, weatherOver, type RigPalette } from '@lifesim/bundled';
import { minuteOfDay, type Game } from '@lifesim/engine';
import { triggerBlobDownload } from '../../lib/export/scene-exporter';
import { safeWorldDressState, setSavedDressState, type WorldDressState } from './world-stage-state';

export type PhotoCaptureView = '3d' | 'side-2d' | 'angled-2d' | 'top-down';

/** Capture a world canvas to PNG, trigger download, and record `globalThis.lifesim.lastPhoto`. */
export function captureCanvasPhotoPng(canvas: HTMLCanvasElement | null | undefined, view: PhotoCaptureView, onSaved?: (file: string) => void): void {
  if (!canvas) return;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const file = `lifesim-photo-${view}-${Date.now()}.png`;
    triggerBlobDownload(blob, file);
    const host = ((globalThis as { lifesim?: Record<string, unknown> }).lifesim ??= {});
    host.lastPhoto = { capturedAt: Date.now(), width: canvas.width, height: canvas.height, view, file };
    onSaved?.(file);
  }, 'image/png');
}

/** Enforce ADULT_AGE / adultAllowed guard and persist actor wear mode on the active game. */
export function applyActorWearState(
  session: { game: Game | null; mutate: (fn: (g: Game) => void) => void },
  next: WorldDressState,
  adultAllowed: boolean,
): WorldDressState {
  const safe = safeWorldDressState(next, session.game?.player.age, adultAllowed);
  session.mutate((game) => setSavedDressState(game, safe));
  return safe;
}

/** Unit-clamped radial touch joystick vector relative to origin and max radius. */
export function computeJoystickVectorFromOrigin(
  clientX: number,
  clientY: number,
  origin: { x: number; y: number },
  maxR: number,
): { x: number; y: number } {
  const r = Math.max(1, maxR);
  const dx = clientX - origin.x;
  const dy = clientY - origin.y;
  const mag = Math.hypot(dx, dy);
  const scale = mag > r ? r / mag : 1;
  return { x: (dx * scale) / r, y: (dy * scale) / r };
}

/** Unit-clamped radial touch joystick vector relative to an element bounding rect. */
export function computeJoystickVector(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): { x: number; y: number } {
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const maxR = Math.max(1, Math.min(rect.width, rect.height) * 0.5);
  return computeJoystickVectorFromOrigin(clientX, clientY, { x: cx, y: cy }, maxR);
}

export interface StagedActorLite {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  motion?: string;
}

export interface StagedLocationContext {
  game: Game;
  place: Game['world']['places'][string];
  roomId: string | null;
  mode: 'exterior' | 'interior';
  worldX: number;
  worldZ: number;
  timeMinutes: number;
  weather: string;
  actors: {
    id: string;
    name: string;
    palette: RigPalette;
    x: number;
    y: number;
    z: number;
    yawRad: number;
    clip: string;
    expression: 'neutral';
    wear: 'clothed' | 'basewear' | 'uncensored';
  }[];
}

/** Shared Scene Studio / 2D Studio snapshot builder used by both WorldStage3D and WorldStage2D. */
export function buildStagedLocationPayload(params: {
  game: Game;
  roomId: string | undefined;
  isOutside: boolean;
  insideBuilding: boolean;
  me: StagedActorLite;
  npcs: readonly StagedActorLite[];
  paletteOf: (actor: StagedActorLite) => RigPalette;
  relativeOutdoorCoords: boolean;
}): StagedLocationContext | null {
  const { game, roomId, isOutside, insideBuilding, me, npcs, paletteOf, relativeOutdoorCoords } = params;
  const place = game.world.places[game.player.location];
  if (!place) return null;
  const isExt = isOutside && !insideBuilding;
  const placeRooms = roomsOfPlace(place);
  const resolvedRoomId = isExt ? null : (placeRooms.find((r) => r.id === roomId)?.id ?? placeRooms[0]?.id ?? null);
  const actors = [me, ...npcs.slice(0, 3)].map((a) => {
    const pal = paletteOf(a);
    const rel = relativeOutdoorCoords && (isExt || isOutside);
    return {
      id: a.id,
      name: a.name,
      palette: pal,
      x: rel ? (a.id === me.id ? 0 : Math.max(-2.5, Math.min(2.5, a.x - me.x))) : a.x,
      y: a.y,
      z: rel ? (a.id === me.id ? 0 : Math.max(-2, Math.min(2, a.z - me.z))) : a.z,
      yawRad: a.yawRad,
      clip: a.motion || 'idle',
      expression: 'neutral' as const,
      wear: pal.dressState === 'uncensored' ? ('uncensored' as const) : pal.dressState === 'basewear' ? ('basewear' as const) : ('clothed' as const),
    };
  });
  return {
    game,
    place,
    roomId: resolvedRoomId,
    mode: isExt ? 'exterior' : 'interior',
    worldX: isExt ? me.x : 0,
    worldZ: isExt ? me.z : 0,
    timeMinutes: minuteOfDay(game.world.time),
    weather: weatherOver(game.world)?.id ?? 'clear',
    actors,
  };
}

import { districtKitOf, floorplanOfPlace, resolveArtStyle, roomsOfPlace, worldKitOf, type ArtStyleId } from '@lifesim/bundled';
import type { Game, Place } from '@lifesim/engine';
import { packSetting, type StylePack } from '@lifesim/images';
import { paintCover } from '../../components/world/paint-cover-2d';
import { paintOpenings, paintStair } from '../../components/world/paint-stairs-2d';
import {
  paintNight,
  paintOutdoorObject,
  paintProp,
  paintRoomShell,
  paintStreetGround,
  px,
  py,
  type PaintLook,
  type Projection2D,
} from '../../components/world/prop-paint-2d';
import { framingAt } from '../../components/world/view-2d';
import { resolveRenderStyleFromRender } from '../rig3d/render-styles';
import { resolveStudioWorldGame } from '../scene3d/scene3d-bridge';
import { skyAt } from '../sky';
import { buildRoomActivityStations, type ActivityStation } from '../world/activity-stations';
import { OpenWorld } from '../world/open-world';
import { paintRain, paintSnow, rainAround, snowAround } from '../world/rain';
import { glowOf, wallHeightOf } from '../world/scene-plan';
import { skylineAt } from '../world/skyline';
import { buildInteriorZone, type InteriorZone } from '../world/world-controller';
import { hue, worldStyleOf } from '../world/world-style';
import type { Key, WorldScene2D } from './project';

export interface World2DDrawable {
  z: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export interface World2DFrame {
  proj: Projection2D;
  autoFitScale: number;
  drawBackground: (ctx: CanvasRenderingContext2D) => void;
  drawables: World2DDrawable[];
  drawOverlay: (ctx: CanvasRenderingContext2D) => void;
}

export interface World2DHotspot {
  id: string;
  label: string;
  kind: string;
  xPct: number;
  yPct: number;
  z: number;
  suggestedAction: Key['action'];
}

interface CachedRoom2D {
  zone: InteriorZone;
  stations: ActivityStation[];
}

const roomCache = new Map<string, CachedRoom2D>();
const openWorldCache = new WeakMap<Game, OpenWorld>();

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function getOpenWorld(game: Game): OpenWorld {
  let ow = openWorldCache.get(game);
  if (!ow) {
    ow = new OpenWorld(game.world);
    openWorldCache.set(game, ow);
  }
  return ow;
}

function resolvePlace(game: Game, placeId: string): Place | undefined {
  return (game.world.places[placeId] ?? Object.values(game.world.places)[0]) as Place | undefined;
}

function resolveRoomData(game: Game, ws: WorldScene2D): { place: Place; data: CachedRoom2D } | null {
  const place = resolvePlace(game, ws.placeId);
  if (!place) return null;
  const rooms = roomsOfPlace(place);
  const room = (ws.roomId ? rooms.find((r) => r.id === ws.roomId) : rooms[0]) ?? rooms[0];
  if (!room) return null;
  const key = `${ws.packId}:${place.id}:${room.id}`;
  let cached = roomCache.get(key);
  if (!cached || ws.packId === 'active-save') {
    const kit = (place.district ? districtKitOf(game.world, place.district) : worldKitOf(game.world))?.id ?? null;
    const fp = floorplanOfPlace(place);
    const fpRoom = fp?.rooms.find((r) => r.room.id === room.id);
    const zone = buildInteriorZone(place, room, fpRoom, [], kit);
    const stations = buildRoomActivityStations(place, room, zone, kit);
    cached = { zone, stations };
    if (ws.packId !== 'active-save') roomCache.set(key, cached);
  }
  return { place, data: cached };
}

function skyDaylight(sky: { night: boolean; clouds?: number }): number {
  return clamp((sky.night ? 0.24 : 0.94) * (1 - (sky.clouds ?? 0) * 0.28), 0.18, 1);
}

function makeLook(styleId: ArtStyleId, pack: StylePack | undefined, weather: WorldScene2D['weather'], timeMinutes: number) {
  const art = resolveArtStyle(pack ? packSetting(pack) : styleId);
  const rs = resolveRenderStyleFromRender(art.render);
  const rawSky = skyAt(timeMinutes, weather === 'fog' ? 'cloudy' : weather);
  const daylight = weather === 'fog' ? Math.max(0.28, skyDaylight(rawSky) * 0.85) : skyDaylight(rawSky);
  const style = worldStyleOf(rs);
  const look: PaintLook = {
    ink: rs.lineArt.lineArtAmount > 0.1 ? rs.lineArt.inkColor : null,
    daylight,
    style,
  };
  const sky = { ...rawSky, top: hue(style, rawSky.top), horizon: hue(style, rawSky.horizon) };
  return { look, sky, daylight };
}

function buildInteriorProjection(zone: InteriorZone, ws: WorldScene2D, width: number, height: number): Projection2D {
  const f = framingAt(ws.tilt);
  const { minX, maxX, minZ, maxZ } = zone.bounds;
  const roomW = Math.max(2.5, maxX - minX);
  const roomD = Math.max(2.5, maxZ - minZ);
  const wallH = zone.plan ? wallHeightOf(zone.plan) : 2.8;
  const sideScale = Math.max(width / roomW, (height * 0.82) / wallH);
  const topScale = Math.min((width * 0.9) / roomW, (height * 0.84) / roomD);
  const baseScale = sideScale + (topScale - sideScale) * clamp(ws.tilt, 0, 1);
  const s = Math.max(24, baseScale * clamp(ws.zoom, 0.5, 2.5));
  const midX = (minX + maxX) * 0.5 + ws.panX;
  const midZ = (minZ + maxZ) * 0.5 + ws.panY;
  const oySide = height * 0.78 - minZ * s * f.kz;
  const oyTop = height * 0.54 - midZ * s * f.kz;
  const oy = oySide + (oyTop - oySide) * clamp(ws.tilt, 0, 1);
  return { s, kz: f.kz, ky: f.ky, ox: width * 0.5 - midX * s, oy };
}

function buildExteriorProjection(ow: OpenWorld, cx: number, cz: number, ws: WorldScene2D, width: number, height: number): Projection2D {
  const f = framingAt(ws.tilt);
  const s = Math.max(24, (height / f.streetM) * clamp(ws.zoom, 0.5, 2.5));
  const fx = cx + ws.panX;
  const fz = cz + ws.panY;
  const groundY = ow.groundAt(cx, cz);
  return {
    s,
    kz: f.kz,
    ky: f.ky,
    ox: width * 0.5 - fx * s,
    oy: height * f.streetAt - fz * s * f.kz + groundY * s * f.ky,
  };
}

export function worldZFromScreenY(proj: Projection2D, screenY: number): number {
  return (screenY - proj.oy) / Math.max(0.01, proj.s * proj.kz);
}

export function computeActor2DAutoFit(ws: WorldScene2D): number {
  const tiltFactor = 1 - clamp(ws.tilt, 0, 1) * 0.24;
  const zoomFactor = 0.78 + clamp(ws.zoom, 0.5, 2.5) * 0.22;
  return clamp(tiltFactor * zoomFactor, 0.58, 1.35);
}

export function prepareWorld2DFrame(
  ws: WorldScene2D,
  width: number,
  height: number,
  styleId: ArtStyleId,
  pack: StylePack | undefined,
  timeSeconds: number,
  activeGame?: Game | null,
): World2DFrame | null {
  const game = resolveStudioWorldGame(ws.packId, activeGame ?? null);
  if (!game) return null;

  const { look, sky, daylight } = makeLook(styleId, pack, ws.weather, ws.timeMinutes);
  const lamps: { x: number; y: number; r: number; c?: string }[] = [];

  if (ws.mode === 'interior') {
    const resolved = resolveRoomData(game, ws);
    if (resolved && resolved.data.zone.plan) {
      const { zone } = resolved.data;
      const plan = zone.plan!;
      const proj = buildInteriorProjection(zone, ws, width, height);
      const isFlatFloor = (p: (typeof plan.props)[number]) => !p.wall && p.h <= 0.08 && p.y <= 0.03;

      const drawBackground = (ctx: CanvasRenderingContext2D) => {
        paintRoomShell(ctx, plan, zone.bounds, proj, look, sky);
        paintOpenings(ctx, plan, proj, look, null);
        for (const st of plan.stairs.flatMap((fl) => fl.pieces.filter((q) => !q.sunk)).sort((a, b) => a.z - b.z)) {
          paintStair(ctx, st, proj, look, null);
        }
        // Wall-mounted decor & flat rugs stay behind every actor
        for (const prop of plan.props.filter((q) => q.wall || isFlatFloor(q)).sort((a, b) => a.z - b.z)) {
          paintProp(ctx, prop, proj, look);
          const glow = glowOf(prop, plan);
          if (glow) lamps.push({ x: px(proj, prop.x), y: py(proj, prop.y + prop.h * (glow.up ?? 0.85), prop.z), r: glow.r * proj.s, c: glow.c });
        }
      };

      const drawables: World2DDrawable[] = plan.props
        .filter((q) => !q.wall && !isFlatFloor(q))
        .map((prop) => {
          const glow = glowOf(prop, plan);
          if (glow) lamps.push({ x: px(proj, prop.x), y: py(proj, prop.y + prop.h * (glow.up ?? 0.85), prop.z), r: glow.r * proj.s, c: glow.c });
          return {
            z: prop.z + (prop.d ?? 0) * 0.5,
            draw: (ctx: CanvasRenderingContext2D) => paintProp(ctx, prop, proj, look),
          };
        });

      const drawOverlay = (ctx: CanvasRenderingContext2D) => {
        paintNight(ctx, width, height, daylight, plan.theme.dark ? 0.5 : 0.2, lamps);
        if (ws.weather === 'fog') {
          ctx.fillStyle = 'rgba(214, 224, 236, 0.22)';
          ctx.fillRect(0, 0, width, height);
        }
      };

      return { proj, autoFitScale: computeActor2DAutoFit(ws), drawBackground, drawables, drawOverlay };
    }
  }

  // Exterior real 2D street / plaza chunks centered at the venue entrance
  const ow = getOpenWorld(game);
  const place = resolvePlace(game, ws.placeId);
  const door = ow.doorOf(place?.id ?? ws.placeId);
  const cx = ws.worldX || door?.x || 0;
  const cz = ws.worldZ || (door ? door.z + 3.0 : 0);
  const proj = buildExteriorProjection(ow, cx, cz, ws, width, height);
  const chunks = ow.near(cx, cz, width / proj.s / 2 + 16);
  const focus = { x: cx + ws.panX, z: cz + ws.panY };
  const far = skylineAt(game.world, cx, cz);

  // Pre-collect outdoor objects once when building background so drawables sort against actors accurately
  let cachedObjects: ReturnType<typeof paintStreetGround> | null = null;
  const ensureObjects = (ctx: CanvasRenderingContext2D) => {
    if (cachedObjects) return cachedObjects;
    cachedObjects = paintStreetGround(ctx, chunks, focus, proj, look, sky, width, height, null, focus.x, 0, 44, far);
    return cachedObjects;
  };

  // Sample objects ahead of time via a tiny offscreen probe only if needed; fallback collects during drawBackground.
  const drawBackground = (ctx: CanvasRenderingContext2D) => {
    cachedObjects = paintStreetGround(ctx, chunks, focus, proj, look, sky, width, height, null, focus.x, 0, 44, far);
    paintCover(ctx, ow, { proj, width, height, from: focus.z - 44 }, look);
  };

  // Pull outdoor objects directly for depth sorting against actors (skipping near-side buildings behind the camera plane)
  const drawables: World2DDrawable[] = [];
  const allObjects = chunks.flatMap((c) => c.objects);
  for (const o of allObjects) {
    if (o.z > focus.z + 10) continue;
    if (o.kind === 'building' && o.z > focus.z + 1.5) continue;
    if (o.kind === 'street-lamp' && !o.unlit) {
      lamps.push({ x: px(proj, o.x), y: py(proj, o.y + o.h * 0.9, o.z), r: 3.2 * proj.s });
    }
    drawables.push({
      z: o.z + (o.d ?? 0) * 0.5,
      draw: (ctx: CanvasRenderingContext2D) => {
        void ensureObjects;
        paintOutdoorObject(ctx, o, proj, look);
      },
    });
  }

  const drawOverlay = (ctx: CanvasRenderingContext2D) => {
    if (ws.weather === 'rain' || ws.weather === 'snow') {
      const eye = { x: 0, z: 0 };
      const patch = { wide: 9, deep: 5, high: 4.5 };
      const farFn = (z: number) => 1 / (1.1 + (z + 2) * 0.3);
      const at = (pt: { x: number; y: number; z: number }) => ({
        x: width / 2 + (pt.x * farFn(pt.z) * width) / 3.4,
        y: height * (1 - pt.y / 4.2),
      });
      if (ws.weather === 'snow') paintSnow(ctx, snowAround(eye, timeSeconds, patch, 180), at, height / 6, daylight);
      else paintRain(ctx, rainAround(eye, timeSeconds, patch, 160).drops, at, Math.max(1, height / 500), daylight);
    }
    if (ws.weather === 'fog') {
      ctx.fillStyle = 'rgba(210, 222, 236, 0.28)';
      ctx.fillRect(0, 0, width, height);
    }
    paintNight(ctx, width, height, daylight, 0.52, lamps);
  };

  return { proj, autoFitScale: computeActor2DAutoFit(ws), drawBackground, drawables, drawOverlay };
}

export function listWorld2DHotspots(ws: WorldScene2D, width: number, height: number, activeGame?: Game | null): World2DHotspot[] {
  if (ws.mode !== 'interior') return [];
  const game = resolveStudioWorldGame(ws.packId, activeGame ?? null);
  if (!game) return [];
  const resolved = resolveRoomData(game, ws);
  if (!resolved) return [];
  const { zone, stations } = resolved.data;
  const proj = buildInteriorProjection(zone, ws, width, height);

  return stations.slice(0, 18).map((st) => {
    const sx = px(proj, st.x);
    const sy = py(proj, st.y ?? 0, st.z);
    const suggestedAction: Key['action'] =
      st.posture === 'lie' ? 'sleeping' : st.posture === 'sit' ? 'seated' : st.kind === 'cooking' ? 'talking' : 'idle';
    return {
      id: st.id,
      label: st.label,
      kind: st.furnitureType ?? st.kind,
      xPct: Math.round(clamp((sx / Math.max(1, width)) * 100, 6, 94) * 10) / 10,
      yPct: Math.round(clamp((sy / Math.max(1, height)) * 100, 22, 94) * 10) / 10,
      z: st.z,
      suggestedAction,
    };
  });
}

export function renderWorld2DPlateDataUrl(
  ws: WorldScene2D,
  styleId: ArtStyleId,
  pack: StylePack | undefined,
  activeGame?: Game | null,
): string | null {
  if (typeof document === 'undefined') return null;
  const w = 1280;
  const h = 720;
  const frame = prepareWorld2DFrame(ws, w, h, styleId, pack, 0, activeGame);
  if (!frame) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  frame.drawBackground(ctx);
  for (const d of [...frame.drawables].sort((a, b) => a.z - b.z)) d.draw(ctx);
  frame.drawOverlay(ctx);
  return c.toDataURL('image/png');
}

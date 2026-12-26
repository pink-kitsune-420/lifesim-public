// Unified Game Asset Generator & Resolver (Items, Gear, Clothes, Furniture, Vehicles & Website Hero Banners).
// Works offline immediately with original procedural SVGs and upgrades seamlessly when the player connects a
// local/cloud image model or imports an .art-pack.json.

import type { Content, EquipmentDef, Game, GarmentDef, Id, Place, RoomDef, WebSiteDef } from '@lifesim/engine';
import {
  ComfySource,
  hash32,
  keyOf,
  lookOf,
  managedStore,
  OpenAIImageSource,
  SdApiSource,
  type ImageBackendKind,
  type ImageRequest,
  type ImageSource,
} from '@lifesim/images';
import {
  bodySchemasRegistry,
  exerciseTreesRegistry,
  floorplanOfPlace,
  recipesOf,
  roomsOfPlace,
  skillTreesRegistry,
  type FloorplanLayout,
} from '@lifesim/mod-core-life';
import type { FurnitureDef, PlacedFurnitureView } from '@lifesim/mod-home';
import { allWebsitesOf } from '@lifesim/mod-phone';
import { indoorPainting, type Band, type Sky } from '@lifesim/mod-scenes';
import type { VehicleDef } from '@lifesim/mod-transport';
import { visualBibleOf } from './visual-bible';
import { exportPack, importPack, readPack, type ArtEntry, type ArtPack } from './art';
import {
  buildTownMapLayout,
  rasterizeSvgToPng,
  renderExteriorTownSvg,
  renderInteriorFloorplanSvg,
  renderWorldChunkSvg,
  svgMarkupToDataUrl,
} from './map-svg';
import type { PowerMap } from './power-lines';
import type { House } from '@lifesim/mod-building';
import type { WaterMap } from './water-lines';
import { worldMapChunkDb, type WorldMapChunk } from './world-map-chunks';
import { BUILTIN_POSES, openPoseSvgDataUrl, POSE_CATALOG, renderOpenPosePng, type PoseId } from './pose-rig';
import { bodyDiagramSvg, itemArtSvg, recipeDishSvg, skillEmblemSvg, stationBackdropSvg, websiteBannerSvg, type ItemArtInput } from './procedural-art';
import { worldRulesOf } from './world-web';

/** Shared store for item/gear icons and website hero banners (persisted via keepPicturesIn alongside scenes & portraits). */
export const assetStore = managedStore();

const NEGATIVE_ITEM = 'text, watermark, signature, blurry, cropped, busy background, hands, person, deformed';
const NEGATIVE_BANNER = 'text, watermark, logo, letters, words, signature, blurry, deformed, collage';
const NEGATIVE_ROOM = 'text, watermark, logo, signature, people, person, hands, blurry, distorted architecture, collage';

export const itemSubjectKey = (itemId: string) => `asset:item:${itemId}`;
export const webSubjectKey = (domain: string) => `asset:web:${domain.toLowerCase()}`;
export const roomSubjectKey = (placeId: string, roomId: string) => `asset:room:${placeId}:${roomId}`;
export const recipeSubjectKey = (recipeId: string) => `asset:recipe:${recipeId}`;
export const stationSubjectKey = (stationId: string) => `asset:station:${stationId}`;
export const bodySubjectKey = (schemaId: string, side: 'front' | 'back') => `asset:body:${schemaId}:${side}`;
export const skillSubjectKey = (skillTreeId: string) => `asset:skill:${skillTreeId}`;
export const poseSubjectKey = (poseId: string) => `asset:pose:${poseId}`;
export const interiorMapSubjectKey = (placeId: string) => `asset:map:interior:${placeId}`;
export const townMapSubjectKey = (worldId: string) => `asset:map:town:${worldId}`;
// v2: venues moved onto street frontages, so tiles painted over the first layout no longer line up.
export const chunkMapSubjectKey = (worldId: string, cx: number, cy: number) => `asset:map:chunk:v2:${worldId}:${cx}:${cy}`;
const NEGATIVE_MAP = 'text, labels, words, letters, watermark, signature, blurry, 3d perspective, isometric, characters, people';

export const MINIGAME_STATIONS: readonly { id: string; label: string; promptDesc: string }[] = [
  {
    id: 'kitchen-skillet',
    label: 'Kitchen Skillet & Butcher Block',
    promptDesc: 'cozy home kitchen butcher-block counter and warm stovetop range, soft evening pendant lighting',
  },
  {
    id: 'kitchen-simmer',
    label: 'Kitchen Simmer & Broth Counter',
    promptDesc: 'warm stovetop counter with simmering pot backdrop, spice jars and wooden spoon on tile wall',
  },
  {
    id: 'kitchen-bake',
    label: 'Kitchen Oven & Baking Counter',
    promptDesc: 'warm domestic oven window glow and wooden baking counter, flour dusted, cozy home atmosphere',
  },
  {
    id: 'kitchen-sink',
    label: 'Kitchen Sink & Drying Rack',
    promptDesc: 'clean stainless kitchen sink under a sunlit window with wooden dish drying rack and soap bottle',
  },
  {
    id: 'workout-home',
    label: 'Home Workout Space',
    promptDesc: 'bright uncluttered apartment living room workout corner with cork mat and soft window light',
  },
  {
    id: 'workout-gym',
    label: 'Fitness Gym Floor',
    promptDesc: 'modern neighborhood gym training floor with kettlebells, squat rack and warm industrial lighting',
  },
  {
    id: 'workout-dojo',
    label: 'Martial Arts Dojo Mats',
    promptDesc: 'clean spring-mounted tatami mats, wooden wall panels and leather heavy bag in a welcoming dojo',
  },
];

export interface AssetSourceConfig {
  kind?: ImageBackendKind;
  endpoint?: string;
  checkpoint?: string;
  apiKey?: string;
  quality?: 'turbo' | 'standard';
  controlNetPoseModel?: string;
  controlNetMapModel?: string;
}

/** Resolve the configured ImageSource directly from loaded Content (usable before a game starts). */
export function imageSourceFromContent(content: Content, override?: AssetSourceConfig): ImageSource | undefined {
  const s = content.settings('scenes');
  const rawKind = (override?.kind ?? String(s.source ?? 'painted')) as string;
  const endpoint = (override?.endpoint ?? String(s.endpoint ?? '')).trim();
  const checkpoint = (override?.checkpoint ?? String(s.checkpoint ?? '')).trim();
  const apiKey = (override?.apiKey ?? String(s.apiKey ?? '')).trim();
  const quality = (override?.quality ?? (String(s.quality ?? 'turbo') === 'standard' ? 'standard' : 'turbo')) as 'turbo' | 'standard';
  const steps = quality === 'standard' ? 24 : 8;
  const cfg = quality === 'standard' ? 5.5 : 2;

  if (rawKind === 'comfyui') {
    if (!endpoint || !checkpoint) return undefined;
    return new ComfySource({
      endpoint,
      checkpoint,
      steps,
      cfg,
      sampler: quality === 'standard' ? 'dpmpp_2m' : 'dpmpp_sde',
      scheduler: 'karras',
      controlNetPoseModel: override?.controlNetPoseModel ?? String(s.controlNetPoseModel ?? ''),
      controlNetMapModel: override?.controlNetMapModel ?? String(s.controlNetMapModel ?? ''),
      client: 'lifesim-assets',
      timeoutMs: 15 * 60_000,
    });
  }
  if (rawKind === 'sdapi') {
    if (!endpoint) return undefined;
    return new SdApiSource({
      endpoint,
      steps,
      cfg,
      sampler: quality === 'standard' ? 'DPM++ 2M Karras' : 'Euler a',
    });
  }
  if (rawKind === 'openai') {
    if (!endpoint) return undefined;
    return new OpenAIImageSource({
      endpoint,
      model: checkpoint || undefined,
      apiKey: apiKey || undefined,
    });
  }
  return undefined;
}

/** Resolve the currently configured ImageSource from `scenes` mod settings (or an explicit override). */
export function activeImageSource(game: Game, override?: AssetSourceConfig): ImageSource | undefined {
  return imageSourceFromContent(game.content, override);
}

/** Enumerate all visual catalog items & website banners for the active world as standard ArtEntry records. */
export function buildAssetCatalog(game: Game, styleOverride = ''): ArtEntry[] {
  const rules = worldRulesOf(game);
  const styleLine = [styleOverride.trim() || visualBibleOf(game, [], false).style.positive, rules.tone, 'era ' + rules.era]
    .filter(Boolean)
    .join(', ');
  const out: ArtEntry[] = [];
  const seenItems = new Set<string>();

  const pushItem = (item: ItemArtInput, desc: string, groupLabel: string) => {
    if (seenItems.has(item.id)) return;
    seenItems.add(item.id);
    const seed = hash32(`item|${item.id}`);
    const prompt = `centered studio product illustration of ${item.label}${desc ? ` (${desc})` : ''}, ${groupLabel.toLowerCase()}, ${styleLine}, clean soft dark slate backdrop, sharp silhouette, no text`;
    const req: ImageRequest = {
      key: itemSubjectKey(item.id),
      prompt,
      negative: NEGATIVE_ITEM,
      seed,
      width: 512,
      height: 512,
    };
    out.push({
      key: req.key,
      by: 'bundled.assets',
      kind: 'item',
      subject: item.id,
      label: item.label,
      note: groupLabel,
      request: req,
    });
  };

  const garments = (game.content.customRegistry<GarmentDef>('garments')?.all() ?? []) as GarmentDef[];
  for (const g of garments)
    pushItem({ id: g.id, label: g.label, category: 'Clothes', slot: g.slot, tags: g.tags }, g.description ?? g.wear, 'Clothes');

  const equipment = (game.content.customRegistry<EquipmentDef>('equipment')?.all() ?? []) as EquipmentDef[];
  for (const eq of equipment) pushItem({ id: eq.id, label: eq.label, category: 'Gear', slot: eq.slot, tags: eq.tags }, eq.description, 'Gear');

  const furniture = (game.content.customRegistry<FurnitureDef>('furniture')?.all() ?? []) as FurnitureDef[];
  for (const f of furniture) {
    const it = game.content.items.get(f.id);
    pushItem({ id: f.id, label: it?.label ?? f.name, category: 'Furniture', slot: f.slot }, it?.description ?? f.name, 'Furniture');
  }

  const vehicles = (game.content.customRegistry<VehicleDef>('vehicles')?.all() ?? []) as VehicleDef[];
  for (const v of vehicles) pushItem({ id: v.id, label: v.label, category: 'Vehicles', slot: v.mode }, v.description, 'Vehicles');

  for (const it of game.content.items.all()) {
    if (seenItems.has(it.id)) continue;
    if ((it.price ?? 0) <= 0 && !it.tags?.length) continue;
    pushItem({ id: it.id, label: it.label, category: 'Item', tags: it.tags }, it.description ?? '', 'Items');
  }

  // Website hero banners
  for (const site of allWebsitesOf(game)) {
    const seed = hash32(`web|${site.domain.toLowerCase()}`);
    const prompt = `wide editorial website hero illustration for "${site.title}" (${site.category}) in ${rules.worldName}, ${site.tagline}, ${styleLine}, atmospheric lighting, no text or letters`;
    const req: ImageRequest = {
      key: webSubjectKey(site.domain),
      prompt,
      negative: NEGATIVE_BANNER,
      seed,
      width: 896,
      height: 384,
    };
    out.push({
      key: req.key,
      by: 'bundled.assets',
      kind: 'web',
      subject: site.domain,
      label: site.title,
      note: `${site.domain} · ${site.category}`,
      request: req,
    });
  }

  // Interior Rooms (Homes & Indoor Public Venues)
  const visiblePlaces = Object.values(game.world.places).filter(
    (p) => (!p.hidden && p.public) || p.id === game.player.homeId || p.id === game.player.location,
  );

  for (const place of visiblePlaces) {
    const rooms = roomsOfPlace(place);
    if (!rooms.length) continue;
    const districtName = game.world.districts[place.district]?.name ?? rules.worldName;
    for (const room of rooms) {
      const key = roomSubjectKey(place.id, room.id);
      const seed = hash32(`room|${place.id}|${room.id}`);
      const prompt = `cozy architectural interior illustration of ${room.name} inside ${place.name} in ${districtName} (${room.description}), ${styleLine}, warm natural indoor light, lived-in details, no people, no text`;
      const req: ImageRequest = {
        key,
        prompt,
        negative: NEGATIVE_ROOM,
        seed,
        width: 896,
        height: 576,
      };
      out.push({
        key,
        by: 'bundled.assets',
        kind: 'room',
        subject: `${place.id}:${room.id}`,
        label: `${place.name} — ${room.name}`,
        note: room.kind,
        request: req,
      });
    }
  }

  // Recipes & Plated Dishes
  for (const r of recipesOf(game)) {
    const key = recipeSubjectKey(r.id);
    const seed = hash32(`recipe|${r.id}`);
    const prompt = `overhead studio culinary illustration of freshly plated ${r.label} (${r.description}), ${styleLine}, appetizing warm food lighting, clean ceramic plate on dark wood, no text`;
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'recipe',
      subject: r.id,
      label: r.label,
      note: r.category,
      request: { key, prompt, negative: NEGATIVE_ITEM, seed, width: 512, height: 512 },
    });
  }

  // Minigame Stations & Interactive Backdrops
  for (const st of MINIGAME_STATIONS) {
    const key = stationSubjectKey(st.id);
    const seed = hash32(`station|${st.id}`);
    const prompt = `wide atmospheric interior background illustration of ${st.promptDesc}, ${styleLine}, clean center framing for UI overlay, no people, no text`;
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'station',
      subject: st.id,
      label: st.label,
      note: st.id.startsWith('workout') ? 'Training Stage' : 'Kitchen Station',
      request: { key, prompt, negative: NEGATIVE_ROOM, seed, width: 768, height: 384 },
    });
  }

  // Body Schema Anatomy Diagrams (Front & Back for every registered schema: Human, Winged, Anthro, Android, Modded)
  for (const sc of bodySchemasRegistry(game)) {
    for (const side of ['front', 'back'] as const) {
      const key = bodySubjectKey(sc.id, side);
      const seed = hash32(`body|${sc.id}|${side}`);
      const prompt = `clean stylized anatomical silhouette diagram (${side} view) of ${sc.label} (${sc.summary}), minimalist medical-grade slate blueprint illustration, ${styleLine}, centered full-body pose, no text or labels`;
      out.push({
        key,
        by: 'bundled.assets',
        kind: 'body',
        subject: `${sc.id}:${side}`,
        label: `${sc.label} (${side === 'front' ? 'Front' : 'Back'})`,
        note: sc.speciesTag,
        request: { key, prompt, negative: NEGATIVE_ITEM, seed, width: 384, height: 576 },
      });
    }
  }

  // Skill Trees & Training Method Emblems
  const allTrees = [
    ...exerciseTreesRegistry(game).map((t) => ({ id: t.id, label: t.label, subtitle: t.subtitle, group: 'Fitness Tree' })),
    ...skillTreesRegistry(game).map((t) => ({ id: t.id, label: t.label, subtitle: t.subtitle, group: 'Skill Tree' })),
  ];
  for (const tr of allTrees) {
    const key = skillSubjectKey(tr.id);
    const seed = hash32(`skill|${tr.id}`);
    const prompt = `clean minimalist studio emblem icon representing ${tr.label} (${tr.subtitle}), ${styleLine}, centered symbolic illustration on dark slate backdrop, no text`;
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'skill',
      subject: tr.id,
      label: tr.label,
      note: tr.group,
      request: { key, prompt, negative: NEGATIVE_ITEM, seed, width: 512, height: 512 },
    });
  }

  // Activity Character Pose Keyframes (OpenPose 18-Keypoint ControlNet Templates)
  for (const p of POSE_CATALOG) {
    const key = poseSubjectKey(p.id);
    const seed = hash32(`pose|${p.id}`);
    const skeleton = BUILTIN_POSES[p.poseKey];
    const prompt = `${p.promptSubject}, ${p.backdropHint}, ${styleLine}, clean character silhouette, crisp anatomy, expressive lighting, no text`;
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'pose',
      subject: p.id,
      label: p.label,
      note: `${p.category} · OpenPose template`,
      request: {
        key,
        prompt,
        negative: NEGATIVE_BANNER,
        seed,
        width: 512,
        height: 512,
        pose: { image: openPoseSvgDataUrl(skeleton, 512, 512), strength: 0.85 },
      },
    });
  }

  // Illustrated Maps (World Town Map + Interior Floorplan Maps for SVG -> AI img2img painting)
  const townLayout = buildTownMapLayout(game.world, game.player.location);
  const townMapKey = townMapSubjectKey(townLayout.worldId);
  const districtNames = townLayout.districts.map((d) => d.name).join(', ');
  out.push({
    key: townMapKey,
    by: 'bundled.assets',
    kind: 'map',
    subject: `town:${townLayout.worldId}`,
    label: `${rules.worldName} — Town Map`,
    note: townLayout.biome === 'harbour-town' ? 'Coastal Town Cartography' : 'City Cartography',
    request: {
      key: townMapKey,
      prompt: `top-down overhead 2D illustrated town cartography map of ${rules.worldName} featuring ${districtNames}, hand-painted cozy RPG town map matching layout geometry, clean rooftops, roads, and water, ${styleLine}, no text, no labels`,
      negative: NEGATIVE_MAP,
      seed: hash32(`map|town|${townLayout.worldId}`),
      width: 896,
      height: 512,
    },
  });

  // Per-chunk City Atlas tiles (seamless 512x512 world chunks for infinite-world dragging & AI painting)
  for (const chunk of worldMapChunkDb.curatedChunks(game.world)) {
    const key = chunkMapSubjectKey(chunk.worldId, chunk.cx, chunk.cy);
    const placeNames = chunk.plots
      .map((p) => p.name)
      .slice(0, 6)
      .join(', ');
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'map',
      subject: `chunk:${chunk.worldId}:${chunk.cx}:${chunk.cy}`,
      label: `${chunk.title} — Map Chunk (${chunk.cx}, ${chunk.cy})`,
      note: `${chunk.plots.length} venues · Tile`,
      request: {
        key,
        prompt: `strictly orthogonal top-down 2D illustrated city atlas map tile for ${chunk.title} in ${rules.worldName}${placeNames ? ` containing ${placeNames}` : ''}, hand-painted cozy game cartography matching exact streets, city blocks, waterfront, and building footprints, ${styleLine}, no text, no labels`,
        negative: NEGATIVE_MAP,
        seed: chunk.seed,
        width: 768,
        height: 768,
      },
    });
  }

  for (const place of visiblePlaces) {
    const fp = floorplanOfPlace(place);
    if (!fp) continue;
    const key = interiorMapSubjectKey(place.id);
    const roomNames = fp.rooms.map((r) => r.room.name).join(', ');
    out.push({
      key,
      by: 'bundled.assets',
      kind: 'map',
      subject: `interior:${place.id}`,
      label: `${place.name} — Floorplan Map`,
      note: `${fp.rooms.length} rooms`,
      request: {
        key,
        prompt: `strictly orthogonal top-down 2D architectural floorplan map of ${place.name} (${place.kind}) showing ${roomNames}, cozy hand-painted game interior blueprint matching wall and furniture layout, warm lighting, ${styleLine}, no text, no people`,
        negative: NEGATIVE_MAP,
        seed: hash32(`map|interior|${place.id}`),
        width: 1024,
        height: 384,
      },
    });
  }

  return out;
}

/** Pre-load any previously generated/imported item & web raster assets from save storage into memory. */
export async function loadStoredAssets(game: Game): Promise<number> {
  const entries = buildAssetCatalog(game);
  let found = 0;
  for (const entry of entries) {
    if (assetStore.get(entry.key)) {
      found++;
      continue;
    }
    const url = await assetStore.find(entry.request as ImageRequest);
    if (url) found++;
  }
  return found;
}

/** Resolve an interior room's artwork: generated/uploaded raster if available, else instant procedural room SVG. */
export function resolveRoomAsset(
  placeId: Id,
  room: RoomDef,
  band: Band = 'day',
  sky: Sky = 'clear',
): { url: string; generated: boolean; key: string } {
  const key = roomSubjectKey(placeId, room.id);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: indoorPainting(room.kind, band, sky), generated: false, key };
}

/** Resolve a recipe/dish artwork: generated/uploaded raster if available, else instant plated-dish SVG. */
export function resolveRecipeAsset(recipe: { id: string; label: string; category?: string }): { url: string; generated: boolean; key: string } {
  const key = recipeSubjectKey(recipe.id);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: recipeDishSvg(recipe), generated: false, key };
}

/** Resolve a minigame station backdrop: generated/uploaded raster if available, else instant backdrop SVG. */
export function resolveStationAsset(stationId: string): { url: string; generated: boolean; key: string } {
  const key = stationSubjectKey(stationId);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: stationBackdropSvg(stationId), generated: false, key };
}

/** Resolve a body schema anatomy diagram plate (only returns generated raster URL or procedural diagram fallback). */
export function resolveBodyAsset(schemaId: string, side: 'front' | 'back'): { url: string; generated: boolean; key: string } {
  const key = bodySubjectKey(schemaId, side);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: bodyDiagramSvg(schemaId, side), generated: false, key };
}

/** Resolve a skill tree or training method emblem artwork. */
export function resolveSkillAsset(id: string, label: string, accent?: string): { url: string; generated: boolean; key: string } {
  const key = skillSubjectKey(id);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: skillEmblemSvg(id, label, accent), generated: false, key };
}

/** Resolve an AI-generated or procedural SVG architectural interior floorplan map. */
export function resolveInteriorMapAsset(
  place: Place,
  layout: FloorplanLayout,
  opts: { activeRoomId?: string; placedFurniture?: PlacedFurnitureView[] } = {},
): { url: string; generated: boolean; key: string; svgUrl: string } {
  const key = interiorMapSubjectKey(place.id);
  const svgUrl = svgMarkupToDataUrl(
    renderInteriorFloorplanSvg(place, layout, {
      activeRoomId: opts.activeRoomId,
      placedFurniture: opts.placedFurniture,
    }),
  );
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key, svgUrl };
  return { url: svgUrl, generated: false, key, svgUrl };
}

/** Resolve an AI-generated or procedural SVG cartographic Town Map. */
export function resolveTownMapAsset(game: Game): { url: string; generated: boolean; key: string; svgUrl: string } {
  const layout = buildTownMapLayout(game.world, game.player.location);
  const key = townMapSubjectKey(layout.worldId);
  const svgUrl = svgMarkupToDataUrl(renderExteriorTownSvg(layout));
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key, svgUrl };
  return { url: svgUrl, generated: false, key, svgUrl };
}

/** Resolve an AI-generated or procedural SVG City-Atlas tile for one `(cx, cy)` world map chunk. */
export function resolveChunkMapAsset(
  chunk: WorldMapChunk,
  power?: PowerMap,
  water?: WaterMap,
  houses?: readonly House[],
): { url: string; generated: boolean; key: string; svgUrl: string } {
  const key = chunkMapSubjectKey(chunk.worldId, chunk.cx, chunk.cy);
  const svgUrl = svgMarkupToDataUrl(
    renderWorldChunkSvg(chunk, { ...(power ? { power } : {}), ...(water ? { water } : {}), ...(houses ? { houses } : {}) }),
  );
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key, svgUrl };
  return { url: svgUrl, generated: false, key, svgUrl };
}

/** Resolve an AI-generated character pose keyframe; falls back to its OpenPose skeleton template URL. */
export function resolvePoseAsset(poseId: string, poseKey?: PoseId): { url: string; generated: boolean; key: string; templateUrl: string } {
  const catalogEntry = POSE_CATALOG.find((p) => p.id === poseId || p.poseKey === poseId);
  const resolvedKey = catalogEntry?.id ?? poseId;
  const resolvedPose = poseKey ?? catalogEntry?.poseKey ?? 'lift-lockout';
  const templateUrl = openPoseSvgDataUrl(BUILTIN_POSES[resolvedPose], 512, 512);
  const key = poseSubjectKey(resolvedKey);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key, templateUrl };
  return { url: templateUrl, generated: false, key, templateUrl };
}

/** Resolve an item's artwork: generated/uploaded raster if available, else instant procedural SVG. */
export function resolveItemAsset(item: ItemArtInput): { url: string; generated: boolean; key: string } {
  const key = itemSubjectKey(item.id);
  const stored = assetStore.get(key);
  if (stored) return { url: stored, generated: true, key };
  return { url: itemArtSvg(item), generated: false, key };
}

/** Find a public Place in the world that corresponds to a local website (for authentic venue hero photos). */
export function matchedPlaceForSite(game: Game, site: WebSiteDef): string | undefined {
  if (site.builtin) return undefined;
  const needle = `${site.title} ${site.domain.replace(/\.[a-z]{2,10}$/i, '').replace(/[-_]+/g, ' ')}`.toLowerCase();
  for (const p of Object.values(game.world.places)) {
    if (!p.public) continue;
    const pn = p.name.toLowerCase();
    const pSlug = pn.replace(/[^a-z0-9]+/g, ' ').trim();
    if (needle.includes(pn) || (pSlug.length >= 4 && needle.includes(pSlug))) return p.id;
  }
  return undefined;
}

/** Resolve a website's hero banner: generated/uploaded raster if available, else instant procedural SVG. */
export function resolveWebsiteBanner(game: Game, site: WebSiteDef): { url: string; generated: boolean; key: string; matchedPlaceId?: string } {
  const key = webSubjectKey(site.domain);
  const stored = assetStore.get(key);
  const matchedPlaceId = matchedPlaceForSite(game, site);
  if (stored) return { url: stored, generated: true, key, matchedPlaceId };
  const rules = worldRulesOf(game);
  return { url: websiteBannerSvg(site, rules), generated: false, key, matchedPlaceId };
}

/** Generate a single item or website asset through the configured ImageSource and cache it in assetStore. */
export async function generateSingleAsset(
  game: Game,
  entry: ArtEntry,
  options: { source?: ImageSource; styleOverride?: string; redoSeed?: number } = {},
): Promise<string> {
  const source = options.source ?? activeImageSource(game);
  if (!source)
    throw new Error(
      'No image server connected. Open the AI & Art Setup Wizard to connect ComfyUI, Forge, KoboldCpp, or an OpenAI-compatible Images API.',
    );
  const baseReq = entry.request as ImageRequest;
  let poseRef = baseReq.pose;
  let initRef = baseReq.init;
  if (entry.kind === 'pose') {
    const poseEntry = POSE_CATALOG.find((p) => p.id === entry.subject);
    if (poseEntry) {
      const png = await renderOpenPosePng(BUILTIN_POSES[poseEntry.poseKey], baseReq.width, baseReq.height);
      poseRef = { ...(baseReq.pose ?? {}), image: png };
    }
  } else if (entry.kind === 'map') {
    let svg: string | null = null;
    if (entry.subject.startsWith('town:')) {
      const townLayout = buildTownMapLayout(game.world, game.player.location);
      svg = renderExteriorTownSvg(townLayout, { structureOnly: true });
    } else if (entry.subject.startsWith('chunk:')) {
      const parts = entry.subject.slice('chunk:'.length).split(':');
      const cy = Number(parts.pop());
      const cx = Number(parts.pop());
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        const ch = worldMapChunkDb.getChunk(game.world, cx, cy);
        svg = renderWorldChunkSvg(ch, { structureOnly: true });
      }
    } else if (entry.subject.startsWith('interior:')) {
      const placeId = entry.subject.slice('interior:'.length);
      const place = game.world.places[placeId];
      const fp = floorplanOfPlace(place);
      if (place && fp) svg = renderInteriorFloorplanSvg(place, fp, { structureOnly: true });
    }
    if (svg) {
      const png = await rasterizeSvgToPng(svg, baseReq.width, baseReq.height);
      initRef = { ...(baseReq.init ?? {}), image: png, denoise: baseReq.init?.denoise ?? 0.52 };
    }
  }
  const bible = visualBibleOf(game, entry.kind === 'pose' ? [game.player.id] : [], false);
  const req: ImageRequest = {
    ...baseReq,
    ...(bible.loras.length ? { loras: bible.loras } : {}),
    ...(entry.kind === 'pose' && bible.characters[game.player.id]?.reference ? { characterRef: bible.characters[game.player.id]!.reference } : {}),
    ...(poseRef ? { pose: poseRef } : {}),
    ...(initRef ? { init: initRef } : {}),
    prompt: options.styleOverride?.trim() ? `${baseReq.prompt}, ${options.styleOverride.trim()}` : baseReq.prompt,
    seed: options.redoSeed ?? baseReq.seed,
  };
  const drawKey = keyOf('gen', [source.id, lookOf(req), req.width, req.height]);
  const drawReq: ImageRequest = { ...req, key: drawKey };
  assetStore.request(drawReq, source, true);
  await assetStore.idle();
  const url = assetStore.get(drawKey);
  if (!url) throw new Error(assetStore.status().lastError ?? 'Image generation did not produce an image.');
  await assetStore.put(entry.key, url, req);
  return url;
}

/** Save a user-uploaded image (data URL) as the custom artwork for any item or website banner. */
export async function saveCustomAsset(subjectKey: string, dataUrl: string): Promise<void> {
  await assetStore.put(subjectKey, dataUrl);
}

export interface UnifiedArtPack extends ArtPack {
  /** Optional custom/generated item & website banner raster assets keyed by `asset:item:<id>` / `asset:web:<domain>`. */
  assets?: Record<string, string>;
}

/** Export world scenes, portraits, AND any generated/uploaded item & web assets into one shareable .art-pack.json. */
export async function exportUnifiedArtPack(game: Game): Promise<UnifiedArtPack> {
  const base = await exportPack(game, { world: true });
  await loadStoredAssets(game);
  const assets: Record<string, string> = {};
  for (const entry of buildAssetCatalog(game)) {
    const url = assetStore.get(entry.key);
    if (url) assets[entry.key] = url;
  }
  return Object.keys(assets).length ? { ...base, assets } : base;
}

/** Import an .art-pack.json (supporting both classic scene/portrait packs and unified packs with item/web assets). */
export async function importUnifiedArtPack(game: Game, raw: unknown): Promise<{ added: number; kept: number; unused: number; assetsAdded: number }> {
  const pack = readPack(raw);
  const res = await importPack(game, pack);
  let assetsAdded = 0;
  const extra = (raw as { assets?: unknown } | null)?.assets;
  if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
    for (const [key, val] of Object.entries(extra as Record<string, unknown>)) {
      if (
        (key.startsWith('asset:item:') ||
          key.startsWith('asset:web:') ||
          key.startsWith('asset:room:') ||
          key.startsWith('asset:recipe:') ||
          key.startsWith('asset:station:') ||
          key.startsWith('asset:body:') ||
          key.startsWith('asset:skill:') ||
          key.startsWith('asset:pose:') ||
          key.startsWith('asset:map:')) &&
        typeof val === 'string' &&
        val.startsWith('data:image/')
      ) {
        await assetStore.put(key, val);
        assetsAdded++;
      }
    }
  }
  return { ...res, assetsAdded };
}

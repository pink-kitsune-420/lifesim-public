// Original procedural SVG cartography for interior floorplans and exterior town maps.
// Renders crisp vector architecture & terrain immediately offline AND generates clean structure-only PNGs
// for img2img / ControlNet AI map painting while keeping clickable rooms, spots, and pins pixel-aligned.

import { owns } from '@lifesim/engine';
import type { Place, World } from '@lifesim/engine';
import { WILD_PLACE, type FloorplanLayout, type FloorplanRoom, type StairSide } from '@lifesim/mod-core-life';
import type { PlacedFurnitureView } from '@lifesim/mod-home';
import { houseBox, UNIT, wholeFrame, type House } from '@lifesim/mod-building';
import { METRES_PER_UNIT } from './land';
import type { GasMap } from './gas-lines';
import type { PowerMap } from './power-lines';
import type { WaterMap } from './water-lines';
import { carriageWidth, roadKind, roadWidth } from './roads';
import { detectWorldBiome, WORLD_CHUNK_SIZE, type ChunkLandmark, type TownMapBiome, type WorldMapChunk } from './world-map-chunks';

export type { TownMapBiome };

export interface TownPlacePin {
  place: Place;
  shortName: string;
  x: number;
  y: number;
  districtId: string;
}

export interface TownDistrictZone {
  id: string;
  name: string;
  description: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  isCurrentDistrict: boolean;
  tint: string;
  pins: TownPlacePin[];
}

export interface TownMapLayout {
  width: number;
  height: number;
  biome: TownMapBiome;
  worldId: string;
  districts: TownDistrictZone[];
  pins: TownPlacePin[];
}

const DIST_PALETTE: Record<string, string> = {
  oldtown: '#2b2620',
  riverside: '#1d2b30',
  northgate: '#202636',
  eastfield: '#2a2420',
  harbour: '#1b2b34',
  hightown: '#2a2622',
  cliffs: '#202c24',
};

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function svgMarkupToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

/** Browser helper: rasterize any SVG markup string into a crisp PNG data URL for img2img / ControlNet APIs. */
export async function rasterizeSvgToPng(svg: string, width: number, height: number): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return svgMarkupToDataUrl(svg);
  }
  const url = svgMarkupToDataUrl(svg);
  try {
    const img = new Image();
    img.width = width;
    img.height = height;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not rasterize SVG map.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return url;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } catch {
    return url;
  }
}

/** Determine visible town places (excludes off-screen hidden ghost entries) and build a geographic district layout. */
export function buildTownMapLayout(world: World, currentPlaceId?: string): TownMapLayout {
  const me = world.characters[world.playerId];
  const curId = currentPlaceId ?? me?.location;
  const curPlace = curId ? world.places[curId] : undefined;
  // Only what can be walked to: another planet has a map of its own.
  const ground = world.districts[curPlace?.district ?? '']?.ground;
  const rawDistricts = Object.values(world.districts).filter((d) => d.ground === ground);

  // Exclude hidden off-screen places (e.g. "Homes in riverside", unowned NPC residences) unless owned/occupied by player
  const visiblePlaces = Object.values(world.places).filter((p) => {
    const isPlayerOwned = p.id === me?.homeId || owns(p, world.playerId) || p.id === curId;
    if (p.tags.includes(WILD_PLACE)) return false;
    if (p.hidden && !isPlayerOwned) return false;
    if (p.tags.includes('private-npc') && !isPlayerOwned) return false;
    return true;
  });

  const biome = detectWorldBiome(world);

  const W = 500;
  const H = rawDistricts.length <= 1 ? 220 : 284;
  const padX = 14;
  const padY = 14;
  const gapX = 16;
  const gapY = 14;

  // Order districts north-to-south (-y ascending), west-to-east (+x ascending) so geometry matches travel directions
  const sorted = [...rawDistricts].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 0.65) return dy;
    return a.x - b.x;
  });

  // Group places by district upfront so asymmetric 3-district layouts can give the hub district a full tall bay
  const placesByDist = new Map<string, Place[]>();
  for (const d of sorted) {
    const placesHere = visiblePlaces
      .filter((p) => p.district === d.id)
      .sort((a, b) => {
        if (a.id === me?.homeId) return -1;
        if (b.id === me?.homeId) return 1;
        if (a.viewpoint === 'exterior' && b.viewpoint !== 'exterior') return 1;
        if (b.viewpoint === 'exterior' && a.viewpoint !== 'exterior') return -1;
        return a.name.localeCompare(b.name);
      });
    placesByDist.set(d.id, placesHere);
  }

  // Compute non-overlapping bounding boxes for each district
  interface Box {
    d: (typeof sorted)[number];
    x: number;
    y: number;
    w: number;
    h: number;
  }
  const boxes: Box[] = [];
  if (sorted.length === 3) {
    // 3-district coastal/town layout: busiest hub district on full left half, other two stacked on the right
    const hub = [...sorted].sort((a, b) => (placesByDist.get(b.id)?.length ?? 0) - (placesByDist.get(a.id)?.length ?? 0))[0]!;
    const side = sorted.filter((d) => d.id !== hub.id);
    const leftW = 248;
    const rightX = padX + leftW + gapX;
    const rightW = W - padX - rightX;
    const halfH = (H - padY * 2 - gapY) / 2;
    boxes.push({ d: hub, x: padX, y: padY, w: leftW, h: H - padY * 2 });
    boxes.push({ d: side[0]!, x: rightX, y: padY, w: rightW, h: halfH });
    boxes.push({ d: side[1]!, x: rightX, y: padY + halfH + gapY, w: rightW, h: halfH });
  } else {
    const cols = sorted.length <= 1 ? 1 : sorted.length === 2 || sorted.length === 4 ? 2 : 3;
    const rows = Math.max(1, Math.ceil(sorted.length / cols));
    const cellW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const cellH = (H - padY * 2 - gapY * (rows - 1)) / rows;
    sorted.forEach((d, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      boxes.push({
        d,
        x: Math.round((padX + col * (cellW + gapX)) * 10) / 10,
        y: Math.round((padY + row * (cellH + gapY)) * 10) / 10,
        w: Math.round(cellW * 10) / 10,
        h: Math.round(cellH * 10) / 10,
      });
    });
  }

  const districts: TownDistrictZone[] = boxes.map(({ d, x, y, w: cellW, h: cellH }) => {
    const placesHere = placesByDist.get(d.id) ?? [];
    const n = placesHere.length;
    const pCols = n <= 1 ? 1 : n <= 4 ? 2 : cellH >= cellW * 0.9 && n <= 8 ? 2 : cellW >= 190 ? 3 : 2;
    const pRows = Math.max(1, Math.ceil(n / pCols));
    const innerPadX = 12;
    const headerH = 24;
    const footerPad = 8;
    const slotW = (cellW - innerPadX * 2) / pCols;
    const slotH = (cellH - headerH - footerPad) / pRows;

    const pins: TownPlacePin[] = placesHere.map((pl, pIdx) => {
      const pc = pIdx % pCols;
      const pr = Math.floor(pIdx / pCols);
      const px = Math.round((x + innerPadX + (pc + 0.5) * slotW) * 10) / 10;
      const py = Math.round((y + headerH + (pr + 0.44) * slotH) * 10) / 10;
      const maxLen = pCols >= 3 ? 13 : cellW >= 210 ? 17 : 15;
      const shortName = pl.name.length > maxLen ? pl.name.slice(0, maxLen - 2).trimEnd() + '…' : pl.name;
      return {
        place: pl,
        shortName,
        x: px,
        y: py,
        districtId: d.id,
      };
    });

    return {
      id: d.id,
      name: d.name,
      description: d.description,
      x,
      y,
      w: cellW,
      h: cellH,
      cx: Math.round((x + cellW / 2) * 10) / 10,
      cy: Math.round((y + cellH / 2) * 10) / 10,
      isCurrentDistrict: d.id === curPlace?.district,
      tint: DIST_PALETTE[d.id] ?? '#222a36',
      pins,
    };
  });

  return {
    width: W,
    height: H,
    biome,
    worldId: world.scenario || biome,
    districts,
    pins: districts.flatMap((d) => d.pins),
  };
}

function drawTreeCluster(cx: number, cy: number, r = 7, accent = '#3c6848'): string {
  return (
    `<g opacity="0.88">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#2b4d36"/>` +
    `<circle cx="${cx - r * 0.45}" cy="${cy + r * 0.2}" r="${r * 0.68}" fill="${accent}"/>` +
    `<circle cx="${cx + r * 0.4}" cy="${cy - r * 0.25}" r="${r * 0.62}" fill="#4d7e58"/>` +
    `</g>`
  );
}

function drawRoofFootprint(pin: TownPlacePin): string {
  const { place, x, y } = pin;
  const k = place.kind;
  const w = k === 'warehouse' || k === 'hospital' || k === 'furniture-shop' ? 28 : 22;
  const h = k === 'warehouse' || k === 'hospital' ? 16 : 14;
  const left = +(x - w / 2).toFixed(1);
  const top = +(y - h / 2 - 3).toFixed(1);

  if (k === 'park') {
    return (
      `<ellipse cx="${x}" cy="${y - 3}" rx="17" ry="11" fill="#2c4f37" stroke="#53855d" stroke-width="0.9"/>` +
      drawTreeCluster(x - 6, y - 5, 4.5) +
      drawTreeCluster(x + 6, y - 2, 4)
    );
  }
  if (k === 'quay') {
    return (
      `<rect x="${left - 4}" y="${top + 2}" width="${w + 8}" height="10" rx="1.5" fill="#70543a" stroke="#a6815b" stroke-width="0.8"/>` +
      `<path d="M${x - 10} ${top + 2}v10M${x} ${top + 2}v10M${x + 10} ${top + 2}v10" stroke="#4d3724" stroke-width="0.8"/>`
    );
  }
  if (k === 'camp') return `<path d="M${x - 9} ${top + h * 0.7}l9 -14l9 14z" fill="#8a744e" stroke="#c4ab7c" stroke-width="0.9"/>`;
  if (k === 'yard' || k === 'car-lot' || k === 'range') {
    return (
      `<rect x="${left - 2}" y="${top}" width="${w + 4}" height="${h}" rx="2" fill="#3a424d" stroke="#7d8c9e" stroke-width="0.9" stroke-dasharray="2.2 1.4"/>` +
      `<rect x="${left + 1}" y="${top + 3}" width="7" height="5" rx="1" fill="#6b8aad"/>` +
      `<rect x="${left + 10}" y="${top + 3}" width="7" height="5" rx="1" fill="#c77758"/>`
    );
  }
  if (k === 'home' || k === 'hostel') {
    const roof = k === 'hostel' ? '#4f6d82' : '#9c5a42';
    const ridge = k === 'hostel' ? '#7ea3bd' : '#c97e61';
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="${roof}" stroke="#d8c3a5" stroke-width="0.9"/>` +
      `<line x1="${left + 2}" y1="${top + h / 2}" x2="${left + w - 2}" y2="${top + h / 2}" stroke="${ridge}" stroke-width="1.4"/>` +
      `<rect x="${left + w - 6}" y="${top + 2}" width="3.5" height="3.5" fill="#d9cfc1"/>`
    );
  }
  if (k === 'cafe' || k === 'takeaway') {
    const roof = k === 'cafe' ? '#7d533c' : '#8e453b';
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="${roof}" stroke="#e3c79e" stroke-width="0.9"/>` +
      `<rect x="${left}" y="${top + h - 3.5}" width="${w}" height="3.5" rx="1" fill="#f0c064"/>` +
      `<path d="M${left + 5} ${top + h - 3.5}v3.5M${left + 11} ${top + h - 3.5}v3.5M${left + 17} ${top + h - 3.5}v3.5" stroke="#85452e" stroke-width="1.2"/>`
    );
  }
  if (k === 'hospital' || k === 'clinic') {
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="#4f6573" stroke="#b9d1de" stroke-width="0.9"/>` +
      `<path d="M${x - 1.5} ${top + 3.5}h3v3h3v3h-3v3h-3v-3h-3v-3h3z" fill="#e06560"/>`
    );
  }
  if (k === 'library' || k === 'college' || k === 'bank') {
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="#515c6e" stroke="#cad6e6" stroke-width="0.9"/>` +
      `<rect x="${left + 5}" y="${top + 3.5}" width="${w - 10}" height="${h - 7}" rx="1.2" fill="#7c9eb8" opacity="0.65"/>`
    );
  }
  if (k === 'warehouse' || k === 'furniture-shop' || k === 'market') {
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="#46515e" stroke="#8ea0b5" stroke-width="0.9"/>` +
      `<path d="M${left + 5} ${top + 1}v${h - 2}M${left + 11} ${top + 1}v${h - 2}M${left + 17} ${top + 1}v${h - 2}M${left + 23} ${top + 1}v${h - 2}" stroke="#6c7d91" stroke-width="0.8"/>`
    );
  }
  if (k === 'gym' || k === 'dojo') {
    const fill = k === 'dojo' ? '#425e49' : '#3d5366';
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2.5" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2.5" fill="${fill}" stroke="#b6d1bf" stroke-width="0.9"/>` +
      `<rect x="${left + 4}" y="${top + 4}" width="${w - 8}" height="${h - 8}" rx="1" fill="none" stroke="#9cc4a7" stroke-width="0.7" stroke-dasharray="2 1.5"/>`
    );
  }
  if (k === 'pub') {
    return (
      `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="#594335" stroke="#d8a866" stroke-width="0.9"/>` +
      `<circle cx="${x}" cy="${top + h / 2}" r="2.2" fill="#f5c96b"/>`
    );
  }
  // Shops, pharmacy, office, laundrette, driving-school
  return (
    `<rect x="${left + 1.5}" y="${top + 2}" width="${w}" height="${h}" rx="2" fill="rgba(7,10,16,0.45)"/>` +
    `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2" fill="#4c5566" stroke="#9eb0c9" stroke-width="0.9"/>` +
    `<rect x="${left + 2}" y="${top + h - 3}" width="${w - 4}" height="2" fill="#82a8cf" opacity="0.85"/>`
  );
}

/**
 * Render an illustrated pure-SVG exterior town cartography layer.
 * Pass `structureOnly: true` for clean img2img / ControlNet conditioning without labels or UI framing.
 */
export function renderExteriorTownSvg(layout: TownMapLayout, opts: { structureOnly?: boolean } = {}): string {
  const { width: W, height: H, biome, districts, pins } = layout;
  const structureOnly = !!opts.structureOnly;

  // Cartographic ground & subtle terrain contours
  const bg =
    `<defs>` +
    `<linearGradient id="ext-land" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#141c27"/><stop offset="55%" stop-color="#182230"/><stop offset="100%" stop-color="#121923"/>` +
    `</linearGradient>` +
    `<linearGradient id="ext-water" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#163547"/><stop offset="50%" stop-color="#1e4b62"/><stop offset="100%" stop-color="#153242"/>` +
    `</linearGradient>` +
    `<pattern id="ext-grid" width="24" height="24" patternUnits="userSpaceOnUse">` +
    `<path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(164,188,214,0.05)" stroke-width="0.7"/>` +
    `</pattern>` +
    `</defs>` +
    `<rect width="${W}" height="${H}" fill="url(#ext-land)"/>` +
    `<rect width="${W}" height="${H}" fill="url(#ext-grid)"/>`;

  // District organic blocks + park/hilltop contours
  const zonesSvg = districts
    .map((d) => {
      const trees =
        d.id === 'riverside' || d.id === 'cliffs'
          ? drawTreeCluster(d.x + d.w - 18, d.y + 18, 6.5) + drawTreeCluster(d.x + 18, d.y + d.h - 16, 5.5)
          : d.id === 'oldtown' || d.id === 'harbour'
            ? drawTreeCluster(d.x + d.w - 16, d.y + d.h - 14, 5)
            : '';
      return (
        `<rect x="${d.x - 4}" y="${d.y - 4}" width="${d.w + 8}" height="${d.h + 8}" rx="14" fill="${d.tint}" opacity="0.72" stroke="rgba(202,216,232,0.14)" stroke-width="1"/>` +
        trees
      );
    })
    .join('');

  // Biome waterway / harbour coast
  let waterSvg = '';
  if (biome === 'river-city') {
    const ry = H * 0.52;
    waterSvg =
      `<path d="M -10 ${ry + 26} C ${W * 0.25} ${ry - 24}, ${W * 0.48} ${ry + 36}, ${W * 0.72} ${ry - 14} S ${W + 10} ${ry + 18}, ${W + 14} ${ry + 8}" ` +
      `fill="none" stroke="#2c5f78" stroke-width="24" stroke-linecap="round" opacity="0.55"/>` +
      `<path d="M -10 ${ry + 26} C ${W * 0.25} ${ry - 24}, ${W * 0.48} ${ry + 36}, ${W * 0.72} ${ry - 14} S ${W + 10} ${ry + 18}, ${W + 14} ${ry + 8}" ` +
      `fill="none" stroke="url(#ext-water)" stroke-width="17" stroke-linecap="round"/>` +
      `<path d="M 30 ${ry + 19} C ${W * 0.26} ${ry - 22}, ${W * 0.48} ${ry + 33}, ${W * 0.71} ${ry - 14}" ` +
      `fill="none" stroke="rgba(164, 218, 240, 0.25)" stroke-width="1.2" stroke-dasharray="8 7"/>`;
  } else if (biome === 'harbour-town') {
    waterSvg =
      `<path d="M 0 ${H * 0.78} Q ${W * 0.28} ${H * 0.68}, ${W * 0.62} ${H * 0.79} T ${W} ${H * 0.72} V ${H} H 0 Z" fill="url(#ext-water)" opacity="0.88"/>` +
      `<path d="M 0 ${H * 0.78} Q ${W * 0.28} ${H * 0.68}, ${W * 0.62} ${H * 0.79} T ${W} ${H * 0.72}" fill="none" stroke="#9ec4d8" stroke-width="2" opacity="0.45"/>` +
      `<rect x="44" y="${H * 0.72}" width="36" height="9" rx="1.5" fill="#70543a"/>` +
      `<path d="M126 ${H * 0.87} L134 ${H * 0.79} L140 ${H * 0.87} Z" fill="#e5d7be" opacity="0.72"/>` +
      `<ellipse cx="133" cy="${H * 0.89}" rx="12" ry="3.5" fill="#7c563c"/>` +
      `<circle cx="${W - 36}" cy="34" r="6" fill="#d97b54" stroke="#f6e7cb" stroke-width="1.2"/>` +
      `<circle cx="${W - 36}" cy="34" r="13" fill="rgba(248, 214, 128, 0.16)"/>`;
  }

  // Arterial roads & bridges connecting districts and outer venues
  const roads: string[] = [];
  for (let i = 0; i + 1 < districts.length; i++) {
    const a = districts[i]!;
    const b = districts[i + 1]!;
    roads.push(`<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="#2b3342" stroke-width="9" stroke-linecap="round"/>`);
    roads.push(
      `<line x1="${a.cx}" y1="${a.cy}" x2="${b.cx}" y2="${b.cy}" stroke="rgba(226, 200, 146, 0.34)" stroke-width="1.1" stroke-dasharray="5 5"/>`,
    );
  }
  if (districts.length >= 3) {
    const first = districts[0]!;
    const last = districts[districts.length - 1]!;
    roads.push(
      `<line x1="${first.cx}" y1="${first.cy}" x2="${last.cx}" y2="${last.cy}" stroke="#272f3d" stroke-width="6.5" stroke-linecap="round"/>`,
    );
  }
  // Local street spurs inside each district connecting building pads smoothly
  for (const d of districts) {
    if (d.pins.length >= 2) {
      const yTop = Math.min(...d.pins.map((p) => p.y));
      const yBot = Math.max(...d.pins.map((p) => p.y));
      roads.push(
        `<rect x="${d.x + 14}" y="${yTop + 4}" width="${Math.max(20, d.w - 28)}" height="${Math.max(12, yBot - yTop + 4)}" rx="8" fill="none" stroke="rgba(46, 56, 72, 0.78)" stroke-width="4.5"/>`,
      );
    }
  }

  const footprintsSvg = pins.map((pin) => drawRoofFootprint(pin)).join('');

  const compassSvg = structureOnly
    ? ''
    : `<g transform="translate(${W - 24}, ${H - 24})" opacity="0.58">` +
      `<circle cx="0" cy="0" r="12" fill="rgba(16,22,32,0.75)" stroke="rgba(218,224,238,0.4)" stroke-width="0.9"/>` +
      `<polygon points="0,-9 2.6,0 0,3 -2.6,0" fill="#f0c064"/>` +
      `<polygon points="0,9 2.6,0 0,-1 -2.6,0" fill="rgba(196,208,228,0.55)"/>` +
      `<text x="0" y="-13.5" text-anchor="middle" font-size="6" font-weight="700" fill="#dce5f2" font-family="sans-serif">N</text>` +
      `</g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${bg}${waterSvg}${zonesSvg}${roads.join('')}${footprintsSvg}${compassSvg}</svg>`;
}

function roomFillPattern(kind: string): string {
  if (kind === 'kitchen' || kind === 'bathroom' || kind === 'locker' || kind === 'laundry' || kind === 'clinic-waiting' || kind === 'clinic-exam') {
    return 'url(#ip-tile)';
  }
  if (kind === 'mats') return 'url(#ip-tatami)';
  if (kind === 'weights' || kind === 'cardio' || kind === 'ring') return 'url(#ip-rubber)';
  if (kind === 'patio') return 'url(#ip-brick)';
  if (kind === 'warehouse' || kind === 'forecourt' || kind === 'workshop' || kind === 'market') return 'url(#ip-concrete)';
  return 'url(#ip-wood)';
}

function drawRoomArchitecture(r: FloorplanRoom, placedFurniture: PlacedFurnitureView[] = []): string {
  const { x, y, w, h, room } = r;
  const k = room.kind;
  const parts: string[] = [];

  if (k === 'living' || k === 'cottage') {
    // Cozy rug + Sofa along upper-left + Coffee table + Armchair + Side console
    parts.push(
      `<rect x="${x + w * 0.14}" y="${y + h * 0.24}" width="${w * 0.54}" height="${h * 0.42}" rx="4" fill="rgba(176,120,86,0.22)" stroke="rgba(222,174,132,0.34)" stroke-width="0.8"/>`,
    );
    parts.push(
      `<rect x="${x + w * 0.16}" y="${y + 14}" width="${w * 0.42}" height="15" rx="3.5" fill="#4f6b78" stroke="#9ec0cf" stroke-width="0.8"/>`,
    );
    parts.push(`<rect x="${x + w * 0.22}" y="${y + 34}" width="${w * 0.28}" height="8" rx="2" fill="#8b6647" stroke="#cfa982" stroke-width="0.7"/>`);
    parts.push(`<rect x="${x + w * 0.66}" y="${y + h * 0.36}" width="16" height="16" rx="3" fill="#5e766b" stroke="#a6c4b6" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + w - 22}" y="${y + 10}" width="14" height="7" rx="1" fill="#29323f" stroke="#9db2c8" stroke-width="0.6"/>`);
    if (k === 'cottage') {
      parts.push(`<rect x="${x + 8}" y="${y + 8}" width="18" height="9" rx="1.5" fill="#6b5245" stroke="#d4935d" stroke-width="0.8"/>`);
    }
  } else if (k === 'kitchen') {
    parts.push(
      `<path d="M ${x + 5} ${y + 5} H ${x + w - 5} V ${y + 16} H ${x + 19} V ${y + Math.min(h - 18, 44)} H ${x + 5} Z" fill="#614c3b" stroke="#c9b497" stroke-width="0.8"/>`,
    );
    parts.push(
      `<circle cx="${x + 30}" cy="${y + 8.5}" r="2" fill="none" stroke="#f0b65c" stroke-width="0.9"/><circle cx="${x + 37}" cy="${y + 8.5}" r="2" fill="none" stroke="#f0b65c" stroke-width="0.9"/>`,
    );
    parts.push(`<rect x="${x + w - 30}" y="${y + 7}" width="16" height="7" rx="1.2" fill="#4f7c8f" stroke="#bdd8e4" stroke-width="0.7"/>`);
    parts.push(`<rect x="${x + 5}" y="${y + h - 30}" width="14" height="15" rx="2" fill="#7c9eb0" stroke="#cde4f0" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + w * 0.45}" y="${y + h * 0.56}" width="26" height="16" rx="3" fill="#7c5b40" stroke="#c9a47e" stroke-width="0.8"/>`);
  } else if (k === 'bedroom') {
    parts.push(`<rect x="${x + w - 56}" y="${y + 8}" width="46" height="30" rx="3" fill="#465e6d" stroke="#b9cbd6" stroke-width="0.9"/>`);
    parts.push(
      `<rect x="${x + w - 24}" y="${y + 11}" width="10" height="10" rx="1.6" fill="#dce5ec"/><rect x="${x + w - 24}" y="${y + 24}" width="10" height="10" rx="1.6" fill="#dce5ec"/>`,
    );
    parts.push(`<rect x="${x + w - 54}" y="${y + 9}" width="24" height="28" rx="2" fill="#5e7f91" opacity="0.65"/>`);
    parts.push(`<rect x="${x + 8}" y="${y + 8}" width="14" height="26" rx="1.5" fill="#6c513b" stroke="#bca085" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + w * 0.36}" y="${y + h - 22}" width="24" height="10" rx="1.5" fill="#785a42" stroke="#bfa284" stroke-width="0.7"/>`);
  } else if (k === 'bathroom' || k === 'locker') {
    parts.push(
      `<rect x="${x + w - 32}" y="${y + 7}" width="24" height="24" rx="2" fill="rgba(128,200,228,0.28)" stroke="#9cd0e6" stroke-width="0.9"/>`,
    );
    parts.push(`<circle cx="${x + w - 20}" cy="${y + 19}" r="2.2" fill="#b4e0f2"/>`);
    parts.push(`<ellipse cx="${x + 20}" cy="${y + 17}" rx="8.5" ry="5.5" fill="#c7d8e0" opacity="0.45" stroke="#e2eef4" stroke-width="0.8"/>`);
    if (k === 'locker') {
      parts.push(`<rect x="${x + 8}" y="${y + h - 22}" width="${w * 0.42}" height="8" rx="1.5" fill="#8b6747" stroke="#c9a582" stroke-width="0.7"/>`);
    }
  } else if (k === 'counter' || k === 'bar') {
    parts.push(
      `<rect x="${x + 16}" y="${y + 18}" width="${Math.max(36, w - 32)}" height="12" rx="3" fill="#6e4e38" stroke="#d8b588" stroke-width="0.9"/>`,
    );
    parts.push(`<rect x="${x + 24}" y="${y + 20}" width="14" height="7" rx="1.5" fill="#8999a8" stroke="#dbe5ed" stroke-width="0.6"/>`);
    if (k === 'counter') {
      parts.push(`<circle cx="${x + w * 0.72}" cy="${y + h * 0.54}" r="5.5" fill="#856347" stroke="#d4b38b" stroke-width="0.8"/>`);
    } else {
      parts.push(`<rect x="${x + w * 0.62}" y="${y + h * 0.5}" width="26" height="14" rx="3" fill="#634538" stroke="#c79e72" stroke-width="0.8"/>`);
    }
  } else if (k === 'lounge') {
    parts.push(`<rect x="${x + 12}" y="${y + 16}" width="32" height="14" rx="2.5" fill="#684c3d" stroke="#bf987a" stroke-width="0.8"/>`);
    parts.push(`<circle cx="${x + w * 0.72}" cy="${y + h * 0.42}" r="8" fill="#5e4c44" stroke="#b69f8f" stroke-width="0.8"/>`);
    parts.push(`<circle cx="${x + w - 14}" cy="${y + 14}" r="4.5" fill="#467550" stroke="#76ab7e" stroke-width="0.7"/>`);
  } else if (k === 'patio') {
    parts.push(`<circle cx="${x + w * 0.3}" cy="${y + h * 0.42}" r="9" fill="#6e5442" stroke="#c9ab88" stroke-width="0.8"/>`);
    parts.push(`<circle cx="${x + w * 0.72}" cy="${y + h * 0.44}" r="9" fill="#6e5442" stroke="#c9ab88" stroke-width="0.8"/>`);
    parts.push(`<circle cx="${x + 12}" cy="${y + 12}" r="4.5" fill="#487c52"/><circle cx="${x + w - 12}" cy="${y + 12}" r="4.5" fill="#487c52"/>`);
  } else if (k === 'stacks' || k === 'study' || k === 'classroom') {
    parts.push(`<rect x="${x + 10}" y="${y + 10}" width="${w - 20}" height="10" rx="1.5" fill="#694b34" stroke="#bd9876" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + 14}" y="${y + h * 0.44}" width="${w * 0.36}" height="15" rx="2" fill="#73553b" stroke="#c9a582" stroke-width="0.8"/>`);
    parts.push(
      `<rect x="${x + w * 0.62}" y="${y + h * 0.44}" width="${w * 0.24}" height="15" rx="2" fill="#5c4738" stroke="#bfa084" stroke-width="0.8"/>`,
    );
  } else if (k === 'weights' || k === 'cardio') {
    parts.push(`<rect x="${x + 14}" y="${y + h * 0.34}" width="24" height="12" rx="2" fill="#3a4757" stroke="#99b0c7" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + w * 0.6}" y="${y + h * 0.34}" width="24" height="12" rx="2" fill="#3a4757" stroke="#99b0c7" stroke-width="0.8"/>`);
    if (k === 'weights') {
      parts.push(`<line x1="${x + w * 0.6}" y1="${y + h * 0.4}" x2="${x + w * 0.6 + 24}" y2="${y + h * 0.4}" stroke="#d6e2ed" stroke-width="1.5"/>`);
    }
  } else if (k === 'mats') {
    parts.push(
      `<rect x="${x + 10}" y="${y + 10}" width="${w - 20}" height="${h - 24}" rx="2" fill="rgba(128,176,126,0.22)" stroke="#8ec28a" stroke-width="0.9"/>`,
    );
    parts.push(`<line x1="${x + w / 2}" y1="${y + 10}" x2="${x + w / 2}" y2="${y + h - 14}" stroke="rgba(168,214,164,0.38)" stroke-width="0.8"/>`);
  } else if (k === 'ring') {
    parts.push(`<circle cx="${x + w * 0.24}" cy="${y + h * 0.36}" r="4.5" fill="#9c483d" stroke="#e39d7b" stroke-width="0.8"/>`);
    parts.push(`<circle cx="${x + w * 0.24}" cy="${y + h * 0.62}" r="4.5" fill="#9c483d" stroke="#e39d7b" stroke-width="0.8"/>`);
    parts.push(
      `<rect x="${x + w * 0.52}" y="${y + 14}" width="${w * 0.38}" height="${h - 32}" rx="2" fill="rgba(222,176,98,0.16)" stroke="#e0b468" stroke-width="1.1"/>`,
    );
  } else if (k === 'studio') {
    parts.push(`<line x1="${x + 10}" y1="${y + 6}" x2="${x + w - 10}" y2="${y + 6}" stroke="#a6def5" stroke-width="1.8"/>`);
    parts.push(`<rect x="${x + 14}" y="${y + 22}" width="22" height="10" rx="1.5" fill="#6b5694" opacity="0.65"/>`);
    parts.push(`<rect x="${x + 14}" y="${y + 38}" width="22" height="10" rx="1.5" fill="#6b5694" opacity="0.65"/>`);
  } else if (k === 'laundry') {
    for (let i = 0; i < 4; i++) {
      parts.push(
        `<rect x="${x + 12 + i * 20}" y="${y + 12}" width="16" height="15" rx="2" fill="#89a2b3" stroke="#d9e8f0" stroke-width="0.8"/><circle cx="${x + 20 + i * 20}" cy="${y + 19.5}" r="4.2" fill="#2e3f4d"/>`,
      );
    }
    parts.push(
      `<rect x="${x + w * 0.58}" y="${y + h * 0.42}" width="${w * 0.3}" height="14" rx="2" fill="#7c5d41" stroke="#cbb092" stroke-width="0.8"/>`,
    );
  } else if (k === 'fitting') {
    parts.push(`<rect x="${x + w * 0.62}" y="${y + 12}" width="24" height="28" rx="2" fill="#5e3e49" stroke="#d49aa8" stroke-width="0.9"/>`);
    parts.push(`<line x1="${x + 14}" y1="${y + 14}" x2="${x + 14}" y2="${y + h - 22}" stroke="#cde2ed" stroke-width="1.8"/>`);
    parts.push(`<rect x="${x + w * 0.36}" y="${y + h - 24}" width="28" height="9" rx="2" fill="#6d5673"/>`);
  } else if (k === 'clinic-waiting' || k === 'clinic-exam') {
    if (k === 'clinic-waiting') {
      parts.push(`<rect x="${x + 18}" y="${y + 14}" width="44" height="12" rx="2" fill="#5f7987" stroke="#bad0dc" stroke-width="0.8"/>`);
      parts.push(`<rect x="${x + w * 0.64}" y="${y + h * 0.46}" width="32" height="11" rx="2" fill="#465e6b" stroke="#9eb8c7" stroke-width="0.8"/>`);
    } else {
      parts.push(`<rect x="${x + 16}" y="${y + h * 0.36}" width="36" height="16" rx="2.5" fill="#7695a6" stroke="#dceaf2" stroke-width="0.9"/>`);
      parts.push(`<rect x="${x + w * 0.62}" y="${y + h * 0.36}" width="28" height="14" rx="2" fill="#5f7582" stroke="#bad0dc" stroke-width="0.8"/>`);
    }
  } else if (k === 'warehouse') {
    parts.push(`<rect x="${x + 12}" y="${y + 12}" width="${w * 0.35}" height="14" rx="1.5" fill="#4c5866" stroke="#d49b4a" stroke-width="0.8"/>`);
    parts.push(
      `<rect x="${x + w * 0.56}" y="${y + 12}" width="${w * 0.34}" height="14" rx="1.5" fill="#4c5866" stroke="#d49b4a" stroke-width="0.8"/>`,
    );
    parts.push(
      `<rect x="${x + w * 0.56}" y="${y + h * 0.54}" width="${w * 0.34}" height="14" rx="1.5" fill="#4c5866" stroke="#9eb0c2" stroke-width="0.8"/>`,
    );
  } else if (k === 'games') {
    parts.push(`<circle cx="${x + w * 0.34}" cy="${y + h * 0.48}" r="14" fill="#2e543a" stroke="#9e744e" stroke-width="1.2"/>`);
    parts.push(`<circle cx="${x + w * 0.76}" cy="${y + 14}" r="7" fill="#2b313a" stroke="#c96552" stroke-width="1"/>`);
  } else if (
    k === 'market' ||
    k === 'aisles' ||
    k === 'shop' ||
    k === 'showroom' ||
    k === 'appliances' ||
    k === 'workshop' ||
    k === 'office' ||
    k === 'bank' ||
    k === 'forecourt'
  ) {
    parts.push(`<rect x="${x + 14}" y="${y + 14}" width="${w * 0.34}" height="14" rx="2" fill="#556170" stroke="#9eb1c4" stroke-width="0.8"/>`);
    parts.push(`<rect x="${x + w * 0.56}" y="${y + 16}" width="${w * 0.32}" height="14" rx="2" fill="#635141" stroke="#c7a47e" stroke-width="0.8"/>`);
  }

  // Highlight custom bought furniture icons subtly in interior rooms
  if (placedFurniture.length > 0) {
    placedFurniture.slice(0, 4).forEach((f, idx) => {
      const fx = x + 16 + idx * 14;
      const fy = y + h - 13;
      parts.push(`<rect x="${fx}" y="${fy}" width="9" height="6" rx="1.2" fill="#d9a557" opacity="0.7" title="${esc(f.label)}"/>`);
    });
  }
  return parts.join('');
}

/** Stairs as a plan shows them, at one end of a flight: treads along the wall and an arrow the way they go. SVG paths. */
export function stairMark(
  x: number,
  y: number,
  side: StairSide,
  up: boolean,
): { x: number; y: number; w: number; h: number; treads: string; arrow: string } {
  const [w, h] = [13, 30];
  const left = side === 'left' ? x - 5 : x - w + 5;
  const top = y - h / 2;
  const [tip, tail, back] = up ? [top + 5, top + h - 5, 4] : [top + h - 5, top + 5, -4];
  const mid = left + w / 2;
  return {
    x: left,
    y: top,
    w,
    h,
    treads: [1, 2, 3, 4, 5, 6].map((i) => `M${left} ${top + (i * h) / 7}h${w}`).join(''),
    arrow: `M${mid} ${tail}V${tip}M${mid - 3} ${tip + back}L${mid} ${tip}L${mid + 3} ${tip + back}`,
  };
}

/**
 * Render an illustrated pure-SVG top-down architectural interior floorplan.
 * Pass `structureOnly: true` for clean img2img / ControlNet conditioning without selection glow or text labels.
 */
export function renderInteriorFloorplanSvg(
  place: Place,
  layout: FloorplanLayout,
  opts: { structureOnly?: boolean; activeRoomId?: string; placedFurniture?: PlacedFurnitureView[] } = {},
): string {
  const { width: W, height: H, rooms, entrance } = layout;
  const structureOnly = !!opts.structureOnly;
  const furnByRoom = new Map<string, PlacedFurnitureView[]>();
  for (const f of opts.placedFurniture ?? []) {
    const list = furnByRoom.get(f.roomId) ?? [];
    list.push(f);
    furnByRoom.set(f.roomId, list);
  }

  const defs =
    `<defs>` +
    `<pattern id="ip-wood" width="24" height="8" patternUnits="userSpaceOnUse">` +
    `<rect width="24" height="8" fill="#27201a"/><path d="M0 4h24M12 0v4M24 4v4" stroke="#362c23" stroke-width="0.75"/>` +
    `</pattern>` +
    `<pattern id="ip-tile" width="11" height="11" patternUnits="userSpaceOnUse">` +
    `<rect width="11" height="11" fill="#1e2b33"/><path d="M11 0H0v11" fill="none" stroke="rgba(182,216,236,0.2)" stroke-width="0.65"/>` +
    `</pattern>` +
    `<pattern id="ip-tatami" width="24" height="12" patternUnits="userSpaceOnUse">` +
    `<rect width="24" height="12" fill="#1f2e20"/><path d="M0 6h24M12 0v12" stroke="rgba(164,214,158,0.28)" stroke-width="0.75"/>` +
    `</pattern>` +
    `<pattern id="ip-rubber" width="12" height="12" patternUnits="userSpaceOnUse">` +
    `<rect width="12" height="12" fill="#1c222c"/><circle cx="3" cy="4" r="0.7" fill="rgba(196,212,232,0.2)"/><circle cx="9" cy="9" r="0.7" fill="rgba(196,212,232,0.18)"/>` +
    `</pattern>` +
    `<pattern id="ip-brick" width="16" height="8" patternUnits="userSpaceOnUse">` +
    `<rect width="16" height="8" fill="#2b211c"/><path d="M0 4h16M8 0v4M16 4v4" stroke="#45332b" stroke-width="0.8"/>` +
    `</pattern>` +
    `<pattern id="ip-concrete" width="20" height="20" patternUnits="userSpaceOnUse">` +
    `<rect width="20" height="20" fill="#1e242d"/><path d="M20 0H0v20" fill="none" stroke="rgba(186,204,224,0.14)" stroke-width="0.75"/>` +
    `</pattern>` +
    `<linearGradient id="ip-sun" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="rgba(156,216,246,0.22)"/><stop offset="100%" stop-color="rgba(156,216,246,0)"/>` +
    `</linearGradient>` +
    `</defs>`;

  const bg = `<rect width="${W}" height="${H}" rx="7" fill="#111722"/><rect x="7" y="7" width="${W - 14}" height="${H - 14}" rx="4.5" fill="#171f2c" stroke="#53637d" stroke-width="3"/>`;

  const roomsSvg = rooms
    .map((r) => {
      const isActive = !structureOnly && r.room.id === opts.activeRoomId;
      const fill = roomFillPattern(r.room.kind);
      const stroke = isActive ? '#f0c064' : 'rgba(206,218,236,0.44)';
      const sw = isActive ? 1.9 : 1.15;
      const winLine =
        r.y <= 14 && r.room.kind !== 'bathroom' && r.room.kind !== 'locker'
          ? `<rect x="${r.x + r.w * 0.28}" y="${r.y}" width="${r.w * 0.4}" height="${Math.min(26, r.h * 0.4)}" fill="url(#ip-sun)"/>` +
            `<line x1="${r.x + r.w * 0.28}" y1="8" x2="${r.x + r.w * 0.68}" y2="8" stroke="#a6def7" stroke-width="2.6" opacity="0.85"/>`
          : '';
      return (
        `<g>` +
        `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` +
        winLine +
        `<g opacity="${structureOnly ? 0.96 : isActive ? 0.96 : 0.72}">${drawRoomArchitecture(r, furnByRoom.get(r.room.id))}</g>` +
        `</g>`
      );
    })
    .join('');

  // Interior partition doors with clean quarter-circle swing arc
  const doorsSvg = rooms
    .flatMap((r) => r.doors)
    .filter((d) => !d.stairs)
    .map((d) =>
      d.horizontal
        ? `<line x1="${d.x - 10}" y1="${d.y}" x2="${d.x + 10}" y2="${d.y}" stroke="#121824" stroke-width="4.5"/>` +
          `<path d="M ${d.x - 9} ${d.y} A 9 9 0 0 1 ${d.x} ${d.y - 9} L ${d.x - 9} ${d.y}" fill="rgba(240,192,100,0.12)" stroke="#e6c47e" stroke-width="0.9"/>`
        : `<line x1="${d.x}" y1="${d.y - 10}" x2="${d.x}" y2="${d.y + 10}" stroke="#121824" stroke-width="4.5"/>` +
          `<path d="M ${d.x} ${d.y - 9} A 9 9 0 0 1 ${d.x + 9} ${d.y} L ${d.x} ${d.y - 9}" fill="rgba(240,192,100,0.12)" stroke="#e6c47e" stroke-width="0.9"/>`,
    )
    .join('');

  const stairsSvg = rooms
    .flatMap((r) => r.doors)
    .flatMap((d) => (d.stairs ? [stairMark(d.x, d.y, d.stairs.lower, true), stairMark(d.stairs.x, d.stairs.y, d.stairs.upper, false)] : []))
    .map(
      (m) =>
        `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="1" fill="#2b3340" stroke="#cdd9ea" stroke-width="0.9"/>` +
        `<path d="${m.treads}" stroke="#8d9db3" stroke-width="0.8"/><path d="${m.arrow}" fill="none" stroke="#f0c064" stroke-width="1.4"/>`,
    )
    .join('');
  // Between one storey and the next, open ground.
  const storeysSvg = (layout.levels ?? [])
    .slice(1)
    .map((l) => `<rect x="0" y="${l.y - 3}" width="${W}" height="6" fill="#0b0f16"/>`)
    .join('');

  // Front entrance doorway threshold & swing arc
  const entSvg =
    entrance.side === 'bottom'
      ? `<line x1="${entrance.x - 12}" y1="${entrance.y}" x2="${entrance.x + 12}" y2="${entrance.y}" stroke="#10151f" stroke-width="5"/>` +
        `<path d="M ${entrance.x - 11} ${entrance.y} A 11 11 0 0 1 ${entrance.x} ${entrance.y - 11}" fill="none" stroke="#f0c064" stroke-width="1" stroke-dasharray="2 1.5"/>`
      : `<line x1="${entrance.x}" y1="${entrance.y - 12}" x2="${entrance.x}" y2="${entrance.y + 12}" stroke="#10151f" stroke-width="5"/>` +
        `<path d="M ${entrance.x} ${entrance.y - 11} A 11 11 0 0 1 ${entrance.x + 11} ${entrance.y}" fill="none" stroke="#f0c064" stroke-width="1" stroke-dasharray="2 1.5"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" data-place="${esc(place.id)}">${defs}${bg}${storeysSvg}${roomsSvg}${doorsSvg}${stairsSvg}${entSvg}</svg>`;
}

function drawPlotFootprint(x: number, y: number, w: number, h: number, kind: string): string {
  const left = +(x - w / 2).toFixed(1);
  const top = +(y - h / 2).toFixed(1);
  if (kind === 'park') {
    return (
      `<rect x="${left - 6}" y="${top - 4}" width="${w + 12}" height="${h + 8}" rx="8" fill="#23412d" stroke="#4f825b" stroke-width="1.2"/>` +
      drawTreeCluster(x - w * 0.25, y - h * 0.16, 7) +
      drawTreeCluster(x + w * 0.24, y + h * 0.14, 6.5) +
      `<rect x="${x - 8}" y="${y + h * 0.24}" width="16" height="3.5" rx="1.5" fill="#9c754d"/>`
    );
  }
  if (kind === 'quay') {
    return (
      `<rect x="${left - 6}" y="${top + h * 0.2}" width="${w + 12}" height="14" rx="2" fill="#70543a" stroke="#b08b63" stroke-width="1"/>` +
      `<path d="M${x - 16} ${top + h * 0.2}v14M${x} ${top + h * 0.2}v14M${x + 16} ${top + h * 0.2}v14" stroke="#45301f" stroke-width="1"/>`
    );
  }
  if (kind === 'camp')
    return (
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="8" fill="#2c3a2c" stroke="#5d7a52" stroke-width="1.2" stroke-dasharray="3 2"/>` +
      `<path d="M${x - 11} ${top + h * 0.72}l11 -17l11 17z" fill="#8a744e" stroke="#c4ab7c" stroke-width="1.2"/>`
    );
  if (kind === 'yard' || kind === 'car-lot' || kind === 'range') {
    return (
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="#323b47" stroke="#7c8da3" stroke-width="1.2" stroke-dasharray="3 2"/>` +
      `<rect x="${left + 6}" y="${top + 6}" width="12" height="7" rx="1.5" fill="#6b8aad"/><rect x="${left + 22}" y="${top + 6}" width="12" height="7" rx="1.5" fill="#c77758"/>`
    );
  }
  if (kind === 'home' || kind === 'hostel') {
    const roof = kind === 'hostel' ? '#496880' : '#965640';
    const ridge = kind === 'hostel' ? '#86acc7' : '#cc8264';
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="${roof}" stroke="#dfd0b8" stroke-width="1.2"/>` +
      `<line x1="${left + 3}" y1="${y}" x2="${left + w - 3}" y2="${y}" stroke="${ridge}" stroke-width="2"/>` +
      `<rect x="${left + w - 9}" y="${top + 4}" width="5" height="5" rx="1" fill="#e5d9c8"/>`
    );
  }
  if (kind === 'cafe' || kind === 'takeaway') {
    const roof = kind === 'cafe' ? '#7b523b' : '#8d4339';
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="${roof}" stroke="#e8cea5" stroke-width="1.2"/>` +
      `<rect x="${left}" y="${top + h - 6}" width="${w}" height="6" rx="1.5" fill="#f0c064"/>` +
      `<path d="M${left + 8} ${top + h - 6}v6M${left + 18} ${top + h - 6}v6M${left + 28} ${top + h - 6}v6M${left + 38} ${top + h - 6}v6" stroke="#85452e" stroke-width="1.6"/>`
    );
  }
  if (kind === 'hospital' || kind === 'clinic') {
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="#496170" stroke="#c3d9e6" stroke-width="1.2"/>` +
      `<path d="M${x - 2.5} ${y - 7.5}h5v5h5v5h-5v5h-5v-5h-5v-5h5z" fill="#e36661"/>`
    );
  }
  if (kind === 'library' || kind === 'college' || kind === 'bank') {
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="#4b5769" stroke="#d0dceb" stroke-width="1.2"/>` +
      `<rect x="${left + 8}" y="${top + 6}" width="${w - 16}" height="${h - 12}" rx="2" fill="#82a6c2" opacity="0.65"/>`
    );
  }
  if (kind === 'warehouse' || kind === 'furniture-shop' || kind === 'market') {
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="2.5" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="2.5" fill="#424e5c" stroke="#99abc0" stroke-width="1.2"/>` +
      `<path d="M${left + 10} ${top + 2}v${h - 4}M${left + 20} ${top + 2}v${h - 4}M${left + 30} ${top + 2}v${h - 4}M${left + 40} ${top + 2}v${h - 4}" stroke="#6c7d91" stroke-width="1"/>`
    );
  }
  if (kind === 'gym' || kind === 'dojo') {
    const fill = kind === 'dojo' ? '#405d47' : '#3a5064';
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3.5" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3.5" fill="${fill}" stroke="#bdd9c6" stroke-width="1.2"/>` +
      `<rect x="${left + 7}" y="${top + 6}" width="${w - 14}" height="${h - 12}" rx="1.5" fill="none" stroke="#9fc9aa" stroke-width="1" stroke-dasharray="3 2"/>`
    );
  }
  if (kind === 'pub') {
    return (
      `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="#594335" stroke="#deb06b" stroke-width="1.2"/>` +
      `<circle cx="${x}" cy="${y}" r="3.8" fill="#f5c96b"/>`
    );
  }
  return (
    `<rect x="${left + 2}" y="${top + 3}" width="${w}" height="${h}" rx="3" fill="rgba(6,10,16,0.48)"/>` +
    `<rect x="${left}" y="${top}" width="${w}" height="${h}" rx="3" fill="#495365" stroke="#a6b9d1" stroke-width="1.2"/>` +
    `<rect x="${left + 3}" y="${top + h - 4}" width="${w - 6}" height="3" fill="#82a8cf" opacity="0.85"/>`
  );
}

/** What is written on the map beside what nobody built, the most telling first, and in which ink. */
const NAMED_ON_MAP: readonly [ChunkLandmark['kind'], string][] = [
  ['water-body', '#b9e2f5'],
  ['lake', '#b9e2f5'],
  ['forest', '#b5d8b0'],
  ['hill', '#d5d2b4'],
  ['crag', '#d5d2b4'],
  ['lighthouse', '#e8dcc0'],
  ['park', '#b5d8b0'],
  ['ruin', '#e0cfae'],
  ['stones', '#e0cfae'],
  ['cave', '#e0cfae'],
  ['bridge', '#dfe6ee'],
];

/** The names of waters, woods and heights. Where two would run into each other, the lesser one is left off. */
function drawPlaceNames(chunk: WorldMapChunk): string {
  const S = WORLD_CHUNK_SIZE;
  const taken: { x: number; y: number; half: number }[] = chunk.roads
    .filter((r) => r.name)
    .map((r) => ({ x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 + 3, half: r.name!.length * 2.9 }));
  const written = new Set<string>();
  let out = '';
  for (const [kind, ink] of NAMED_ON_MAP) {
    const size = (lm: ChunkLandmark) => (lm.w ?? lm.r ?? 0) * (lm.h ?? lm.r ?? 0);
    for (const lm of chunk.landmarks.filter((l) => l.kind === kind && l.label).sort((a, b) => size(b) - size(a))) {
      if (written.has(lm.label!)) continue;
      const half = lm.label!.length * 3.2;
      const x = Math.min(S - half - 6, Math.max(half + 6, lm.x));
      const y = Math.min(S - 8, Math.max(16, lm.y + (['lighthouse', 'cave', 'crag', 'bridge'].includes(kind) ? 24 : 4)));
      if (taken.some((t) => Math.abs(t.x - x) < t.half + half + 4 && Math.abs(t.y - y) < 14)) continue;
      taken.push({ x, y, half });
      written.add(lm.label!);
      out += `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" font-size="11.5" font-style="italic" font-weight="600" fill="${ink}" fill-opacity="0.85" stroke="#10202c" stroke-opacity="0.45" stroke-width="2" paint-order="stroke" font-family="serif">${esc(lm.label!)}</text>`;
    }
  }
  return out;
}

/**
 * Render one 512×512 seamless City-Atlas SVG map tile for a `(cx, cy)` chunk in the infinite world DB.
 * Pass `structureOnly: true` for clean img2img / ControlNet AI painting without street text labels.
 */
/** A power station from above: what it is made of, in outline. */
function drawWorks(lm: WorldMapChunk['landmarks'][number]): string {
  const { x, y } = lm;
  const ring = (r: number, fill: string, stroke: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
  const slab = (w: number, h: number, fill: string, stroke: string) => {
    const [a, b] = (lm.turns ?? 0) % 2 ? [h, w] : [w, h];
    return `<rect x="${x - a / 2}" y="${y - b / 2}" width="${a}" height="${b}" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>`;
  };
  switch (lm.what) {
    case 'wind-turbine':
      return `<g transform="translate(${x} ${y})" stroke="#e6ebee" stroke-width="2.4" stroke-linecap="round"><path d="M0 0 V-17 M0 0 L14.7 8.5 M0 0 L-14.7 8.5"/><circle r="2.6" fill="#e6ebee"/></g>`;
    case 'solar-row':
      return slab(48, 9, '#1f4468', '#7fb0d8');
    case 'cooling-tower':
      return ring(30, '#8d8a82', '#d8d5cc') + ring(17, '#3d3f42', '#a9a69e');
    case 'chimney':
      return ring(6, '#8a6a58', '#d9b8a2');
    case 'reactor-dome':
      return ring(27, '#9aa2a6', '#e2e7ea') + ring(12, 'none', '#e2e7ea');
    case 'coal-heap':
      return `<ellipse cx="${x}" cy="${y}" rx="19" ry="12" fill="#17181a" stroke="#4a4b50" stroke-width="1.2"/>`;
    case 'boiler-house':
    case 'turbine-hall':
      return slab(82, 42, '#5b4c45', '#b59a88');
    case 'turbine-house':
      return slab(35, 19, '#6a5a4c', '#c2a88c');
    case 'switchyard':
      return slab(40, 29, 'rgba(120,128,126,0.55)', '#aab4b2');
    case 'weir':
      return slab(7, 24, '#8d918f', '#d5dad8');
    case 'filter-bed':
      return slab(42, 28, '#4f8ba3', '#c9d6da');
    case 'settling-tank':
      return ring(22, '#5d6856', '#c4c1b8') + ring(3, '#c4c1b8', '#c4c1b8');
    case 'water-tank-round':
      return ring(13, '#a9b7be', '#dfe7ea');
    case 'digester':
      return ring(13, '#6d8a76', '#bcd0c2');
    case 'pump-house':
      return slab(42, 24, '#8d5c49', '#d3b3a4');
    case 'water-intake':
    case 'outfall':
      return slab(13, 11, '#8d918f', '#d5dad8');
    default:
      return '';
  }
}
/** Water towers and cisterns on a tile. */
export function drawWater(chunk: Pick<WorldMapChunk, 'cx' | 'cy'>, map: WaterMap): string {
  const S = WORLD_CHUNK_SIZE;
  return map.things
    .map((p) => ({ what: p.what, x: p.x / METRES_PER_UNIT - chunk.cx * S, y: p.z / METRES_PER_UNIT - chunk.cy * S }))
    .filter((p) => p.x > -20 && p.x < S + 20 && p.y > -20 && p.y < S + 20)
    .map(({ what, x, y }) => {
      const drop = `<path d="M ${x.toFixed(1)} ${(y - 7).toFixed(1)} c 7 8 6 13 0 13 c -6 0 -7 -5 0 -13 Z" fill="#7fc3de"/>`;
      if (what === 'conduit-house') return `<rect x="${(x - 6).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="12" height="10" fill="#8d867a" stroke="#d8d0c2" stroke-width="1.4"/>`;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="#33505e" stroke="#a8d4e6" stroke-width="1.8"/>${drop}`;
    })
    .join(''); // prettier-ignore
}
/** Houses people have built for themselves, and the ones they are still at. */
export function drawHouses(chunk: Pick<WorldMapChunk, 'cx' | 'cy'>, houses: readonly House[]): string {
  const S = WORLD_CHUNK_SIZE;
  const sz = (UNIT / METRES_PER_UNIT).toFixed(1);
  return houses
    .filter((h) => {
      const b = houseBox(h);
      const x = b.cx / METRES_PER_UNIT - chunk.cx * S;
      const y = b.cz / METRES_PER_UNIT - chunk.cy * S;
      return x > -24 && x < S + 24 && y > -24 && y < S + 24;
    })
    .map((h) => {
      const all = wholeFrame(h);
      const cells = new Map<string, { x: number; z: number; roofed: boolean; built: boolean }>();
      for (const p of Object.values(all)) {
        if (p.kind !== 'footing' && p.kind !== 'floor' && p.kind !== 'roof') continue;
        const k = `${p.x}:${p.z}`;
        const prev = cells.get(k) ?? { x: p.x, z: p.z, roofed: false, built: false };
        const id = `${p.kind}:${p.level}:${p.x}:${p.z}`;
        const isUp = !!h.frame[id];
        if (isUp) prev.built = true;
        if (p.kind === 'roof' && isUp) prev.roofed = true;
        cells.set(k, prev);
      }
      const rects = [...cells.values()].map((c) => {
        const rx = ((h.at.x + c.x * UNIT) / METRES_PER_UNIT - chunk.cx * S).toFixed(1);
        const ry = ((h.at.z + c.z * UNIT) / METRES_PER_UNIT - chunk.cy * S).toFixed(1);
        if (h.place || c.roofed) return `<rect x="${rx}" y="${ry}" width="${sz}" height="${sz}" fill="#b8684f" stroke="#f3e6cf" stroke-width="0.9"/>`;
        return `<rect x="${rx}" y="${ry}" width="${sz}" height="${sz}" fill="${c.built ? 'rgba(232,198,90,0.22)' : 'none'}" stroke="#e8c65a" stroke-width="1.2" stroke-dasharray="3 2"/>`;
      });
      return rects.join('');
    })
    .join('');
}
/** The high lines that cross a tile, and the substations on it. A mast by one is where the telephone gets its signal. */
export function drawPower(chunk: Pick<WorldMapChunk, 'cx' | 'cy'>, map: PowerMap): string {
  const S = WORLD_CHUNK_SIZE;
  const at = (p: { x: number; z: number }): [number, number] => [p.x / METRES_PER_UNIT - chunk.cx * S, p.z / METRES_PER_UNIT - chunk.cy * S];
  const near = ([x, y]: [number, number]) => x > -130 && x < S + 130 && y > -130 && y < S + 130;
  const f = (n: number) => n.toFixed(1);
  const wires = map.spans
    .map((s) => [at(s.a), at(s.b)] as const)
    .filter(([a, b]) => near(a) || near(b))
    .map(([a, b]) => `M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])}`);
  const feet = map.pylons.map(at).filter(near).map(([x, y]) => `<rect x="${f(x - 3)}" y="${f(y - 3)}" width="6" height="6"/>`); // prettier-ignore
  const yards = map.substations
    .map(at)
    .filter(near)
    .map(([x, y]) => `<rect x="${f(x - 20)}" y="${f(y - 14)}" width="40" height="28" rx="2" fill="#4c5553" stroke="#e8c65a" stroke-width="1.4"/><path d="M ${f(x + 3)} ${f(y - 10)} l -9 12 h 6 l -3 9 l 9 -12 h -6 Z" fill="#e8c65a"/>`); // prettier-ignore
  if (!wires.length && !yards.length) return '';
  return `<g class="power"><path d="${wires.join(' ')}" fill="none" stroke="#c9b26a" stroke-opacity="0.75" stroke-width="1.6" stroke-dasharray="9 4"/><g fill="#c9b26a">${feet.join('')}</g>${yards.join('')}</g>`;
}

/** Gas regulator / governor stations on a tile. */
export function drawGas(chunk: Pick<WorldMapChunk, 'cx' | 'cy'>, map: GasMap): string {
  const S = WORLD_CHUNK_SIZE;
  return map.things
    .map((p) => ({ x: p.x / METRES_PER_UNIT - chunk.cx * S, y: p.z / METRES_PER_UNIT - chunk.cy * S }))
    .filter((p) => p.x > -20 && p.x < S + 20 && p.y > -20 && p.y < S + 20)
    .map(
      ({ x, y }) =>
        `<rect x="${(x - 7).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="14" height="12" rx="2" fill="#4f4324" stroke="#e6be38" stroke-width="1.6"/>` +
        `<path d="M ${x.toFixed(1)} ${(y - 3.5).toFixed(1)} c 3.2 3.8 2.8 7 0 7 c -2.8 0 -3.2 -3.2 0 -7 Z" fill="#ffd98a"/>`,
    )
    .join('');
}

export function renderWorldChunkSvg(
  chunk: WorldMapChunk,
  opts: { structureOnly?: boolean; power?: PowerMap; water?: WaterMap; gas?: GasMap; houses?: readonly House[] } = {},
): string {
  const S = WORLD_CHUNK_SIZE;
  const structureOnly = !!opts.structureOnly;
  const uid = `ch_${chunk.cx}_${chunk.cy}`.replace(/-/g, 'm');

  const isWater = chunk.kind === 'water';
  const baseFill = isWater
    ? '#143345'
    : chunk.kit === 'lunar'
      ? '#252830'
      : chunk.kit === 'martian'
        ? '#3b241c'
        : chunk.kit === 'fey'
          ? '#192438'
          : chunk.kit === 'arcane'
            ? '#231f3b'
            : chunk.kit === 'primitive'
              ? '#242b1c'
              : chunk.kit === 'industrial'
                ? '#221e1c'
                : chunk.kit === 'steampunk'
                  ? '#282019'
                  : chunk.kit === 'solarpunk'
                    ? '#172b24'
                    : chunk.kit === 'otherworld'
                      ? '#2b2438'
                      : chunk.curated
                        ? '#161f2b'
                        : chunk.kind === 'highway'
                          ? '#151d27'
                          : '#141e22';

  const defs =
    `<defs>` +
    `<pattern id="g_${uid}" width="32" height="32" patternUnits="userSpaceOnUse">` +
    `<path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(166,192,220,0.045)" stroke-width="0.8"/>` +
    `</pattern>` +
    `<linearGradient id="w_${uid}" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#173a4e"/><stop offset="100%" stop-color="#1d516b"/>` +
    `</linearGradient>` +
    `</defs>`;

  // A tile that hangs in space is stars, with whatever deck there is laid over them.
  const star = (i: number, salt: number) => (((chunk.seed ^ (i * 7919 + salt)) >>> 0) * 2654435761) % 4294967296;
  const bg = chunk.deck
    ? `<rect width="${S}" height="${S}" fill="#080b18"/><g fill="#dfe8ff">` +
      Array.from(
        { length: 46 },
        (_, i) => `<circle cx="${star(i, 1) % S}" cy="${star(i, 2) % S}" r="${i % 7 ? 0.7 : 1.3}" opacity="${i % 3 ? 0.45 : 0.8}"/>`,
      ).join('') +
      `</g>` +
      chunk.deck
        .map(
          (d) =>
            `<rect x="${d.x - d.w / 2}" y="${d.y - d.h / 2}" width="${d.w}" height="${d.h}" rx="6" fill="#222c3d" stroke="#5fc6dc" stroke-opacity="0.5" stroke-width="2"/>`,
        )
        .join('')
    : `<rect width="${S}" height="${S}" fill="${baseFill}"/><rect width="${S}" height="${S}" fill="url(#g_${uid})"/>`;

  // The ground between the streets
  const cuts = (axis: 'x' | 'y') => {
    const lines = chunk.roads
      .filter((r) => (axis === 'x' ? r.x1 === r.x2 : r.y1 === r.y2))
      .map((r) => [axis === 'x' ? r.x1 : r.y1, roadWidth(roadKind(r.road)) / 2 / METRES_PER_UNIT] as const)
      .sort((a, b) => a[0] - b[0]);
    return lines
      .map(([at, half], i): [number, number] => [i ? lines[i - 1]![0] + lines[i - 1]![1] : 10, at - half])
      .concat([[lines.at(-1)![0] + lines.at(-1)![1], 502]]);
  };
  const cityBlocks =
    chunk.curated && !chunk.field && !['medieval', 'ruined', 'station', 'otherworld', 'lunar', 'martian', 'fey'].includes(chunk.kit ?? '')
      ? `<g opacity="0.72" fill="#1d2836" stroke="rgba(182,202,224,0.1)" stroke-width="1">` +
        cuts('y')
          .slice(0, 3)
          .flatMap(([y0, y1]) => cuts('x').map(([x0, x1]) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="5"/>`))
          .join('') +
        `</g>`
      : '';

  // Landmarks (waterways, parks, bridges, countryside groves, hills, lighthouses, coast piers)
  const landmarksSvg = chunk.landmarks
    .map((lm) => {
      if (lm.kind === 'prop') {
        if (lm.landmarkId) {
          if (lm.what === 'crater')
            return `<circle cx="${lm.x}" cy="${lm.y}" r="11" fill="rgba(28,32,40,0.65)" stroke="#9da3b0" stroke-width="1.6"/>`;
          if (lm.what === 'standing-crystal' || lm.what === 'ley-stone')
            return `<polygon points="${lm.x},${lm.y - 10} ${lm.x + 8},${lm.y} ${lm.x},${lm.y + 10} ${lm.x - 8},${lm.y}" fill="#5ee0f5" fill-opacity="0.72" stroke="#dffbff" stroke-width="1.2"/>`;
          if (lm.what === 'ruin-monolith')
            return `<rect x="${lm.x - 7}" y="${lm.y - 7}" width="14" height="14" rx="2" fill="#7d6e5c" stroke="#e2c898" stroke-width="1.4"/>`;
          return `<circle cx="${lm.x}" cy="${lm.y}" r="7.5" fill="#d99a4a" fill-opacity="0.78" stroke="#fff2d6" stroke-width="1.2"/>`;
        }
        return chunk.works ? drawWorks(lm) : '';
      }
      if (lm.kind === 'water-body') {
        if (lm.path) {
          if (chunk.biome === 'harbour-town') {
            return `<path d="${lm.path}" fill="url(#w_${uid})"/><path d="${lm.path.split(' L ')[0]}" fill="none" stroke="#9ac2d6" stroke-width="2" opacity="0.45"/>`;
          }
          return (
            `<path d="${lm.path}" fill="none" stroke="#2c607a" stroke-width="34" stroke-linecap="round" opacity="0.55"/>` +
            `<path d="${lm.path}" fill="none" stroke="url(#w_${uid})" stroke-width="24" stroke-linecap="round"/>` +
            `<path d="${lm.path}" fill="none" stroke="rgba(168,220,242,0.28)" stroke-width="1.4" stroke-dasharray="10 9"/>`
          );
        }
        return `<path d="M 40 120 q 40 -8 80 0 t 80 0 M 240 310 q 40 -8 80 0 t 80 0" fill="none" stroke="rgba(164,218,240,0.2)" stroke-width="1.5"/>`;
      }
      if (lm.kind === 'park') {
        const w = lm.w ?? 80;
        const h = lm.h ?? 52;
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="10" fill="#213d2a" stroke="#4b7c57" stroke-width="1"/>`;
      }
      if (lm.kind === 'grove') {
        return drawTreeCluster(lm.x, lm.y, Math.min(18, (lm.r ?? 22) * 0.55));
      }
      if (lm.kind === 'hill') {
        // Two rings, like contour lines.
        const [rx, ry] = [(lm.w ?? 120) / 2, (lm.h ?? 80) / 2];
        if (lm.rocky)
          return (
            [
              [0.5, 'rgba(132, 132, 122, 0.3)'],
              [0.34, 'rgba(158, 160, 160, 0.42)'],
              [0.2, 'rgba(226, 232, 240, 0.6)'],
            ] as const
          )
            .map(([k, c]) => `<ellipse cx="${lm.x}" cy="${lm.y}" rx="${rx * k}" ry="${ry * k}" fill="${c}"/>`)
            .join('');
        return [0.8, 0.45]
          .map(
            (k) =>
              `<ellipse cx="${lm.x}" cy="${lm.y}" rx="${rx * k}" ry="${ry * k}" fill="rgba(112, 132, 92, 0.13)" stroke="rgba(150,176,128,0.2)" stroke-width="1"/>`,
          )
          .join('');
      }
      if (lm.kind === 'forest') {
        const [rx, ry] = [(lm.w ?? 200) / 2, (lm.h ?? 200) / 2];
        const trees = Array.from({ length: Math.round((rx * ry) / 900) }, (_, i) => {
          // Evenly scattered without a pattern showing.
          const [a, q] = [i * 2.39996, Math.sqrt((i + 0.5) / ((rx * ry) / 900)) * 0.92];
          return `<circle cx="${(lm.x + Math.cos(a) * q * rx).toFixed(1)}" cy="${(lm.y + Math.sin(a) * q * ry).toFixed(1)}" r="7"/>`;
        });
        return `<ellipse cx="${lm.x}" cy="${lm.y}" rx="${rx}" ry="${ry}" fill="rgba(34, 66, 42, 0.55)"/><g fill="#2c5a38" stroke="#3f7a4c" stroke-width="0.8">${trees.join('')}</g>`;
      }
      if (lm.kind === 'crag') {
        const [w, h] = [lm.w ?? 24, lm.h ?? 18];
        return `<path d="M ${lm.x - w / 2} ${lm.y + h / 2} L ${lm.x - w * 0.1} ${lm.y - h * 0.7} L ${lm.x + w / 2} ${lm.y + h / 2} Z" fill="#6f7276" stroke="#a7abb0" stroke-width="1"/>`;
      }
      if (lm.kind === 'cave') {
        return `<path d="M ${lm.x - 9} ${lm.y + 7} v -7 a 9 9 0 0 1 18 0 v 7 Z" fill="#15171c" stroke="#c9b68f" stroke-width="2"/>`;
      }
      if (lm.kind === 'stones' || lm.kind === 'ruin') {
        return Array.from({ length: 7 }, (_, i) => {
          const a = (i / 7) * Math.PI * 2;
          return `<rect x="${(lm.x + Math.cos(a) * 15 - 2.5).toFixed(1)}" y="${(lm.y + Math.sin(a) * 11 - 3).toFixed(1)}" width="5" height="6" fill="#a7a69c"/>`;
        }).join('');
      }
      if (lm.kind === 'lake' && lm.path) {
        return `<path d="${lm.path}" fill="url(#w_${uid})" stroke="#9ac2d6" stroke-opacity="0.4" stroke-width="1.6"/>`;
      }
      if (lm.kind === 'path' && lm.path) {
        return `<path d="${lm.path}" fill="none" stroke="#6b5a45" stroke-width="${roadWidth(roadKind(lm.road ?? 'trail')) / METRES_PER_UNIT + 1}" stroke-opacity="0.8" stroke-linecap="round"/>`;
      }
      if (lm.kind === 'field') {
        const w = lm.w ?? 120;
        const h = lm.h ?? 80;
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="8" fill="rgba(62, 92, 58, 0.25)" stroke="rgba(136,168,128,0.24)" stroke-width="1"/>`;
      }
      if (lm.kind === 'bridge') {
        const w = lm.w ?? 26;
        const h = lm.h ?? 36;
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="2" fill="#4b5563" stroke="#d8b989" stroke-width="1.2"/>`;
      }
      if (lm.kind === 'pier') {
        const w = lm.w ?? 80;
        const h = lm.h ?? 14;
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="2" fill="#70543a" stroke="#b08b63" stroke-width="1"/>`;
      }
      if (lm.kind === 'mooring' && lm.what === 'bay') return '';
      if (lm.kind === 'mooring' && (lm.what === 'plane' || lm.what === 'helicopter' || lm.what === 'skiff')) {
        const wings =
          lm.what === 'skiff' ? 'M -10 -8 h 9 v 16 h -9 Z' : lm.what === 'plane' ? 'M 3 -15 h 5 v 30 h -5 Z' : 'M -8 -8 l 16 16 M 8 -8 l -16 16';
        return `<g transform="translate(${lm.x} ${lm.y}) rotate(${(1 - (lm.turns ?? 0)) * 90})" fill="#eef0ee" stroke="#eef0ee" stroke-width="1.6"><path d="M -14 -1.5 H 9 q 4 1.5 0 3 H -14 Z"/><path d="${wings}"/></g>`;
      }
      if (lm.kind === 'mooring' || lm.kind === 'ship') {
        const [long, broad] = lm.what === 'big-boat' ? [13, 5] : [4.6, 2.2];
        const [rx, ry] = lm.kind === 'ship' ? [14, 5] : (lm.turns ?? 0) % 2 ? [long, broad] : [broad, long];
        return `<ellipse cx="${lm.x}" cy="${lm.y}" rx="${rx}" ry="${ry}" fill="#8a5a36" stroke="#e8d3ae" stroke-width="1"/>`;
      }
      if (lm.kind === 'lighthouse') {
        return (
          `<circle cx="${lm.x}" cy="${lm.y}" r="22" fill="rgba(248, 214, 128, 0.16)"/>` +
          `<circle cx="${lm.x}" cy="${lm.y}" r="8" fill="#d97b54" stroke="#f6e7cb" stroke-width="1.5"/>`
        );
      }
      if (lm.kind === 'paving') {
        const [w, h] = [lm.w ?? 60, lm.h ?? 60];
        if (lm.what === 'helipad')
          return `<circle cx="${lm.x}" cy="${lm.y}" r="${w / 2}" fill="none" stroke="#c9ced6" stroke-opacity="0.55" stroke-width="1.6"/>`;
        if (lm.what === 'runway')
          return (
            `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="2" fill="#30353d" stroke="#8b93a0" stroke-width="1"/>` +
            `<path d="M ${lm.x - w / 2 + 34} ${lm.y} H ${lm.x + w / 2 - 34}" stroke="#e8ecf2" stroke-opacity="0.7" stroke-width="2" stroke-dasharray="16 12"/>`
          );
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="3" fill="${lm.what === 'earth' ? '#474438' : '#5b5a58'}"${lm.what ? '' : ' stroke="#8b8577" stroke-width="1"'}/>`;
      }
      if (lm.kind === 'town-wall') {
        const [w, h] = [lm.w ?? 4, lm.h ?? 4];
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" fill="#8f8a7c"/>`;
      }
      if (lm.kind === 'gatehouse') {
        const [w, h] = lm.across ? [lm.w ?? 34, lm.h ?? 16] : [lm.h ?? 16, lm.w ?? 34];
        return `<rect x="${lm.x - w / 2}" y="${lm.y - h / 2}" width="${w}" height="${h}" rx="2" fill="none" stroke="#c4bca6" stroke-width="3"/>`;
      }
      if (lm.kind === 'tower') return `<circle cx="${lm.x}" cy="${lm.y}" r="${lm.r ?? 9}" fill="#8f8a7c" stroke="#c4bca6" stroke-width="1.5"/>`;
      if (lm.kind === 'signpost' && !structureOnly && lm.label) {
        return `<text x="${lm.x}" y="${lm.y - 26}" text-anchor="middle" font-size="10.5" font-weight="700" fill="rgba(164,184,210,0.58)" font-family="sans-serif">${esc(lm.label)}</text>`;
      }
      return '';
    })
    .join('');

  const placeNames = structureOnly ? '' : drawPlaceNames(chunk);

  // Roads: sidewalk casing + asphalt surface + subtle center stripe
  const roadsSvg = chunk.roads
    .map((rd) => {
      const kind = roadKind(rd.road);
      const across = carriageWidth(kind) / METRES_PER_UNIT;
      const line = (stroke: string, width: number, extra = '') =>
        `<line x1="${rd.x1}" y1="${rd.y1}" x2="${rd.x2}" y2="${rd.y2}" stroke="${stroke}" stroke-width="${width.toFixed(1)}"${extra}/>`;
      const casing = line('#394659', kind.city ? roadWidth(kind) / METRES_PER_UNIT : across + 3);
      const core = line('#26303f', across);
      const dash = kind.main ? line('rgba(232,202,140,0.34)', 1.3, ' stroke-dasharray="8 8"') : '';
      const nameTxt =
        !structureOnly && rd.name
          ? `<text x="${Math.round((rd.x1 + rd.x2) / 2)}" y="${Math.round((rd.y1 + rd.y2) / 2) + 3}" text-anchor="middle" font-size="9.5" font-weight="700" fill="rgba(182,198,220,0.48)" font-family="sans-serif">${esc(rd.name)}</text>`
          : '';
      return casing + core + dash + nameTxt;
    })
    .join('');

  // Ordinary neighbours stay quiet so venues stand out
  const hallsSvg = (chunk.halls ?? [])
    .map((h) =>
      [
        [1, '#77736c'],
        [0.8, '#8f8a80'],
        [0.58, '#4d7a4a'],
      ]
        .map(([k, c]) => `<ellipse cx="${h.x}" cy="${h.y}" rx="${(h.w / 2) * (k as number)}" ry="${(h.h / 2) * (k as number)}" fill="${c}"/>`)
        .join(''),
    )
    .join('');
  const infillSvg = chunk.infill
    .map(
      (b) =>
        `<rect x="${b.x - b.w / 2}" y="${b.y - b.h / 2}" width="${b.w}" height="${b.h}" rx="2.5" fill="#2a3747" stroke="rgba(176,198,224,0.22)" stroke-width="1"/>`,
    )
    .join('');
  const plotsSvg = chunk.plots.map((pl) => drawPlotFootprint(pl.x, pl.y, pl.w, pl.h, pl.kind)).join('');

  // Subtle east-west railway line along y = 48 (18m / 0.375m) on rail-era curated chunks.
  const railSvg =
    chunk.curated &&
    !isWater &&
    !chunk.deck &&
    !['primitive', 'medieval', 'ruined', 'station', 'lunar', 'martian', 'fey', 'otherworld'].includes(chunk.kit ?? '')
      ? `<line x1="0" y1="48" x2="${S}" y2="48" stroke="${chunk.kit === 'arcane' ? '#38bdf8' : chunk.kit === 'solarpunk' ? '#34d399' : '#d6b48c'}" stroke-width="2.4" stroke-opacity="0.72" stroke-dasharray="6 4"/>` +
        `<rect x="${S / 2 - 14}" y="41" width="28" height="6" rx="1" fill="#334155" stroke="${chunk.kit === 'arcane' ? '#38bdf8' : '#e2e8f0'}" stroke-width="0.8"/>`
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">${defs}${bg}${cityBlocks}${landmarksSvg}${roadsSvg}${railSvg}${infillSvg}${hallsSvg}${plotsSvg}${placeNames}${opts.power ? drawPower(chunk, opts.power) : ''}${opts.water ? drawWater(chunk, opts.water) : ''}${opts.gas ? drawGas(chunk, opts.gas) : ''}${opts.houses?.length ? drawHouses(chunk, opts.houses) : ''}</svg>`;
}

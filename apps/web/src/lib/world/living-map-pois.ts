// Pure helper that collects all live living-world POIs (fires, gatherings, player businesses,
// industry yards, vehicle workshops, sanitation sites, courts, trade caravans, and barns)
// for ExteriorMap filterable pins and the compact Town Ledger drawer. Imports only from bundled/engine.
import {
  activeCaravansOf,
  businessesOf,
  facilitiesOf,
  openCasesOf,
  openMotionsOf,
  paddocksOf,
  resolveWorldProfile,
  sanitationSitesOf,
  townLifeOf,
  worldMapChunkDb,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';

function titleWords(slug: string): string {
  return slug
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function districtLabel(game: Game, id: string): string {
  return game.world.districts[id]?.name ?? titleWords(id);
}

function sanitationKindLabel(kind: string, era: string): string {
  if (kind === 'privy-cesspit') return era === 'primitive' ? 'Earth Pit' : 'Village Cesspit';
  if (kind === 'septic-tank') return 'Septic Vault';
  if (kind === 'treatment-works') return era === 'industrial' || era === 'steampunk' ? 'Brick Canal Outfall' : 'Treatment Works';
  if (kind === 'rune-cistern') return 'Arcane Rune Cistern';
  if (kind === 'bio-reclaimer') return 'Bio-Reclaimer Plant';
  return titleWords(kind);
}

function facilityDetail(kind: string, status: string): string {
  const kindText =
    kind === 'extraction'
      ? 'Extraction Yard'
      : kind === 'processing'
        ? 'Processing Mill'
        : kind === 'warehouse'
          ? 'Warehouse Depot'
          : kind === 'manufacturing'
            ? 'Manufacturing Works'
            : titleWords(kind);
  const statusText = status === 'idle' ? 'Standby' : status === 'active' ? 'Active' : titleWords(status);
  return `${kindText} · ${statusText}`;
}

function caravanStatusLabel(status: string): string {
  if (status === 'en-route') return 'En route';
  if (status === 'loading') return 'Loading';
  if (status === 'unloading') return 'Unloading';
  return titleWords(status);
}

import { transitLabelForMode, transitModeForWorld } from './transit-lines';

export type LivingPinCategory = 'all' | 'alerts' | 'gatherings' | 'businesses' | 'industry' | 'sanitation' | 'justice' | 'caravans' | 'transit';

export interface LivingMapPin {
  id: string;
  category: Exclude<LivingPinCategory, 'all'>;
  label: string;
  detail: string;
  color: string;
  glyph: string;
  urgent?: boolean;
  wx: number;
  wy: number;
  district?: string;
}

export const LIVING_PIN_FILTERS: readonly { id: LivingPinCategory; label: string; color: string }[] = [
  { id: 'all', label: 'All', color: '#e2e8f0' },
  { id: 'alerts', label: 'Alerts', color: '#ef4444' },
  { id: 'gatherings', label: 'Gatherings', color: '#f59e0b' },
  { id: 'businesses', label: 'Businesses', color: '#10b981' },
  { id: 'industry', label: 'Industry', color: '#3b82f6' },
  { id: 'sanitation', label: 'Sanitation', color: '#a855f7' },
  { id: 'justice', label: 'Courts', color: '#eab308' },
  { id: 'caravans', label: 'Caravans & Barns', color: '#06b6d4' },
  { id: 'transit', label: 'Transit', color: '#0ea5e9' },
];

export function collectLivingMapPins(game: Game): LivingMapPin[] {
  const { world } = game;
  const out: LivingMapPin[] = [];
  const coordFor = (placeId?: string, district?: string, offX = 0, offY = 0) => {
    const base =
      (placeId ? worldMapChunkDb.placeWorldCoords(world, placeId) : null) ?? (district ? worldMapChunkDb.districtWorldCoords(world, district) : null);
    if (!base) return null;
    return { x: base.x + offX, y: base.y + offY };
  };

  // 1. Active building fires / brigade alerts
  const incidents = world.flags.buildingIncidents as
    Record<string, { placeId?: string; name?: string; district?: string; fire?: number }> | undefined;
  if (incidents && typeof incidents === 'object') {
    for (const [key, inc] of Object.entries(incidents)) {
      if ((inc?.fire ?? 0) <= 0) continue;
      const pt = coordFor(inc.placeId ?? key, inc.district, 0, -24);
      if (!pt) continue;
      out.push({
        id: `alert:${key}`,
        category: 'alerts',
        label: `Fire: ${inc.name ?? key}`,
        detail: `Severity ${inc.fire}`,
        color: '#ef4444',
        glyph: '🔥',
        urgent: true,
        wx: pt.x,
        wy: pt.y,
        district: inc.district,
      });
    }
  }

  // 2. Active scheduled town gatherings (Market Day / Council Debate)
  const g = townLifeOf(world).activeGathering;
  if (g) {
    const pt = coordFor(g.venueId, g.district, 18, -18);
    if (pt) {
      out.push({
        id: `gather:${g.kind}:${g.day}`,
        category: 'gatherings',
        label: g.label,
        detail: g.venueName,
        color: '#f59e0b',
        glyph: g.kind === 'market-day' ? '★' : '⚖',
        wx: pt.x,
        wy: pt.y,
        district: g.district,
      });
    }
  }

  // 3. Player-owned / leased businesses
  if (game.content.isLoaded('industry')) {
    for (const b of businessesOf(world)) {
      const pt = coordFor(b.placeId, b.district, -20, -14);
      if (!pt) continue;
      out.push({
        id: `biz:${b.id}`,
        category: 'businesses',
        label: b.name,
        detail: `${b.open ? 'Open' : 'Closed'} · ${b.staff.length} staff`,
        color: '#10b981',
        glyph: '$',
        wx: pt.x,
        wy: pt.y,
        district: b.district,
      });
    }

    // 4. Industry yards
    for (const [idx, f] of facilitiesOf(world).entries()) {
      const pt = coordFor(undefined, f.district, -34 + (idx % 3) * 20, 26);
      if (!pt) continue;
      out.push({
        id: `fac:${f.id}`,
        category: 'industry',
        label: f.name,
        detail: facilityDetail(f.kind, f.status),
        color: '#3b82f6',
        glyph: '⚙',
        wx: pt.x,
        wy: pt.y,
        district: f.district,
      });
    }

    // 5. Active trade caravans
    for (const cv of activeCaravansOf(world)) {
      if (cv.status === 'docked') continue;
      const pt = coordFor(cv.targetShopId, cv.toDistrict, 28, 12);
      if (!pt) continue;
      out.push({
        id: `cv:${cv.id}`,
        category: 'caravans',
        label: cv.label,
        detail: `${caravanStatusLabel(cv.status)} → ${districtLabel(game, cv.toDistrict)}`,
        color: '#06b6d4',
        glyph: '⇄',
        wx: pt.x,
        wy: pt.y,
        district: cv.toDistrict,
      });
    }
  }

  // 6. Sanitation sites (flagging overflows)
  if (game.content.isLoaded('water')) {
    for (const s of sanitationSitesOf(world)) {
      const pt = coordFor(undefined, s.district, 32, -26);
      if (!pt) continue;
      const sLabel = `${sanitationKindLabel(s.kind, s.era)} (${districtLabel(game, s.district)})`;
      out.push({
        id: `san:${s.district}`,
        category: 'sanitation',
        label: s.overflowing ? `Overflow: ${sLabel}` : sLabel,
        detail: `${Math.round(s.fill)}% full`,
        color: s.overflowing ? '#ef4444' : '#a855f7',
        glyph: s.overflowing ? '!' : '≈',
        urgent: s.overflowing,
        wx: pt.x,
        wy: pt.y,
        district: s.district,
      });
    }
  }

  // 7. Courts, open dockets & Council motions (era-localized court name)
  if (game.content.isLoaded('governments')) {
    const motions = openMotionsOf(world).length;
    const cases = openCasesOf(world).length;
    const firstDist = Object.keys(world.districts)[0];
    const pt = coordFor(undefined, firstDist, -28, 10);
    if (pt && (motions > 0 || cases > 0 || Object.keys(world.districts).length > 0)) {
      const courtName = resolveWorldProfile(game).vocabulary.courtLabel;
      out.push({
        id: 'justice:docket',
        category: 'justice',
        label: `${courtName} Docket`,
        detail: `${motions} motion${motions === 1 ? '' : 's'} · ${cases} case${cases === 1 ? '' : 's'}`,
        color: '#eab308',
        glyph: '§',
        wx: pt.x,
        wy: pt.y,
        district: firstDist,
      });
    }
  }

  // 8. Era public transit stops & railway depots on transit-capable worlds
  const transitMode = transitModeForWorld(world);
  if (transitMode) {
    const tLabel = transitLabelForMode(transitMode);
    for (const dId of Object.keys(world.districts).slice(0, 3)) {
      const pt = coordFor(undefined, dId, 16, -28);
      if (!pt) continue;
      out.push({
        id: `transit:${dId}`,
        category: 'transit',
        label: `${tLabel} Stop · ${districtLabel(game, dId)}`,
        detail: 'Walkable public transit line',
        color: '#0ea5e9',
        glyph: 'T',
        wx: pt.x,
        wy: pt.y,
        district: dId,
      });
    }
  }
  const kit = world.flags.worldKit as string | undefined;
  const railSupported = !kit || ['industrial', 'steampunk', 'solarpunk', 'arcane', 'sci-fi'].includes(kit);
  if (railSupported) {
    const railName =
      kit === 'solarpunk'
        ? 'Solar Rail Depot'
        : kit === 'arcane'
          ? 'Ley-Rail Depot'
          : kit === 'steampunk'
            ? 'Steam Arcade Depot'
            : world.flags.techAge === 'electric' || world.flags.techAge === 'digital'
              ? 'Vintage Rail Depot'
              : 'Railway Depot';
    for (const dId of Object.keys(world.districts).slice(0, 2)) {
      const pt = coordFor(undefined, dId, -18, -32);
      if (!pt) continue;
      out.push({
        id: `rail:${dId}`,
        category: 'transit',
        label: `${railName} · ${districtLabel(game, dId)}`,
        detail: 'Scheduled inter-district line',
        color: '#0ea5e9',
        glyph: '═',
        wx: pt.x,
        wy: pt.y,
        district: dId,
      });
    }
  }

  // 8. Barns & livestock paddocks
  if (game.content.isLoaded('animals')) {
    for (const pd of paddocksOf(world)) {
      const pt = coordFor(pd.placeId, pd.district, -26, 22);
      if (!pt) continue;
      out.push({
        id: `barn:${pd.id}`,
        category: 'caravans',
        label: pd.name,
        detail: `Pasture ${pd.pastureQuality}%`,
        color: '#06b6d4',
        glyph: '⌂',
        wx: pt.x,
        wy: pt.y,
        district: pd.district,
      });
    }
  }

  return out;
}

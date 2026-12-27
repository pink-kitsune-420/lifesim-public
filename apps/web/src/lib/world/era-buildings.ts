// Procedural 3D/2.5D outdoor building builders for the 5 dedicated era WorldKits:
// - primitive (Stone Hearth): mudbrick round/oval huts, lashed-hide conical roofs, stone-ringed hearth firepits
// - industrial (Ironbridge / New Foundry): soot-darkened brick terraces, iron lintels, arched factory windows, brick smokestacks
// - steampunk (Brassworks): brick & riveted-brass arcades, verdigris copper domes, exposed pressure pipes, amber gas globes
// - solarpunk (Sunreach): mass-timber & cream plaster, living green roofs, angled PV solar arrays, vine trellises, wind spires
// - arcane (Highspire): pale dressed ashlar, gilded cornices, indigo stained-glass arches, glowing cyan crystal roof spires
// Completely deterministic on `seed` — never touches `game.rng`.

import { box, cyl, seededRandom, type PropPart } from './prop-parts';

function coneOrTaper(x: number, y: number, z: number, rBot: number, rTop: number, h: number, c: string): PropPart {
  return cyl(x, y, z, rBot, h, c, rBot > 0 ? rTop / rBot : 0);
}

/** Shared Neolithic ridge poles poking above a conical lashed-hide/thatch roof. */
export function primitiveRidgePoles(cx: number, cz: number, y: number, rx: number, rz: number, h: number, timber = '#5a3d24'): PropPart[] {
  const rad = Math.min(rx, rz);
  const out: PropPart[] = [cyl(cx, y + h * 0.9, cz, 0.14, 0.55, timber, 0.5)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    out.push(box(cx + Math.cos(a) * rad * 0.58, y + h * 0.38, cz + Math.sin(a) * rad * 0.58, 0.1, h * 0.72, 0.1, timber));
  }
  return out;
}

/** Shared stone-ringed hearth firepit accents positioned clear of the south doorway. */
export function primitiveHearthAccents(rx: number, rz: number, _seed: number): PropPart[] {
  const fx = rx * 0.92 + 0.55;
  const fz = rz * 0.72;
  return [
    cyl(fx, 0, fz, 0.48, 0.14, '#57534e', 0.92),
    cyl(fx, 0.14, fz, 0.3, 0.1, '#ea580c', 0.8, true),
    cyl(fx, 0.22, fz, 0.16, 0.16, '#fbbf24', 0.35, true),
  ];
}

/** Neolithic mudbrick & lashed-hide hut with wooden ridge poles and optional stone-ringed hearth firepit. */
export function buildPrimitiveHut(w: number, d: number, seed: number, isVenue: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const parts: PropPart[] = [];
  const rad = Math.min(w, d) * (isVenue ? 0.44 : 0.39);
  const wallH = isVenue ? 2.15 : 1.75 + rnd() * 0.25;
  const mud = rnd() < 0.5 ? '#b8926a' : '#a47e58';
  const mudDark = '#876443';
  const thatch = rnd() < 0.5 ? '#8c6b43' : '#785a36';
  const timber = '#5a3d24';

  // Packed earth apron + low mudbrick wall ring
  parts.push(cyl(0, 0, 0, rad * 1.18, 0.08, '#7a6345', 0.98));
  parts.push(cyl(0, 0.08, 0, rad, wallH, mud, 0.96));
  parts.push(cyl(0, 0.08, 0, rad * 1.03, 0.28, mudDark, 1.0));

  // Conical lashed-hide / thatch roof + timber ridge poles poking above apex
  const roofH = isVenue ? 2.35 : 1.85;
  parts.push(coneOrTaper(0, wallH + 0.04, 0, rad * 1.18, 0.08, roofH, thatch));
  parts.push(cyl(0, wallH + roofH * 0.92, 0, 0.14, 0.55, timber, 0.5));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    parts.push(box(Math.cos(a) * rad * 0.58, wallH + roofH * 0.4, Math.sin(a) * rad * 0.58, 0.1, roofH * 0.72, 0.1, timber));
  }

  // Low open doorway facing +Z (south/front)
  parts.push(box(0, 0.08, rad * 0.92, Math.min(1.15, rad * 0.6), Math.min(1.3, wallH * 0.78), 0.32, '#2d1f14'));
  parts.push(box(0, Math.min(1.4, wallH * 0.86), rad * 0.96, Math.min(1.45, rad * 0.78), 0.14, 0.4, timber));

  // Adjacent stone-ringed hearth firepit glowing with embers
  const fx = rad * 0.95;
  const fz = rad * 0.85;
  parts.push(cyl(fx, 0, fz, 0.48, 0.14, '#57534e', 0.92));
  parts.push(cyl(fx, 0.14, fz, 0.3, 0.1, '#ea580c', 0.8, true));
  parts.push(cyl(fx, 0.22, fz, 0.16, 0.16, '#fbbf24', 0.35, true));
  return parts;
}

/** First Industrial Revolution brick mill/terrace OR Steampunk riveted-brass & verdigris-copper building. */
export function buildIndustrialBuilding(
  w: number,
  d: number,
  floors: number,
  seed: number,
  style: 'industrial' | 'steampunk',
  isVenue: boolean,
): PropPart[] {
  const rnd = seededRandom(seed);
  const parts: PropPart[] = [];
  const fH = 3.1;
  const totalH = Math.max(1, Math.min(4, floors)) * fH;
  const steampunk = style === 'steampunk';

  const brick = steampunk ? (rnd() < 0.5 ? '#7c533c' : '#6b4735') : rnd() < 0.5 ? '#7c4234' : '#66392f';
  const trim = steampunk ? '#b45309' : '#2f2926';
  const roof = steampunk ? '#4d8b7b' : '#3a3b3e';
  const glass = steampunk ? '#f5c26b' : '#6e7e8c';
  const iron = '#27272a';

  // Plinth & main masonry mass
  parts.push(box(0, 0, 0, w, 0.42, d, '#44403c'));
  parts.push(box(0, 0.42, 0, w - 0.12, totalH, d - 0.12, brick));

  // Cornices & horizontal iron/brass bands
  parts.push(box(0, totalH + 0.38, 0, w + 0.14, 0.28, d + 0.14, trim));
  if (steampunk) {
    for (let fl = 1; fl < floors; fl++) {
      parts.push(box(0, fl * fH + 0.36, 0, w + 0.08, 0.14, d + 0.08, '#d97706'));
    }
  }

  // Front & back multi-pane factory/arcade windows
  const cols = Math.max(2, Math.floor((w - 1.2) / 2.2));
  const stepX = (w - 1.6) / Math.max(1, cols);
  for (let fl = 0; fl < Math.max(1, floors); fl++) {
    const wy = 1.15 + fl * fH;
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) * stepX) / 2 + c * stepX;
      if (fl === 0 && Math.abs(wx) < 0.9 && isVenue) {
        parts.push(box(wx, 0.42, d / 2 - 0.02, 1.35, 2.25, 0.16, trim));
        continue;
      }
      const lit = steampunk ? rnd() < 0.55 : rnd() < 0.3;
      parts.push(box(wx, wy, d / 2 - 0.02, 1.1, 1.45, 0.1, lit ? '#fbbf24' : glass, lit));
      parts.push(box(wx, wy + 1.44, d / 2, 1.28, 0.14, 0.16, trim));
      parts.push(box(wx, wy, -d / 2 + 0.02, 1.0, 1.3, 0.1, glass));
    }
  }

  // Roofline: slate pitched cap (industrial) or verdigris copper dome/vault (steampunk)
  if (steampunk) {
    parts.push(box(0, totalH + 0.66, 0, w - 0.4, 0.9, d - 0.4, roof));
    const domeR = Math.min(w, d) * (isVenue ? 0.34 : 0.24);
    parts.push(cyl(0, totalH + 1.5, 0, domeR, isVenue ? 2.4 : 1.5, '#5da392', 0.32));
    parts.push(cyl(0, totalH + (isVenue ? 3.8 : 2.95), 0, 0.16, 1.2, '#f59e0b', 0.4));
    // Exposed brass gear medallion & pressure pipe on facade
    parts.push(cyl(w * 0.3, totalH * 0.65, d / 2 + 0.06, 0.52, 0.14, '#d97706', 1.0));
    parts.push(cyl(-w * 0.38, 0.42, d / 2 + 0.08, 0.12, totalH, '#b45309', 1.0));
    // Amber coal-gas globe sconces beside doorway
    parts.push(cyl(-1.05, 2.0, d / 2 + 0.22, 0.16, 0.28, '#fde68a', 0.95, true));
    parts.push(cyl(1.05, 2.0, d / 2 + 0.22, 0.16, 0.28, '#fde68a', 0.95, true));
  } else {
    parts.push(box(0, totalH + 0.66, 0, w + 0.06, 0.65, d * 0.72, roof));
    parts.push(box(0, totalH + 1.3, 0, w + 0.04, 0.5, d * 0.36, roof));
    // Tall brick smokestack on industrial venues/workshops or larger mills
    if (isVenue || w >= 9) {
      const sx = w * 0.32;
      const sz = -d * 0.24;
      const sh = totalH + 4.8 + rnd() * 2.2;
      parts.push(cyl(sx, totalH + 0.4, sz, 0.68, sh - totalH, '#5c3328', 0.68));
      parts.push(cyl(sx, sh + 0.35, sz, 0.54, 0.32, iron, 1.08));
    }
    // Warm amber gas lantern sconce by front entrance
    parts.push(cyl(0.98, 2.05, d / 2 + 0.18, 0.14, 0.24, '#fdba74', 0.9, true));
  }

  return parts;
}

/** Sunreach Solarpunk mass-timber building: living green roof, angled PV solar arrays, vine trellises, wind spire. */
export function buildSolarpunkBuilding(w: number, d: number, floors: number, seed: number, isVenue: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const parts: PropPart[] = [];
  const fH = 3.15;
  const totalH = Math.max(1, Math.min(4, floors)) * fH;
  const plaster = rnd() < 0.5 ? '#f0ece1' : '#e8f1e6';
  const timber = '#b48352';
  const timberDark = '#805731';
  const glass = '#9ad8d0';
  const greenRoof = '#3f8c4f';
  const vine = '#2d7a42';
  const solarBlue = '#1e3a5f';
  const solarFrame = '#e2e8f0';

  // Clean stone/timber base & bright plaster mass
  parts.push(box(0, 0, 0, w, 0.3, d, '#cbd5c0'));
  parts.push(box(0, 0.3, 0, w - 0.1, totalH, d - 0.1, plaster));

  // Exposed mass-timber structural columns & eaves
  for (const sx of [-w / 2 + 0.12, w / 2 - 0.12]) {
    parts.push(box(sx, 0.3, d / 2 - 0.04, 0.28, totalH + 0.25, 0.28, timber));
    parts.push(box(sx, 0.3, -d / 2 + 0.04, 0.28, totalH + 0.25, 0.28, timber));
  }
  for (let fl = 1; fl <= floors; fl++) {
    parts.push(box(0, fl * fH + 0.22, 0, w + 0.35, 0.22, d + 0.35, timberDark));
  }

  // Wide sunlit windows
  const cols = Math.max(2, Math.floor((w - 1.2) / 2.4));
  const stepX = (w - 1.8) / Math.max(1, cols);
  for (let fl = 0; fl < Math.max(1, floors); fl++) {
    const wy = 0.95 + fl * fH;
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) * stepX) / 2 + c * stepX;
      parts.push(box(wx, wy, d / 2 - 0.02, 1.55, 1.65, 0.1, glass));
      parts.push(box(wx, wy, -d / 2 + 0.02, 1.45, 1.55, 0.1, glass));
      // Lush window planter box under every other sill
      if ((c + fl) % 2 === 0) {
        parts.push(box(wx, wy - 0.18, d / 2 + 0.14, 1.35, 0.22, 0.24, timber));
        parts.push(box(wx, wy + 0.02, d / 2 + 0.14, 1.22, 0.2, 0.2, vine));
      }
    }
  }

  // Vertical climbing vine trellises on building sides
  for (const vx of [-w * 0.42, w * 0.42]) {
    parts.push(box(vx, 0.35, d / 2 + 0.08, 0.65, totalH * 0.78, 0.12, vine));
  }

  // Living green roof pad + raised timber parapet
  const ry = totalH + 0.44;
  parts.push(box(0, ry, 0, w + 0.2, 0.22, d + 0.2, greenRoof));
  // Prominent rooftop photovoltaic solar panel rows (dark blue cells + bright aluminum frames)
  const panelCount = Math.max(2, Math.floor(w / 2.6));
  const pSpan = (w - 1.4) / panelCount;
  for (let i = 0; i < panelCount; i++) {
    const px = -((panelCount - 1) * pSpan) / 2 + i * pSpan;
    for (const pz of [-d * 0.22, d * 0.18]) {
      parts.push(box(px, ry + 0.22, pz - 0.35, 0.1, 0.45, 0.1, '#64748b'));
      parts.push(box(px, ry + 0.56, pz, 1.95, 0.1, 1.2, solarFrame));
      parts.push(box(px, ry + 0.63, pz, 1.8, 0.06, 1.06, solarBlue));
    }
  }

  // Sleek white rooftop vertical-axis wind spire on venues or taller buildings
  if (isVenue || floors >= 2) {
    const wx = -w * 0.3;
    const wz = -d * 0.22;
    parts.push(cyl(wx, ry + 0.2, wz, 0.12, 2.2, '#f8fafc', 0.85));
    parts.push(cyl(wx, ry + 2.35, wz, 0.38, 0.95, '#34d399', 0.95));
    parts.push(cyl(wx, ry + 3.25, wz, 0.16, 0.25, '#f8fafc', 0.6));
  }

  // Sunlit front solar awning pergola
  parts.push(box(0, 2.55, d / 2 + 0.85, Math.min(w * 0.65, 5.2), 0.12, 1.65, timber));
  parts.push(box(0, 2.68, d / 2 + 0.85, Math.min(w * 0.6, 4.8), 0.08, 1.4, solarBlue));
  return parts;
}

/** Highspire Arcane-Industrial dressed ashlar hall with gilded cornices, indigo stained glass, and glowing crystal spire. */
export function buildArcaneBuilding(w: number, d: number, floors: number, seed: number, isVenue: boolean): PropPart[] {
  const rnd = seededRandom(seed);
  const parts: PropPart[] = [];
  const fH = 3.25;
  const totalH = Math.max(1, Math.min(4, floors)) * fH;
  const ashlar = rnd() < 0.5 ? '#d9d4c7' : '#cfc9ba';
  const slate = '#2e2b52';
  const gold = '#ca8a04';
  const crystal = '#38bdf8';

  parts.push(box(0, 0, 0, w, 0.42, d, '#8e8a7f'));
  parts.push(box(0, 0.42, 0, w - 0.12, totalH, d - 0.12, ashlar));
  parts.push(box(0, totalH + 0.38, 0, w + 0.24, 0.28, d + 0.24, gold));

  const cols = Math.max(2, Math.floor((w - 1.2) / 2.4));
  const stepX = (w - 1.8) / Math.max(1, cols);
  for (let fl = 0; fl < Math.max(1, floors); fl++) {
    const wy = 1.05 + fl * fH;
    for (let c = 0; c < cols; c++) {
      const wx = -((cols - 1) * stepX) / 2 + c * stepX;
      parts.push(box(wx, wy, d / 2 - 0.02, 1.05, 1.75, 0.1, '#312e81'));
      parts.push(box(wx, wy + 1.72, d / 2 + 0.02, 1.2, 0.18, 0.16, gold));
      parts.push(box(wx, wy, -d / 2 + 0.02, 1.0, 1.55, 0.1, '#312e81'));
    }
  }

  // Deep indigo pitched roof + glowing cyan crystal spire
  parts.push(box(0, totalH + 0.66, 0, w - 0.2, 0.9, d - 0.2, slate));
  if (isVenue || rnd() < 0.5) {
    const sh = isVenue ? 3.4 : 2.1;
    parts.push(cyl(0, totalH + 1.55, 0, 0.58, sh, crystal, 0.15, true));
    parts.push(cyl(0, totalH + 1.48, 0, 0.72, 0.24, gold, 0.85));
  }
  return parts;
}

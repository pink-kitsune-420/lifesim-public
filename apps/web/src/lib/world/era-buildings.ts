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

/** Lashed ridge poles that cross under the peak of a conical hide or thatch roof (`h` tall, foot at `y`) and flare out of the top. */
export function primitiveRidgePoles(cx: number, cz: number, y: number, h: number, timber = '#5a3d24'): PropPart[] {
  const out: PropPart[] = [cyl(cx, y + h * 0.9, cz, 0.24, 0.3, timber, 0.8)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    out.push({
      s: 'limb',
      x: cx - Math.cos(a) * 0.06,
      y: y + h * 0.88,
      z: cz - Math.sin(a) * 0.06,
      w: 0.1,
      h: h * 0.12 + 0.55 + (i % 2) * 0.12,
      d: 0.1,
      c: timber,
      taper: 0.7,
      lean: [Math.cos(a) * 0.36, Math.sin(a) * 0.36],
    });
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
  parts.push(...primitiveRidgePoles(0, 0, wallH + 0.04, roofH, timber));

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

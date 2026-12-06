// A painted stand-in (T-806): sky, a skyline and the weather, from the time of day and the place. No server needed.
import { hash32 } from '@lifesim/images';
import type { Band, Sky } from './bible';

const SKIES: Record<Band, [string, string]> = {
  morning: ['#9fc3e0', '#f3d9b5'],
  day: ['#7aa8d6', '#cfe0ee'],
  evening: ['#4b4f7a', '#f0a86a'],
  night: ['#0f1424', '#2a3350'],
};

export function painting(placeId: string, band: Band, sky: Sky): string {
  let [top, low] = SKIES[band];
  if (sky !== 'clear') [top, low] = [mix(top, '#8a8f99', 0.6), mix(low, '#a3a7ae', 0.6)];
  const h = hash32(placeId);
  const ground = band === 'night' ? '#141821' : '#2b303b';
  const near = band === 'night' ? '#0b0e15' : '#1f232c';
  const lit = band === 'night' || band === 'evening';
  let blocks = '';
  let x = 0;
  for (let i = 0; x < 320; i++) {
    const w = 18 + ((h >> (i % 24)) & 31);
    const top2 = 70 + ((h * (i + 3)) % 60);
    blocks += `<rect x="${x}" y="${top2}" width="${w}" height="${200 - top2}" fill="${i % 2 ? near : ground}"/>`;
    if (lit)
      for (let y = top2 + 8; y < 175; y += 14)
        if (((h >> ((i + y) % 20)) & 3) === 0) blocks += `<rect x="${x + 5}" y="${y}" width="4" height="5" fill="#f0c674" opacity=".8"/>`;
    x += w + 2;
  }
  const rain =
    sky === 'wet'
      ? Array.from({ length: 40 }, (_, i) => {
          const rx = (h * (i + 1) * 7) % 320;
          const ry = (h * (i + 5) * 13) % 200;
          return `<line x1="${rx}" y1="${ry}" x2="${rx - 4}" y2="${ry + 12}" stroke="#cfd8e3" stroke-opacity=".35"/>`;
        }).join('')
      : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs>` +
    `<rect width="320" height="200" fill="url(#s)"/>${blocks}<rect y="175" width="320" height="25" fill="${near}"/>${rain}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function mix(a: string, b: string, t: number): string {
  const p = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

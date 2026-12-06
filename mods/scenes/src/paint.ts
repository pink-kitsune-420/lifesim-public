// A painted stand-in (T-806): sky, a skyline and the weather, from the time of day and the place. No server needed.
import { hash32 } from '@lifesim/images';
import type { Band, Sky } from './bible';

const SKIES: Record<Band, [string, string]> = {
  morning: ['#9fc3e0', '#f3d9b5'],
  day: ['#7aa8d6', '#cfe0ee'],
  evening: ['#4b4f7a', '#f0a86a'],
  night: ['#0f1424', '#2a3350'],
};

export function painting(placeId: string, band: Band, sky: Sky, kind?: string): string {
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
  // The riverbank and the working quay keep the same landmarks through changes in light and weather.
  let landscape = blocks + '<rect y="175" width="320" height="25" fill="' + near + '"/>';
  if (kind === 'park' || kind === 'quay') {
    const water = lit ? '#445765' : '#779fa1';
    const grass = lit ? '#445747' : '#849957';
    const timber = lit ? '#55433b' : '#855f45';
    const shore = '<path d="M0 95q80-19 155-3t165-7v70H0z" fill="' + water + '"/>';
    landscape =
      kind === 'park'
        ? shore +
          '<path d="M0 107q90 30 193 14t127-12v91H0z" fill="' +
          grass +
          '"/><g fill="' +
          timber +
          '"><path d="M40 56h7v71h-7zm224-1h7v66h-7z"/><path d="M85 128h65v5H85zm3-9h59v6H88zm4 14h4v13h-4zm47 0h4v13h-4z"/></g><g fill="' +
          grass +
          '"><circle cx="44" cy="52" r="31"/><circle cx="265" cy="51" r="28"/></g>'
        : shore +
          '<g stroke="' +
          timber +
          '" stroke-width="3"><path d="M113 108V56l27 43h-27m68 16V65l21 42h-21" fill="#d5c5a6"/><path d="M83 107h62l-9 10H96zm76 8h48l-8 9h-31z" fill="#76574b"/></g><path d="M0 131l320 11v58H0z" fill="' +
          timber +
          '"/><path d="M27 105h8v41h-8zm216 13h8v42h-8z" fill="#563f36"/>';
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs>` +
    `<rect width="320" height="200" fill="url(#s)"/>${landscape}${rain}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Room silhouettes remain readable when no gallery or drawing service is present. */
export function indoorPainting(kind: string, band: Band, sky: Sky): string {
  const night = band === 'night' || band === 'evening';
  const light = night ? '#74739a' : sky === 'clear' ? '#b6dbc9' : '#a5b9c2';
  const shelves = Array.from(
    { length: 13 },
    (_, i) =>
      '<rect x="' +
      (176 + i * 8) +
      '" y="' +
      (40 + (i % 3) * 3) +
      '" width="6" height="36" fill="' +
      ['#915841', '#547969', '#b88d54'][i % 3] +
      '"/>',
  ).join('');
  const fixture =
    kind === 'library'
      ? '<path fill="#624734" d="M167 28h119v99H167z"/>' + shelves + '<path stroke="#c7a77e" d="M169 79h115m-115 28h115"/>'
      : kind === 'cafe'
        ? '<path fill="#79553d" d="M26 87h130v47H26z"/><path stroke="#d7b58a" stroke-width="5" d="M22 85h138"/><path fill="#58765a" d="M91 85q-18-40 1-27 8-28 13-10 17-17 4 34z"/><path fill="#775842" d="M185 96h41v5h-41zm3 5h3v27h-3zm31 0h3v27h-3z"/>'
        : kind === 'home'
          ? '<path fill="#485b65" d="M125 101l101-8 51 18-100 20z"/><path fill="#c4b49b" d="M125 97l100-10 52 18-99 18z"/><path fill="#a47750" d="M55 87h30v30H55zm17-20h26v20H72z"/>'
          : '<path fill="#725847" d="M60 88h118v8H60zm6 8h6v35h-6zm100 0h6v35h-6z"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 145"><rect width="320" height="145" fill="' +
    (night ? '#605953' : '#cbbda6') +
    '"/><path fill="#92765d" d="M0 107h320v38H0z"/><rect x="93" y="15" width="64" height="55" fill="' +
    light +
    '" stroke="#ecdbc0" stroke-width="5"/><path stroke="#ecdbc0" stroke-width="3" d="M125 15v55m-32-27h64"/>' +
    fixture +
    '</svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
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

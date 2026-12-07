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
  if (kind === 'quay')
    landscape +=
      '<g stroke="#9c7956" stroke-width="3"><path fill="#30464a" d="M46 104h27v29H46zm1 29-3 10m27-10 3 10"/><path stroke="#e5ddca" stroke-width="1" d="M50 110h18m-18 4h15m-15 4h17"/></g>';
  if (kind === 'yard')
    landscape =
      '<path fill="#727e78" d="M0 108h320v92H0z"/><path fill="#774c39" d="M0 102V63l41-28 43 29v38z"/><path fill="#365459" d="M65 82q100 22 205-18l-24 45q-84 38-155 3z"/><path fill="#a6764c" d="M66 83q110 22 203-17l-3 7q-97 37-193 18z"/><path fill="#503e34" d="M110 145l14-28h7l10 28h-6l-9-17-9 17zm86 0 10-29h7l15 29h-7l-11-18-7 18z"/><path stroke="#c4975b" stroke-width="5" fill="none" d="M215 83V27h78v86m-14-86v32"/>';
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
  const landmarks: Record<string, string> = {
    market:
      '<path fill="#426c72" d="M0 15h320v14H0z"/><path stroke="#5d5147" fill="none" d="M210 28v19m-18 15 18-15 18 15"/><path fill="#bac4bd" d="M187 62h47q-24 22-47 0z"/><g fill="#99734c" stroke="#584639" stroke-width="3"><path d="M38 83h64v30H38zm69 8h57v28h-57zm-57-37h47v27H50z"/></g><path stroke="#ddd0a9" d="M43 94h54m16 9h45m-103-38h36"/>',
    cottage:
      '<path fill="#716b62" d="M14 88h69V55H67V20H52v35H30z"/><path fill="#3b3735" d="M31 87V69q15-18 31 0v18z"/><path fill="#cf985c" d="M41 84q1-16 8-14l3 6 4-5 1 13z"/><path fill="#456774" d="M178 95q45-14 88-3l17 10-98 12z"/><path fill="#bea482" d="M185 111h4v14h-4zm80-8h5v16h-5z"/>',
    shop: '<g fill="#896947"><path d="M180 45h108v6H180zm0 26h108v6H180zm0 26h108v6H180z"/></g><path fill="#667d62" d="M185 33h13v12h-13zm22 0h14v12h-14zm33 23h19v15h-19z"/><path fill="#b58356" d="M232 27h10v18h-10zm-46 56h24v14h-24z"/>',
    bank: '<path fill="#795c46" d="M30 83h256v33H30z"/><path stroke="#968872" stroke-width="3" fill="#adbdba" d="M41 83V44h65v39zm85 0V44h65v39zm85 0V44h65v39z"/>',
  };
  const fixture =
    landmarks[kind] ??
    (kind === 'library'
      ? '<path fill="#624734" d="M167 28h119v99H167z"/>' + shelves + '<path stroke="#c7a77e" d="M169 79h115m-115 28h115"/>'
      : kind === 'cafe'
        ? '<path fill="#79553d" d="M26 87h130v47H26z"/><path stroke="#d7b58a" stroke-width="5" d="M22 85h138"/><path fill="#58765a" d="M91 85q-18-40 1-27 8-28 13-10 17-17 4 34z"/><path fill="#775842" d="M185 96h41v5h-41zm3 5h3v27h-3zm31 0h3v27h-3z"/>'
        : kind === 'home'
          ? '<path fill="#485b65" d="M125 101l101-8 51 18-100 20z"/><path fill="#c4b49b" d="M125 97l100-10 52 18-99 18z"/><path fill="#a47750" d="M55 87h30v30H55zm17-20h26v20H72z"/>'
          : '<path fill="#725847" d="M60 88h118v8H60zm6 8h6v35h-6zm100 0h6v35h-6z"/>');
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

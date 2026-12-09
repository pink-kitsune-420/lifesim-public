// A painted stand-in (T-806): sky, a skyline and the weather, from the time of day and the place. No server needed.
import { activeArtStyle, gradeHex, hash32, type ArtStylePreset } from '@lifesim/images';
import type { Band, Sky } from './bible';

const SKIES: Record<Band, [string, string]> = {
  morning: ['#9fc3e0', '#f3d9b5'],
  day: ['#7aa8d6', '#cfe0ee'],
  evening: ['#4b4f7a', '#f0a86a'],
  night: ['#0f1424', '#2a3350'],
};

/** Sun glow, light shafts and painterly grain shared by outdoor and indoor paintings (art-style aware). */
function atmosphere(
  style: ArtStylePreset,
  band: Band,
  sky: Sky,
  w: number,
  h: number,
  sun: { x: number; y: number },
): { defs: string; over: string } {
  const R = style.render;
  const lit = sky === 'clear' && band !== 'night';
  const glow = band === 'evening' ? '#ffb46b' : band === 'morning' ? '#ffe2a8' : '#fff4d2';
  let defs = `<radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${glow}" stop-opacity="${R.backdrop === 'sunlit' ? 0.7 : 0.45}"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>`;
  let over = '';
  if (lit) {
    over += `<circle cx="${sun.x}" cy="${sun.y}" r="${Math.round(h * 0.55)}" fill="url(#sun)"/>`;
    if (R.backdrop === 'sunlit' || R.backdrop === 'painterly')
      over += `<g fill="${glow}" opacity="${(0.05 + R.rimLight * 0.07).toFixed(2)}"><path d="M${sun.x} ${sun.y}L${sun.x - w * 0.5} ${h}h${w * 0.16}z"/><path d="M${sun.x} ${sun.y}L${sun.x - w * 0.18} ${h}h${w * 0.12}z"/></g>`;
  }
  if (band === 'evening') over += `<rect width="${w}" height="${h}" fill="#ff9a5a" opacity="${(0.06 + Math.max(0, R.warmth) * 0.2).toFixed(2)}"/>`;
  if (R.texture > 0) {
    defs += `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0.55 0"/></filter>`;
    over += `<rect width="${w}" height="${h}" filter="url(#grain)" opacity="${(R.texture * 0.35).toFixed(2)}"/>`;
  }
  return { defs, over };
}

export function painting(placeId: string, band: Band, sky: Sky, kind?: string, style: ArtStylePreset = activeArtStyle()): string {
  let [top, low] = SKIES[band];
  if (sky !== 'clear') [top, low] = [mix(top, '#8a8f99', 0.6), mix(low, '#a3a7ae', 0.6)];
  [top, low] = [gradeHex(top, style.render), gradeHex(low, style.render)];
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
  // Atmospheric perspective: a hazy far skyline row sits behind the near blocks.
  let haze = '';
  for (let i = 0, hx = 0; hx < 320; i++) {
    const w = 26 + ((h >> (i % 20)) & 23);
    const t = 52 + ((h * (i + 11)) % 40);
    haze += `<rect x="${hx}" y="${t}" width="${w}" height="${200 - t}" fill="${mix(low, top, 0.35)}" opacity="0.55"/>`;
    hx += w + 3;
  }
  let landscape = haze + blocks + '<rect y="175" width="320" height="25" fill="' + near + '"/>';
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
  const air = atmosphere(style, band, sky, 320, 200, {
    x: band === 'evening' ? 250 : band === 'morning' ? 60 : 230,
    y: band === 'evening' ? 96 : 38,
  });
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" data-art-style="${style.id}">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient>${air.defs}</defs>` +
    `<rect width="320" height="200" fill="url(#s)"/>${landscape}${rain}${air.over}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Room silhouettes remain readable when no gallery or drawing service is present. */
export function indoorPainting(kind: string, band: Band, sky: Sky, style: ArtStylePreset = activeArtStyle()): string {
  const night = band === 'night' || band === 'evening';
  const wall =
    kind === 'bathroom' || kind === 'locker'
      ? night
        ? '#455461'
        : '#9db4bd'
      : kind === 'patio'
        ? night
          ? '#273046'
          : '#8fb4c9'
        : night
          ? '#574f4a'
          : '#cbbda6';
  const floor =
    kind === 'bathroom' || kind === 'locker' ? (night ? '#2e3a44' : '#6d828d') : kind === 'weights' ? '#353a42' : night ? '#524136' : '#92765d';
  const light = night ? '#5f638a' : sky === 'clear' ? '#b6dbc9' : '#a5b9c2';
  const warmGlow = night ? '<circle cx="242" cy="64" r="32" fill="#f7c873" opacity="0.24"/>' : '';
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
    living:
      warmGlow +
      // Sofa, cushions, coffee table, framed print, and glowing floor lamp
      '<rect x="176" y="24" width="44" height="30" rx="2" fill="#8b6b52" stroke="#e4d6c0" stroke-width="2.5"/><rect x="182" y="30" width="32" height="18" fill="#5e7f76"/>' +
      '<rect x="34" y="76" width="128" height="34" rx="7" fill="#526a75"/><rect x="42" y="68" width="54" height="22" rx="5" fill="#688390"/><rect x="100" y="68" width="54" height="22" rx="5" fill="#688390"/><rect x="28" y="84" width="12" height="28" rx="4" fill="#415660"/><rect x="156" y="84" width="12" height="28" rx="4" fill="#415660"/>' +
      '<rect x="70" y="114" width="76" height="9" rx="3" fill="#6f4e37"/><rect x="78" y="123" width="6" height="14" fill="#4c3525"/><rect x="132" y="123" width="6" height="14" fill="#4c3525"/>' +
      '<line x1="242" y1="62" x2="242" y2="122" stroke="#47423e" stroke-width="4"/><polygon points="228,66 256,66 250,48 234,48" fill="' +
      (night ? '#f6d186' : '#e6d8bd') +
      '"/>',
    kitchen:
      // Upper cabinets, stove hood, range with burner glow, butcher block counter, sink & kettle
      '<rect x="16" y="16" width="70" height="36" rx="2" fill="#7a5a3f" stroke="#593f2b" stroke-width="2"/><line x1="51" y1="16" x2="51" y2="52" stroke="#593f2b" stroke-width="2"/>' +
      '<rect x="182" y="16" width="122" height="36" rx="2" fill="#7a5a3f" stroke="#593f2b" stroke-width="2"/><line x1="222" y1="16" x2="222" y2="52" stroke="#593f2b" stroke-width="2"/><line x1="264" y1="16" x2="264" y2="52" stroke="#593f2b" stroke-width="2"/>' +
      '<rect x="16" y="78" width="288" height="44" fill="#6b4e37"/><rect x="14" y="74" width="292" height="8" rx="2" fill="#d9c6a8"/>' +
      // Stovetop range & oven door
      '<rect x="178" y="76" width="64" height="48" fill="#3a424d" stroke="#242930" stroke-width="2"/><rect x="186" y="90" width="48" height="24" rx="2" fill="#1f242c"/>' +
      '<ellipse cx="198" cy="74" rx="11" ry="3" fill="#232831"/><ellipse cx="224" cy="74" rx="11" ry="3" fill="#232831"/>' +
      // Skillet & kettle on counter + sink faucet
      '<path d="M98 74 V60 C98 53 110 53 110 60 V64" fill="none" stroke="#c8d2dc" stroke-width="3.5" stroke-linecap="round"/><rect x="82" y="73" width="40" height="4" rx="2" fill="#9fb0bd"/>' +
      '<path d="M262 74 C262 60 282 60 282 74 Z" fill="#c76447"/><path d="M266 64 C266 56 278 56 278 64" fill="none" stroke="#30363f" stroke-width="2.5"/>',
    bedroom:
      warmGlow +
      // Wardrobe on left, cozy bed with headboard & duvet in center-right, glowing nightstand lamp
      '<rect x="18" y="34" width="60" height="86" rx="3" fill="#6e5038" stroke="#4f3826" stroke-width="2"/><line x1="48" y1="34" x2="48" y2="120" stroke="#4f3826" stroke-width="2"/><circle cx="43" cy="78" r="2" fill="#e6d2b5"/><circle cx="53" cy="78" r="2" fill="#e6d2b5"/>' +
      '<rect x="108" y="66" width="114" height="28" rx="5" fill="#634834"/>' +
      '<rect x="116" y="72" width="44" height="16" rx="5" fill="#ece4d6"/><rect x="166" y="72" width="44" height="16" rx="5" fill="#ece4d6"/>' +
      '<path d="M102 88 H228 L238 122 H94 Z" fill="#4c6c7c"/><path d="M102 88 H228 V99 H102 Z" fill="#d8cbb8"/>' +
      '<rect x="234" y="88" width="34" height="32" rx="3" fill="#6e5038"/><rect x="247" y="72" width="6" height="16" fill="#47423e"/><polygon points="237,74 263,74 258,58 242,58" fill="' +
      (night ? '#f7cf78' : '#efe3cc') +
      '"/>',
    bathroom:
      // Ceramic wall tile grid, oval mirror + vanity sink, glass walk-in shower with steam
      '<g stroke="#ffffff" stroke-opacity="0.16" stroke-width="1"><line x1="0" y1="36" x2="320" y2="36"/><line x1="0" y1="68" x2="320" y2="68"/><line x1="0" y1="100" x2="320" y2="100"/></g>' +
      '<ellipse cx="96" cy="48" rx="22" ry="26" fill="#d4e6eb" stroke="#eef4f6" stroke-width="4"/><line x1="86" y1="36" x2="104" y2="54" stroke="#ffffff" stroke-width="2" opacity="0.55"/>' +
      '<rect x="58" y="80" width="78" height="44" rx="4" fill="#dde5e8" stroke="#99adb6" stroke-width="2"/><rect x="74" y="76" width="44" height="8" rx="3" fill="#ffffff"/>' +
      '<rect x="184" y="18" width="108" height="106" rx="4" fill="#c7dfe6" fill-opacity="0.32" stroke="#e2eef2" stroke-width="3"/>' +
      '<path d="M268 30 H244 L236 38" fill="none" stroke="#dce6ea" stroke-width="4" stroke-linecap="round"/>' +
      '<g stroke="#e0f2fe" stroke-width="1.8" stroke-dasharray="4 4" opacity="0.65"><line x1="234" y1="42" x2="218" y2="104"/><line x1="242" y1="42" x2="232" y2="106"/><line x1="250" y1="42" x2="246" y2="104"/></g>',
    study:
      warmGlow +
      '<rect x="186" y="20" width="108" height="98" fill="#5e4331"/>' +
      shelves +
      '<rect x="34" y="84" width="132" height="9" rx="2" fill="#7c5a3e"/><rect x="44" y="93" width="8" height="32" fill="#593f2a"/><rect x="150" y="93" width="8" height="32" fill="#593f2a"/>' +
      '<rect x="74" y="64" width="40" height="20" rx="2" fill="#2c3442" stroke="#94a3b8" stroke-width="2"/>' +
      '<path d="M138 84 V66 L128 60" fill="none" stroke="#3c424d" stroke-width="3"/><ellipse cx="126" cy="60" rx="10" ry="5" fill="' +
      (night ? '#7ad4a5' : '#4a8d6e') +
      '"/>',
    counter:
      '<path fill="#79553d" d="M24 84h182v46H24z"/><path stroke="#e0c298" stroke-width="5" d="M20 82h190"/>' +
      '<rect x="52" y="54" width="52" height="28" rx="4" fill="#46505e" stroke="#c8d2dc" stroke-width="2"/><circle cx="68" cy="66" r="4" fill="#e5b869"/><circle cx="88" cy="66" r="4" fill="#e5b869"/>' +
      '<path d="M138 82 C138 62 174 62 174 82 Z" fill="#d9ece8" fill-opacity="0.45" stroke="#eef4f2" stroke-width="2"/>' +
      '<line x1="76" y1="0" x2="76" y2="28" stroke="#30353f" stroke-width="2"/><polygon points="62,36 90,36 82,24 70,24" fill="' +
      (night ? '#f7cc72' : '#d2b48c') +
      '"/><line x1="166" y1="0" x2="166" y2="28" stroke="#30353f" stroke-width="2"/><polygon points="152,36 180,36 172,24 160,24" fill="' +
      (night ? '#f7cc72' : '#d2b48c') +
      '"/>',
    bar:
      '<rect x="28" y="24" width="264" height="46" fill="#463124" stroke="#75533c" stroke-width="2"/><line x1="28" y1="47" x2="292" y2="47" stroke="#75533c" stroke-width="2"/>' +
      '<g fill="#c98b44" opacity="0.85"><rect x="44" y="30" width="7" height="17"/><rect x="58" y="28" width="7" height="19"/><rect x="86" y="31" width="7" height="16"/><rect x="206" y="29" width="8" height="18"/><rect x="228" y="32" width="7" height="15"/></g>' +
      '<rect x="18" y="84" width="284" height="44" fill="#5e3e29"/><rect x="14" y="80" width="292" height="7" rx="2" fill="#a8764c"/>' +
      '<path d="M134 80 V62 M152 80 V60 M170 80 V62" stroke="#e4b75d" stroke-width="4" stroke-linecap="round"/>',
    lounge:
      '<rect x="26" y="82" width="78" height="36" rx="8" fill="#7a5443"/><rect x="216" y="82" width="78" height="36" rx="8" fill="#7a5443"/>' +
      '<rect x="118" y="92" width="84" height="8" rx="3" fill="#8b694a"/><rect x="156" y="100" width="8" height="24" fill="#543e2d"/>' +
      '<path fill="#58765a" d="M158 92q-18-34 1-24 8-22 13-8 14-14 4 32z"/>',
    patio:
      '<rect x="0" y="98" width="320" height="47" fill="' +
      (night ? '#3d3938' : '#8b7b6e') +
      '"/><path d="M0 32 Q160 58 320 28" fill="none" stroke="#30353f" stroke-width="2"/>' +
      '<g fill="' +
      (night ? '#fde08d' : '#fff7e0') +
      '"><circle cx="48" cy="40" r="4"/><circle cx="104" cy="46" r="4"/><circle cx="160" cy="48" r="4"/><circle cx="216" cy="44" r="4"/><circle cx="272" cy="36" r="4"/></g>' +
      '<rect x="64" y="86" width="62" height="7" rx="2" fill="#7c5b43"/><rect x="92" y="93" width="6" height="26" fill="#4f3b2d"/>' +
      '<rect x="194" y="86" width="62" height="7" rx="2" fill="#7c5b43"/><rect x="222" y="93" width="6" height="26" fill="#4f3b2d"/>' +
      '<rect x="16" y="76" width="34" height="30" rx="3" fill="#8c5840"/><circle cx="33" cy="66" r="16" fill="#527a57"/>',
    stacks:
      '<rect x="22" y="20" width="92" height="102" fill="#624734"/><rect x="188" y="20" width="112" height="102" fill="#624734"/>' +
      shelves +
      '<path stroke="#c7a77e" d="M24 58h88m-88 30h88M190 79h108m-108 28h108"/>',
    weights:
      '<rect x="108" y="24" width="104" height="68" fill="#8ea3b0" fill-opacity="0.32" stroke="#cbd5e1" stroke-width="2.5"/>' +
      '<rect x="44" y="42" width="8" height="78" fill="#334155"/><rect x="116" y="42" width="8" height="78" fill="#334155"/><rect x="34" y="54" width="100" height="6" rx="2" fill="#94a3b8"/>' +
      '<rect x="28" y="44" width="10" height="26" rx="2" fill="#1e293b"/><rect x="130" y="44" width="10" height="26" rx="2" fill="#1e293b"/>' +
      '<rect x="198" y="92" width="76" height="12" rx="4" fill="#475569"/><rect x="210" y="104" width="8" height="18" fill="#1e293b"/><rect x="256" y="104" width="8" height="18" fill="#1e293b"/>',
    locker:
      '<g fill="#5b6f80" stroke="#364450" stroke-width="2"><rect x="26" y="26" width="38" height="92"/><rect x="64" y="26" width="38" height="92"/><rect x="102" y="26" width="38" height="92"/><rect x="140" y="26" width="38" height="92"/></g>' +
      '<g stroke="#2a3540" stroke-width="1.5"><line x1="34" y1="38" x2="56" y2="38"/><line x1="72" y1="38" x2="94" y2="38"/><line x1="110" y1="38" x2="132" y2="38"/><line x1="148" y1="38" x2="170" y2="38"/></g>' +
      '<rect x="198" y="94" width="96" height="10" rx="3" fill="#9c734b"/><rect x="208" y="104" width="8" height="18" fill="#5d4632"/><rect x="276" y="104" width="8" height="18" fill="#5d4632"/>',
    aisles:
      '<rect x="20" y="34" width="112" height="84" fill="#6d5440"/><rect x="188" y="34" width="112" height="84" fill="#6d5440"/>' +
      '<g fill="#c9644a"><circle cx="42" cy="54" r="7"/><circle cx="56" cy="54" r="7"/><circle cx="70" cy="54" r="7"/></g>' +
      '<g fill="#5c935b"><circle cx="96" cy="54" r="7"/><circle cx="110" cy="54" r="7"/></g>' +
      '<g fill="#e0b254"><rect x="202" y="46" width="18" height="16" rx="2"/><rect x="226" y="46" width="18" height="16" rx="2"/><rect x="250" y="46" width="22" height="16" rx="2"/></g>' +
      '<path stroke="#d6c2a1" stroke-width="3" d="M22 66h108M22 92h108M190 66h108M190 92h108"/>',
    market:
      '<path fill="#426c72" d="M0 15h320v14H0z"/><path stroke="#5d5147" fill="none" d="M210 28v19m-18 15 18-15 18 15"/><path fill="#bac4bd" d="M187 62h47q-24 22-47 0z"/><g fill="#99734c" stroke="#584639" stroke-width="3"><path d="M38 83h64v30H38zm69 8h57v28h-57zm-57-37h47v27H50z"/></g><path stroke="#ddd0a9" d="M43 94h54m16 9h45m-103-38h36"/>',
    cottage:
      '<path fill="#716b62" d="M14 88h69V55H67V20H52v35H30z"/><path fill="#3b3735" d="M31 87V69q15-18 31 0v18z"/><path fill="#cf985c" d="M41 84q1-16 8-14l3 6 4-5 1 13z"/><path fill="#456774" d="M178 95q45-14 88-3l17 10-98 12z"/><path fill="#bea482" d="M185 111h4v14h-4zm80-8h5v16h-5z"/>',
    shop: '<g fill="#896947"><path d="M180 45h108v6H180zm0 26h108v6H180zm0 26h108v6H180z"/></g><path fill="#667d62" d="M185 33h13v12h-13zm22 0h14v12h-14zm33 23h19v15h-19z"/><path fill="#b58356" d="M232 27h10v18h-10zm-46 56h24v14h-24z"/>',
    bank: '<path fill="#795c46" d="M30 83h256v33H30z"/><path stroke="#968872" stroke-width="3" fill="#adbdba" d="M41 83V44h65v39zm85 0V44h65v39zm85 0V44h65v39z"/>',
    seating:
      '<path fill="#7c5642" d="M24 88h66v36H24zm206 0h66v36h-66z"/><rect x="86" y="84" width="60" height="8" rx="2" fill="#d3b289"/><rect x="174" y="84" width="60" height="8" rx="2" fill="#d3b289"/>' +
      '<line x1="114" y1="92" x2="114" y2="124" stroke="#453328" stroke-width="5"/><line x1="204" y1="92" x2="204" y2="124" stroke="#453328" stroke-width="5"/>' +
      '<line x1="114" y1="0" x2="114" y2="30" stroke="#30353f" stroke-width="2"/><polygon points="100,38 128,38 121,26 107,26" fill="' +
      (night ? '#f7cf78' : '#e0c69a') +
      '"/><line x1="204" y1="0" x2="204" y2="30" stroke="#30353f" stroke-width="2"/><polygon points="190,38 218,38 211,26 197,26" fill="' +
      (night ? '#f7cf78' : '#e0c69a') +
      '"/>',
    gym:
      '<rect x="18" y="20" width="96" height="86" rx="4" fill="#9fb5c2" fill-opacity="0.28" stroke="#cbd5e1" stroke-width="2.5"/>' +
      '<rect x="196" y="20" width="106" height="86" rx="4" fill="#9fb5c2" fill-opacity="0.28" stroke="#cbd5e1" stroke-width="2.5"/>' +
      '<rect x="34" y="40" width="8" height="84" fill="#334155"/><rect x="92" y="40" width="8" height="84" fill="#334155"/><rect x="24" y="54" width="86" height="6" rx="2" fill="#94a3b8"/>' +
      '<rect x="20" y="44" width="8" height="26" rx="2" fill="#1e293b"/><rect x="106" y="44" width="8" height="26" rx="2" fill="#1e293b"/>' +
      '<rect x="148" y="96" width="84" height="10" rx="4" fill="#475569"/><rect x="248" y="102" width="18" height="18" rx="6" fill="#2c3540"/><rect x="272" y="104" width="16" height="16" rx="5" fill="#d97757"/>',
    clinic:
      '<rect x="196" y="22" width="96" height="74" rx="4" fill="#dce7ec" stroke="#8aa3b0" stroke-width="2"/><line x1="210" y1="38" x2="278" y2="38" stroke="#476675" stroke-width="3"/><line x1="210" y1="52" x2="262" y2="52" stroke="#6d8c9a" stroke-width="2.5"/>' +
      '<path d="M238 64h12v12h-12z" fill="#c94c4c"/><rect x="34" y="84" width="144" height="14" rx="4" fill="#e2ecef" stroke="#7d96a4" stroke-width="2"/><rect x="44" y="98" width="8" height="26" fill="#526570"/><rect x="158" y="98" width="8" height="26" fill="#526570"/>',
    office:
      warmGlow +
      '<rect x="176" y="24" width="84" height="44" rx="3" fill="#8b6948" stroke="#5a432d" stroke-width="2"/><rect x="184" y="32" width="22" height="16" fill="#f3ebd3"/><rect x="214" y="34" width="28" height="20" fill="#dbe6ec"/>' +
      '<rect x="34" y="84" width="136" height="9" rx="2" fill="#7c5a3e"/><rect x="44" y="93" width="8" height="32" fill="#593f2a"/><rect x="154" y="93" width="8" height="32" fill="#593f2a"/>' +
      '<rect x="74" y="56" width="52" height="28" rx="3" fill="#293241" stroke="#94a3b8" stroke-width="2"/><path fill="#58765a" d="M276 88q-16-30 1-22 7-20 12-8 12-12 4 30z"/>',
    pub:
      warmGlow +
      '<rect x="24" y="22" width="148" height="46" rx="2" fill="#2d3430" stroke="#7a5b3e" stroke-width="2.5"/><path d="M38 36h84M38 48h64" stroke="#e4dcc8" stroke-width="2"/>' +
      '<rect x="20" y="84" width="280" height="44" fill="#5b3d29"/><rect x="16" y="80" width="288" height="7" rx="2" fill="#a8764c"/>' +
      '<path d="M138 80V60M156 80V58M174 80V60" stroke="#e4b75d" stroke-width="4" stroke-linecap="round"/><rect x="220" y="64" width="11" height="16" rx="2" fill="#e5b85c"/><rect x="238" y="64" width="11" height="16" rx="2" fill="#d99b43"/>',
    laundry:
      '<g fill="#d9e4ea" stroke="#708491" stroke-width="2"><rect x="22" y="54" width="52" height="66" rx="4"/><rect x="80" y="54" width="52" height="66" rx="4"/><rect x="138" y="54" width="52" height="66" rx="4"/></g>' +
      '<g fill="#354957" stroke="#99b4c4" stroke-width="2.5"><circle cx="48" cy="88" r="14"/><circle cx="106" cy="88" r="14"/><circle cx="164" cy="88" r="14"/></g>' +
      '<rect x="210" y="76" width="90" height="10" rx="2" fill="#9c754d"/><rect x="218" y="86" width="8" height="34" fill="#684e34"/><rect x="284" y="86" width="8" height="34" fill="#684e34"/>',
    fitting:
      '<rect x="190" y="24" width="92" height="96" rx="4" fill="#d7e6ed" stroke="#f0d9b5" stroke-width="3"/>' +
      '<path d="M24 22h82v98H24z" fill="#7c4f58"/><path stroke="#57343b" stroke-width="2" d="M40 22v98M58 22v98M78 22v98M94 22v98"/>' +
      '<rect x="122" y="92" width="54" height="14" rx="4" fill="#6a526e"/>',
    showroom:
      '<rect x="28" y="74" width="110" height="40" rx="6" fill="#4f6b78"/><rect x="164" y="86" width="56" height="9" rx="2" fill="#8f6b47"/>' +
      '<rect x="234" y="42" width="60" height="72" rx="3" fill="#6e523a" stroke="#4f3927" stroke-width="2"/>',
    appliances:
      '<rect x="26" y="82" width="268" height="40" rx="3" fill="#5e4736"/><rect x="22" y="76" width="276" height="8" rx="2" fill="#d6c5ad"/>' +
      '<rect x="52" y="50" width="38" height="26" rx="3" fill="#3a4554"/><rect x="138" y="46" width="44" height="30" rx="4" fill="#c95b42"/><rect x="224" y="48" width="42" height="28" rx="3" fill="#cfd8df"/>',
    'clinic-waiting':
      '<rect x="24" y="64" width="118" height="56" rx="3" fill="#d7e4ea" stroke="#7d95a3" stroke-width="2"/>' +
      '<rect x="172" y="84" width="122" height="34" rx="4" fill="#6d8694"/><path d="M254 36h18v18h-18z" fill="#d35555"/>',
    'clinic-exam':
      '<rect x="34" y="82" width="144" height="16" rx="4" fill="#e2ecef" stroke="#7d96a4" stroke-width="2"/><rect x="44" y="98" width="8" height="26" fill="#526570"/><rect x="158" y="98" width="8" height="26" fill="#526570"/>' +
      '<rect x="202" y="24" width="88" height="82" rx="4" fill="#dce7ec" stroke="#8aa3b0" stroke-width="2"/><path d="M240 48h12v12h-12z" fill="#c94c4c"/>',
    warehouse:
      '<g fill="#5b6572" stroke="#363e47" stroke-width="2"><rect x="20" y="26" width="90" height="94"/><rect x="210" y="26" width="90" height="94"/></g>' +
      '<g fill="#a47548"><rect x="30" y="42" width="32" height="20"/><rect x="68" y="42" width="32" height="20"/><rect x="220" y="76" width="36" height="24"/></g>' +
      '<rect x="128" y="34" width="64" height="84" rx="2" fill="#3b434d" stroke="#d8a24a" stroke-width="2"/>',
    games:
      '<circle cx="242" cy="54" r="24" fill="#232930" stroke="#a6764c" stroke-width="4"/><circle cx="242" cy="54" r="14" fill="#3a6b4c"/><circle cx="242" cy="54" r="5" fill="#c94f44"/>' +
      '<rect x="42" y="84" width="132" height="10" rx="3" fill="#704d34"/><rect x="74" y="74" width="64" height="10" rx="2" fill="#31543d"/>',
    cardio:
      '<g fill="#3a4552" stroke="#9fb3c4" stroke-width="2"><rect x="26" y="74" width="66" height="44" rx="4"/><rect x="108" y="74" width="66" height="44" rx="4"/></g>' +
      '<line x1="80" y1="48" x2="92" y2="74" stroke="#9fb3c4" stroke-width="4"/><line x1="162" y1="48" x2="174" y2="74" stroke="#9fb3c4" stroke-width="4"/>' +
      '<rect x="204" y="100" width="84" height="12" rx="3" fill="#5e87a8"/>',
    workshop:
      '<circle cx="74" cy="96" r="22" fill="none" stroke="#c8d2dc" stroke-width="3"/><circle cx="138" cy="96" r="22" fill="none" stroke="#c8d2dc" stroke-width="3"/>' +
      '<path d="M74 96 L104 62 L138 96 M104 62 L116 96 H74" fill="none" stroke="#e28c46" stroke-width="3"/>' +
      '<rect x="192" y="36" width="102" height="80" rx="3" fill="#5a4536"/><path stroke="#b6bec6" stroke-width="2" d="M206 54h72M206 72h54"/>',
    classroom:
      '<rect x="44" y="20" width="232" height="58" rx="3" fill="#e6ecef" stroke="#7d8f9b" stroke-width="4"/><path stroke="#355d75" stroke-width="2.5" d="M68 42h94M68 56h140"/>' +
      '<rect x="38" y="92" width="106" height="9" rx="2" fill="#825f41"/><rect x="176" y="92" width="106" height="9" rx="2" fill="#825f41"/>',
    forecourt:
      '<rect x="0" y="96" width="320" height="49" fill="#3a404a"/><path d="M24 28 L96 18 L168 28 L240 18 L308 28" fill="none" stroke="#d96b4e" stroke-width="2.5"/>' +
      '<path d="M48 94 L62 66 H134 L150 94 Z" fill="#597d9e"/><path d="M180 94 L196 66 H266 L280 94 Z" fill="#b3654e"/>',
    mats: '<rect x="20" y="102" width="280" height="32" rx="2" fill="#5b7a59" stroke="#9bc298" stroke-width="2"/><rect x="128" y="24" width="64" height="38" rx="2" fill="#e6ddc8" stroke="#634832" stroke-width="3"/>',
    ring:
      '<rect x="48" y="22" width="24" height="58" rx="8" fill="#8f3d33" stroke="#d9a166" stroke-width="2"/>' +
      '<rect x="132" y="54" width="154" height="62" rx="3" fill="#3d4652" stroke="#e0b25b" stroke-width="3"/>',
    studio:
      '<rect x="28" y="18" width="264" height="84" rx="3" fill="#9fb5c2" fill-opacity="0.28" stroke="#d6e2ea" stroke-width="2.5"/><rect x="52" y="108" width="96" height="10" rx="3" fill="#7e68a6"/>',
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
  const showWindow = !['bathroom', 'patio', 'bar', 'locker', 'weights', 'aisles'].includes(kind);
  const win = showWindow
    ? '<rect x="93" y="15" width="64" height="55" fill="' +
      light +
      '" stroke="#ecdbc0" stroke-width="5"/><path stroke="#ecdbc0" stroke-width="3" d="M125 15v55m-32-27h64"/>'
    : '';
  const air = atmosphere(style, band, sky, 320, 145, { x: 125, y: 42 });
  const shaft =
    showWindow && sky === 'clear' && !night
      ? '<path d="M93 70L157 70L214 145L120 145Z" fill="#fff3d0" opacity="' + (0.08 + style.render.rimLight * 0.1).toFixed(2) + '"/>'
      : '';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 145" data-art-style="' +
    style.id +
    '"><defs>' +
    air.defs +
    '</defs><rect width="320" height="145" fill="' +
    gradeHex(wall, style.render) +
    '"/><rect width="320" height="60" fill="#000" opacity="0.06"/><path fill="' +
    gradeHex(floor, style.render) +
    '" d="M0 107h320v38H0z"/><path d="M0 107h320v4H0z" fill="#000" opacity="0.14"/>' +
    win +
    shaft +
    fixture +
    air.over +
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

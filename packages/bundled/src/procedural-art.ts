import {readCharacterOptions,type CharacterOptions} from './character-options';
import {savedMarks,type SkinLook} from './skin-marks';
// Original procedural SVG illustrations for items, gear, clothes, furniture, vehicles, and websites.
// Zero external assets or model weight licensing ambiguity — instant offline rendering that upgrades seamlessly
// when the player generates or imports raster art via their own connected image model.

import { activeArtStyle, hash32, type ArtStylePreset } from '@lifesim/images';
import { currentSpeciesId } from '@lifesim/mod-core-life';
export { currentSpeciesId, MERGED_SPECIES, mergeSpeciesLook } from '@lifesim/mod-core-life';
import { renderUnifiedPortraitSvg, type RigViewAngle } from './character-model';
import { describeDentalSummary, resolveDentalChart, type DentalAlignment, type EnamelCareId, type OrthodonticStyle } from './dental-state';

export interface ItemArtInput {
  id: string;
  label: string;
  category?: string;
  slot?: string;
  tags?: string[];
}

export interface WebBannerInput {
  domain: string;
  title: string;
  category?: string;
  builtin?: string;
}

export interface WorldArtHint {
  worldName?: string;
  era?: string;
  tone?: string;
}

const PALETTES: [string, string, string, string][] = [
  ['#222c3c', '#334863', '#f2a84b', '#f8ead4'], // sodium amber
  ['#1e3133', '#2d4f52', '#52c7a4', '#daf5eb'], // seafoam teal
  ['#2f2438', '#4c365c', '#e6869b', '#fbe4ea'], // twilight rose
  ['#2a2b20', '#444830', '#c7be5e', '#f5f2d6'], // olive brass
  ['#23293a', '#394666', '#74b3f0', '#e3f0fd'], // slate cobalt
  ['#332420', '#543830', '#eb8d5a', '#fce6d9'], // terracotta
];

function paletteOf(seed: string): [string, string, string, string] {
  return PALETTES[hash32(seed) % PALETTES.length]!;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function svgUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

function pickItemMotif(item: ItemArtInput, accent: string, ink: string): string {
  const hay = `${item.id} ${item.label} ${item.category ?? ''} ${item.slot ?? ''} ${(item.tags ?? []).join(' ')}`.toLowerCase();

  // Vehicles
  if (/bike|bicycle|cycle/i.test(hay)) {
    return `<circle cx="74" cy="148" r="28" fill="none" stroke="${ink}" stroke-width="6"/>
      <circle cx="166" cy="148" r="28" fill="none" stroke="${ink}" stroke-width="6"/>
      <path d="M74 148 L112 96 L154 96 L166 148 M112 96 L124 148 L74 148 M102 88 L122 88 M150 82 L166 82" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (/scooter|moped|vespa/i.test(hay)) {
    return `<circle cx="78" cy="154" r="20" fill="none" stroke="${ink}" stroke-width="6"/>
      <circle cx="162" cy="154" r="20" fill="none" stroke="${ink}" stroke-width="6"/>
      <path d="M78 154 H132 L152 106 H166 M92 126 H126 C138 126 142 140 134 154" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`;
  }
  if (/\bcar\b|\bsedan\b|\bhatchback\b|\btruck\b|\bvan\b|\bvehicle\b/i.test(hay)) {
    return `<path d="M46 140 L58 106 C62 96 72 90 84 90 H152 C164 90 174 96 180 108 L194 140 V156 H46 Z" fill="${accent}" opacity="0.92"/>
      <path d="M72 100 H148 L164 122 H62 Z" fill="${ink}" opacity="0.82"/>
      <circle cx="78" cy="158" r="16" fill="#171b24" stroke="${ink}" stroke-width="5"/>
      <circle cx="162" cy="158" r="16" fill="#171b24" stroke="${ink}" stroke-width="5"/>`;
  }
  if (/\bcards?\b|\bdeck\b/i.test(hay)) {
    return `<rect x="64" y="68" width="84" height="114" rx="10" fill="${ink}" stroke="${accent}" stroke-width="4" transform="rotate(-8 106 125)"/>
      <rect x="92" y="64" width="84" height="114" rx="10" fill="${accent}" stroke="${ink}" stroke-width="4" transform="rotate(6 134 121)"/>
      <polygon points="134,98 148,120 134,142 120,120" fill="#171b24"/>`;
  }
  if (/\bchess\b|\bcheckers\b|\bboard game\b/i.test(hay)) {
    return `<rect x="60" y="64" width="120" height="120" rx="10" fill="#171b24" stroke="${ink}" stroke-width="4"/>
      <rect x="68" y="72" width="26" height="26" fill="${accent}"/><rect x="120" y="72" width="26" height="26" fill="${accent}"/>
      <rect x="94" y="98" width="26" height="26" fill="${accent}"/><rect x="146" y="98" width="26" height="26" fill="${accent}"/>
      <rect x="68" y="124" width="26" height="26" fill="${accent}"/><rect x="120" y="124" width="26" height="26" fill="${accent}"/>
      <rect x="94" y="150" width="26" height="26" fill="${accent}"/><rect x="146" y="150" width="26" height="26" fill="${accent}"/>`;
  }

  // Tech & Gear (checked before generic clothing/top rules so "laptop" never matches "top")
  if (/\blaptop\b|\bcomputer\b|\btablet\b|\bmac\b|\bpc\b/i.test(hay)) {
    return `<rect x="58" y="72" width="124" height="82" rx="8" fill="#171b24" stroke="${ink}" stroke-width="4"/>
      <rect x="68" y="82" width="104" height="62" rx="4" fill="${accent}" opacity="0.85"/>
      <path d="M40 158 H200 L188 172 H52 Z" fill="${ink}"/>`;
  }
  if (/umbrella/i.test(hay)) {
    return `<path d="M52 126 C56 72 184 72 188 126 Q165 114 142 126 Q120 114 98 126 Q75 114 52 126 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M120 74 V166 C120 178 102 178 102 166" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
  }
  if (/camera|lens|photo/i.test(hay)) {
    return `<rect x="52" y="88" width="136" height="84" rx="12" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M84 88 L96 72 H144 L156 88 Z" fill="${ink}"/>
      <circle cx="120" cy="130" r="24" fill="#171b24" stroke="${ink}" stroke-width="5"/>
      <circle cx="120" cy="130" r="10" fill="${accent}"/>`;
  }
  if (/headphone|audio|music|guitar|synth|instrument/i.test(hay)) {
    return `<path d="M68 134 V116 C68 78 172 78 172 116 V134" fill="none" stroke="${ink}" stroke-width="7" stroke-linecap="round"/>
      <rect x="54" y="122" width="24" height="44" rx="10" fill="${accent}" stroke="${ink}" stroke-width="3.5"/>
      <rect x="162" y="122" width="24" height="44" rx="10" fill="${accent}" stroke="${ink}" stroke-width="3.5"/>`;
  }
  if (/bag|pack|tote|duffel|duffle|satchel|briefcase|messenger/i.test(hay)) {
    return `<rect x="66" y="80" width="108" height="96" rx="16" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M96 80 V66 C96 58 144 58 144 66 V80" fill="none" stroke="${ink}" stroke-width="5"/>
      <rect x="84" y="126" width="72" height="34" rx="8" fill="#171b24" opacity="0.35" stroke="${ink}" stroke-width="3"/>`;
  }
  if (/book|journal|sketch|notebook|\bpen\b|tool|kit/i.test(hay)) {
    return `<rect x="66" y="66" width="108" height="114" rx="8" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <line x1="86" y1="66" x2="86" y2="180" stroke="${ink}" stroke-width="4"/>
      <line x1="102" y1="98" x2="154" y2="98" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
      <line x1="102" y1="118" x2="144" y2="118" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
  }

  // Outerwear & clothes
  if (/coat|jacket|parka|trench|outerwear|raincoat|blazer/i.test(hay)) {
    return `<path d="M88 64 L60 82 L48 154 L76 158 L84 114 V178 H156 V114 L164 158 L192 154 L180 82 L152 64 L120 82 Z" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <line x1="120" y1="82" x2="120" y2="178" stroke="${ink}" stroke-width="3.5"/>
      <circle cx="110" cy="112" r="3.5" fill="${ink}"/><circle cx="110" cy="134" r="3.5" fill="${ink}"/>`;
  }
  if (/shoe|boot|sneaker|footwear|loafer/i.test(hay)) {
    return `<path d="M56 148 V110 L86 96 L112 124 L172 132 C184 134 190 144 190 156 H56 Z" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <rect x="54" y="154" width="138" height="12" rx="5" fill="${ink}"/>`;
  }
  if (/pant|jean|trouser|chino|legging|short|skirt|bottom/i.test(hay)) {
    return `<path d="M82 64 H158 L166 178 H134 L120 116 L106 178 H74 Z" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <line x1="82" y1="80" x2="158" y2="80" stroke="${ink}" stroke-width="3.5"/>`;
  }
  if (/watch|timepiece/i.test(hay)) {
    return `<rect x="102" y="52" width="36" height="136" rx="8" fill="${ink}" opacity="0.85"/>
      <circle cx="120" cy="120" r="34" fill="${accent}" stroke="${ink}" stroke-width="5"/>
      <circle cx="120" cy="120" r="24" fill="#171b24"/>
      <path d="M120 120 V104 M120 120 L132 126" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (/hat|cap|beanie|glasses|scarf|accessory/i.test(hay)) {
    return `<path d="M62 138 C62 96 178 96 178 138 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <rect x="48" y="136" width="144" height="16" rx="8" fill="${ink}"/>`;
  }
  if (/shirt|\btee\b|sweater|dress|hoodie|\btop\b|outfit|cloth|\bsuit\b/i.test(hay)) {
    return `<path d="M90 66 L54 88 L70 114 L84 106 V174 H156 V106 L170 114 L186 88 L150 66 C140 78 100 78 90 66 Z" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`;
  }

  // Furniture
  if (/bed|mattress|pillow/i.test(hay)) {
    return `<rect x="48" y="114" width="144" height="42" rx="8" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <rect x="56" y="84" width="128" height="32" rx="6" fill="#171b24" opacity="0.5" stroke="${ink}" stroke-width="4"/>
      <rect x="68" y="96" width="42" height="18" rx="6" fill="${ink}"/>
      <rect x="128" y="96" width="42" height="18" rx="6" fill="${ink}"/>
      <line x1="56" y1="156" x2="56" y2="176" stroke="${ink}" stroke-width="6"/><line x1="184" y1="156" x2="184" y2="176" stroke="${ink}" stroke-width="6"/>`;
  }
  if (/lamp|light/i.test(hay)) {
    return `<polygon points="86,66 154,66 172,118 68,118" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <line x1="120" y1="118" x2="120" y2="168" stroke="${ink}" stroke-width="6"/>
      <rect x="86" y="166" width="68" height="12" rx="6" fill="${ink}"/>`;
  }
  if (/wardrobe|closet|dresser|drawer|cabinet|pantry/i.test(hay)) {
    return `<rect x="64" y="56" width="112" height="126" rx="8" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <line x1="120" y1="56" x2="120" y2="182" stroke="${ink}" stroke-width="3.5"/>
      <line x1="64" y1="142" x2="176" y2="142" stroke="${ink}" stroke-width="3.5"/>
      <circle cx="108" cy="108" r="4" fill="${ink}"/><circle cx="132" cy="108" r="4" fill="${ink}"/>
      <line x1="106" y1="162" x2="134" y2="162" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (/desk|table|chair|sofa|couch|shelf|bookcase|bench|tv|monitor|rug|furniture|decor/i.test(hay)) {
    return `<rect x="48" y="94" width="144" height="20" rx="5" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <rect x="58" y="114" width="14" height="60" rx="3" fill="${ink}"/>
      <rect x="168" y="114" width="14" height="60" rx="3" fill="${ink}"/>
      <rect x="116" y="114" width="46" height="32" rx="4" fill="#171b24" opacity="0.4" stroke="${ink}" stroke-width="3"/>`;
  }

  // Kitchen Appliances & Cooking Gear
  if (/dishwasher|air-fryer|fryer|slow-cooker|cooker|mixer/i.test(hay)) {
    return `<rect x="60" y="66" width="120" height="114" rx="14" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <rect x="74" y="80" width="92" height="22" rx="6" fill="#171b24" opacity="0.55"/>
      <circle cx="94" cy="91" r="4" fill="${ink}"/><circle cx="112" cy="91" r="4" fill="${ink}"/>
      <rect x="76" y="114" width="88" height="52" rx="8" fill="#171b24" opacity="0.35" stroke="${ink}" stroke-width="3"/>`;
  }
  if (/knife|board|skillet|cookware/i.test(hay)) {
    return `<rect x="58" y="84" width="124" height="82" rx="12" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M74 146 L142 96 L162 114 L92 154 Z" fill="${ink}"/>
      <circle cx="168" cy="124" r="6" fill="#171b24"/>`;
  }

  // Specific Ingredients & Food
  if (/tomato|berr|lemon|apple|produce|fruit/i.test(hay)) {
    return `<circle cx="120" cy="128" r="46" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M120 82 Q134 62 152 72 Q138 88 120 82 Z" fill="${ink}"/>
      <ellipse cx="104" cy="112" rx="10" ry="6" fill="#fff" opacity="0.28" transform="rotate(-25 104 112)"/>`;
  }
  if (/spinach|basil|herb|greens/i.test(hay)) {
    return `<path d="M120 174 C76 154 66 98 120 64 C174 98 164 154 120 174 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <line x1="120" y1="74" x2="120" y2="174" stroke="${ink}" stroke-width="4"/>`;
  }
  if (/salmon|fish/i.test(hay)) {
    return `<path d="M56 124 Q108 78 168 118 Q186 102 192 94 V152 Q186 144 168 128 Q108 168 56 124 Z" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="84" cy="118" r="4" fill="#171b24"/>`;
  }
  if (/egg|dairy|milk|cheese|cheddar|parmesan|butter/i.test(hay)) {
    return `<ellipse cx="120" cy="126" rx="38" ry="48" fill="${ink}" stroke="${accent}" stroke-width="5"/>
      <circle cx="120" cy="134" r="18" fill="${accent}"/>`;
  }
  if (/pasta|noodle|rice|oat|flour|sourdough|bread|tortilla|leftover/i.test(hay)) {
    return `<path d="M56 126 H184 C180 164 154 178 120 178 C86 178 60 164 56 126 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M74 122 C82 96 158 96 166 122 Z" fill="${ink}" opacity="0.88"/>`;
  }
  if (/coffee|espresso|tea|mug|cup|drink/i.test(hay)) {
    return `<path d="M72 96 H154 V146 C154 166 138 176 113 176 C88 176 72 166 72 146 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M154 108 H170 C182 108 182 140 170 140 H154" fill="none" stroke="${ink}" stroke-width="5"/>
      <path d="M96 78 Q102 64 96 54 M120 78 Q126 64 120 54" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;
  }
  if (/grocer|food|bread|meal|snack|cake|apple|kitchen/i.test(hay)) {
    return `<polygon points="70,94 170,94 160,176 80,176" fill="${accent}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M88 94 C88 68 112 64 114 94 M126 94 C132 62 154 66 152 94" fill="${ink}" opacity="0.85"/>`;
  }

  // Generic studio parcel/emblem fallback
  const initials = item.label
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return `<polygon points="120,62 178,94 178,154 120,186 62,154 62,94" fill="${accent}" opacity="0.9" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
    <text x="120" y="134" text-anchor="middle" fill="#171b24" font-family="system-ui,sans-serif" font-size="36" font-weight="800">${esc(initials || '★')}</text>`;
}

/** Deterministic procedural SVG illustration for any item, garment, equipment, furniture, or vehicle. */
export function itemArtSvg(item: ItemArtInput): string {
  const [bg1, bg2, accent, ink] = paletteOf(`${item.id}|${item.category ?? ''}|${item.slot ?? ''}`);
  const gid = `g${hash32(item.id).toString(36)}`;
  const motif = pickItemMotif(item, accent, ink);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="240" height="240" rx="22" fill="url(#${gid})"/>
    <circle cx="120" cy="118" r="78" fill="${accent}" opacity="0.14"/>
    <ellipse cx="120" cy="188" rx="58" ry="10" fill="#000" opacity="0.25"/>
    ${motif}
  </svg>`;
  return svgUrl(svg);
}

/** Deterministic procedural SVG editorial hero banner for in-game websites. */
export function websiteBannerSvg(site: WebBannerInput, rules?: WorldArtHint): string {
  const [bg1, bg2, accent, ink] = paletteOf(`${site.domain}|${site.category ?? ''}|${rules?.era ?? ''}`);
  const gid = `wb${hash32(site.domain).toString(36)}`;
  const era = (rules?.era ?? '').toLowerCase();
  const cat = `${site.builtin ?? ''} ${site.category ?? ''} ${site.domain} ${site.title}`.toLowerCase();

  let scene = '';
  if (/cyber|sci-?fi|neon/.test(era)) {
    scene = `
      <g opacity="0.32" stroke="${accent}" stroke-width="1.5">
        <line x1="0" y1="220" x2="896" y2="220"/><line x1="0" y1="255" x2="896" y2="255"/><line x1="0" y1="292" x2="896" y2="292"/>
        <line x1="160" y1="220" x2="40" y2="320"/><line x1="340" y1="220" x2="260" y2="320"/><line x1="560" y1="220" x2="640" y2="320"/><line x1="740" y1="220" x2="860" y2="320"/>
      </g>
      <rect x="520" y="74" width="64" height="146" fill="#101522" stroke="${accent}" stroke-width="2"/>
      <rect x="606" y="42" width="84" height="178" fill="#101522" stroke="${ink}" stroke-width="2"/>
      <rect x="712" y="96" width="76" height="124" fill="#101522" stroke="${accent}" stroke-width="2"/>
      <circle cx="776" cy="64" r="24" fill="${accent}" opacity="0.75"/>`;
  } else if (/coast|bay|harbour/.test(era) || /harbour|bay|sea|tide/.test(cat)) {
    scene = `
      <circle cx="740" cy="86" r="34" fill="${accent}" opacity="0.7"/>
      <path d="M0 226 Q180 202 360 226 T720 226 T896 226 V320 H0 Z" fill="${bg1}" opacity="0.9"/>
      <path d="M0 256 Q210 238 420 256 T896 256 V320 H0 Z" fill="${accent}" opacity="0.22"/>
      <polygon points="656,118 678,118 688,216 646,216" fill="${ink}" opacity="0.82"/>
      <rect x="652" y="100" width="30" height="18" rx="4" fill="${accent}"/>`;
  } else if (/finance|exchange|bank|market|investor/.test(cat)) {
    scene = `
      <g opacity="0.2" stroke="${ink}" stroke-width="1">
        <line x1="0" y1="90" x2="896" y2="90"/><line x1="0" y1="160" x2="896" y2="160"/><line x1="0" y1="230" x2="896" y2="230"/>
      </g>
      <polyline points="420,252 490,218 552,232 624,162 698,176 774,104 854,84" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="854" cy="84" r="9" fill="${ink}"/>`;
  } else if (/food|drink|cafe|coffee|bloom|bakery|ramen|tavern/.test(cat)) {
    scene = `
      <g opacity="0.35">
        <path d="M510 0 H896 V76 Q864 96 832 76 Q800 96 768 76 Q736 96 704 76 Q672 96 640 76 Q608 96 576 76 Q544 96 510 76 Z" fill="${accent}"/>
      </g>
      <circle cx="728" cy="182" r="64" fill="${accent}" opacity="0.2"/>
      <path d="M686 150 H766 V196 C766 218 748 228 726 228 C704 228 686 218 686 196 Z" fill="${accent}" stroke="${ink}" stroke-width="4"/>
      <path d="M766 162 H784 C796 162 796 194 784 194 H766" fill="none" stroke="${ink}" stroke-width="5"/>`;
  } else if (/park|outdoor|garden|hill|green/.test(cat)) {
    scene = `
      <circle cx="760" cy="86" r="32" fill="${accent}" opacity="0.72"/>
      <path d="M0 248 Q220 162 460 228 T896 196 V320 H0 Z" fill="${bg1}" opacity="0.85"/>
      <path d="M280 278 Q520 184 896 246 V320 H280 Z" fill="${accent}" opacity="0.25"/>
      <polygon points="620,164 646,232 594,232" fill="${ink}" opacity="0.45"/>
      <polygon points="668,144 698,228 638,228" fill="${ink}" opacity="0.58"/>`;
  } else {
    // Editorial cityscape silhouette (News, Community, Wiki, Shop)
    scene = `
      <circle cx="772" cy="86" r="38" fill="${accent}" opacity="0.65"/>
      <g fill="#121722" opacity="0.72">
        <rect x="470" y="148" width="54" height="172"/>
        <rect x="536" y="106" width="68" height="214"/>
        <rect x="616" y="132" width="62" height="188"/>
        <rect x="690" y="88" width="74" height="232"/>
        <rect x="776" y="136" width="84" height="184"/>
      </g>
      <g fill="${accent}" opacity="0.72">
        <rect x="552" y="128" width="12" height="16"/><rect x="576" y="128" width="12" height="16"/>
        <rect x="708" y="114" width="14" height="18"/><rect x="734" y="114" width="14" height="18"/>
        <rect x="708" y="148" width="14" height="18"/><rect x="734" y="148" width="14" height="18"/>
      </g>`;
  }

  const label = esc((rules?.worldName || 'Local Network').toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 896 320" width="896" height="320">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="896" height="320" fill="url(#${gid})"/>
    ${scene}
    <text x="40" y="54" fill="${accent}" font-family="system-ui,sans-serif" font-size="14" font-weight="700" letter-spacing="3">${label}</text>
  </svg>`;
  return svgUrl(svg);
}

/** Deterministic overhead plated dish SVG fallback for recipes & simple meals. */
export function recipeDishSvg(recipe: { id: string; label: string; category?: string }): string {
  const hay = `${recipe.id} ${recipe.label} ${recipe.category ?? ''}`.toLowerCase();
  const [bg1, bg2, accent, ink] = paletteOf(`dish|${recipe.id}|${recipe.category ?? ''}`);
  const gid = `rd${hash32(recipe.id).toString(36)}`;

  let food = '';
  if (/noodle|ramen|soup|stew|oats|porridge|bowl|rice|curry|compote/.test(hay)) {
    const broth = /oats|porridge|milk/.test(hay) ? '#e8d3b5' : /curry|tomato/.test(hay) ? '#d96b38' : '#c9883a';
    food = `
      <circle cx="120" cy="126" r="68" fill="#e2e8f0" stroke="#94a3b8" stroke-width="5"/>
      <circle cx="120" cy="126" r="54" fill="${broth}"/>
      <path d="M84,122 Q105,104 126,122 T158,120" fill="none" stroke="#fef3c7" stroke-width="5" stroke-linecap="round"/>
      <path d="M88,136 Q112,120 132,138 T154,134" fill="none" stroke="#fde68a" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="102" cy="108" r="11" fill="#f8fafc"/><circle cx="102" cy="108" r="5" fill="#f59e0b"/>
      <circle cx="142" cy="112" r="7" fill="#4ade80"/><circle cx="132" cy="146" r="6" fill="#f87171"/>`;
  } else if (/coffee|espresso|latte|tea|milk|drink/.test(hay)) {
    food = `
      <circle cx="120" cy="134" r="62" fill="#e2e8f0" opacity="0.24"/>
      <rect x="78" y="88" width="76" height="82" rx="18" fill="${ink}" stroke="#cbd5e1" stroke-width="4"/>
      <ellipse cx="116" cy="96" rx="34" ry="12" fill="#5c3a21"/>
      <path d="M154,106 H168 C180,106 180,144 168,144 H154" fill="none" stroke="${ink}" stroke-width="7"/>
      <path d="M104,68 Q98,54 108,42 M126,68 Q120,54 130,42" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" opacity="0.7"/>`;
  } else if (/toast|sourdough|pancake|cake|muffin|quesadilla|tortilla|bake/.test(hay)) {
    food = `
      <circle cx="120" cy="124" r="70" fill="#f1f5f9" stroke="#94a3b8" stroke-width="4"/>
      <rect x="74" y="82" width="92" height="84" rx="18" fill="#d99341" stroke="#92400e" stroke-width="4"/>
      <rect x="84" y="92" width="72" height="64" rx="12" fill="#f6c667"/>
      <circle cx="112" cy="118" r="14" fill="#fef08a"/><circle cx="136" cy="132" r="9" fill="#4ade80"/>`;
  } else {
    food = `
      <circle cx="120" cy="124" r="72" fill="#f8fafc" stroke="#94a3b8" stroke-width="4"/>
      <circle cx="120" cy="124" r="56" fill="#e2e8f0" opacity="0.5"/>
      <ellipse cx="106" cy="118" rx="32" ry="22" fill="${accent}" stroke="#7c2d12" stroke-width="3"/>
      <ellipse cx="144" cy="136" rx="22" ry="16" fill="#4ade80" opacity="0.88"/>
      <circle cx="134" cy="100" r="10" fill="#f59e0b"/>
      <circle cx="98" cy="148" r="8" fill="#f87171"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="240" height="240" rx="22" fill="url(#${gid})"/>
    <ellipse cx="120" cy="196" rx="64" ry="10" fill="#000" opacity="0.28"/>
    ${food}
  </svg>`;
  return svgUrl(svg);
}

/** Deterministic atmospheric backdrop SVG for interactive minigame stations. */
export function stationBackdropSvg(stationId: string): string {
  const [bg1, bg2, accent] = paletteOf(`station|${stationId}`);
  const gid = `st${hash32(stationId).toString(36)}`;
  const isWorkout = stationId.startsWith('workout');
  const decor = isWorkout
    ? `<rect x="0" y="210" width="768" height="174" fill="#18202c"/>
       <line x1="0" y1="210" x2="768" y2="210" stroke="${accent}" stroke-width="2" opacity="0.4"/>
       <rect x="64" y="42" width="160" height="140" rx="10" fill="#0f172a" stroke="${accent}" stroke-width="2" opacity="0.45"/>
       <rect x="544" y="42" width="160" height="140" rx="10" fill="#0f172a" stroke="${accent}" stroke-width="2" opacity="0.45"/>`
    : `<rect x="0" y="196" width="768" height="188" fill="#232938"/>
       <line x1="0" y1="196" x2="768" y2="196" stroke="#475569" stroke-width="3"/>
       <g opacity="0.16" stroke="#94a3b8" stroke-width="1.5">
         <line x1="0" y1="64" x2="768" y2="64"/><line x1="0" y1="128" x2="768" y2="128"/>
         <line x1="128" y1="0" x2="128" y2="196"/><line x1="256" y1="0" x2="256" y2="196"/><line x1="384" y1="0" x2="384" y2="196"/><line x1="512" y1="0" x2="512" y2="196"/><line x1="640" y1="0" x2="640" y2="196"/>
       </g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 768 384" width="768" height="384">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="768" height="384" fill="url(#${gid})"/>
    ${decor}
  </svg>`;
  return svgUrl(svg);
}

/** Deterministic stylized anatomy plate fallback for BodyMap schemas. */
export function bodyDiagramSvg(schemaId: string, side: 'front' | 'back'): string {
  const [bg1, bg2, accent] = paletteOf(`body|${schemaId}|${side}`);
  const gid = `bd${hash32(`${schemaId}|${side}`).toString(36)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 440" width="280" height="440">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="280" height="440" rx="18" fill="url(#${gid})"/>
    <g opacity="0.16" stroke="${accent}" stroke-width="1">
      <line x1="140" y1="16" x2="140" y2="424"/>
      <line x1="24" y1="110" x2="256" y2="110"/>
      <line x1="24" y1="220" x2="256" y2="220"/>
      <line x1="24" y1="330" x2="256" y2="330"/>
    </g>
  </svg>`;
  return svgUrl(svg);
}

/** Deterministic emblem SVG fallback for skill trees and exercises. */
export function skillEmblemSvg(id: string, label: string, accentOverride?: string): string {
  const [bg1, bg2, palAccent, ink] = paletteOf(`skill|${id}`);
  const accent = accentOverride || palAccent;
  const gid = `sk${hash32(id).toString(36)}`;
  const initial = esc((label.trim()[0] ?? 'S').toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="240" height="240" rx="26" fill="url(#${gid})"/>
    <polygon points="120,34 194,76 194,164 120,206 46,164 46,76" fill="${accent}" opacity="0.18" stroke="${accent}" stroke-width="5"/>
    <text x="120" y="142" text-anchor="middle" fill="${ink}" font-family="system-ui, sans-serif" font-size="76" font-weight="800">${initial}</text>
  </svg>`;
  return svgUrl(svg);
}

// ============================================================================
// Interactive Visual Character Creator & Procedural NPC SVG Portraits
// ============================================================================

// The same optional palette works on all frames. Absent keys stay absent
// on import. The shader supplies the natural finish in that case.
export const NAIL_FINISHES = [
  { id: 'natural', label: 'Natural', swatch: null },
  { id: 'plain', label: 'Skin tone', swatch: null },
  { id: 'clear', label: 'Clear gloss', swatch: null },
  { id: 'rose', label: 'Dusty rose', swatch: '#bb6877' },
  { id: 'cherry', label: 'Cherry', swatch: '#a31e38' },
  { id: 'aubergine', label: 'Aubergine', swatch: '#622e56' },
  { id: 'lagoon', label: 'Lagoon', swatch: '#1b807d' },
  { id: 'indigo', label: 'Indigo', swatch: '#404988' },
  { id: 'ink', label: 'Ink', swatch: '#24222f' },
  { id: 'ivory', label: 'Ivory', swatch: '#efe2cc' },
] as const;
export type NailFinishId = (typeof NAIL_FINISHES)[number]['id'];
export function nailFinishId(value: unknown) {
  return NAIL_FINISHES.find((item) => item.id === value)?.id;
}

export type FaceArchetypeId = 'auto' | 'modern-anime' | 'soft-moe' | 'sharp-cool' | 'classic-90s' | 'manhwa';
export type FaceShapeId = 'oval' | 'heart' | 'diamond' | 'square' | 'round' | 'long';
export type EyeShapeId = 'almond' | 'upturned' | 'downturned' | 'hooded' | 'wide' | 'narrow';
export type BrowShapeId = 'soft-arch' | 'straight' | 'high-arch' | 'thick' | 'angled';
export type NoseStyleId = 'delicate' | 'straight' | 'button' | 'aquiline' | 'broad';
export type LipFullnessId = 'thin' | 'medium' | 'full' | 'heart';
export type HairBangsId = 'curtain' | 'side-swept' | 'wispy' | 'blunt' | 'parted' | 'pushed-back' | 'none';
export type HairBackId =
  'buzz' | 'cropped' | 'chin-bob' | 'shoulder' | 'mid-back' | 'waist-long' | 'top-bun' | 'low-ponytail' | 'twin-braids' | 'half-up';
export type HairTextureId = 'straight' | 'wavy' | 'curly' | 'coily';
export type SkinUndertoneId = 'cool' | 'neutral' | 'warm' | 'olive';
export type BeautyMarkId = 'none' | 'under-eye' | 'cheek' | 'lip';
export type ScarStyleId = 'none' | 'brow' | 'cheek' | 'chin';
export type MakeupStyleId = 'none' | 'natural' | 'liner' | 'soft-glam';

// Numeric bind-pose controls shared by saves, the palette and the timeline.
// Values absent from an older save remain absent until explicitly edited.
export const rigDimensions = {
  upperArmLenPct: ['Upper arm length', 85, 115, 100],
  forearmLenPct: ['Forearm length', 85, 115, 100],
  upperLegLenPct: ['Upper leg length', 88, 112, 100],
  lowerLegLenPct: ['Lower leg length', 88, 112, 100],
  calfPct: ['Calf girth', 76, 134, 100],
  handPct: ['Hand size', 80, 120, 100],
  footPct: ['Foot size', 80, 120, 100],
  neckPct: ['Neck girth', 80, 120, 100],
  neckLenPct: ['Neck length', 80, 120, 100],
  shoulderSlopePct: ['Shoulder slope', -100, 100, 0],
  armBalancePct: ['Arm girth · left to right', -100, 100, 0],
  thighBalancePct: ['Thigh girth · left to right', -100, 100, 0],
  hipDepthPct: ['Pelvic depth', -100, 100, 0],
  backTonePct: ['Back definition', 0, 100, 0],
  deltoidPct: ['Deltoid definition', 0, 100, 0],
  garmentEasePct: ['Garment ease', -100, 100, 0],
  garmentDrapePct: ['Fabric tension', -100, 100, 0],
} as const;
export type RigDimension = keyof typeof rigDimensions;
export const rigDimensionKeys = Object.keys(rigDimensions) as RigDimension[];

import { outerwearPathsOf, isOuterwearId, garmentHandles, type HandleKey } from './garment-actions';
// Flat, optional values keep the existing Studio diff, undo and save paths.
export const BONE_MATERIALS = [
  { id: 'bone', label: 'Natural bone' },
  { id: 'titanium', label: 'Brushed titanium' },
  { id: 'steel', label: 'Polished steel' },
  { id: 'bronze', label: 'Bronze' },
  { id: 'gold', label: 'Gold alloy' },
  { id: 'ceramic', label: 'Ceramic' },
  { id: 'carbon', label: 'Carbon composite' },
] as const;
export const BONE_REGIONS = {
  boneSkull: 'Cranium', boneJaw: 'Jaw', boneSpine: 'Spine', boneChest: 'Rib cage and sternum', bonePelvis: 'Pelvis',
  boneLShoulder: 'Left shoulder girdle', boneRShoulder: 'Right shoulder girdle',
  boneLHumerus: 'Left humerus', boneRHumerus: 'Right humerus',
  boneLRadius: 'Left radius', boneRRadius: 'Right radius',
  boneLUlna: 'Left ulna', boneRUlna: 'Right ulna',
  boneLHand: 'Left hand', boneRHand: 'Right hand',
  boneLFemur: 'Left femur', boneRFemur: 'Right femur',
  boneLTibia: 'Left tibia', boneRTibia: 'Right tibia',
  boneLFibula: 'Left fibula', boneRFibula: 'Right fibula',
  boneLFoot: 'Left foot', boneRFoot: 'Right foot',
} as const;
export type BoneRegion = keyof typeof BONE_REGIONS;
export type BoneMaterial = (typeof BONE_MATERIALS)[number]['id'];
export type BoneMaterials = { boneMaterial?: BoneMaterial } & Partial<Record<BoneRegion, BoneMaterial | 'inherit'>>;
export const BONE_OVERRIDES = [{ id: 'inherit', label: 'Use skeleton default' }, ...BONE_MATERIALS] as const;
const boneKeys = Object.keys(BONE_REGIONS) as BoneRegion[];
export function boneMaterialsOf(source?: object): BoneMaterials {
  const out: BoneMaterials = {};
  if (!source) return out;
  const values = source as Record<string, unknown>;
  const valid = (v: unknown): v is BoneMaterial => BONE_MATERIALS.some(m => m.id === v);
  const whole = values.boneMaterial;
  if (valid(whole)) out.boneMaterial = whole;
  for (const key of boneKeys) {
    const value = values[key];
    if (valid(value)) out[key] = value;
  }
  return out;
}

export interface CharacterVisualSpec extends CharacterOptions, SkinLook, BoneMaterials, Partial<Record<RigDimension | HandleKey, string>> {
  skin: string;
  hairStyle: string;
  hairColor: string;
  eyeColor: string;
  expression: string;
  glasses: string;
  facialHair: string;
  earrings: string;
  freckles?: string;
  outfitColor: string;
  backdrop: string;
  // Whole-body proportions & layered outfit (backward compatible optional keys)
  bodyPreset?: string;
  heightPct?: string;
  buildPct?: string;
  shoulderPct?: string;
  waistPct?: string;
  chestPct?: string;
  /** Optional independent shape controls. Absent values retain legacy profiles. */
  frameBlendPct?: string;
  chestContourPct?: string;
  pectoralPct?: string;
  bellySoftnessPct?: string;
  abdominalPct?: string;
  ribDepthPct?: string;
  ribWidthPct?: string;
  hipPct?: string;
  torsoLenPct?: string;
  legLenPct?: string;
  armPct?: string;
  thighPct?: string;
  headPct?: string;
  chestStyle?: string;
  /** Outer layers are optional. Removing one preserves its style and color. */
  topLayer?: string;
  bottomLayer?: string;
  shoeLayer?: string;
  topStyle?: string;
  bottomStyle?: string;
  bottomColor?: string;
  shoeStyle?: string;
  shoeColor?: string;
  // v2 Modular Face Geometry
  faceArchetype?: FaceArchetypeId;
  faceShape?: FaceShapeId;
  eyeShape?: EyeShapeId;
  eyeSizePct?: string;
  jawWidthPct?: string;
  chinLengthPct?: string;
  browShape?: BrowShapeId;
  noseStyle?: NoseStyleId;
  lipFullness?: LipFullnessId;
  // v2 Modular Hair (overrides hairStyle combo when set)
  hairBangs?: HairBangsId;
  hairBack?: HairBackId;
  hairTexture?: HairTextureId;
  // v2 Skin Undertone & Marks
  skinUndertone?: SkinUndertoneId;
  beautyMark?: BeautyMarkId;
  scarStyle?: ScarStyleId;
  makeupStyle?: MakeupStyleId;
  fingernails?: NailFinishId;
  toenails?: NailFinishId;
  // v2 Trainable Body Composition Baselines
  bodyFatPct?: string;
  muscleTonePct?: string;
  // v3 Dental Tracking & Alignment
  dentalAlignment?: DentalAlignment;
  enamelCare?: EnamelCareId;
  orthodontics?: OrthodonticStyle;
  dentalTeeth?: string;
  // v4 Humanoid & Anthro Species Model Options (anatomy-neutral)
  speciesModel?: SpeciesModelId;
  spectralArm?: 'attached' | 'left' | 'right';
  boneWardrobe?: 'outfit' | 'bones';
  ghostTouch?: 'phase' | 'mutual' | 'solid';
  motionStyle?: 'authored' | 'natural' | 'exaggerated';
  gumColor?: string;
  gumChew?: 'off' | 'slow' | 'regular' | 'brisk';
  bubbleGum?: 'off' | 'chew' | 'classic' | 'large' | 'return' | 'large-return';
  tattooStyle?: 'none' | 'crescent' | 'thorn' | 'rune';
  coatColor?: CoatColorId;
  /** Custom species colours over the species palette: '' or unset keeps the species default. */
  coatHex?: string;
  markingHex?: string;
  markingPattern?: MarkingPatternId;
  tailStyle?: TailStyleId;
  legStance?: LegStanceId;
  // v5 Adaptive Body Plan, Bionics & Coupled Physiology (anatomy-neutral)
  lowerBody?: string;
  armPairs?: string;
  wingPairs?: string;
  wingMount?: string;
  surfaceMedium?: string;
  headMorph?: string;
  genderPresentation?: string;
  subdermalVeins?: (typeof CHARACTER_ADAPTIVE_RIG_OPTIONS.subdermalVeins)[number]['id'];
  horns?: (typeof CHARACTER_ADAPTIVE_RIG_OPTIONS.horns)[number]['id'];
  eyePattern?: (typeof CHARACTER_ADAPTIVE_RIG_OPTIONS.eyePattern)[number]['id'];
  gills?: (typeof CHARACTER_ADAPTIVE_RIG_OPTIONS.gills)[number]['id'];
  dorsalNodes?: (typeof CHARACTER_ADAPTIVE_RIG_OPTIONS.dorsalNodes)[number]['id'];
  leftArmSlot?: string;
  rightArmSlot?: string;
  leftLegSlot?: string;
  rightLegSlot?: string;
  handsSlot?: string;
  feetSlot?: string;
  torsoChassisSlot?: string;
  spineExoskeletonSlot?: string;
  bionicAccentColor?: string;
  circulatoryFluidId?: string;
  thermoregulationMode?: string;
  internalOrganOverride?: string;
  repairAbility?: string;
  lungType?: string;
  pumpType?: string;
  abdominalType?: string;
  exchangeModel?: string;
}

// These are appearance defaults only. Frame, presentation, voice and
// anatomy stay with the character. Each trait can be overridden in Studio.
export const FANTASY_SPECIES = {
  ghost: { label: 'Ghost', head: 'ghost', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  angel: { label: 'Angel', head: 'angel', tail: 'none', surface: 'skin', wings: 1, legs: 'biped' },
  giant: { label: 'Giant', head: 'giant', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  dwarf: { label: 'Dwarf', head: 'dwarf', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  gnome: { label: 'Gnome', head: 'gnome', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  goblin: { label: 'Goblin', head: 'goblin', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  orc: { label: 'Orc', head: 'orc', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  elf: { label: 'Elf', head: 'elf', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  pixie: { label: 'Pixie', head: 'pixie', tail: 'none', surface: 'skin', wings: 2, legs: 'biped' },
  bubblegum: { label: 'Bubblegum', head: 'bubblegum', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  jelly: { label: 'Jelly', head: 'jelly', tail: 'none', surface: 'translucent-gel', wings: 0, legs: 'biped' },
  mushroom: { label: 'Mushroom Folk', head: 'mushroom', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  plantfolk: { label: 'Plantfolk', head: 'plantfolk', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  dryad: { label: 'Dryad', head: 'dryad', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  'moth-fae': { label: 'Moth Fae', head: 'moth-fae', tail: 'none', surface: 'skin', wings: 2, legs: 'biped' },
  sylph: { label: 'Sylph', head: 'sylph', tail: 'none', surface: 'skin', wings: 1, legs: 'biped' },
  satyr: { label: 'Satyr', head: 'satyr', tail: 'deer-flag', surface: 'fur', wings: 0, legs: 'digitigrade' },
  deer: { label: 'Deerkin', head: 'deer', tail: 'deer-flag', surface: 'fur', wings: 0, legs: 'digitigrade' },
  fox: { label: 'Foxkin', head: 'fox', tail: 'fox-brush', surface: 'fur', wings: 0, legs: 'biped' },
  wolf: { label: 'Wolfkin', head: 'wolf', tail: 'wolf-plume', surface: 'fur', wings: 0, legs: 'biped' },
  cat: { label: 'Catkin', head: 'cat', tail: 'cat-tabby', surface: 'fur', wings: 0, legs: 'biped' },
  dog: { label: 'Dogkin', head: 'dog', tail: 'dog-feather', surface: 'fur', wings: 0, legs: 'biped' },
  kraken: { label: 'Kraken (Tentacle Monster)', head: 'kraken', tail: 'none', surface: 'skin', wings: 0, legs: 'cecaelia-tentacles' },
  abyssal: { label: 'Abyssal (Tentacle Monster)', head: 'abyssal', tail: 'none', surface: 'skin', wings: 0, legs: 'cecaelia-tentacles' },
  demon: { label: 'Demon', head: 'demon', tail: 'barbed', surface: 'skin', wings: 1, legs: 'digitigrade' },
  succubus: { label: 'Succubus', head: 'succubus', tail: 'spade', surface: 'skin', wings: 1, legs: 'biped' },
  incubus: { label: 'Incubus', head: 'incubus', tail: 'spade', surface: 'skin', wings: 1, legs: 'biped' },
  kobold: { label: 'Kobold', head: 'kobold', tail: 'reptilian-thick', surface: 'scales', wings: 0, legs: 'digitigrade' },
  'anthro-bovine': { label: 'Cowkin (Cow / Bull)', head: 'bovine', tail: 'bovine-tuft', surface: 'fur', wings: 0, legs: 'digitigrade' },
  'anthro-shark': { label: 'Sharkkin', head: 'shark', tail: 'shark-fin', surface: 'scales', wings: 0, legs: 'biped' },
  'anthro-frog': { label: 'Frogkin', head: 'frog', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  'anthro-mouse': { label: 'Mousekin', head: 'mouse', tail: 'mouse-thin', surface: 'fur', wings: 0, legs: 'digitigrade' },
  'anthro-rat': { label: 'Ratkin', head: 'rat', tail: 'rat-taper', surface: 'fur', wings: 0, legs: 'digitigrade' },
  'anthro-raccoon': { label: 'Raccoonkin', head: 'raccoon', tail: 'raccoon-ringed', surface: 'fur', wings: 0, legs: 'digitigrade' },
  'anthro-bat': { label: 'Batkin', head: 'bat', tail: 'none', surface: 'fur', wings: 1, legs: 'digitigrade' },
  zombie: { label: 'Zombie', head: 'zombie', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  ghoul: { label: 'Ghoul', head: 'ghoul', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  skeleton: { label: 'Skeleton', head: 'skeleton', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  vampire: { label: 'Vampire', head: 'vampire', tail: 'none', surface: 'skin', wings: 0, legs: 'biped' },
  werewolf: { label: 'Werewolf', head: 'werewolf', tail: 'canine-bushy', surface: 'fur', wings: 0, legs: 'digitigrade' },
} as const;

export type SpeciesModelId =
  | keyof typeof FANTASY_SPECIES
  | 'human'
  | 'kemonomimi'
  | 'anthro-canine'
  | 'anthro-feline'
  | 'anthro-equine'
  | 'anthro-lagomorph'
  | 'anthro-avian'
  | 'synthetic-android'
  | 'harpy-avian'
  | 'slime-gelatinous'
  | 'centaur'
  | 'lamia-naga'
  | 'arachne-insectoid'
  | 'lizardfolk-reptilian'
  | 'dragonkin'
  | 'merfolk'
  | 'cecaelia';
/** Optional body pigments in the same bind frame as the character's skin. */
export type SpeciesPigment = {
  base: string;
  accent: string;
  motif: 'flecks' | 'leaf' | 'stripe' | 'patch' | 'countershade' | 'scale' | 'circuit' | 'plume' | 'marble' | 'none';
};
/** A marking pattern choice: 'auto' keeps the species pattern, 'none' shows plain colour. */
export type MarkingPatternId = 'auto' | SpeciesPigment['motif'];

const pigment = (base: string, accent: string, motif: SpeciesPigment['motif']): SpeciesPigment => ({ base, accent, motif });

// A profile supplies appearance alone. It never changes the chosen body plan.
export const SPECIES_PIGMENTS: Record<SpeciesModelId, SpeciesPigment> = {
  human: pigment('#c98d6c', '#713d2c', 'flecks'),
  kemonomimi: pigment('#da9564', '#753e32', 'stripe'),
  'anthro-canine': pigment('#8e8690', '#e9d4bc', 'countershade'),
  'anthro-feline': pigment('#ce8951', '#5c3334', 'stripe'),
  'anthro-equine': pigment('#a06448', '#402633', 'patch'),
  'anthro-lagomorph': pigment('#e8d6c7', '#996857', 'patch'),
  'anthro-avian': pigment('#7999b2', '#fff0c6', 'plume'),
  'synthetic-android': pigment('#8b98b5', '#54efff', 'circuit'),
  'harpy-avian': pigment('#b47963', '#653856', 'plume'),
  'slime-gelatinous': pigment('#68c6c0', '#c7faff', 'marble'),
  centaur: pigment('#c58c65', '#78452e', 'flecks'),
  'lamia-naga': pigment('#588b75', '#edc36c', 'scale'),
  'arachne-insectoid': pigment('#63536e', '#ff906c', 'stripe'),
  'lizardfolk-reptilian': pigment('#7f9b57', '#354c43', 'scale'),
  dragonkin: pigment('#984969', '#efb467', 'scale'),
  merfolk: pigment('#5aadb4', '#c6fbd1', 'scale'),
  cecaelia: pigment('#9559a0', '#fbc291', 'flecks'),
  ghost: pigment('#acbdde', '#ebfbff', 'marble'),
  angel: pigment('#ecc3a0', '#fff3ac', 'plume'),
  giant: pigment('#988b88', '#543e4c', 'marble'),
  dwarf: pigment('#b46d52', '#713b29', 'flecks'),
  gnome: pigment('#efa888', '#a04735', 'flecks'),
  goblin: pigment('#97ad5c', '#475438', 'flecks'),
  orc: pigment('#749267', '#365746', 'stripe'),
  elf: pigment('#e2b18c', '#9b5c40', 'leaf'),
  pixie: pigment('#b286cb', '#fff3b0', 'plume'),
  bubblegum: pigment('#ed77ac', '#fff1c0', 'marble'),
  jelly: pigment('#9e4caf', '#ffafdb', 'flecks'),
  mushroom: pigment('#eab791', '#a32e3f', 'flecks'),
  plantfolk: pigment('#70a572', '#204f42', 'leaf'),
  dryad: pigment('#ab7850', '#583b2c', 'leaf'),
  'moth-fae': pigment('#b490a9', '#fff4c3', 'plume'),
  sylph: pigment('#99cdd0', '#f3fbff', 'marble'),
  satyr: pigment('#ba7955', '#5e3a32', 'countershade'),
  deer: pigment('#b7734b', '#ffebc3', 'flecks'),
  fox: pigment('#c76634', '#ffe2ba', 'countershade'),
  wolf: pigment('#6d7987', '#ebe3cf', 'countershade'),
  cat: pigment('#c08047', '#352137', 'stripe'),
  dog: pigment('#ce9866', '#553b35', 'patch'),
  kraken: pigment('#417585', '#c9d875', 'flecks'),
  abyssal: pigment('#414c77', '#55ece0', 'marble'),
  demon: pigment('#af3d48', '#491e32', 'marble'),
  succubus: pigment('#af5b86', '#591e50', 'plume'),
  incubus: pigment('#8a567f', '#e78480', 'marble'),
  kobold: pigment('#b45641', '#f7b970', 'scale'),
  'anthro-bovine': pigment('#f0dfcc', '#3b2b36', 'patch'),
  'anthro-shark': pigment('#5c8299', '#e2efe9', 'countershade'),
  'anthro-frog': pigment('#82ad56', '#375638', 'flecks'),
  'anthro-mouse': pigment('#a59994', '#f8d0af', 'countershade'),
  'anthro-rat': pigment('#766865', '#d4ab8e', 'countershade'),
  'anthro-raccoon': pigment('#908d89', '#373440', 'stripe'),
  'anthro-bat': pigment('#775c79', '#3f3250', 'countershade'),
  zombie: pigment('#91a785', '#61445d', 'marble'),
  ghoul: pigment('#726c97', '#372743', 'stripe'),
  skeleton: pigment('#ead6b4', '#613d2e', 'marble'),
  vampire: pigment('#d5c4cc', '#702b4b', 'marble'),
  werewolf: pigment('#615660', '#332635', 'stripe'),
};

const HEX = /^#[0-9a-f]{6}$/i;
export function speciesPigmentFor(spec: Partial<CharacterVisualSpec>): SpeciesPigment | undefined {
  if (spec.coatColor !== 'species-palette' && spec.coatColor !== 'species-markings') return;
  const id = spec.speciesModel ?? 'human';
  if (!Object.hasOwn(SPECIES_PIGMENTS, id)) return;
  const species = SPECIES_PIGMENTS[id];
  const pattern = spec.markingPattern && spec.markingPattern !== 'auto' ? spec.markingPattern : species.motif;
  return {
    base: spec.coatHex && HEX.test(spec.coatHex) ? spec.coatHex : species.base,
    accent: spec.markingHex && HEX.test(spec.markingHex) ? spec.markingHex : species.accent,
    motif: pattern,
  };
}

// Species whose look is the character's own skin: human-toned peoples, and those whose signature is a tint over
// skin (decay, bark, pallor, fungus). Every other species with a pigment wears its own colours by default.
const KEEPS_SKIN = new Set<string>(['human', 'kemonomimi', 'elf', 'dwarf', 'gnome', 'giant', 'angel', 'centaur', 'satyr', 'zombie', 'ghoul', 'vampire', 'mushroom', 'dryad', 'skeleton']);
/** Whether picking this species shows its own colours ('species-palette') rather than the chosen skin tone. */
export function speciesColorsByDefault(id: string | undefined): boolean {
  return !!id && Object.hasOwn(SPECIES_PIGMENTS, id) && !KEEPS_SKIN.has(id);
}

export type SpeciesCoatType = { id: string; label: string; base: string; accent: string; pattern?: SpeciesPigment['motif'] };
const coat = (id: string, label: string, base: string, accent: string, pattern?: SpeciesPigment['motif']): SpeciesCoatType => ({ id, label, base, accent, pattern });
/** Natural colour types per species: one click fills the custom coat, marking and pattern. */
export const SPECIES_COAT_TYPES: Partial<Record<SpeciesModelId, SpeciesCoatType[]>> = {
  'anthro-canine': [
    coat('timber', 'Timber wolf', '#8e8690', '#e9d4bc', 'countershade'),
    coat('arctic', 'Arctic wolf', '#e8e4dc', '#c9c4bd', 'countershade'),
    coat('black', 'Black wolf', '#2f2c33', '#57525a', 'countershade'),
    coat('red-fox', 'Red fox', '#c4622f', '#f3e3cc', 'countershade'),
    coat('husky', 'Husky', '#6f7684', '#f2efe9', 'patch'),
    coat('golden', 'Golden retriever', '#d29a55', '#f0d3a2', 'countershade'),
  ],
  'anthro-feline': [
    coat('ginger', 'Ginger tabby', '#ce8951', '#5c3334', 'stripe'),
    coat('grey-tabby', 'Grey tabby', '#8a8790', '#3c3a42', 'stripe'),
    coat('black', 'Black cat', '#2a2830', '#4a4652', 'none'),
    coat('siamese', 'Siamese', '#eadbc6', '#5a4034', 'patch'),
    coat('calico', 'Calico', '#f1e7da', '#c7743a', 'patch'),
    coat('snow-leopard', 'Snow leopard', '#dcd8d0', '#5b5862', 'flecks'),
  ],
  'anthro-equine': [
    coat('chestnut', 'Chestnut', '#a06448', '#402633', 'patch'),
    coat('bay', 'Bay', '#6e3f28', '#1f1a1d', 'patch'),
    coat('palomino', 'Palomino', '#d9b06b', '#f4ead2', 'patch'),
    coat('dapple-grey', 'Dapple grey', '#a8a7ab', '#dedde0', 'flecks'),
    coat('black', 'Black', '#26232a', '#3d3842', 'none'),
    coat('pinto', 'Pinto', '#f0e9df', '#7a4a33', 'patch'),
  ],
  'anthro-lagomorph': [
    coat('white', 'White', '#e8d6c7', '#996857', 'patch'),
    coat('agouti', 'Wild brown', '#9b7a5c', '#eadac4', 'countershade'),
    coat('grey', 'Grey', '#8d8a8e', '#e2dfe3', 'countershade'),
    coat('dutch', 'Dutch', '#f0ebe4', '#3a3238', 'patch'),
  ],
  'anthro-avian': [
    coat('blue-jay', 'Blue jay', '#7999b2', '#fff0c6', 'plume'),
    coat('cardinal', 'Cardinal', '#b8323a', '#3a2228', 'plume'),
    coat('owl', 'Owl', '#8a6a4e', '#e9d9bd', 'flecks'),
    coat('raven', 'Raven', '#24232b', '#4c4a5c', 'plume'),
  ],
  'harpy-avian': [
    coat('hawk', 'Hawk', '#b47963', '#653856', 'plume'),
    coat('snowy', 'Snowy', '#ece9e2', '#8b8a90', 'flecks'),
    coat('raven', 'Raven', '#2a2830', '#55516a', 'plume'),
  ],
  dragonkin: [
    coat('rose', 'Rose', '#984969', '#efb467', 'scale'),
    coat('emerald', 'Emerald', '#3b7a5e', '#d7c46a', 'scale'),
    coat('crimson', 'Crimson', '#9c3842', '#f0b25e', 'scale'),
    coat('cobalt', 'Cobalt', '#3a6196', '#b9d6f0', 'scale'),
    coat('gold', 'Gold', '#c89a3c', '#7a4f22', 'scale'),
    coat('obsidian', 'Obsidian', '#2b2d36', '#c4433b', 'scale'),
  ],
  'lizardfolk-reptilian': [
    coat('moss', 'Moss', '#7f9b57', '#354c43', 'scale'),
    coat('desert', 'Desert', '#c4a36e', '#7a5a3a', 'scale'),
    coat('teal', 'Teal', '#3f8a86', '#e2d27a', 'scale'),
    coat('ember', 'Ember', '#a4472f', '#f2c35b', 'scale'),
  ],
  kobold: [
    coat('red', 'Red', '#b45641', '#f7b970', 'scale'),
    coat('blue', 'Blue', '#4f6fa8', '#cfe1f7', 'scale'),
    coat('green', 'Green', '#5f8a4c', '#e6d78a', 'scale'),
    coat('copper', 'Copper', '#b0703c', '#f3d6a0', 'scale'),
  ],
  'lamia-naga': [
    coat('jade', 'Jade', '#588b75', '#edc36c', 'scale'),
    coat('coral', 'Coral snake', '#b8423a', '#f2d35e', 'stripe'),
    coat('python', 'Python', '#8a7a52', '#3d3326', 'patch'),
    coat('albino', 'Albino', '#efe6d4', '#e9c46a', 'scale'),
  ],
  merfolk: [
    coat('teal', 'Teal', '#5aadb4', '#c6fbd1', 'scale'),
    coat('coral', 'Coral', '#e07a6a', '#ffe0c4', 'scale'),
    coat('abyss', 'Deep sea', '#2d4c7a', '#7fe0e6', 'scale'),
    coat('gold', 'Goldfish', '#e39a3b', '#fff0c2', 'scale'),
  ],
  'slime-gelatinous': [
    coat('aqua', 'Aqua', '#68c6c0', '#c7faff', 'marble'),
    coat('lime', 'Lime', '#8fd16a', '#e6ffc7', 'marble'),
    coat('rose', 'Rose', '#e88ab3', '#ffe0ef', 'marble'),
    coat('violet', 'Violet', '#9a7ad6', '#ead9ff', 'marble'),
  ],
  orc: [
    coat('green', 'Green', '#749267', '#365746', 'stripe'),
    coat('grey', 'Grey', '#8a8c88', '#4a4c4a', 'stripe'),
    coat('brown', 'Brown', '#8a6a4e', '#4a3526', 'stripe'),
    coat('red', 'Red', '#9a5a4a', '#4a2a2a', 'stripe'),
  ],
  goblin: [
    coat('green', 'Green', '#97ad5c', '#475438', 'flecks'),
    coat('yellow', 'Yellow-green', '#b9b45a', '#5a5430', 'flecks'),
    coat('grey', 'Grey', '#8f9796', '#4a5150', 'flecks'),
  ],
  demon: [
    coat('red', 'Red', '#af3d48', '#491e32', 'marble'),
    coat('violet', 'Violet', '#7a4a9a', '#2e1a3e', 'marble'),
    coat('ash', 'Ash', '#6f6a72', '#2a262e', 'marble'),
    coat('blue', 'Blue', '#3f5f9a', '#1c2440', 'marble'),
  ],
  succubus: [
    coat('rose', 'Rose', '#af5b86', '#591e50', 'plume'),
    coat('crimson', 'Crimson', '#a63a4a', '#4a1a2a', 'plume'),
    coat('lilac', 'Lilac', '#9a7ab8', '#3e2a52', 'plume'),
  ],
  incubus: [
    coat('plum', 'Plum', '#8a567f', '#e78480', 'marble'),
    coat('crimson', 'Crimson', '#a63a4a', '#4a1a2a', 'marble'),
    coat('ash', 'Ash', '#6f6a72', '#2a262e', 'marble'),
  ],
  'anthro-shark': [
    coat('blue', 'Blue shark', '#5c8299', '#e2efe9', 'countershade'),
    coat('tiger', 'Tiger shark', '#7a7f78', '#3f443e', 'stripe'),
    coat('great-white', 'Great white', '#8b939b', '#f2f1ec', 'countershade'),
  ],
  'anthro-frog': [
    coat('tree', 'Tree frog', '#82ad56', '#375638', 'flecks'),
    coat('poison-blue', 'Blue poison dart', '#3a64b8', '#1a1a24', 'flecks'),
    coat('poison-gold', 'Golden poison dart', '#e2b93a', '#2a2420', 'flecks'),
  ],
  'anthro-mouse': [
    coat('field', 'Field mouse', '#a59994', '#f8d0af', 'countershade'),
    coat('white', 'White', '#ece7e2', '#f2c6c6', 'none'),
    coat('brown', 'Brown', '#7a5a44', '#e8cfb0', 'countershade'),
  ],
  'anthro-rat': [
    coat('brown', 'Brown', '#766865', '#d4ab8e', 'countershade'),
    coat('hooded', 'Hooded', '#efe9e2', '#4a4248', 'patch'),
    coat('black', 'Black', '#2e2b30', '#57525a', 'none'),
  ],
  'anthro-bat': [
    coat('dusk', 'Dusk', '#775c79', '#3f3250', 'countershade'),
    coat('fruit', 'Fruit bat', '#8a5a3a', '#d9a066', 'countershade'),
    coat('black', 'Black', '#2a2830', '#4a4652', 'none'),
  ],
  werewolf: [
    coat('grey', 'Grey', '#615660', '#332635', 'stripe'),
    coat('brown', 'Brown', '#6e5040', '#2e2220', 'stripe'),
    coat('black', 'Black', '#26232a', '#3d3842', 'none'),
  ],
  'synthetic-android': [
    coat('steel', 'Steel', '#8b98b5', '#54efff', 'circuit'),
    coat('white', 'White shell', '#e6e8ee', '#5ab8ff', 'circuit'),
    coat('graphite', 'Graphite', '#3a3d46', '#ff6a5a', 'circuit'),
  ],
  'arachne-insectoid': [
    coat('plum', 'Plum', '#63536e', '#ff906c', 'stripe'),
    coat('widow', 'Widow', '#1f1d24', '#c4303a', 'patch'),
    coat('tarantula', 'Tarantula', '#6a4a36', '#e0a060', 'stripe'),
  ],
  ghost: [
    coat('pale', 'Pale', '#acbdde', '#ebfbff', 'marble'),
    coat('ember', 'Will-o-wisp', '#e6b07a', '#fff0c8', 'marble'),
    coat('verdant', 'Verdant', '#9ad6b6', '#eafff3', 'marble'),
  ],
};

export type CoatColorId =
  | 'species-palette'
  | 'species-markings'
  | 'match-skin'
  | 'snow-white'
  | 'silver-wolf'
  | 'russet-fox'
  | 'obsidian'
  | 'chestnut-bay'
  | 'cream-buckskin'
  | 'golden-tabby'
  | 'emerald-scale'
  | 'cobalt-scale'
  | 'crimson-scale';
export type TailStyleId =
  | (typeof FANTASY_SPECIES)[keyof typeof FANTASY_SPECIES]['tail']
  | 'auto'
  | 'none'
  | 'canine-bushy'
  | 'feline-slender'
  | 'equine-flowing'
  | 'draconic-ridged'
  | 'lagomorph-fluffy'
  | 'avian-fan'
  | 'reptilian-thick'
  | 'serpentine-trunk'
  | 'barbed';
export type LegStanceId = 'auto' | 'plantigrade' | 'digitigrade';

export type MeasurementUnit = 'metric' | 'imperial';

/** Convert heightPct (82..118, default 100 = 172 cm) to centimeters. */
export function heightPctToCm(pct: number): number {
  const clamped = Math.max(82, Math.min(118, Number.isFinite(pct) ? pct : 100));
  return Math.round(172 * (clamped / 100));
}

export function formatHeight(pct: number, unit: MeasurementUnit): string {
  const cm = heightPctToCm(pct);
  if (unit === 'metric') return `${cm} cm`;
  const totalIn = Math.round(cm / 2.54);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  return `${ft}'${inch}"`;
}

export function formatLengthCm(cm: number, unit: MeasurementUnit): string {
  const val = Number.isFinite(cm) ? cm : 0;
  if (unit === 'metric') return `${Number.isInteger(val) ? val : val.toFixed(1)} cm`;
  const inches = val / 2.54;
  return `${inches.toFixed(1)}"`;
}

export function pctToBodyCm(pct: number, baseCm: number): number {
  const val = Number.isFinite(pct) ? pct : 100;
  return Math.round(baseCm * (val / 100));
}

export function formatBodyMeasure(pct: number, baseCm: number, unit: MeasurementUnit): string {
  const cm = pctToBodyCm(pct, baseCm);
  return formatLengthCm(cm, unit);
}

export interface VisualOptionItem {
  id: string;
  label: string;
  swatch?: string;
}

export const BODY_PRESET_VALUES: Record<
  string,
  {
    heightPct: string;
    buildPct: string;
    shoulderPct: string;
    waistPct: string;
    chestPct: string;
    hipPct: string;
    torsoLenPct: string;
    legLenPct: string;
    armPct: string;
    thighPct: string;
    headPct: string;
  }
> = {
  petite: {
    heightPct: '92',
    buildPct: '88',
    shoulderPct: '90',
    waistPct: '86',
    chestPct: '92',
    hipPct: '94',
    torsoLenPct: '95',
    legLenPct: '94',
    armPct: '88',
    thighPct: '90',
    headPct: '100',
  },
  slender: {
    heightPct: '100',
    buildPct: '86',
    shoulderPct: '92',
    waistPct: '86',
    chestPct: '90',
    hipPct: '92',
    torsoLenPct: '100',
    legLenPct: '102',
    armPct: '86',
    thighPct: '88',
    headPct: '100',
  },
  average: {
    heightPct: '100',
    buildPct: '100',
    shoulderPct: '100',
    waistPct: '100',
    chestPct: '100',
    hipPct: '100',
    torsoLenPct: '100',
    legLenPct: '100',
    armPct: '100',
    thighPct: '100',
    headPct: '100',
  },
  athletic: {
    heightPct: '102',
    buildPct: '104',
    shoulderPct: '112',
    waistPct: '94',
    chestPct: '108',
    hipPct: '96',
    torsoLenPct: '102',
    legLenPct: '102',
    armPct: '112',
    thighPct: '110',
    headPct: '100',
  },
  curvy: {
    heightPct: '98',
    buildPct: '106',
    shoulderPct: '94',
    waistPct: '92',
    chestPct: '112',
    hipPct: '116',
    torsoLenPct: '98',
    legLenPct: '100',
    armPct: '98',
    thighPct: '114',
    headPct: '100',
  },
  broad: {
    heightPct: '105',
    buildPct: '114',
    shoulderPct: '116',
    waistPct: '110',
    chestPct: '114',
    hipPct: '108',
    torsoLenPct: '103',
    legLenPct: '102',
    armPct: '116',
    thighPct: '114',
    headPct: '100',
  },
};

export const garmentLayers = { topLayer: 'Top', bottomLayer: 'Bottoms', shoeLayer: 'Shoes' } as const;
const layerOptions = [
  { id: 'worn', label: 'Worn' },
  { id: 'removed', label: 'Removed' },
] as const;

export const CHARACTER_BODY_OPTIONS: Record<
  keyof typeof garmentLayers | 'bodyPreset' | 'chestStyle' | 'topStyle' | 'bottomStyle' | 'bottomColor' | 'shoeStyle' | 'shoeColor',
  readonly VisualOptionItem[]
> = {
  bodyPreset: [
    { id: 'petite', label: 'Petite' },
    { id: 'slender', label: 'Slender' },
    { id: 'average', label: 'Balanced' },
    { id: 'athletic', label: 'Athletic' },
    { id: 'curvy', label: 'Curvy' },
    { id: 'broad', label: 'Broad / Strong' },
  ],
  chestStyle: [
    { id: 'flat', label: 'Flat chest' },
    { id: 'subtle', label: 'Subtle chest' },
    { id: 'developed', label: 'Developed chest' },
    { id: 'bound', label: 'Binder / Compressed' },
    { id: 'post-top', label: 'Post top-surgery' },
  ],
  topLayer: layerOptions,
  bottomLayer: layerOptions,
  shoeLayer: layerOptions,
  get topStyle() {
    return [
      { id: 'tee', label: 'Classic Tee' },
      { id: 'hoodie', label: 'Pullover Hoodie' },
      { id: 'jacket', label: 'Zip Jacket + Tee' },
      { id: 'sweater', label: 'Knit Sweater' },
      { id: 'tank', label: 'Athletic Tank' },
      { id: 'button-up', label: 'Button-Up Shirt' },
      { id: 'dress', label: 'Midi Dress' },
      { id: 'blazer', label: 'Open Wool Coat + Tee' },
      { id: 'parka', label: 'Storm Parka + Tee' },
      ...outerwearPathsOf()
        .filter((p) => isOuterwearId(p.style))
        .map((p) => ({ id: p.style, label: p.name + ' + Tee' })),
    ];
  },
  bottomStyle: [
    { id: 'jeans', label: 'Straight Jeans' },
    { id: 'joggers', label: 'Cuffed Joggers' },
    { id: 'chinos', label: 'Relaxed Chinos' },
    { id: 'shorts', label: 'Casual Shorts' },
    { id: 'skirt', label: 'Pleated Skirt' },
  ],
  bottomColor: [
    { id: 'denim', label: 'Indigo Denim', swatch: '#2e4463' },
    { id: 'charcoal', label: 'Charcoal', swatch: '#2d3442' },
    { id: 'black', label: 'Ink Black', swatch: '#181c24' },
    { id: 'khaki', label: 'Warm Khaki', swatch: '#8b775a' },
    { id: 'olive', label: 'Olive', swatch: '#475542' },
    { id: 'navy', label: 'Midnight Navy', swatch: '#22314a' },
    { id: 'plum', label: 'Dark Plum', swatch: '#50344b' },
    { id: 'cream', label: 'Stone Cream', swatch: '#c9bfae' },
  ],
  shoeStyle: [
    { id: 'sneakers', label: 'Low Sneakers' },
    { id: 'boots', label: 'Ankle Boots' },
    { id: 'loafers', label: 'Loafers' },
    { id: 'sandals', label: 'Strappy Sandals' },
  ],
  shoeColor: [
    { id: 'white', label: 'Off-White', swatch: '#e5e7eb' },
    { id: 'charcoal', label: 'Slate Charcoal', swatch: '#374151' },
    { id: 'tan', label: 'Leather Tan', swatch: '#9c6b43' },
    { id: 'black', label: 'Black', swatch: '#111827' },
    { id: 'navy', label: 'Navy', swatch: '#1e3a5f' },
    { id: 'burgundy', label: 'Burgundy', swatch: '#6d2e3a' },
  ],
};

export const CHARACTER_VISUAL_OPTIONS: Record<
  'skin' | 'hairStyle' | 'hairColor' | 'eyeColor' | 'expression' | 'glasses' | 'facialHair' | 'earrings' | 'freckles' | 'outfitColor' | 'backdrop',
  readonly VisualOptionItem[]
> = {
  skin: [
    { id: 'porcelain', label: 'Fair Ivory', swatch: '#f6d5c1' },
    { id: 'peach', label: 'Warm Fair', swatch: '#efc0a1' },
    { id: 'olive', label: 'Olive Golden', swatch: '#d8a67f' },
    { id: 'caramel', label: 'Rich Amber', swatch: '#b97e57' },
    { id: 'chestnut', label: 'Deep Umber', swatch: '#8b573b' },
    { id: 'espresso', label: 'Deep Espresso', swatch: '#5f3926' },
  ],
  hairStyle: [
    { id: 'short', label: 'Classic Crop' },
    { id: 'side-part', label: 'Side Swept' },
    { id: 'wavy', label: 'Wavy Medium' },
    { id: 'curly', label: 'Full Curls' },
    { id: 'long', label: 'Long Flowing' },
    { id: 'bob', label: 'Chin Bob' },
    { id: 'bun', label: 'Top Bun' },
    { id: 'braids', label: 'Twists / Braids' },
    { id: 'buzz', label: 'Clean Buzz' },
  ],
  hairColor: [
    { id: 'black', label: 'Ink Black', swatch: '#1d1e24' },
    { id: 'espresso', label: 'Dark Brown', swatch: '#3d2820' },
    { id: 'chestnut', label: 'Chestnut', swatch: '#6d412c' },
    { id: 'auburn', label: 'Auburn Copper', swatch: '#923d28' },
    { id: 'blonde', label: 'Honey Blonde', swatch: '#c99f58' },
    { id: 'platinum', label: 'Platinum', swatch: '#dfd9cb' },
    { id: 'silver', label: 'Silver', swatch: '#a7b0bd' },
    { id: 'teal', label: 'Teal Dye', swatch: '#2c7e7c' },
    { id: 'rose', label: 'Rose Dye', swatch: '#a94f74' },
  ],
  eyeColor: [
    { id: 'brown', label: 'Warm Brown', swatch: '#4f3323' },
    { id: 'amber', label: 'Amber', swatch: '#8e5926' },
    { id: 'hazel', label: 'Hazel', swatch: '#6c6838' },
    { id: 'green', label: 'Forest Green', swatch: '#3d6e52' },
    { id: 'blue', label: 'Ocean Blue', swatch: '#386896' },
    { id: 'slate', label: 'Steel Grey', swatch: '#596b7a' },
  ],
  expression: [
    { id: 'warm', label: 'Warm Smile' },
    { id: 'calm', label: 'Calm Half-Smile' },
    { id: 'smirk', label: 'Knowing Smirk' },
    { id: 'focused', label: 'Thoughtful' },
    { id: 'excited', label: 'Excited Smile' },
    { id: 'surprised', label: 'Surprised' },
  ],
  glasses: [
    { id: 'none', label: 'None' },
    { id: 'round', label: 'Round Wire' },
    { id: 'square', label: 'Classic Square' },
    { id: 'sunglasses', label: 'Tinted Shades' },
    { id: 'cat-eye', label: 'Cat-eye' },
  ],
  facialHair: [
    { id: 'none', label: 'Clean' },
    { id: 'stubble', label: 'Light Stubble' },
    { id: 'beard', label: 'Trimmed Beard' },
    { id: 'mustache', label: 'Mustache' },
  ],
  earrings: [
    { id: 'none', label: 'None' },
    { id: 'studs', label: 'Small Studs' },
    { id: 'hoops', label: 'Gold Hoops' },
  ],
  freckles: [
    { id: 'none', label: 'Clear Skin' },
    { id: 'light', label: 'Freckles' },
  ],
  outfitColor: [
    { id: 'slate', label: 'Charcoal', swatch: '#333d4b' },
    { id: 'olive', label: 'Olive', swatch: '#4a5f4c' },
    { id: 'rust', label: 'Terracotta', swatch: '#964c3a' },
    { id: 'cobalt', label: 'Cobalt', swatch: '#375a87' },
    { id: 'ochre', label: 'Mustard', swatch: '#a87d34' },
    { id: 'plum', label: 'Plum', swatch: '#603b57' },
  ],
  backdrop: [
    { id: 'twilight', label: 'Twilight Slate', swatch: '#283649' },
    { id: 'warm-caf', label: 'Cafe Amber', swatch: '#463128' },
    { id: 'sage', label: 'Park Sage', swatch: '#284038' },
    { id: 'dusk', label: 'Dusk Indigo', swatch: '#322b44' },
    { id: 'harbor', label: 'Harbor Blue', swatch: '#243c4d' },
  ],
};

export const CHARACTER_FACE_OPTIONS: Record<
  | 'faceArchetype'
  | 'faceShape'
  | 'eyeShape'
  | 'browShape'
  | 'noseStyle'
  | 'lipFullness'
  | 'skinUndertone'
  | 'beautyMark'
  | 'scarStyle'
  | 'makeupStyle',
  readonly VisualOptionItem[]
> = {
  faceArchetype: [
    { id: 'auto', label: 'Auto (Art Style)' },
    { id: 'modern-anime', label: 'Modern Anime' },
    { id: 'soft-moe', label: 'Soft / Round Moe' },
    { id: 'sharp-cool', label: 'Sharp / Cool' },
    { id: 'classic-90s', label: 'Classic 90s Anime' },
    { id: 'manhwa', label: 'Manhwa / Semi-Real' },
  ],
  faceShape: [
    { id: 'oval', label: 'Oval' },
    { id: 'heart', label: 'Heart' },
    { id: 'diamond', label: 'Diamond' },
    { id: 'square', label: 'Square Jaw' },
    { id: 'round', label: 'Soft Round' },
    { id: 'long', label: 'Sculpted Long' },
  ],
  eyeShape: [
    { id: 'almond', label: 'Almond' },
    { id: 'upturned', label: 'Upturned' },
    { id: 'downturned', label: 'Soft Downturned' },
    { id: 'hooded', label: 'Hooded' },
    { id: 'wide', label: 'Wide Expressive' },
    { id: 'narrow', label: 'Sharp Narrow' },
  ],
  browShape: [
    { id: 'soft-arch', label: 'Soft Arch' },
    { id: 'straight', label: 'Straight' },
    { id: 'high-arch', label: 'High Arch' },
    { id: 'thick', label: 'Full Natural' },
    { id: 'angled', label: 'Angled' },
  ],
  noseStyle: [
    { id: 'delicate', label: 'Delicate Bridge' },
    { id: 'straight', label: 'Straight' },
    { id: 'button', label: 'Soft Button' },
    { id: 'aquiline', label: 'Aquiline' },
    { id: 'broad', label: 'Defined Broad' },
  ],
  lipFullness: [
    { id: 'thin', label: 'Subtle Thin' },
    { id: 'medium', label: 'Balanced' },
    { id: 'full', label: 'Full' },
    { id: 'heart', label: "Cupid's Bow" },
  ],
  skinUndertone: [
    { id: 'neutral', label: 'Neutral' },
    { id: 'warm', label: 'Warm Golden' },
    { id: 'cool', label: 'Cool Rosy' },
    { id: 'olive', label: 'Olive' },
  ],
  beautyMark: [
    { id: 'none', label: 'None' },
    { id: 'under-eye', label: 'Under Eye' },
    { id: 'cheek', label: 'Cheek' },
    { id: 'lip', label: 'Near Lip' },
  ],
  scarStyle: [
    { id: 'none', label: 'None' },
    { id: 'brow', label: 'Brow Nick' },
    { id: 'cheek', label: 'Cheek Scar' },
    { id: 'chin', label: 'Chin Scar' },
  ],
  makeupStyle: [
    { id: 'none', label: 'Bare Face' },
    { id: 'natural', label: 'Natural Tint' },
    { id: 'liner', label: 'Winged Liner' },
    { id: 'soft-glam', label: 'Soft Glam' },
  ],
};

export const CHARACTER_SPECIES_OPTIONS: {
  speciesModel: readonly VisualOptionItem[];
  spectralArm: readonly VisualOptionItem[];
  boneWardrobe: readonly VisualOptionItem[];
  ghostTouch: readonly VisualOptionItem[];
  motionStyle: readonly VisualOptionItem[];
  gumChew: readonly VisualOptionItem[];
  bubbleGum: readonly VisualOptionItem[];
  tattooStyle: readonly VisualOptionItem[];
  markingPattern: readonly VisualOptionItem[];
  coatColor: readonly VisualOptionItem[];
  tailStyle: readonly VisualOptionItem[];
  legStance: readonly VisualOptionItem[];
} = {
  speciesModel: [
    { id: 'human', label: 'Human (Standard)' },
    { id: 'kemonomimi', label: 'Kemonomimi (Ears & Tail)' },
    { id: 'anthro-canine', label: 'Anthro Canine (Wolf / Fox)' },
    { id: 'anthro-feline', label: 'Anthro Feline (Cat / Big Cat)' },
    { id: 'anthro-equine', label: 'Anthro Equine (Horse)' },
    { id: 'anthro-lagomorph', label: 'Anthro Lagomorph (Rabbit)' },
    { id: 'anthro-avian', label: 'Anthro Avian (Bird)' },
    { id: 'synthetic-android', label: 'Synthetic Android (Cybernetic)' },
    { id: 'harpy-avian', label: 'Harpy / Avian (Wings & Talons)' },
    { id: 'slime-gelatinous', label: 'Slime / Gelatinous (Translucent)' },
    { id: 'centaur', label: 'Centaur (Quadruped Equine)' },
    { id: 'lamia-naga', label: 'Lamia / Naga (Serpentine)' },
    { id: 'arachne-insectoid', label: 'Arachne / Insectoid (Multi-Limb)' },
    { id: 'lizardfolk-reptilian', label: 'Lizardfolk / Reptilian (Scaled)' },
    { id: 'dragonkin', label: 'Dragonkin (Dragon: Wings, Horns & Tail)' },
    { id: 'merfolk', label: 'Merfolk (Aquatic Fin)' },
    { id: 'cecaelia', label: 'Cecaelia (Aquatic Tentacles)' },
    ...Object.entries(FANTASY_SPECIES).map(([id, { label }]) => ({ id, label })),
  ],
  spectralArm: [
    { id: 'attached', label: 'Attached' },
    { id: 'left', label: 'Float left' },
    { id: 'right', label: 'Float right' },
  ],
  boneWardrobe: [
    { id: 'outfit', label: 'Wear outfit' },
    { id: 'bones', label: 'Bare bones' },
  ],
  ghostTouch: [
    { id: 'phase', label: 'Pass through · no touch' },
    { id: 'mutual', label: 'Materialize with mutual permission' },
    { id: 'solid', label: 'Stay solid · permission still required' },
  ],
  motionStyle: [
    { id: 'authored', label: 'Original timing & motion' },
    { id: 'natural', label: 'Natural' },
    { id: 'exaggerated', label: 'Exaggerated' },
  ],
  gumChew: [
    { id: 'off', label: 'Skip chewing' },
    { id: 'slow', label: 'Slow' },
    { id: 'regular', label: 'Regular' },
    { id: 'brisk', label: 'Brisk' },
  ],
  bubbleGum: [
    { id: 'off', label: 'Off' },
    { id: 'chew', label: 'Chew only' },
    { id: 'classic', label: 'Blow & pop · classic' },
    { id: 'large', label: 'Blow & pop · large' },
    { id: 'return', label: 'Blow & draw back · classic' },
    { id: 'large-return', label: 'Blow & draw back · large' },
  ],
  tattooStyle: [
    { id: 'none', label: 'None' },
    { id: 'crescent', label: 'Moon and stars' },
    { id: 'thorn', label: 'Wild briar' },
    { id: 'rune', label: 'Gilded rune' },
  ],
  markingPattern: [
    { id: 'auto', label: 'Species pattern' },
    { id: 'none', label: 'Plain (no markings)' },
    { id: 'countershade', label: 'Countershade' },
    { id: 'stripe', label: 'Stripes' },
    { id: 'patch', label: 'Patches' },
    { id: 'flecks', label: 'Flecks' },
    { id: 'scale', label: 'Scale bands' },
    { id: 'marble', label: 'Marbling' },
    { id: 'leaf', label: 'Leaf veins' },
    { id: 'plume', label: 'Plumage bars' },
    { id: 'circuit', label: 'Circuit seams' },
  ],
  coatColor: [
    { id: 'match-skin', label: 'Match Skin Tone' },
    { id: 'species-palette', label: 'Species colors & markings' },
    { id: 'species-markings', label: 'Species markings on selected skin' },
    { id: 'snow-white', label: 'Snow White Fur', swatch: '#ece8e2' },
    { id: 'silver-wolf', label: 'Silver Wolf', swatch: '#8d97a6' },
    { id: 'russet-fox', label: 'Russet Fox', swatch: '#c66838' },
    { id: 'obsidian', label: 'Obsidian Pitch', swatch: '#2b2d36' },
    { id: 'chestnut-bay', label: 'Chestnut Bay', swatch: '#7e4a30' },
    { id: 'cream-buckskin', label: 'Cream Buckskin', swatch: '#d8be98' },
    { id: 'golden-tabby', label: 'Golden Tabby', swatch: '#d29b52' },
    { id: 'emerald-scale', label: 'Emerald Scale', swatch: '#3b7a5e' },
    { id: 'cobalt-scale', label: 'Cobalt Scale', swatch: '#3a6196' },
    { id: 'crimson-scale', label: 'Crimson Scale', swatch: '#9c3842' },
  ],
  tailStyle: [
    { id: 'auto', label: 'Auto (Follows Model)' },
    { id: 'none', label: 'No Tail' },
    { id: 'canine-bushy', label: 'Bushy Canine Tail' },
    { id: 'deer-flag', label: 'Deer · White Flag' },
    { id: 'fox-brush', label: 'Fox · White-tipped Brush' },
    { id: 'wolf-plume', label: 'Wolf · Silver Plume' },
    { id: 'cat-tabby', label: 'Cat · Tabby' },
    { id: 'dog-feather', label: 'Dog · Feathered' },
    { id: 'feline-slender', label: 'Slender Feline Tail' },
    { id: 'equine-flowing', label: 'Flowing Equine Tail' },
    { id: 'draconic-ridged', label: 'Ridged Draconic Tail' },
    { id: 'reptilian-thick', label: 'Thick Reptilian Tail' },
    { id: 'lagomorph-fluffy', label: 'Fluffy Cotton Tail' },
    { id: 'avian-fan', label: 'Feathered Avian Fan' },
    { id: 'serpentine-trunk', label: 'Serpentine Lower Coil' },
    { id: 'barbed', label: 'Barbed Tail' },
    { id: 'spade', label: 'Spade Tail' },
    { id: 'bovine-tuft', label: 'Bovine · Tufted' },
    { id: 'shark-fin', label: 'Shark · Caudal Fin' },
    { id: 'mouse-thin', label: 'Mouse · Fine' },
    { id: 'rat-taper', label: 'Rat · Tapered' },
    { id: 'raccoon-ringed', label: 'Raccoon · Ringed' },
  ],
  legStance: [
    { id: 'auto', label: 'Auto (Follow Species)' },
    { id: 'plantigrade', label: 'Plantigrade (Standard)' },
    { id: 'digitigrade', label: 'Digitigrade / Hooved Accent' },
  ],
};

/**
 * Species that differ only in one detail are one entry in species pickers, with the detail chosen on the Species
 * page. Every id stays a valid species, so looks that use it keep loading.
 */
export const SPECIES_VARIANTS: Readonly<Record<string, { listLabel: string; label: string; options: readonly VisualOptionItem[] }>> = {
  succubus: {
    listLabel: 'Succubus / Incubus',
    label: 'Horns',
    options: [
      { id: 'succubus', label: 'Curled' },
      { id: 'incubus', label: 'Swept back' },
    ],
  },
};

/** The species-picker entry an id belongs to (itself unless it is a variant). */
export function speciesPickerId(id: string): string {
  for (const [base, v] of Object.entries(SPECIES_VARIANTS)) if (v.options.some((o) => o.id === id)) return base;
  return id;
}

/** Species as pickers list them: one entry per species, variants folded into their base. */
export const SPECIES_PICKER_OPTIONS: readonly VisualOptionItem[] = CHARACTER_SPECIES_OPTIONS.speciesModel
  .filter((o) => speciesPickerId(o.id) === o.id)
  .map((o) => (SPECIES_VARIANTS[o.id] ? { ...o, label: SPECIES_VARIANTS[o.id]!.listLabel } : o));

export const CHARACTER_ADAPTIVE_RIG_OPTIONS = {
  lowerBody: [
    { id: 'auto', label: 'Auto (Follows Species)' },
    { id: 'biped', label: 'Biped' },
    { id: 'digitigrade', label: 'Digitigrade' },
    { id: 'quadruped', label: 'Quadruped (Centaur)' },
    { id: 'serpentine', label: 'Serpentine (Lamia / Naga)' },
    { id: 'arachnid', label: 'Arachnid (6-8 Legs)' },
    { id: 'aquatic-fin', label: 'Aquatic Fin (Merfolk)' },
    { id: 'cecaelia-tentacles', label: 'Aquatic Tentacles (Cecaelia)' },
    { id: 'gelatinous', label: 'Gelatinous (Slime)' },
  ],
  armPairs: [
    { id: 'auto', label: 'Auto' },
    { id: '0', label: '0 Pairs (Armless)' },
    { id: '1', label: '1 Pair (2 Arms)' },
    { id: '2', label: '2 Pairs (4 Arms)' },
    { id: '3', label: '3 Pairs (6 Arms)' },
  ],
  wingPairs: [
    { id: 'auto', label: 'Auto' },
    { id: '0', label: 'None' },
    { id: '1', label: '1 Pair (2 Wings)' },
    { id: '2', label: '2 Pairs (4 Wings)' },
  ],
  wingMount: [
    { id: 'auto', label: 'Auto' },
    { id: 'none', label: 'None' },
    { id: 'wing-arm', label: 'Wing-Arms (Harpy)' },
    { id: 'dorsal-wing', label: 'Dorsal Wings' },
  ],
  surfaceMedium: [
    { id: 'auto', label: 'Auto' },
    { id: 'skin', label: 'Biological Skin' },
    { id: 'silicone', label: 'Soft silicone' },
    { id: 'satin-polymer', label: 'Satin polymer' },
    { id: 'ceramic', label: 'Glazed ceramic' },
    { id: 'carbon', label: 'Woven carbon composite' },
    { id: 'titanium', label: 'Brushed titanium' },
    { id: 'steel', label: 'Polished steel' },
    { id: 'bronze', label: 'Bronze' },
    { id: 'gold', label: 'Gold alloy' },
    { id: 'fur', label: 'Fur Coat' },
    { id: 'scales', label: 'Reptilian / Dragon Scales' },
    { id: 'chitin', label: 'Glossy Chitin' },
    { id: 'feathers', label: 'Plumage / Feathers' },
    { id: 'synth-metal', label: 'Synthetic Metal / Plating' },
    { id: 'translucent-gel', label: 'Translucent Slime Gel' },
  ],
  headMorph: [
    { id: 'auto', label: 'Auto' },
    { id: 'human', label: 'Humanoid' },
    { id: 'kemonomimi', label: 'Kemonomimi Ears' },
    { id: 'muzzle-canine', label: 'Canine Muzzle' },
    { id: 'muzzle-feline', label: 'Feline Muzzle' },
    { id: 'muzzle-equine', label: 'Equine Muzzle' },
    { id: 'snout-reptilian', label: 'Reptilian Snout' },
    { id: 'snout-draconic', label: 'Draconic Snout & Horns' },
    { id: 'beak-avian', label: 'Avian Beak' },
    { id: 'avian-face', label: 'Bird-featured face (feathers, no beak)' },
    { id: 'insectoid-mandible', label: 'Insectoid Mandibles' },
    { id: 'slime-smooth', label: 'Gelatinous Smooth' },
    ...Object.values(FANTASY_SPECIES).map(({ head, label }) => ({ id: head, label })),
  ],
  genderPresentation: [
    { id: 'androgynous', label: 'Androgynous / Balanced' },
    { id: 'feminine', label: 'Feminine' },
    { id: 'masculine', label: 'Masculine' },
    { id: 'custom', label: 'Custom Blend' },
  ],
  subdermalVeins: [
    { id: 'none', label: 'None' },
    { id: 'cyan-bio', label: 'Cyan glow' },
    { id: 'violet-bio', label: 'Violet glow' },
    { id: 'gold-bio', label: 'Golden glow' },
  ],
  horns: [
    { id: 'none', label: 'None' },
    { id: 'swept-draconic', label: 'Swept back' },
    { id: 'curved-ram', label: 'Curved ram' },
    { id: 'crystalline-spires', label: 'Crystalline spires' },
    { id: 'antennae', label: 'Antennae' },
    { id: 'dorsal-crest', label: 'Dorsal crest' },
  ],
  eyePattern: [
    { id: 'none', label: 'Natural' },
    { id: 'dark-sclera', label: 'Dark sclera' },
    { id: 'slitted-reptile', label: 'Reptilian slit' },
    { id: 'double-pupil', label: 'Double pupil' },
    { id: 'glowing-cyber-ring', label: 'Glowing cyber ring' },
    { id: 'starry-galaxy', label: 'Starry galaxy' },
    { id: 'faceted-insect', label: 'Faceted insect' },
  ],
  gills: [
    { id: 'none', label: 'None' },
    { id: 'neck', label: 'Neck gills' },
  ],
  dorsalNodes: [
    { id: 'none', label: 'None' },
    { id: 'spine', label: 'Spinal nodes' },
  ],
  bionicSlotMaterial: [
    { id: 'biological', label: 'Biological' },
    { id: 'bionic-chrome', label: 'Bionic Chrome' },
    { id: 'bionic-matte', label: 'Bionic Matte' },
    { id: 'synth-skin', label: 'Synth-Skin' },
    { id: 'crystal-prosthetic', label: 'Crystal Prosthetic' },
    { id: 'slime-gel', label: 'Slime Gel' },
    { id: 'chitin-armor', label: 'Chitin Armor' },
    { id: 'translucent-acrylic', label: 'Translucent Acrylic' },
  ],
  circulatoryFluidId: [
    { id: 'biological-blood', label: 'Biological Blood (Crimson)' },
    { id: 'cyan-synth-coolant', label: 'Synth Coolant (Cyan)' },
    { id: 'gold-ichor', label: 'Celestial Ichor (Gold)' },
    { id: 'bioluminescent-mana', label: 'Bioluminescent Mana (Violet)' },
    { id: 'translucent-slime-gel', label: 'Slime Gel (Aqua)' },
    { id: 'emerald-hemolymph', label: 'Hemolymph (Emerald)' },
    { id: 'black-oil', label: 'Synthetic Oil (Obsidian)' },
  ],
  thermoregulationMode: [
    { id: 'auto', label: 'Auto (Species Default)' },
    { id: 'endothermic-sweat', label: 'Endothermic Sweat' },
    { id: 'ectothermic-basking', label: 'Ectothermic Basking' },
    { id: 'synth-vent-mist', label: 'Synth Vent Mist' },
    { id: 'slime-gel-sheen', label: 'Slime Gel Sheen' },
  ],
  repairAbility: [
    { id: 'auto', label: 'Follow biology' },
    { id: 'manual', label: 'Manual repair only' },
    { id: 'self-repair', label: 'Enable mechanical self-repair' },
    { id: 'slow', label: 'Slow tissue recovery' },
    { id: 'standard', label: 'Standard tissue recovery' },
    { id: 'rapid', label: 'Rapid tissue recovery' },
  ],
  lungType: [
    { id: 'auto', label: 'Species default' },
    { id: 'biological', label: 'Biological lungs' },
    { id: 'augmented', label: 'Gene-enhanced lungs' },
    { id: 'bionic', label: 'Bionic oxygenator' },
    { id: 'radiator', label: 'Coolant radiators' },
    { id: 'branchial', label: 'Gill chambers' },
    { id: 'foliar', label: 'Leaf chambers' },
    { id: 'diffuse', label: 'Gel diffusion' },
  ],
  abdominalType: [
    { id: 'auto', label: 'Species default' },
    { id: 'biological', label: 'Biological organs' },
    { id: 'processor', label: 'Processor and filters' },
    { id: 'enhanced', label: 'Gene-enhanced filters' },
    { id: 'alchemical', label: 'Alchemical stomach' },
  ],
  pumpType: [
    { id: 'auto', label: 'Species default' },
    { id: 'biological', label: 'Biological heart' },
    { id: 'cyber', label: 'Bionic pump' },
    { id: 'fusion', label: 'Fusion core' },
    { id: 'nucleus', label: 'Gel nucleus' },
  ],
  exchangeModel: [
    { id: 'standard', label: 'Standard preview' },
    { id: 'dynamic', label: 'Simulated exchange and recovery' },
  ],
  internalOrganOverride: [
    { id: 'biological', label: 'Biological Organs' },
    { id: 'cyber-pump-heart', label: 'Cyber-Pump Heart & Core' },
    { id: 'synth-fusion-core', label: 'Synth Fusion Reactor' },
    { id: 'alchemical-stomach', label: 'Alchemical Crucible' },
    { id: 'slime-nucleus', label: 'Slime Nucleus Core' },
    { id: 'radiator-lungs', label: 'Cooling Radiator Lungs' },
  ],
} as const;

export const CHARACTER_DENTAL_OPTIONS = {
  alignment: [
    { id: 'natural', label: 'Natural' },
    { id: 'straight', label: 'Even / Straight' },
    { id: 'slight-gap', label: 'Slight Front Gap' },
    { id: 'subtle-crowding', label: 'Subtle Crowding' },
    { id: 'prominent-canines', label: 'Prominent Canines' },
  ],
  enamelCare: [
    { id: 'bright', label: 'Bright Ivory' },
    { id: 'natural', label: 'Natural Enamel' },
    { id: 'warm-ivory', label: 'Warm Ivory' },
    { id: 'stained', label: 'Coffee / Tea Stained' },
  ],
  orthodontics: [
    { id: 'none', label: 'None' },
    { id: 'metal-braces', label: 'Metal Braces' },
    { id: 'ceramic-braces', label: 'Ceramic Braces' },
    { id: 'clear-aligner', label: 'Clear Aligner' },
  ],
  toothCondition: [
    { id: 'healthy', label: 'Healthy' },
    { id: 'chipped', label: 'Chipped' },
    { id: 'cracked', label: 'Cracked' },
    { id: 'filled', label: 'Filled' },
    { id: 'crowned', label: 'Porcelain Crown' },
    { id: 'gold-crown', label: 'Gold Crown' },
    { id: 'missing', label: 'Missing' },
    { id: 'implant', label: 'Implant' },
  ],
} as const;

export const CHARACTER_HAIR_MODULAR_OPTIONS: Record<'hairBangs' | 'hairBack' | 'hairTexture', readonly VisualOptionItem[]> = {
  hairBangs: [
    { id: 'curtain', label: 'Curtain Bangs' },
    { id: 'side-swept', label: 'Side-Swept' },
    { id: 'wispy', label: 'Wispy Fringe' },
    { id: 'blunt', label: 'Blunt Fringe' },
    { id: 'parted', label: 'Center Part' },
    { id: 'pushed-back', label: 'Pushed Back' },
    { id: 'none', label: 'No Bangs' },
  ],
  hairBack: [
    { id: 'buzz', label: 'Close Buzz' },
    { id: 'cropped', label: 'Cropped Short' },
    { id: 'chin-bob', label: 'Chin Bob' },
    { id: 'shoulder', label: 'Shoulder Length' },
    { id: 'mid-back', label: 'Mid-Back' },
    { id: 'waist-long', label: 'Waist-Long' },
    { id: 'top-bun', label: 'Top Bun' },
    { id: 'low-ponytail', label: 'Low Ponytail' },
    { id: 'twin-braids', label: 'Twin Braids' },
    { id: 'half-up', label: 'Half-Up Cascade' },
  ],
  hairTexture: [
    { id: 'straight', label: 'Straight' },
    { id: 'wavy', label: 'Wavy' },
    { id: 'curly', label: 'Curly' },
    { id: 'coily', label: 'Coily' },
  ],
};

export const LEGACY_HAIR_PRESET_MAP: Record<string, { hairBangs: HairBangsId; hairBack: HairBackId; hairTexture: HairTextureId }> = {
  short: { hairBangs: 'wispy', hairBack: 'cropped', hairTexture: 'straight' },
  'side-part': { hairBangs: 'side-swept', hairBack: 'cropped', hairTexture: 'straight' },
  bob: { hairBangs: 'curtain', hairBack: 'chin-bob', hairTexture: 'straight' },
  wavy: { hairBangs: 'curtain', hairBack: 'shoulder', hairTexture: 'wavy' },
  long: { hairBangs: 'parted', hairBack: 'waist-long', hairTexture: 'straight' },
  curly: { hairBangs: 'wispy', hairBack: 'shoulder', hairTexture: 'curly' },
  bun: { hairBangs: 'side-swept', hairBack: 'top-bun', hairTexture: 'straight' },
  braids: { hairBangs: 'parted', hairBack: 'twin-braids', hairTexture: 'coily' },
  buzz: { hairBangs: 'none', hairBack: 'buzz', hairTexture: 'straight' },
};

export function resolveModularHair(spec: Partial<CharacterVisualSpec>): {
  hairBangs: HairBangsId;
  hairBack: HairBackId;
  hairTexture: HairTextureId;
} {
  const preset = LEGACY_HAIR_PRESET_MAP[spec.hairStyle ?? 'short'] ?? LEGACY_HAIR_PRESET_MAP.short!;
  return {
    hairBangs: spec.hairBangs && CHARACTER_HAIR_MODULAR_OPTIONS.hairBangs.some((o) => o.id === spec.hairBangs) ? spec.hairBangs : preset.hairBangs,
    hairBack: spec.hairBack && CHARACTER_HAIR_MODULAR_OPTIONS.hairBack.some((o) => o.id === spec.hairBack) ? spec.hairBack : preset.hairBack,
    hairTexture:
      spec.hairTexture && CHARACTER_HAIR_MODULAR_OPTIONS.hairTexture.some((o) => o.id === spec.hairTexture) ? spec.hairTexture : preset.hairTexture,
  };
}

export const DEFAULT_BODY_FAT_BY_PRESET: Record<string, string> = {
  petite: '19',
  slender: '16',
  average: '22',
  athletic: '16',
  curvy: '27',
  broad: '24',
};

export const DEFAULT_MUSCLE_TONE_BY_PRESET: Record<string, string> = {
  petite: '25',
  slender: '28',
  average: '32',
  athletic: '68',
  curvy: '34',
  broad: '62',
};

const DEFAULT_SKIN_UNDERTONE_BY_SKIN: Record<string, SkinUndertoneId> = {
  porcelain: 'cool',
  peach: 'warm',
  olive: 'olive',
  caramel: 'warm',
  chestnut: 'neutral',
  espresso: 'warm',
};

function swatchOf(group: keyof typeof CHARACTER_VISUAL_OPTIONS, id: string | undefined, fallback: string): string {
  return CHARACTER_VISUAL_OPTIONS[group].find((o) => o.id === id)?.swatch ?? fallback;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const scale = (v: number) => clampByte(factor < 1 ? v * factor : v + (255 - v) * (factor - 1));
  return `#${[scale(r), scale(g), scale(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function bodySwatchOf(group: keyof typeof CHARACTER_BODY_OPTIONS, id: string | undefined, fallback: string): string {
  return CHARACTER_BODY_OPTIONS[group].find((o) => o.id === id)?.swatch ?? fallback;
}

export function clampPct(val: unknown, min: number, max: number, fallback = 100): string {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return String(fallback);
  return String(Math.round(Math.max(min, Math.min(max, n))));
}

export interface ResolvedVisualPalette {
  skin: string;
  skinShade: string;
  hair: string;
  hairHighlight: string;
  eyeColor: string;
  top: string;
  topAccent: string;
  bottom: string;
  bottomShade: string;
  shoes: string;
  backdrop: string;
}

export function resolveVisualPalette(spec: Partial<CharacterVisualSpec>): ResolvedVisualPalette {
  const coatSwatch =
    spec.coatColor && spec.coatColor !== 'match-skin' ? CHARACTER_SPECIES_OPTIONS.coatColor.find((o) => o.id === spec.coatColor)?.swatch : undefined;
  const speciesSkin = spec.coatColor === 'species-palette' ? speciesPigmentFor(spec)?.base : undefined;
  const skin = speciesSkin ?? coatSwatch ?? swatchOf('skin', spec.skin, '#efc0a1');
  const hair = swatchOf('hairColor', spec.hairColor, '#3d2820');
  const top = swatchOf('outfitColor', spec.outfitColor, '#375a87');
  const bottom = bodySwatchOf('bottomColor', spec.bottomColor, '#2e4463');
  return {
    skin,
    skinShade: shadeHex(skin, 0.86),
    hair,
    hairHighlight: shadeHex(hair, 1.24),
    eyeColor: swatchOf('eyeColor', spec.eyeColor, '#4f3323'),
    top,
    topAccent: shadeHex(top, 0.72),
    bottom,
    bottomShade: shadeHex(bottom, 0.78),
    shoes: bodySwatchOf('shoeColor', spec.shoeColor, '#e5e7eb'),
    backdrop: swatchOf('backdrop', spec.backdrop, '#283649'),
  };
}

export function characterPromptFromVisualSpec(
  specInput: Partial<CharacterVisualSpec>,
  opts: { age?: number; pronouns?: string; identityLabel?: string; appearanceNote?: string; includeOutfit?: boolean } = {},
): string {
  const optLabel = (group: keyof typeof CHARACTER_VISUAL_OPTIONS, id?: string) =>
    CHARACTER_VISUAL_OPTIONS[group].find((o) => o.id === id)?.label?.toLowerCase();
  const bodyLabel = (group: keyof typeof CHARACTER_BODY_OPTIONS, id?: string) =>
    CHARACTER_BODY_OPTIONS[group].find((o) => o.id === id)?.label?.toLowerCase();

  const skin = optLabel('skin', specInput.skin) ?? 'warm fair';
  const hStyle = optLabel('hairStyle', specInput.hairStyle) ?? 'wavy';
  const hCol = optLabel('hairColor', specInput.hairColor) ?? 'dark brown';
  const eyes = optLabel('eyeColor', specInput.eyeColor) ?? 'warm brown';
  const preset = bodyLabel('bodyPreset', specInput.bodyPreset) ?? 'balanced';
  const parts: string[] = [];

  const ageStr = opts.age ? `${Math.round(opts.age)}-year-old ` : '';
  const idHint = opts.identityLabel ? ` (${opts.identityLabel.toLowerCase()})` : '';
  parts.push(`${ageStr}person${idHint}`, `${preset} build`);
  parts.push(`${skin} skin, ${eyes} eyes, ${hCol} ${hStyle} hair`);

  if (specInput.facialHair && specInput.facialHair !== 'none') {
    parts.push(optLabel('facialHair', specInput.facialHair) ?? specInput.facialHair);
  }
  if (specInput.glasses && specInput.glasses !== 'none') {
    parts.push(`wearing ${optLabel('glasses', specInput.glasses) ?? specInput.glasses} glasses`);
  }
  if (specInput.freckles && specInput.freckles !== 'none') parts.push('light freckles');
  if (specInput.earrings && specInput.earrings !== 'none') {
    parts.push(`${optLabel('earrings', specInput.earrings) ?? specInput.earrings}`);
  }
  if (specInput.chestStyle === 'bound') parts.push('athletic compressed chest silhouette');
  const hPct = Number(specInput.heightPct ?? 100);
  if (hPct >= 108) parts.push('tall stature');
  else if (hPct <= 91) parts.push('petite stature');
  if (Number(specInput.shoulderPct ?? 100) >= 112) parts.push('broad-shouldered');
  if (Number(specInput.hipPct ?? 100) >= 112) parts.push('fuller curvy hips');
  if (Number(specInput.legLenPct ?? 100) >= 109) parts.push('long legs');
  if (opts.includeOutfit !== false) {
    const topCol = optLabel('outfitColor', specInput.outfitColor) ?? 'cobalt';
    const top = bodyLabel('topStyle', specInput.topStyle) ?? 'classic tee';
    const botCol = bodyLabel('bottomColor', specInput.bottomColor) ?? 'indigo denim';
    const bot = bodyLabel('bottomStyle', specInput.bottomStyle) ?? 'straight jeans';
    const shoeCol = bodyLabel('shoeColor', specInput.shoeColor) ?? 'off-white';
    const shoes = bodyLabel('shoeStyle', specInput.shoeStyle) ?? 'low sneakers';
    if (Object.keys(garmentLayers).some((k) => specInput[k as keyof typeof garmentLayers] === 'removed')) {
      const pieces = [specInput.topLayer === 'removed' ? 'a base layer' : topCol + ' ' + top];
      if (specInput.topLayer === 'removed' || specInput.topStyle !== 'dress')
        pieces.push(specInput.bottomLayer === 'removed' ? 'basewear shorts' : botCol + ' ' + bot);
      pieces.push(specInput.shoeLayer === 'removed' ? 'bare feet' : shoeCol + ' ' + shoes);
      parts.push('wearing ' + pieces.join(', '));
    } else if (specInput.topStyle === 'dress') {
      parts.push(`wearing a ${topCol} ${top} and ${shoeCol} ${shoes}`);
    } else {
      parts.push(`wearing a ${topCol} ${top}, ${botCol} ${bot}, and ${shoeCol} ${shoes}`);
    }
  }
  const dentalNote = describeDentalSummary(resolveDentalChart(specInput, { age: opts.age }));
  if (dentalNote) parts.push(dentalNote);
  if (opts.appearanceNote?.trim()) parts.push(opts.appearanceNote.trim());
  return parts.join(', ');
}

export function visualSpecFromCharacter(c: {
  id: string;
  name?: string;
  pronouns?: string;
  traits?: string[];
  flags?: Record<string, unknown>;
}): CharacterVisualSpec {
  const saved = c.flags?.visualLook && typeof c.flags.visualLook === 'object' ? (c.flags.visualLook as Record<string, unknown>) : undefined;
  const geneticLook: Partial<CharacterVisualSpec> = {};
  for (const key of ['subdermalVeins', 'horns', 'eyePattern', 'gills', 'dorsalNodes'] as const) {
    const value = saved?.[key];
    if (CHARACTER_ADAPTIVE_RIG_OPTIONS[key].some((item) => item.id === value)) Object.assign(geneticLook, { [key]: value });
  }
  const pickSaved = (k: keyof typeof CHARACTER_VISUAL_OPTIONS) => {
    const v = saved?.[k];
    return typeof v === 'string' && CHARACTER_VISUAL_OPTIONS[k].some((o) => o.id === v) ? v : undefined;
  };
  const pickBodySaved = (k: keyof typeof CHARACTER_BODY_OPTIONS) => {
    const v = saved?.[k];
    return typeof v === 'string' && CHARACTER_BODY_OPTIONS[k].some((o) => o.id === v) ? v : undefined;
  };
  const pickSeeded = (k: keyof typeof CHARACTER_VISUAL_OPTIONS, salt: string, subset?: string[]) => {
    const list = subset ? CHARACTER_VISUAL_OPTIONS[k].filter((o) => subset.includes(o.id)) : CHARACTER_VISUAL_OPTIONS[k];
    return list[hash32(`${c.id}|${salt}`) % list.length]!.id;
  };
  const pickBodySeeded = (k: keyof typeof CHARACTER_BODY_OPTIONS, salt: string, subset?: string[]) => {
    const list = subset ? CHARACTER_BODY_OPTIONS[k].filter((o) => subset.includes(o.id)) : CHARACTER_BODY_OPTIONS[k];
    return list[hash32(`${c.id}|${salt}`) % list.length]!.id;
  };

  const app = c.flags?.appearance && typeof c.flags.appearance === 'object' ? (c.flags.appearance as Record<string, unknown>) : {};
  const idAnat =
    c.flags?.identityAnatomy && typeof c.flags.identityAnatomy === 'object' ? (c.flags.identityAnatomy as Record<string, unknown>) : undefined;
  const hint = `${String(app.hair ?? '')} ${String(app.look ?? '')} ${String(c.flags?.appearanceNote ?? '')}`.toLowerCase();

  let hairStyle = pickSaved('hairStyle');
  if (!hairStyle) {
    if (/bun|updo/.test(hint)) hairStyle = 'bun';
    else if (/braid|twist|locs/.test(hint)) hairStyle = 'braids';
    else if (/curl|afro/.test(hint)) hairStyle = 'curly';
    else if (/wave|wavy/.test(hint)) hairStyle = 'wavy';
    else if (/bob/.test(hint)) hairStyle = 'bob';
    else if (/buzz|shaved/.test(hint)) hairStyle = 'buzz';
    else if (/long/.test(hint)) hairStyle = 'long';
    else if (/short|crop/.test(hint)) hairStyle = 'short';
    else {
      const pool =
        c.pronouns === 'he'
          ? ['short', 'side-part', 'curly', 'wavy', 'buzz', 'braids']
          : c.pronouns === 'she'
            ? ['wavy', 'long', 'bob', 'bun', 'curly', 'braids', 'short']
            : ['wavy', 'short', 'curly', 'side-part', 'bob', 'bun', 'long'];
      hairStyle = pickSeeded('hairStyle', 'style', pool);
    }
  }

  let hairColor = pickSaved('hairColor');
  if (!hairColor) {
    if (/red|ginger|auburn|copper/.test(hint)) hairColor = 'auburn';
    else if (/blond|gold/.test(hint)) hairColor = 'blonde';
    else if (/silver|grey|gray|white/.test(hint)) hairColor = 'silver';
    else if (/chestnut|light brown/.test(hint)) hairColor = 'chestnut';
    else if (/brown|dark/.test(hint)) hairColor = 'espresso';
    else if (/black/.test(hint)) hairColor = 'black';
    else if (/teal|blue|green/.test(hint)) hairColor = 'teal';
    else hairColor = pickSeeded('hairColor', 'hcol', ['black', 'espresso', 'chestnut', 'auburn', 'blonde', 'silver']);
  }

  let glasses = pickSaved('glasses');
  if (!glasses) {
    if (/sunglass|shades/.test(hint)) glasses = 'sunglasses';
    else if (/round.*glass|wire/.test(hint)) glasses = 'round';
    else if (/glass|spectacle/.test(hint)) glasses = 'square';
    else glasses = hash32(`${c.id}|gl`) % 5 === 0 ? 'round' : 'none';
  }

  let facialHair = pickSaved('facialHair');
  if (!facialHair) {
    if (/beard/.test(hint)) facialHair = 'beard';
    else if (/mustache|stache/.test(hint)) facialHair = 'mustache';
    else if (/stubble/.test(hint)) facialHair = 'stubble';
    else facialHair = c.pronouns === 'he' && hash32(`${c.id}|fh`) % 3 === 0 ? 'stubble' : 'none';
  }

  const traits = c.traits ?? [];
  let expression = pickSaved('expression');
  if (!expression) {
    if (traits.includes('outgoing') || traits.includes('warm')) expression = 'warm';
    else if (traits.includes('witty') || traits.includes('ambitious')) expression = 'smirk';
    else if (traits.includes('thoughtful') || traits.includes('shy')) expression = 'calm';
    else expression = pickSeeded('expression', 'expr', ['warm', 'calm', 'smirk', 'focused']);
  }

  let bodyPreset = pickBodySaved('bodyPreset');
  if (!bodyPreset) {
    if (/athletic|muscular|fit/.test(hint)) bodyPreset = 'athletic';
    else if (/slim|slender|petite|wiry/.test(hint)) bodyPreset = 'slender';
    else if (/curvy|soft|fuller/.test(hint)) bodyPreset = 'curvy';
    else if (/broad|stocky|tall|big/.test(hint)) bodyPreset = 'broad';
    else if (idAnat?.bodyFrame === 'feminine') bodyPreset = hash32(`${c.id}|bp`) % 2 === 0 ? 'curvy' : 'average';
    else if (idAnat?.bodyFrame === 'masculine') bodyPreset = hash32(`${c.id}|bp`) % 2 === 0 ? 'athletic' : 'broad';
    else bodyPreset = 'average';
  }
  const presetDims = BODY_PRESET_VALUES[bodyPreset] ?? BODY_PRESET_VALUES.average!;
  const heightPct = saved?.heightPct !== undefined ? clampPct(saved.heightPct, 82, 118, Number(presetDims.heightPct)) : presetDims.heightPct;
  const buildPct = saved?.buildPct !== undefined ? clampPct(saved.buildPct, 76, 132, Number(presetDims.buildPct)) : presetDims.buildPct;
  const shoulderPct =
    saved?.shoulderPct !== undefined ? clampPct(saved.shoulderPct, 78, 126, Number(presetDims.shoulderPct)) : presetDims.shoulderPct;
  const waistPct = saved?.waistPct !== undefined ? clampPct(saved.waistPct, 72, 135, Number(presetDims.waistPct)) : presetDims.waistPct;
  const chestPct = saved?.chestPct !== undefined ? clampPct(saved.chestPct, 75, 135, Number(presetDims.chestPct)) : presetDims.chestPct;
  const hipPct = saved?.hipPct !== undefined ? clampPct(saved.hipPct, 78, 132, Number(presetDims.hipPct)) : presetDims.hipPct;
  const torsoLenPct =
    saved?.torsoLenPct !== undefined ? clampPct(saved.torsoLenPct, 84, 116, Number(presetDims.torsoLenPct)) : presetDims.torsoLenPct;
  const legLenPct = saved?.legLenPct !== undefined ? clampPct(saved.legLenPct, 84, 116, Number(presetDims.legLenPct)) : presetDims.legLenPct;
  const armPct = saved?.armPct !== undefined ? clampPct(saved.armPct, 76, 132, Number(presetDims.armPct)) : presetDims.armPct;
  const thighPct = saved?.thighPct !== undefined ? clampPct(saved.thighPct, 76, 134, Number(presetDims.thighPct)) : presetDims.thighPct;
  const headPct = saved?.headPct !== undefined ? clampPct(saved.headPct, 86, 114, Number(presetDims.headPct)) : presetDims.headPct;

  let chestStyle = pickBodySaved('chestStyle');
  if (!chestStyle) {
    if (idAnat?.chestTrait === 'developed') chestStyle = 'developed';
    else if (idAnat?.chestTrait === 'subtle') chestStyle = 'subtle';
    else if (idAnat?.chestTrait === 'bound-compressed') chestStyle = 'bound';
    else if (idAnat?.chestTrait === 'post-top-surgery') chestStyle = 'post-top';
    else if (idAnat?.chestTrait === 'flat') chestStyle = 'flat';
    else chestStyle = c.pronouns === 'she' ? 'developed' : 'flat';
  }

  let topStyle = isOuterwearId(saved?.topStyle) ? saved.topStyle : pickBodySaved('topStyle');
  if (!topStyle) {
    if (/hoodie/.test(hint)) topStyle = 'hoodie';
    else if (/jacket|coat|blazer/.test(hint)) topStyle = 'jacket';
    else if (/sweater|knit|cardigan/.test(hint)) topStyle = 'sweater';
    else if (/tank|sleeveless/.test(hint)) topStyle = 'tank';
    else if (/button|shirt|collar/.test(hint)) topStyle = 'button-up';
    else if (/dress/.test(hint)) topStyle = 'dress';
    else topStyle = pickBodySeeded('topStyle', 'top', ['tee', 'hoodie', 'jacket', 'sweater', 'button-up']);
  }

  let bottomStyle = pickBodySaved('bottomStyle');
  if (!bottomStyle) {
    if (/skirt/.test(hint)) bottomStyle = 'skirt';
    else if (/short/.test(hint)) bottomStyle = 'shorts';
    else if (/jogger|sweatpant/.test(hint)) bottomStyle = 'joggers';
    else if (/chino|trouser/.test(hint)) bottomStyle = 'chinos';
    else bottomStyle = pickBodySeeded('bottomStyle', 'bot', ['jeans', 'joggers', 'chinos']);
  }

  const bottomColor = pickBodySaved('bottomColor') ?? pickBodySeeded('bottomColor', 'botc', ['denim', 'charcoal', 'black', 'khaki', 'olive']);
  const shoeStyle = pickBodySaved('shoeStyle') ?? pickBodySeeded('shoeStyle', 'shoe', ['sneakers', 'boots', 'loafers']);
  const shoeColor = pickBodySaved('shoeColor') ?? pickBodySeeded('shoeColor', 'shoec', ['white', 'charcoal', 'tan', 'black']);
  const skin = pickSaved('skin') ?? pickSeeded('skin', 'skin');

  const fingernails = nailFinishId(saved?.fingernails);
  const toenails = nailFinishId(saved?.toenails);
  const pickFaceSaved = <T extends string>(k: keyof typeof CHARACTER_FACE_OPTIONS): T | undefined => {
    const v = saved?.[k];
    return typeof v === 'string' && CHARACTER_FACE_OPTIONS[k].some((o) => o.id === v) ? (v as T) : undefined;
  };
  const pickFaceSeeded = <T extends string>(k: keyof typeof CHARACTER_FACE_OPTIONS, salt: string, subset?: string[]): T => {
    const list = subset ? CHARACTER_FACE_OPTIONS[k].filter((o) => subset.includes(o.id)) : CHARACTER_FACE_OPTIONS[k];
    return list[hash32(`${c.id}|${salt}`) % list.length]!.id as T;
  };
  const pickHairModSaved = <T extends string>(k: keyof typeof CHARACTER_HAIR_MODULAR_OPTIONS): T | undefined => {
    const v = saved?.[k];
    return typeof v === 'string' && CHARACTER_HAIR_MODULAR_OPTIONS[k].some((o) => o.id === v) ? (v as T) : undefined;
  };

  // Hair modular resolution: explicit saved > legacy hairStyle combo > hint
  const legacyCombo = LEGACY_HAIR_PRESET_MAP[hairStyle] ?? LEGACY_HAIR_PRESET_MAP.short!;
  const hairBangs = pickHairModSaved<HairBangsId>('hairBangs') ?? legacyCombo.hairBangs;
  const hairBack = pickHairModSaved<HairBackId>('hairBack') ?? legacyCombo.hairBack;
  const hairTexture = pickHairModSaved<HairTextureId>('hairTexture') ?? legacyCombo.hairTexture;

  const faceShape =
    pickFaceSaved<FaceShapeId>('faceShape') ??
    (/square|strong jaw/.test(hint)
      ? 'square'
      : /heart/.test(hint)
        ? 'heart'
        : /round|soft cheek/.test(hint)
          ? 'round'
          : /diamond|cheekbone/.test(hint)
            ? 'diamond'
            : /long|narrow face/.test(hint)
              ? 'long'
              : pickFaceSeeded<FaceShapeId>('faceShape', 'fshape', ['oval', 'heart', 'diamond', 'square', 'round']));

  const eyeShape =
    pickFaceSaved<EyeShapeId>('eyeShape') ??
    (/upturn|cat eye|fox/.test(hint)
      ? 'upturned'
      : /hooded/.test(hint)
        ? 'hooded'
        : /wide eye/.test(hint)
          ? 'wide'
          : /narrow|sharp eye/.test(hint)
            ? 'narrow'
            : pickFaceSeeded<EyeShapeId>('eyeShape', 'eshape', ['almond', 'upturned', 'downturned', 'hooded', 'wide']));

  const isNpcSeed = c.id !== 'player';
  const faceArchetype =
    pickFaceSaved<FaceArchetypeId>('faceArchetype') ??
    (isNpcSeed
      ? pickFaceSeeded<FaceArchetypeId>('faceArchetype', 'farch', ['modern-anime', 'soft-moe', 'sharp-cool', 'classic-90s', 'manhwa'])
      : 'auto');
  const defaultEyeSize = isNpcSeed ? 94 + (hash32(`${c.id}|esize`) % 21) : 100;
  const defaultJawWidth = isNpcSeed ? 88 + (hash32(`${c.id}|jaw`) % 25) : 100;
  const defaultChinLen = isNpcSeed ? 88 + (hash32(`${c.id}|chin`) % 25) : 100;
  const eyeSizePct = saved?.eyeSizePct !== undefined ? clampPct(saved.eyeSizePct, 85, 118, defaultEyeSize) : String(defaultEyeSize);
  const browShape = pickFaceSaved<BrowShapeId>('browShape') ?? pickFaceSeeded<BrowShapeId>('browShape', 'bshape');
  const noseStyle =
    pickFaceSaved<NoseStyleId>('noseStyle') ?? pickFaceSeeded<NoseStyleId>('noseStyle', 'nstyle', ['delicate', 'straight', 'button', 'aquiline']);
  const lipFullness =
    pickFaceSaved<LipFullnessId>('lipFullness') ?? pickFaceSeeded<LipFullnessId>('lipFullness', 'lip', ['thin', 'medium', 'full', 'heart']);
  const skinUndertone = pickFaceSaved<SkinUndertoneId>('skinUndertone') ?? DEFAULT_SKIN_UNDERTONE_BY_SKIN[skin] ?? 'neutral';
  const beautyMark =
    pickFaceSaved<BeautyMarkId>('beautyMark') ??
    (/beauty mark|mole/.test(hint) ? 'under-eye' : hash32(`${c.id}|bm`) % 7 === 0 ? 'under-eye' : 'none');
  const scarStyle =
    pickFaceSaved<ScarStyleId>('scarStyle') ??
    (/brow scar/.test(hint) ? 'brow' : /cheek scar/.test(hint) ? 'cheek' : /scar/.test(hint) ? 'cheek' : 'none');
  const makeupStyle =
    pickFaceSaved<MakeupStyleId>('makeupStyle') ??
    (/liner|makeup|glam/.test(hint)
      ? /glam/.test(hint)
        ? 'soft-glam'
        : 'liner'
      : c.pronouns === 'she' && hash32(`${c.id}|mk`) % 3 === 0
        ? 'natural'
        : 'none');

  const defaultFat = DEFAULT_BODY_FAT_BY_PRESET[bodyPreset] ?? '22';
  const defaultTone = DEFAULT_MUSCLE_TONE_BY_PRESET[bodyPreset] ?? '32';
  const bodyFatPct = saved?.bodyFatPct !== undefined ? clampPct(saved.bodyFatPct, 10, 40, Number(defaultFat)) : defaultFat;
  const muscleTonePct = saved?.muscleTonePct !== undefined ? clampPct(saved.muscleTonePct, 0, 100, Number(defaultTone)) : defaultTone;

  return {
    skin,
    hairStyle,
    hairColor,
    eyeColor: pickSaved('eyeColor') ?? pickSeeded('eyeColor', 'eye'),
    expression,
    glasses,
    facialHair,
    earrings: pickSaved('earrings') ?? (hash32(`${c.id}|ear`) % 4 === 0 ? 'hoops' : 'none'),
    freckles: pickSaved('freckles') ?? (/freckl/.test(hint) || hash32(`${c.id}|fr`) % 6 === 0 ? 'light' : 'none'),
    outfitColor: pickSaved('outfitColor') ?? pickSeeded('outfitColor', 'out'),
    backdrop: pickSaved('backdrop') ?? pickSeeded('backdrop', 'bg'),
    bodyPreset,
    heightPct,
    buildPct,
    shoulderPct,
    waistPct,
    chestPct,
    ...(saved?.frameBlendPct !== undefined ? { frameBlendPct: clampPct(saved.frameBlendPct, -100, 100, 0) } : {}),
    ...(saved?.chestContourPct !== undefined ? { chestContourPct: clampPct(saved.chestContourPct, 0, 100, 50) } : {}),
    ...Object.fromEntries(
      rigDimensionKeys
        .filter((k) => saved?.[k] !== undefined)
        .map((k) => {
          const [, min, max, neutral] = rigDimensions[k];
          return [k, clampPct(saved![k], min, max, neutral)];
        }),
    ),
    ...(saved?.ribWidthPct !== undefined ? { ribWidthPct: clampPct(saved.ribWidthPct, -100, 100, 0) } : {}),
    ...(saved?.ribDepthPct !== undefined ? { ribDepthPct: clampPct(saved.ribDepthPct, -100, 100, 0) } : {}),
    ...(saved?.abdominalPct !== undefined ? { abdominalPct: clampPct(saved.abdominalPct, 0, 100, 0) } : {}),
    ...(saved?.bellySoftnessPct !== undefined ? { bellySoftnessPct: clampPct(saved.bellySoftnessPct, 0, 100, 0) } : {}),
    ...(saved?.pectoralPct !== undefined ? { pectoralPct: clampPct(saved.pectoralPct, 0, 100, 0) } : {}),
    hipPct,
    torsoLenPct,
    legLenPct,
    armPct,
    thighPct,
    headPct,
    chestStyle,
    ...Object.fromEntries(garmentHandles.filter(({ key }) => saved?.[key] !== undefined).map(({ key }) => [key, clampPct(saved![key], 0, 100, 0)])),
    topLayer: pickBodySaved('topLayer') ?? 'worn',
    bottomLayer: pickBodySaved('bottomLayer') ?? 'worn',
    shoeLayer: pickBodySaved('shoeLayer') ?? 'worn',
    topStyle,
    bottomStyle,
    bottomColor,
    shoeStyle,
    shoeColor,
    faceArchetype,
    faceShape,
    eyeShape,
    eyeSizePct,
    jawWidthPct: clampPct(saved?.jawWidthPct, 80, 120, defaultJawWidth),
    chinLengthPct: clampPct(saved?.chinLengthPct, 80, 120, defaultChinLen),
    browShape,
    noseStyle,
    lipFullness,
    hairBangs,
    hairBack,
    hairTexture,
    skinUndertone,
    beautyMark,
    scarStyle,
    makeupStyle,
    ...(fingernails ? { fingernails } : {}),
    ...(toenails ? { toenails } : {}),
    bodyFatPct,
    muscleTonePct,
    ...(typeof saved?.dentalAlignment === 'string' ? { dentalAlignment: saved.dentalAlignment as DentalAlignment } : {}),
    ...(typeof saved?.enamelCare === 'string' ? { enamelCare: saved.enamelCare as EnamelCareId } : {}),
    ...(typeof saved?.orthodontics === 'string' ? { orthodontics: saved.orthodontics as OrthodonticStyle } : {}),
    ...(typeof saved?.dentalTeeth === 'string' && saved.dentalTeeth ? { dentalTeeth: saved.dentalTeeth } : {}),
    ...(typeof saved?.speciesModel === 'string' && CHARACTER_SPECIES_OPTIONS.speciesModel.some((o) => o.id === currentSpeciesId(saved.speciesModel as string))
      ? { speciesModel: currentSpeciesId(saved.speciesModel) as SpeciesModelId }
      : {}),
    ...(saved?.spectralArm==='left'||saved?.spectralArm==='right'||saved?.spectralArm==='attached' ? {spectralArm:saved.spectralArm} : {}),
    ...(saved?.boneWardrobe==='bones'||saved?.boneWardrobe==='outfit' ? {boneWardrobe:saved.boneWardrobe} : {}),
    ...(typeof saved?.ghostTouch === 'string' && CHARACTER_SPECIES_OPTIONS.ghostTouch.some((o) => o.id === saved.ghostTouch)
      ? { ghostTouch: saved.ghostTouch as CharacterVisualSpec['ghostTouch'] }
      : {}),
    ...(typeof saved?.motionStyle === 'string' && CHARACTER_SPECIES_OPTIONS.motionStyle.some((o) => o.id === saved.motionStyle)
      ? { motionStyle: saved.motionStyle as CharacterVisualSpec['motionStyle'] }
      : {}),
    ...(typeof saved?.gumColor === 'string' && /^#[0-9a-f]{6}$/i.test(saved.gumColor) ? { gumColor: saved.gumColor.toLowerCase() } : {}),
    ...(saved?.gumChew === 'off' || saved?.gumChew === 'slow' || saved?.gumChew === 'regular' || saved?.gumChew === 'brisk'
      ? { gumChew: saved.gumChew }
      : {}),
    ...(typeof saved?.bubbleGum === 'string' && CHARACTER_SPECIES_OPTIONS.bubbleGum.some((o) => o.id === saved.bubbleGum)
      ? { bubbleGum: saved.bubbleGum as CharacterVisualSpec['bubbleGum'] }
      : {}),
    ...savedMarks(saved),
    ...(typeof saved?.tattooStyle === 'string' && CHARACTER_SPECIES_OPTIONS.tattooStyle.some((o) => o.id === saved.tattooStyle)
      ? { tattooStyle: saved.tattooStyle as CharacterVisualSpec['tattooStyle'] }
      : {}),
    ...(typeof saved?.coatColor === 'string' && CHARACTER_SPECIES_OPTIONS.coatColor.some((o) => o.id === saved.coatColor)
      ? { coatColor: saved.coatColor as CoatColorId }
      : {}),
    ...(typeof saved?.tailStyle === 'string' && CHARACTER_SPECIES_OPTIONS.tailStyle.some((o) => o.id === saved.tailStyle)
      ? { tailStyle: saved.tailStyle as TailStyleId }
      : {}),
    ...(typeof saved?.legStance === 'string' && CHARACTER_SPECIES_OPTIONS.legStance.some((o) => o.id === saved.legStance)
      ? { legStance: saved.legStance as LegStanceId }
      : {}),
    ...(typeof saved?.lowerBody === 'string' ? { lowerBody: saved.lowerBody } : {}),
    ...(typeof saved?.armPairs === 'string' ? { armPairs: saved.armPairs } : {}),
    ...(typeof saved?.wingPairs === 'string' ? { wingPairs: saved.wingPairs } : {}),
    ...(typeof saved?.wingMount === 'string' ? { wingMount: saved.wingMount } : {}),
    ...boneMaterialsOf(saved),
    ...(typeof saved?.surfaceMedium === 'string' ? { surfaceMedium: saved.surfaceMedium } : {}),
    ...(typeof saved?.headMorph === 'string' ? { headMorph: saved.headMorph } : {}),
    ...(typeof saved?.genderPresentation === 'string' ? { genderPresentation: saved.genderPresentation } : {}),
    ...geneticLook,
    ...(typeof saved?.leftArmSlot === 'string' ? { leftArmSlot: saved.leftArmSlot } : {}),
    ...(typeof saved?.rightArmSlot === 'string' ? { rightArmSlot: saved.rightArmSlot } : {}),
    ...(typeof saved?.leftLegSlot === 'string' ? { leftLegSlot: saved.leftLegSlot } : {}),
    ...(typeof saved?.rightLegSlot === 'string' ? { rightLegSlot: saved.rightLegSlot } : {}),
    ...(typeof saved?.handsSlot === 'string' ? { handsSlot: saved.handsSlot } : {}),
    ...(typeof saved?.feetSlot === 'string' ? { feetSlot: saved.feetSlot } : {}),
    ...(typeof saved?.torsoChassisSlot === 'string' ? { torsoChassisSlot: saved.torsoChassisSlot } : {}),
    ...(typeof saved?.spineExoskeletonSlot === 'string' ? { spineExoskeletonSlot: saved.spineExoskeletonSlot } : {}),
    ...(typeof saved?.circulatoryFluidId === 'string' ? { circulatoryFluidId: saved.circulatoryFluidId } : {}),
    ...(typeof saved?.thermoregulationMode === 'string' ? { thermoregulationMode: saved.thermoregulationMode } : {}),
    ...(typeof saved?.internalOrganOverride === 'string' ? { internalOrganOverride: saved.internalOrganOverride } : {}),
    ...readCharacterOptions(saved),
    ...(typeof saved?.repairAbility === 'string' ? { repairAbility: saved.repairAbility } : {}),
    ...(typeof saved?.lungType === 'string' ? { lungType: saved.lungType } : {}),
    ...(typeof saved?.pumpType === 'string' ? { pumpType: saved.pumpType } : {}),
    ...(typeof saved?.abdominalType === 'string' ? { abdominalType: saved.abdominalType } : {}),
    ...(typeof saved?.exchangeModel === 'string' ? { exchangeModel: saved.exchangeModel } : {}),
  };
}

/** Deterministic illustrated SVG bust portrait driven by structured traits, seed and the active art style. */
export function characterPortraitSvg(
  specInput: Partial<CharacterVisualSpec> = {},
  seed = 'player',
  name?: string,
  style: ArtStylePreset = activeArtStyle(),
  opts?: { viewAngle?: RigViewAngle; exprOverride?: string; width?: number; height?: number },
): string {
  return renderUnifiedPortraitSvg(specInput, seed, name, style, opts);
}

// 100% original MIT-licensed procedural SVG illustrations for items, gear, clothes, furniture, vehicles, and websites.
// Zero external assets or model weight licensing ambiguity — instant offline rendering that upgrades seamlessly
// when the player generates or imports raster art via their own connected image model.

import { activeArtStyle, gradeHex, hash32, type ArtStylePreset } from '@lifesim/images';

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

/** Deterministic MIT-licensed procedural SVG illustration for any item, garment, equipment, furniture, or vehicle. */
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

/** Deterministic MIT-licensed procedural SVG editorial hero banner for in-game websites. */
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

/** Deterministic MIT-licensed overhead plated dish SVG fallback for recipes & simple meals. */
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

/** Deterministic MIT-licensed atmospheric backdrop SVG for interactive minigame stations. */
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

/** Deterministic MIT-licensed stylized anatomy plate fallback for BodyMap schemas. */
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

/** Deterministic MIT-licensed emblem SVG fallback for skill trees and exercises. */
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

export interface CharacterVisualSpec {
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
  hipPct?: string;
  torsoLenPct?: string;
  legLenPct?: string;
  armPct?: string;
  thighPct?: string;
  headPct?: string;
  chestStyle?: string;
  topStyle?: string;
  bottomStyle?: string;
  bottomColor?: string;
  shoeStyle?: string;
  shoeColor?: string;
}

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

export const CHARACTER_BODY_OPTIONS: Record<
  'bodyPreset' | 'chestStyle' | 'topStyle' | 'bottomStyle' | 'bottomColor' | 'shoeStyle' | 'shoeColor',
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
  topStyle: [
    { id: 'tee', label: 'Classic Tee' },
    { id: 'hoodie', label: 'Pullover Hoodie' },
    { id: 'jacket', label: 'Open Jacket + Tee' },
    { id: 'sweater', label: 'Knit Sweater' },
    { id: 'tank', label: 'Athletic Tank' },
    { id: 'button-up', label: 'Button-Up Shirt' },
    { id: 'dress', label: 'Midi Dress' },
  ],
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
  ],
  glasses: [
    { id: 'none', label: 'None' },
    { id: 'round', label: 'Round Wire' },
    { id: 'square', label: 'Classic Square' },
    { id: 'sunglasses', label: 'Tinted Shades' },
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
  const skin = swatchOf('skin', spec.skin, '#efc0a1');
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

  const personNoun = opts.pronouns === 'he' ? 'man' : opts.pronouns === 'she' ? 'woman' : 'person';
  const ageStr = opts.age ? `${Math.round(opts.age)}-year-old ` : '';
  const idHint = opts.identityLabel ? ` (${opts.identityLabel.toLowerCase()})` : '';
  parts.push(`${ageStr}${preset}-build ${personNoun}${idHint}`);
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
    if (specInput.topStyle === 'dress') {
      parts.push(`wearing a ${topCol} ${top} and ${shoeCol} ${shoes}`);
    } else {
      parts.push(`wearing a ${topCol} ${top}, ${botCol} ${bot}, and ${shoeCol} ${shoes}`);
    }
  }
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
    else expression = pickSeeded('expression', 'expr');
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

  let topStyle = pickBodySaved('topStyle');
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

  return {
    skin: pickSaved('skin') ?? pickSeeded('skin', 'skin'),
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
    hipPct,
    torsoLenPct,
    legLenPct,
    armPct,
    thighPct,
    headPct,
    chestStyle,
    topStyle,
    bottomStyle,
    bottomColor,
    shoeStyle,
    shoeColor,
  };
}

/** Deterministic MIT-licensed illustrated SVG bust portrait driven by structured traits, seed and the active art style. */
export function characterPortraitSvg(
  specInput: Partial<CharacterVisualSpec> = {},
  seed = 'player',
  name?: string,
  style: ArtStylePreset = activeArtStyle(),
): string {
  const base = visualSpecFromCharacter({ id: seed, name, flags: { visualLook: specInput } });
  const spec = { ...base, ...specInput };
  const pal = resolveVisualPalette(spec);
  const R = style.render;
  const skin = pal.skin;
  const skinShadow = pal.skinShade;
  const skinDeep = shadeHex(skinShadow, 0.8);
  const hair = pal.hair;
  const hairHi = pal.hairHighlight;
  const hairDark = shadeHex(hair, 0.68);
  const eyes = pal.eyeColor;
  const shirt = pal.top;
  const shirtShadow = pal.topAccent;
  const bg = gradeHex(pal.backdrop, R);
  const bg2 = gradeHex(shadeHex(pal.backdrop, 1.36), R);
  const line = R.lineColor;
  const lw = (w: number) => Math.max(0.6, w * R.line).toFixed(2);
  const gid = `pt${hash32(`${seed}|${style.id}|${JSON.stringify(spec)}`).toString(36)}`;

  // Atmospheric backdrop: sunlit window glow, studio falloff, painterly wash or editorial seamless.
  let backdrop = `<rect width="240" height="240" rx="22" fill="url(#${gid}-bg)"/>`;
  if (R.backdrop === 'sunlit') {
    backdrop += `<circle cx="188" cy="46" r="70" fill="url(#${gid}-sun)"/>
    <g fill="#fff6dc" opacity="0.16"><circle cx="38" cy="58" r="9"/><circle cx="60" cy="30" r="5"/><circle cx="206" cy="132" r="7"/><circle cx="24" cy="150" r="5"/></g>
    <path d="M150 0 L240 0 L240 120 Z" fill="#fff2cf" opacity="0.07"/>`;
  } else if (R.backdrop === 'painterly') {
    backdrop += `<g opacity="0.22"><path d="M0 70 Q60 40 120 66 T240 58 L240 0 L0 0 Z" fill="${shadeHex(bg, 1.5)}"/><path d="M0 170 Q70 150 130 172 T240 160 L240 240 L0 240 Z" fill="${shadeHex(bg, 0.7)}"/></g>`;
  } else if (R.backdrop === 'editorial') {
    backdrop += `<ellipse cx="120" cy="100" rx="120" ry="96" fill="#ffffff" opacity="0.07"/>`;
  } else {
    backdrop += `<circle cx="120" cy="108" r="78" fill="#ffffff" opacity="0.07"/>`;
  }
  const grain =
    R.texture > 0 ? `<rect width="240" height="240" rx="22" filter="url(#${gid}-grain)" opacity="${(R.texture * 0.35).toFixed(2)}"/>` : '';

  // Tapered lock (root width w, pointed tip).
  const lock = (rx: number, ry: number, tx: number, ty: number, w: number, bend: number, fill = hair) =>
    `<path d="M${rx - w / 2} ${ry} Q${(rx + tx) / 2 + bend - w * 0.3} ${(ry + ty) / 2} ${tx} ${ty} Q${(rx + tx) / 2 + bend + w * 0.35} ${(ry + ty) / 2} ${rx + w / 2} ${ry} Z" fill="${fill}"/>`;
  const scallop = (cx: number, cy: number, rx: number, ry: number, lobes: number, fill: string, from = 0, to = Math.PI * 2, op = 1) => {
    let d = '';
    let prev: [number, number] | null = null;
    for (let i = 0; i <= lobes; i++) {
      const t = from + ((to - from) * i) / lobes;
      const p: [number, number] = [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
      if (!prev) d = `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      else {
        const r = Math.hypot(p[0] - prev[0], p[1] - prev[1]) * 0.56;
        d += ` A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      }
      prev = p;
    }
    return `<path d="${d} Z" fill="${fill}" opacity="${op}"/>`;
  };
  const sheen =
    R.hairSheen > 0
      ? `<path d="M80 66 Q118 48 160 64" stroke="${hairHi}" stroke-width="5" stroke-linecap="round" fill="none" opacity="${(0.22 + R.hairSheen * 0.4).toFixed(2)}"/><path d="M98 58 Q120 52 140 57" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity="${(R.hairSheen * 0.35).toFixed(2)}"/>`
      : '';
  let strands = '';
  for (let i = 0; i < R.hairStrands; i++) {
    const t = (i + 0.5) / Math.max(1, R.hairStrands) - 0.5;
    strands += `<path d="M${(120 + t * 30).toFixed(1)} 50 Q${(120 + t * 96).toFixed(1)} 62 ${(120 + t * 120).toFixed(1)} 84" stroke="${hairDark}" stroke-width="1.1" fill="none" opacity="0.38" stroke-linecap="round"/>`;
  }
  const crown = (dip: number) => `<path d="M64 104 C60 44 180 44 176 104 C164 ${74 + dip} 76 ${74 + dip} 64 104 Z" fill="${hair}"/>`;
  const bangs = (tip: number) =>
    lock(88, 70, 84, tip, 18, -3) +
    lock(110, 66, 106, tip + 4, 20, -1) +
    lock(132, 66, 134, tip + 2, 20, 2) +
    lock(154, 70, 160, tip - 2, 17, 3) +
    `<path d="M108 70 L107 ${tip}" stroke="${hairDark}" stroke-width="1.2" opacity="0.4"/><path d="M144 70 L148 ${tip - 2}" stroke="${hairDark}" stroke-width="1.2" opacity="0.4"/>`;

  let hairBack = '';
  let hairFront = '';
  switch (spec.hairStyle) {
    case 'long':
      hairBack = `<path d="M54 95 C44 140 42 186 50 222 L74 210 L92 226 L120 212 L148 226 L166 210 L190 222 C198 186 196 140 186 95 C176 48 64 48 54 95 Z" fill="${hair}"/><path d="M84 150 Q120 170 156 150 L160 210 L80 210 Z" fill="${hairDark}" opacity="0.4"/>`;
      hairFront = crown(-4) + strands + lock(70, 96, 68, 176, 13, -2) + lock(170, 96, 172, 176, 13, 2) + bangs(98) + sheen;
      break;
    case 'wavy':
      hairBack = `<path d="M56 96 C40 126 54 150 44 176 Q58 190 78 182 Q98 192 120 184 Q142 192 162 182 Q182 190 196 176 C186 150 200 126 184 96 C176 46 64 46 56 96 Z" fill="${hair}"/><path d="M80 150 Q120 168 160 150 L158 178 L82 178 Z" fill="${hairDark}" opacity="0.38"/>`;
      hairFront = crown(-4) + strands + lock(70, 98, 64, 162, 13, -6) + lock(170, 98, 176, 162, 13, 6) + bangs(100) + sheen;
      break;
    case 'curly':
      hairBack = scallop(120, 104, 72, 70, 16, hair) + scallop(120, 120, 58, 52, 10, hairDark, Math.PI * 0.05, Math.PI * 0.95, 0.4);
      hairFront =
        scallop(120, 74, 56, 24, 9, hair, Math.PI * 0.98, Math.PI * 2.02) +
        scallop(118, 64, 36, 14, 6, shadeHex(hair, 1.2), 0, Math.PI * 2, 0.3 + R.hairSheen * 0.25);
      break;
    case 'bob':
      hairBack = `<path d="M58 94 C48 130 52 166 70 176 Q78 168 90 170 L150 170 Q162 168 170 176 C188 166 192 130 182 94 C174 48 66 48 58 94 Z" fill="${hair}"/>`;
      hairFront = crown(-4) + strands + lock(70, 98, 74, 166, 14, -2) + lock(170, 98, 166, 166, 14, 2) + bangs(102) + sheen;
      break;
    case 'bun':
      hairBack = `<circle cx="120" cy="36" r="23" fill="${hair}"/><path d="M102 30 Q120 16 138 34" stroke="${hairDark}" stroke-width="2.2" fill="none" opacity="0.6"/><path d="M104 44 Q122 30 140 46" stroke="${hairDark}" stroke-width="2" fill="none" opacity="0.5"/><ellipse cx="114" cy="28" rx="8" ry="4" fill="${hairHi}" opacity="${(0.15 + R.hairSheen * 0.3).toFixed(2)}"/>`;
      hairFront = crown(-8) + strands + sheen + lock(70, 96, 72, 128, 8, -1) + lock(170, 96, 168, 128, 8, 1);
      break;
    case 'braids': {
      let plaits = '';
      for (const x of [68, 172]) {
        for (let i = 0; i < 8; i++) {
          const k = 1 - i * 0.05;
          const px = x + (i % 2 ? 3 : -3) * (x < 120 ? 1 : -1);
          plaits += `<ellipse cx="${px}" cy="${118 + i * 13}" rx="${(9 * k).toFixed(1)}" ry="${(7 * k).toFixed(1)}" transform="rotate(${(i % 2 ? 28 : -28) * (x < 120 ? 1 : -1)} ${px} ${118 + i * 13})" fill="${hair}" stroke="${hairDark}" stroke-width="1.4"/>`;
        }
        plaits += `<rect x="${x - 6}" y="216" width="12" height="5" rx="2.5" fill="${hairHi}"/>`;
      }
      hairBack = plaits;
      hairFront = crown(-6) + `<path d="M120 50 L120 76" stroke="${hairDark}" stroke-width="2" opacity="0.7"/>` + strands + sheen;
      break;
    }
    case 'buzz':
      hairFront = `<path d="M68 98 C70 54 170 54 172 98 C156 78 84 78 68 98 Z" fill="${hair}" opacity="0.78"/><path d="M84 66 Q120 54 156 66" stroke="${hairHi}" stroke-width="3" fill="none" opacity="${(0.15 + R.hairSheen * 0.2).toFixed(2)}" stroke-linecap="round"/>`;
      break;
    case 'side-part':
      hairFront =
        crown(-2) +
        `<path d="M96 52 C140 46 184 70 178 108 C164 84 136 78 98 80 Z" fill="${hair}"/>` +
        lock(150, 76, 166, 118, 22, 5) +
        `<path d="M96 52 L92 78" stroke="${hairDark}" stroke-width="1.6" opacity="0.7"/>` +
        strands +
        sheen;
      break;
    default: // 'short'
      hairFront = crown(-2) + strands + lock(70, 96, 72, 116, 8, -1) + lock(170, 96, 168, 116, 8, 1) + bangs(90) + sheen;
      break;
  }

  // Jaw path shared by head fill, face-shading clip and beard.
  const headD = 'M72 106 C72 66 168 66 168 106 C168 136 154 158 136 166 Q128 171 120 171 Q112 171 104 166 C86 158 72 136 72 106 Z';

  let facialHairSvg = '';
  if (spec.facialHair === 'stubble') {
    facialHairSvg = `<path d="M80 132 C84 166 104 174 120 174 C136 174 156 166 160 132 C150 156 90 156 80 132 Z" fill="${hair}" opacity="0.22"/>`;
  } else if (spec.facialHair === 'beard' || spec.facialHair === 'full-beard') {
    facialHairSvg = `<path d="M74 118 C76 162 98 180 120 180 C142 180 164 162 166 118 C156 140 140 144 120 144 C100 144 84 140 74 118 Z" fill="${hair}"/>
      <path d="M100 176 Q120 182 140 176" stroke="${hairHi}" stroke-width="2" fill="none" opacity="0.3"/>
      <path d="M104 146 Q120 140 136 146" stroke="${skinShadow}" stroke-width="2" fill="none"/>`;
  } else if (spec.facialHair === 'mustache') {
    facialHairSvg = `<path d="M100 140 Q112 133 120 138 Q128 133 140 140 Q128 144 120 141 Q112 144 100 140 Z" fill="${hair}"/>`;
  }

  const lip = shadeHex(skinShadow, 0.6);
  let mouthSvg = '';
  if (spec.expression === 'warm') {
    mouthSvg = `<path d="M106 146 Q120 158 134 146" fill="none" stroke="${lip}" stroke-width="3" stroke-linecap="round"/><path d="M109 147 Q120 154 131 147 Z" fill="#fffaf6"/><path d="M114 157 Q120 159 126 157" stroke="${skinDeep}" stroke-width="1.6" fill="none" opacity="0.4"/>`;
  } else if (spec.expression === 'smirk') {
    mouthSvg = `<path d="M108 149 Q124 152 135 144" fill="none" stroke="${lip}" stroke-width="2.8" stroke-linecap="round"/>`;
  } else if (spec.expression === 'focused') {
    mouthSvg = `<line x1="110" y1="148" x2="130" y2="148" stroke="${lip}" stroke-width="2.6" stroke-linecap="round"/>`;
  } else {
    mouthSvg = `<path d="M108 147 Q120 154 132 147" fill="none" stroke="${lip}" stroke-width="2.6" stroke-linecap="round"/><path d="M114 156 Q120 158 126 156" stroke="${skinDeep}" stroke-width="1.6" fill="none" opacity="0.4"/>`;
  }

  // Multi-layer eyes: almond sclera, dual-tone iris, pupil, catchlights, lash arch with outer flick, lid crease.
  const es = R.eyeScale;
  const eye = (ex: number, side: number) => {
    const w = 10 * es;
    const h = 7 * es;
    const o = side;
    const ox = ex + o * w;
    const ix = ex - o * w;
    const oy = 110;
    const sclera = `M${ix} 113 C${ex - o * w * 0.45} ${113 - h * 1.25} ${ex + o * w * 0.55} ${113 - h * 1.22} ${ox} ${oy} C${ex + o * w * 0.5} ${113 + h * 0.9} ${ex - o * w * 0.5} ${113 + h * 0.92} ${ix} 113 Z`;
    const irisR = h * 0.98;
    const cid = `${gid}-e${side < 0 ? 'l' : 'r'}`;
    const lashW = (1.6 + R.lashes * 2).toFixed(2);
    const iris = R.irisGradient ? `url(#${gid}-iris)` : eyes;
    return `<clipPath id="${cid}"><path d="${sclera}"/></clipPath>
      <path d="${sclera}" fill="#fbf7f2"/>
      <g clip-path="url(#${cid})">
        <circle cx="${ex}" cy="113.5" r="${irisR.toFixed(2)}" fill="${iris}"/>
        <circle cx="${ex}" cy="113.5" r="${irisR.toFixed(2)}" fill="none" stroke="${shadeHex(eyes, 0.4)}" stroke-width="0.9"/>
        <circle cx="${ex}" cy="114" r="${(irisR * 0.45).toFixed(2)}" fill="#14111a"/>
        <ellipse cx="${ex}" cy="${113 - h * 0.95}" rx="${w * 1.3}" ry="${h * 0.55}" fill="#3a2a35" opacity="0.22"/>
        <circle cx="${(ex - irisR * 0.36).toFixed(1)}" cy="${(113.5 - irisR * 0.38).toFixed(1)}" r="${(irisR * 0.3).toFixed(2)}" fill="#ffffff" opacity="0.94"/>
        ${R.catchlights === 2 ? `<circle cx="${(ex + irisR * 0.4).toFixed(1)}" cy="${(113.5 + irisR * 0.42).toFixed(1)}" r="${(irisR * 0.15).toFixed(2)}" fill="#ffffff" opacity="0.75"/>` : ''}
      </g>
      <path d="M${ix - o} 113.5 C${ex - o * w * 0.45} ${113 - h * 1.4} ${ex + o * w * 0.6} ${113 - h * 1.38} ${ox + o * 2} ${oy - 0.4} L${ox + o * (3 + R.lashes * 3)} ${oy - 2.6 - R.lashes * 2}" fill="none" stroke="${line}" stroke-width="${lashW}" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M${ex - o * w * 0.4} ${113 + h * 0.84} Q${ex + o * w * 0.3} ${113 + h * 0.96} ${ox - o} ${oy + 2.4}" fill="none" stroke="${line}" stroke-width="1" opacity="0.4" stroke-linecap="round"/>
      <path d="M${ex - o * w * 0.6} ${113 - h * 1.5} Q${ex + o * w * 0.2} ${113 - h * 1.85} ${ex + o * w * 0.95} ${113 - h * 1.1}" fill="none" stroke="${skinDeep}" stroke-width="1.2" opacity="${(0.25 + R.shading * 0.3).toFixed(2)}" stroke-linecap="round"/>`;
  };

  const browY = spec.expression === 'focused' ? 100 : 97;
  const brow = (ix: number, ox: number) =>
    `<path d="M${ix} ${browY + 2} Q${(ix + ox) / 2} ${browY - 5} ${ox} ${browY} Q${(ix + ox) / 2} ${browY - 2} ${ix} ${browY + 5} Z" fill="${shadeHex(hair, 0.85)}"/>`;

  const noseSvg =
    R.nose === 'dot'
      ? `<ellipse cx="121" cy="130" rx="2.6" ry="1.5" fill="${skinDeep}" opacity="0.5"/>`
      : R.nose === 'shaded'
        ? `<path d="M121 116 Q126 126 123 131 Q119 133 115 131" fill="none" stroke="${skinDeep}" stroke-width="2.2" stroke-linecap="round" opacity="0.75"/><circle cx="119" cy="127" r="1.6" fill="#ffffff" opacity="0.32"/>`
        : `<path d="M120 112 L123 128 M114 131 Q120 135 127 131" fill="none" stroke="${skinDeep}" stroke-width="2.2" stroke-linecap="round" opacity="0.7"/>`;

  const glassesSvg =
    spec.glasses === 'round'
      ? `<g fill="rgba(220,235,255,0.08)" stroke="#d9c28c" stroke-width="2.6"><circle cx="98" cy="112" r="${(14 * Math.max(1, es * 0.92)).toFixed(1)}"/><circle cx="142" cy="112" r="${(14 * Math.max(1, es * 0.92)).toFixed(1)}"/><line x1="112" y1="112" x2="128" y2="112"/></g>`
      : spec.glasses === 'square'
        ? `<g fill="rgba(220,235,255,0.07)" stroke="#222834" stroke-width="3"><rect x="80" y="99" width="36" height="25" rx="5"/><rect x="124" y="99" width="36" height="25" rx="5"/><line x1="116" y1="110" x2="124" y2="110"/></g>`
        : spec.glasses === 'sunglasses'
          ? `<g stroke="#11151c" stroke-width="2.6"><path d="M79 100 H117 Q118 126 98 126 Q78 126 79 100 Z" fill="url(#${gid}-lens)"/><path d="M123 100 H161 Q162 126 142 126 Q122 126 123 100 Z" fill="url(#${gid}-lens)"/><line x1="117" y1="104" x2="123" y2="104"/></g><path d="M86 106 L98 106 M130 106 L142 106" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.5"/>`
          : '';

  const earringsSvg =
    spec.earrings === 'studs'
      ? `<circle cx="68" cy="126" r="3" fill="#f3d27a"/><circle cx="172" cy="126" r="3" fill="#f3d27a"/>`
      : spec.earrings === 'hoops'
        ? `<circle cx="67" cy="131" r="6.5" fill="none" stroke="#f0c46a" stroke-width="2.4"/><circle cx="173" cy="131" r="6.5" fill="none" stroke="#f0c46a" stroke-width="2.4"/>`
        : '';

  const frecklesSvg =
    spec.freckles === 'light'
      ? `<g fill="#8f533a" opacity="0.42"><circle cx="88" cy="126" r="1.4"/><circle cx="94" cy="129" r="1.3"/><circle cx="84" cy="131" r="1.2"/><circle cx="152" cy="126" r="1.4"/><circle cx="146" cy="129" r="1.3"/><circle cx="156" cy="131" r="1.2"/></g>`
      : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240" data-art-style="${style.id}">
    <defs>
      <radialGradient id="${gid}-bg" cx="50%" cy="38%" r="72%">
        <stop offset="0%" stop-color="${bg2}"/>
        <stop offset="100%" stop-color="${bg}"/>
      </radialGradient>
      <radialGradient id="${gid}-sun" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff1c8" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#fff1c8" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${gid}-skin" x1="0.2" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stop-color="${skin}"/>
        <stop offset="100%" stop-color="${skinShadow}"/>
      </linearGradient>
      <linearGradient id="${gid}-iris" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${shadeHex(eyes, 0.45)}"/>
        <stop offset="55%" stop-color="${eyes}"/>
        <stop offset="100%" stop-color="${shadeHex(eyes, 1.5)}"/>
      </linearGradient>
      <linearGradient id="${gid}-lens" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10151e" stop-opacity="0.95"/>
        <stop offset="100%" stop-color="#3d4c60" stop-opacity="0.85"/>
      </linearGradient>
      <clipPath id="${gid}-face"><path d="${headD}"/></clipPath>
      ${R.texture > 0 ? `<filter id="${gid}-grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${hash32(seed) % 97}"/><feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0.6 0"/></filter>` : ''}
    </defs>
    ${backdrop}
    ${hairBack}
    <!-- Shoulders & collar matching topStyle -->
    ${
      spec.topStyle === 'tank'
        ? `<path d="M58 240 L68 192 L92 188 L100 240 Z M182 240 L172 192 L148 188 L140 240 Z M86 196 L154 196 L160 240 H80 Z" fill="${shirt}"/>`
        : spec.topStyle === 'hoodie'
          ? `<path d="M40 240 C44 196 76 184 120 184 C164 184 196 196 200 240 Z" fill="${shirt}"/><path d="M84 186 Q120 218 156 186" fill="none" stroke="${shirtShadow}" stroke-width="6" stroke-linecap="round"/><line x1="110" y1="202" x2="108" y2="228" stroke="#e5e7eb" stroke-width="2.4" stroke-linecap="round"/><line x1="130" y1="202" x2="132" y2="228" stroke="#e5e7eb" stroke-width="2.4" stroke-linecap="round"/>`
          : spec.topStyle === 'jacket'
            ? `<path d="M40 240 C44 196 76 184 120 184 C164 184 196 196 200 240 Z" fill="${shirt}"/><path d="M96 186 L120 240 L144 186 Z" fill="#ece8e1" opacity="0.92"/><path d="M88 186 L108 228 M152 186 L132 228" stroke="${shirtShadow}" stroke-width="4" stroke-linecap="round"/>`
            : spec.topStyle === 'button-up'
              ? `<path d="M40 240 C44 196 76 184 120 184 C164 184 196 196 200 240 Z" fill="${shirt}"/><polygon points="94,185 118,206 104,210" fill="${shirtShadow}"/><polygon points="146,185 122,206 136,210" fill="${shirtShadow}"/><line x1="120" y1="204" x2="120" y2="240" stroke="${shirtShadow}" stroke-width="2.5"/><g fill="${shadeHex(shirt, 1.5)}"><circle cx="122.5" cy="216" r="1.8"/><circle cx="122.5" cy="230" r="1.8"/></g>`
              : `<path d="M40 240 C44 196 76 184 120 184 C164 184 196 196 200 240 Z" fill="${shirt}"/><path d="M90 185 L120 208 L150 185" fill="none" stroke="${shirtShadow}" stroke-width="4" stroke-linejoin="round"/>`
    }
    <path d="M150 190 C176 196 194 210 200 240 L170 240 C168 222 162 206 150 190 Z" fill="${shirtShadow}" opacity="${(R.shading * 0.45).toFixed(2)}"/>
    <!-- Neck, collarbone shading & chin cast shadow -->
    <path d="M103 152 L137 152 L139 190 Q120 198 101 190 Z" fill="${skin}"/>
    <path d="M128 152 L137 152 L139 190 Q132 193 126 192 Z" fill="${skinShadow}" opacity="${(0.3 + R.shading * 0.4).toFixed(2)}"/>
    <path d="M100 164 Q120 182 140 164 L140 160 L100 160 Z" fill="${skinDeep}" opacity="${(0.2 + R.shading * 0.35).toFixed(2)}"/>
    <!-- Ears -->
    <ellipse cx="70" cy="116" rx="8" ry="13" fill="${skinShadow}" stroke="${line}" stroke-width="${lw(1)}" stroke-opacity="0.35"/>
    <ellipse cx="170" cy="116" rx="8" ry="13" fill="${skinShadow}" stroke="${line}" stroke-width="${lw(1)}" stroke-opacity="0.35"/>
    <path d="M68 108 Q64 116 69 124 M172 108 Q176 116 171 124" stroke="${skinDeep}" stroke-width="1.6" fill="none" opacity="0.6"/>
    ${earringsSvg}
    <!-- Head: contoured cranium, cheekbones, jaw & chin with form shading -->
    <path d="${headD}" fill="url(#${gid}-skin)" stroke="${line}" stroke-width="${lw(1.6)}" stroke-opacity="0.45"/>
    <g clip-path="url(#${gid}-face)">
      <path d="M168 92 C170 126 158 156 124 174" stroke="${skinDeep}" stroke-width="${R.cel ? 12 : 16}" fill="none" opacity="${(R.shading * (R.cel ? 0.4 : 0.26)).toFixed(2)}"/>
      <path d="M165 100 C166 128 156 152 130 168" stroke="${R.rimColor}" stroke-width="2.2" fill="none" opacity="${(R.rimLight * 0.55).toFixed(2)}"/>
      <path d="M68 86 Q120 98 172 86" stroke="${skinDeep}" stroke-width="10" fill="none" opacity="${spec.hairStyle === 'buzz' ? 0 : (R.shading * 0.2).toFixed(2)}"/>
    </g>
    <!-- Cheek warmth -->
    <ellipse cx="90" cy="130" rx="11" ry="6" fill="#e07068" opacity="${(0.08 + R.blush * 0.22).toFixed(2)}"/>
    <ellipse cx="150" cy="130" rx="11" ry="6" fill="#e07068" opacity="${(0.08 + R.blush * 0.22).toFixed(2)}"/>
    ${frecklesSvg}
    <!-- Brows & layered eyes -->
    ${brow(84, 110)}
    ${brow(156, 130)}
    ${eye(98, -1)}
    ${eye(142, 1)}
    ${noseSvg}
    ${facialHairSvg}
    ${mouthSvg}
    ${hairFront}
    ${glassesSvg}
    ${grain}
  </svg>`;
  return svgUrl(svg);
}

// Visual Pack Studio templates & optional AI-assisted item/pack drafting (with full offline fallback).

import { buildAiContinuityContext } from '@lifesim/mod-core-life';
import type { Content, Game } from '@lifesim/engine';
import { providerFor, type JsonSchema } from '@lifesim/mod-ai';

export type StudioKind =
  | 'garment'
  | 'equipment'
  | 'furniture'
  | 'vehicle'
  | 'attribute'
  | 'trait'
  | 'condition'
  | 'currency'
  | 'security'
  | 'website'
  | 'worldProfile'
  | 'business'
  | 'mediaChannel'
  | 'movieReel'
  | 'civicLaw';

export interface StudioDraftResult {
  kind: StudioKind;
  entry: Record<string, unknown>;
  source: 'ai' | 'offline';
  note: string;
}

export function slugify(text: string, fallback = 'custom-item'): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

export function blankPackTemplate(id = 'my-catalog', name = 'My Custom Catalog') {
  return {
    format: 'lifesim-pack',
    id: slugify(id, 'my-catalog'),
    name: name.trim() || 'My Custom Catalog',
    version: '0.1.0',
    description: 'Custom garments, equipment, furniture, vehicles, attributes, traits, states, and character presets.',
    requires: { 'core-life': '^0.3.0' },
    garments: [] as Record<string, unknown>[],
    equipment: [] as Record<string, unknown>[],
    furniture: [] as Record<string, unknown>[],
    vehicles: [] as Record<string, unknown>[],
    attributes: [] as Record<string, unknown>[],
    traits: [] as Record<string, unknown>[],
    conditions: [] as Record<string, unknown>[],
    currencies: [] as Record<string, unknown>[],
    securities: [] as Record<string, unknown>[],
    websites: [] as Record<string, unknown>[],
    characterPresets: [] as Record<string, unknown>[],
    businesses: [] as Record<string, unknown>[],
    laws: [] as Record<string, unknown>[],
    mediaChannels: [] as Record<string, unknown>[],
    movieReels: [] as Record<string, unknown>[],
  };
}

export function draftPackEntryOffline(prompt: string, kind: StudioKind, packId: string): StudioDraftResult {
  const clean = prompt.trim() || `Custom ${kind}`;
  const priceMatch = /(?:€|\$|£|eur\s*)(\d{1,5})\b/i.exec(clean);
  const price = priceMatch ? Number(priceMatch[1]) : kind === 'vehicle' ? 420 : kind === 'furniture' ? 120 : kind === 'equipment' ? 85 : 48;
  const label =
    clean
      .replace(/(?:€|\$|£)\d+/g, '')
      .replace(/^(a|an|add|create|make)\s+/i, '')
      .trim()
      .slice(0, 42)
      .replace(/^./, (c) => c.toUpperCase()) || `Custom ${kind}`;
  const id = `${packId}.${slugify(label, kind)}`;
  const rain = /rain|waterproof|umbrella|coat|parka|boot/i.test(clean);
  const cold = /winter|warm|wool|coat|knit|sweater|beanie|fleece/i.test(clean);

  if (kind === 'garment') {
    const slot = /coat|jacket|parka|cloak|hoodie/i.test(clean)
      ? 'outerwear'
      : /boot|shoe|sneaker/i.test(clean)
        ? 'footwear'
        : /jean|pant|trouser|chino|skirt/i.test(clean)
          ? 'bottom'
          : /watch|hat|beanie|ring|glasses|scarf|bag/i.test(clean)
            ? 'accessory'
            : 'top';
    const weatherProtection = [...(rain ? ['rain'] : []), ...(cold ? ['cold'] : [])];
    return {
      kind,
      source: 'offline',
      note: 'Drafted garment offline from your description. Edit any field below.',
      entry: {
        id,
        slot,
        label,
        wear: `a ${label.toLowerCase()}`,
        price,
        description: clean,
        fits: { social: 0.04, ...(/smart|suit|blazer|tailored|coat|watch/i.test(clean) ? { interview: 0.08 } : {}) },
        ...(weatherProtection.length ? { weatherProtection } : {}),
      },
    };
  }
  if (kind === 'equipment') {
    const slot = /laptop|phone|tablet|synth|camera/i.test(clean)
      ? 'tech'
      : /guitar|paint|sketch|book|camera/i.test(clean)
        ? 'hobby'
        : /espresso|coffee|kettle|blender/i.test(clean)
          ? 'appliance'
          : 'carry';
    const unlocksTags = [
      ...(/laptop|freelance|code/i.test(clean) ? ['can:freelance'] : []),
      ...(/camera|photo/i.test(clean) ? ['can:photograph'] : []),
      ...(/guitar|music|instrument/i.test(clean) ? ['can:busk'] : []),
      ...(/espresso|coffee/i.test(clean) ? ['can:brew-coffee'] : []),
    ];
    return {
      kind,
      source: 'offline',
      note: 'Drafted equipment offline from your description. Edit any field below.',
      entry: {
        id,
        label,
        slot,
        price,
        soldAt: 'gear',
        description: clean,
        resaleRatio: 0.55,
        effects: {
          ...(unlocksTags.length ? { unlocksTags } : {}),
          ...(rain ? { weatherProtection: ['rain'] } : {}),
          ...(/gym|fitness|weight/i.test(clean) ? { skillMultipliers: { 'skill.fitness': 1.2 } } : {}),
        },
      },
    };
  }
  if (kind === 'furniture') {
    const slot = /bed|mattress|futon/i.test(clean)
      ? 'bed'
      : /desk|table/i.test(clean)
        ? 'desk'
        : /sofa|couch|chair/i.test(clean)
          ? 'seat'
          : /stove|cook|pan|kitchen/i.test(clean)
            ? 'kitchen'
            : /lamp|light/i.test(clean)
              ? 'lighting'
              : /shelf|cabinet|wardrobe/i.test(clean)
                ? 'storage'
                : 'decor';
    return {
      kind,
      source: 'offline',
      note: 'Drafted furniture offline from your description. Edit any field below.',
      entry: {
        id,
        slot,
        label,
        name: `a ${label.toLowerCase()}`,
        price,
        description: clean,
        ...(slot === 'bed' ? { sleep: 1.35 } : {}),
        ...(slot === 'seat' ? { tv: 1.3 } : {}),
        ...(slot === 'kitchen' ? { mealBonus: 1.15 } : {}),
        ...(slot === 'desk' ? { skillBonus: { 'skill.computing': 1.2 } } : {}),
        decor: slot === 'decor' ? 2 : 1,
      },
    };
  }
  if (kind === 'attribute') {
    return {
      kind,
      source: 'offline',
      note: 'Drafted core attribute offline. Edit bounds, boosted skills, or impression weights below.',
      entry: {
        id,
        label,
        initial: 50,
        min: 0,
        max: 100,
        category: 'Core',
        description: clean,
        boostsSkills: /magic|arcana|tech|compute|study|wit/i.test(clean)
          ? ['skill.computing']
          : /brawn|strength|stamina|athletic/i.test(clean)
            ? ['skill.fitness']
            : ['skill.charisma'],
        impressions: { social: 0.05 },
      },
    };
  }
  if (kind === 'trait') {
    const habit = /habit|routine|regular|owl|buff/i.test(clean);
    return {
      kind,
      source: 'offline',
      note: 'Drafted trait offline. Tune stat multipliers, impressions, or habit kind below.',
      entry: {
        id,
        label,
        kind: habit ? 'habit' : 'personality',
        description: clean,
        gains: { 'skill.charisma': 1.15 },
        impressions: { social: 0.04 },
        ...(habit ? { habitRule: 'Earned through repeated play.' } : {}),
      },
    };
  }
  if (kind === 'currency') {
    const symMatch = /([€$£¥₡]|gp|cr|usd|eur)/i.exec(clean);
    const symbol = symMatch ? symMatch[1]! : '₡';
    const isSuffix = /^(gp|cr)$/i.test(symbol);
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom currency offline. Adjust symbol, decimals, and exchange scale below.',
      entry: {
        id,
        name: label,
        code: slugify(label, 'CUR').replace(/-/g, '').toUpperCase().slice(0, 4),
        symbol,
        position: isSuffix ? 'suffix' : 'prefix',
        decimals: isSuffix || symbol === '¥' || symbol === '₡' ? 0 : 2,
        ...(isSuffix ? { space: true } : {}),
        exchangeScale: symbol === '¥' ? 150 : 1,
      },
    };
  }
  if (kind === 'security') {
    const ticker = slugify(label, 'STK').replace(/-/g, '').toUpperCase().slice(0, 5);
    return {
      kind,
      source: 'offline',
      note: 'Drafted tradable security offline. Adjust ticker, base price, volatility, and dividend yield below.',
      entry: {
        id,
        ticker,
        name: label,
        sector: /tech|cyber|ai|cloud|soft/i.test(clean)
          ? 'tech'
          : /bond|gov|treasury/i.test(clean)
            ? 'bonds'
            : /energy|solar|wind|grid/i.test(clean)
              ? 'energy'
              : /bio|med|health/i.test(clean)
                ? 'health'
                : 'consumer',
        basePrice: price || 60,
        volatility: 0.035,
        drift: 0.09,
        dividendYield: 0.02,
        description: clean,
      },
    };
  }
  if (kind === 'website') {
    const domain = `${slugify(label, 'site').slice(0, 18)}.local`;
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom website offline. Add or edit articles below.',
      entry: {
        id,
        domain,
        title: label,
        category: 'Community',
        tagline: clean,
        articles: [{ title: `Welcome to ${label}`, body: clean, tag: 'Featured' }],
      },
    };
  }
  if (kind === 'worldProfile') {
    const eraFamily = /arcane|magic|fey/i.test(clean)
      ? 'arcane'
      : /space|orbit|sci-?fi|solar|cyber/i.test(clean)
        ? 'scifi'
        : /medieval|feudal|village/i.test(clean)
          ? 'medieval'
          : /steam|industrial|victorian/i.test(clean)
            ? 'industrial'
            : 'modern';
    return {
      kind,
      source: 'offline',
      note: 'Drafted WorldProfile override offline. Customize vocabulary, capabilities, and atmosphere.',
      entry: { id, eraFamily, label, packId },
    };
  }
  if (kind === 'business') {
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom business template offline.',
      entry: { id, kind: 'shopfront', label, buyPrice: price || 720, leaseDaily: 32, tags: ['market'], adultOnly: false },
    };
  }
  if (kind === 'civicLaw') {
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom civic council law offline.',
      entry: {
        id,
        label,
        about: clean,
        usual: 'balanced',
        adultOnly: false,
        choices: [
          { id: 'balanced', label: 'Balanced', says: `${label} follows standard rules` },
          { id: 'strict', label: 'Strict', says: `${label} is strictly enforced` },
        ],
      },
    };
  }
  if (kind === 'mediaChannel') {
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom broadcast channel offline.',
      entry: {
        id,
        label,
        category: 'Community',
        accentHex: '#38bdf8',
        tagline: clean,
        adultOnly: false,
        frames: [{ heading: label, caption: clean, moodHex: '#0f172a' }],
      },
    };
  }
  if (kind === 'movieReel') {
    return {
      kind,
      source: 'offline',
      note: 'Drafted custom featured MovieReel offline.',
      entry: {
        id,
        title: label,
        genreId: 'cinema-talk',
        tier: 'amateur-indie',
        rating: 82,
        adultOnly: false,
        beats: [
          {
            id: 'beat:1',
            heading: 'Opening',
            caption: clean,
            cameraAngle: 'wide',
            pose: 'stand-idle',
            moodHex: '#0f172a',
            accentHex: '#38bdf8',
            durationSec: 4,
            castNames: [],
          },
        ],
      },
    };
  }
  if (kind === 'condition') {
    const bad = /stress|tired|cold|sick|burn|drain|soaked|anxious|hurt|curse|overwork|exhaust|lonely|bored|hungry/i.test(clean);
    return {
      kind,
      source: 'offline',
      note: 'Drafted character state offline. Adjust tone, mood delta, modifiers, and remedy hint below.',
      entry: {
        id,
        label,
        tone: bad ? 'bad' : 'good',
        category: bad ? 'physical' : 'mood',
        mood: bad ? -6 : 6,
        description: clean,
        ...(bad ? { drains: { 'need.energy': 1.15 } } : { gains: { 'skill.computing': 1.15 } }),
        remedyHint: bad ? 'Rest, eat well, or take a breather.' : 'Make the most of it while it lasts.',
      },
    };
  }
  const motor = /car|van|moped|scooter|truck|hatchback/i.test(clean);
  const skate = /skate|board/i.test(clean);
  return {
    kind,
    source: 'offline',
    note: 'Drafted vehicle offline from your description. Edit any field below.',
    entry: {
      id,
      label,
      mode: motor ? 'car' : skate ? 'skate' : 'bike',
      price,
      soldAt: motor ? 'cars' : 'bikes',
      parks: !skate,
      ...(motor ? { needsLicence: true, rainProtected: !/moped|scooter/i.test(clean), speedKmh: 50 } : { speedKmh: skate ? 12 : 22 }),
      description: clean,
    },
  };
}

export async function draftPackEntryWithAI(
  prompt: string,
  kind: StudioKind,
  packId: string,
  content: Content,
  game?: Game | null,
): Promise<StudioDraftResult> {
  const fallback = draftPackEntryOffline(prompt, kind, packId);
  const provider = providerFor(content);
  if (!prompt.trim() || !provider) return fallback;

  const isCharSystem =
    kind === 'attribute' || kind === 'trait' || kind === 'condition' || kind === 'currency' || kind === 'security' || kind === 'website';
  const schema: JsonSchema = isCharSystem
    ? {
        type: 'object' as const,
        additionalProperties: false,
        required: ['label', 'description'],
        properties: {
          label: { type: 'string' as const },
          description: { type: 'string' as const },
          tone: { type: 'string' as const, enum: ['good', 'bad', 'neutral'] },
          mood: { type: 'number' as const },
          remedyHint: { type: 'string' as const },
        },
      }
    : {
        type: 'object' as const,
        additionalProperties: false,
        required: ['label', 'price', 'description', 'slot'],
        properties: {
          label: { type: 'string' as const },
          price: { type: 'number' as const },
          description: { type: 'string' as const },
          slot: { type: 'string' as const },
          wear: { type: 'string' as const },
        },
      };

  const res = await provider.complete({
    context: game ? buildAiContinuityContext(game, { purpose: 'creation' }).text : undefined,
    schemaName: 'pack_entry_draft',
    schema,
    maxTokens: 220,
    temperature: 0.7,
    messages: [
      {
        role: 'system',
        content: isCharSystem
          ? `You draft modular life-sim ${kind} definitions as concise JSON. Return a crisp label (1-3 words) and a clear 1-sentence description.${kind === 'condition' ? ' Also set tone (good/bad/neutral), mood (-15 to +15), and remedyHint.' : ''}`
          : `You draft grounded, realistic life-sim ${kind} items as concise JSON. Return a short label (2-4 words), realistic price in the setting’s currency, 1-sentence description, and appropriate slot.`,
      },
      { role: 'user', content: `Idea: "${prompt.trim()}"` },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { ...fallback, note: `AI unavailable — drafted offline instead.` };
  }
  const raw = res.json as Record<string, unknown>;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 48) : String(fallback.entry.label);
  const description =
    typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 180) : String(fallback.entry.description);
  const id = `${packId}.${slugify(label, kind)}`;

  if (isCharSystem) {
    return {
      kind,
      source: 'ai',
      note: `Drafted with ${res.model}. Review or tweak before adding to your pack.`,
      entry: {
        ...fallback.entry,
        id,
        label,
        description,
        ...(kind === 'condition' && (raw.tone === 'good' || raw.tone === 'bad' || raw.tone === 'neutral') ? { tone: raw.tone } : {}),
        ...(kind === 'condition' && typeof raw.mood === 'number' && Number.isFinite(raw.mood)
          ? { mood: Math.max(-50, Math.min(50, Math.round(raw.mood))) }
          : {}),
        ...(kind === 'condition' && typeof raw.remedyHint === 'string' && raw.remedyHint.trim()
          ? { remedyHint: raw.remedyHint.trim().slice(0, 140) }
          : {}),
      },
    };
  }

  const price = typeof raw.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0 ? Math.round(raw.price) : Number(fallback.entry.price);
  return {
    kind,
    source: 'ai',
    note: `Drafted with ${res.model}. Review or tweak before adding to your pack.`,
    entry: {
      ...fallback.entry,
      id,
      label,
      price,
      description,
      ...(kind === 'garment' ? { wear: typeof raw.wear === 'string' && raw.wear.trim() ? raw.wear.trim() : `a ${label.toLowerCase()}` } : {}),
      ...(kind === 'furniture' ? { name: `a ${label.toLowerCase()}` } : {}),
    },
  };
}

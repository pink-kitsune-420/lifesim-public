import { garmentHandles } from './garment-actions';
// AI-assisted & offline Character Wizard drafting, strictly bounded to the active world's real registries.

import type { CharacterPresetDef, Content, PlayerSpec, Pronouns } from '@lifesim/engine';
import { providerFor } from '@lifesim/mod-ai';
import type { BackgroundDef, AppearanceDef } from '@lifesim/mod-core-life';
import {
  BODY_PRESET_VALUES,
  CHARACTER_BODY_OPTIONS,
  CHARACTER_FACE_OPTIONS,
  CHARACTER_HAIR_MODULAR_OPTIONS,
  CHARACTER_VISUAL_OPTIONS,
  DEFAULT_BODY_FAT_BY_PRESET,
  DEFAULT_MUSCLE_TONE_BY_PRESET,
  LEGACY_HAIR_PRESET_MAP,
  clampPct,
  visualSpecFromCharacter,
} from './procedural-art';

export interface DraftResult {
  player: PlayerSpec;
  source: 'ai' | 'offline';
  note: string;
}

const SAMPLE_NAMES = ['Alex', 'Rowan', 'Maya', 'Sam', 'Jordan', 'Tessa', 'Nadia', 'Leo', 'Mina', 'Devon', 'Kieran', 'Sora'];
const SAMPLE_QUIRKS = [
  'night owl',
  'early riser',
  'coffee person',
  'tea drinker',
  'always sketching',
  'people watcher',
  'over-caffeinated',
  'keeps lists',
  'loves rain',
  'hums while cooking',
];

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) || 1;
}

function nextRand(state: { s: number }): number {
  state.s = (Math.imul(state.s, 1664525) + 1013904223) >>> 0;
  return state.s / 2 ** 32;
}

function pickFrom<T>(list: readonly T[], state: { s: number }): T | undefined {
  return list.length ? list[Math.floor(nextRand(state) * list.length)] : undefined;
}

function worldWizardData(content: Content) {
  const backgrounds = (content.customRegistry<BackgroundDef>('backgrounds')?.all() ?? []) as BackgroundDef[];
  const presets = (content.customRegistry<CharacterPresetDef>('character-presets')?.all() ?? []) as CharacterPresetDef[];
  const appearance = (content.customRegistry<AppearanceDef>('appearance')?.all() ?? []) as AppearanceDef[];
  const traits = content.traits.all().filter((t) => t.kind !== 'habit');
  const skills = content.stats.all().filter((s) => s.kind === 'skill');
  const attributes = content.stats.all().filter((s) => s.kind === 'attribute' && !s.hidden);

  return { backgrounds, presets, appearance, traits, skills, attributes };
}

function sanitizeTraits(content: Content, wanted: string[], max = 3): string[] {
  const out: string[] = [];
  for (const id of wanted) {
    const def = content.traits.get(id);
    if (!def || out.includes(id) || out.length >= max) continue;
    if (out.some((o) => def.opposes?.includes(o) || content.traits.get(o)?.opposes?.includes(id))) continue;
    out.push(id);
  }
  return out;
}

/** Generate a coherent character completely offline using the prompt keywords or random seed. */
export function draftCharacterOffline(prompt: string, content: Content, seed = Date.now()): DraftResult {
  const { backgrounds, presets, appearance, traits, skills, attributes } = worldWizardData(content);
  const text = prompt.trim().toLowerCase();
  const rng = { s: hashSeed(text ? `${text}:${seed}` : String(seed)) };

  // Match pronouns from prompt if hinted.
  let pronouns: Pronouns = pickFrom(['they', 'she', 'he'] as const, rng) ?? 'they';
  if (/\b(she|her|woman|girl|lady)\b/.test(text)) pronouns = 'she';
  else if (/\b(he|him|man|guy|boy)\b/.test(text)) pronouns = 'he';
  else if (/\b(they|them|nonbinary)\b/.test(text)) pronouns = 'they';

  // Match age if a number 18..90 appears.
  const ageMatch = /\b(1[89]|[2-8][0-9]|90)\b/.exec(text);
  const age = ageMatch ? Number(ageMatch[1]) : 21 + Math.floor(nextRand(rng) * 18);

  const STOP = new Set([
    'the',
    'and',
    'for',
    'with',
    'she',
    'her',
    'him',
    'his',
    'they',
    'them',
    'who',
    'that',
    'from',
    'this',
    'are',
    'has',
    'have',
    'was',
    'old',
    'year',
    'years',
  ]);
  const tokens = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
  const scoreText = (haystack: string, exact = '') => {
    if (!tokens.length) return 0;
    const h = haystack.toLowerCase();
    const e = exact.toLowerCase();
    let score = 0;
    for (const word of tokens) {
      if (e && (e === word || e.includes(word))) score += 5;
      else if (h.includes(word)) score += 2;
    }
    return score;
  };

  const bestPreset = text
    ? presets
        .map((p) => ({ p, s: scoreText(`${p.label} ${p.tagline} ${p.bio} ${(p.quirks ?? []).join(' ')}`, p.label) }))
        .sort((a, b) => b.s - a.s)[0]
    : undefined;

  const bestBg =
    backgrounds
      .map((b) => ({ b, s: scoreText(`${b.label} ${b.description}`, b.label) }))
      .sort((a, b) => b.s - a.s)
      .find((x) => x.s > 0)?.b ??
    (bestPreset && bestPreset.s > 0 ? backgrounds.find((b) => b.id === bestPreset.p.background) : undefined) ??
    pickFrom(backgrounds, rng);

  // Match traits by keyword (highest score first) or pick 2 compatible random traits.
  const matchedTraits = text
    ? traits
        .map((t) => ({ id: t.id, s: scoreText(`${t.label} ${t.description} ${t.id}`, `${t.label} ${t.id}`) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.id)
    : [];
  const shuffledTraits = [...traits].sort(() => nextRand(rng) - 0.5).map((t) => t.id);
  const chosenTraits = sanitizeTraits(content, [...matchedTraits, ...(bestPreset?.s ? (bestPreset.p.traits ?? []) : []), ...shuffledTraits], 2);

  // Match appearance choices by highest keyword overlap (not first match, so "long red hair" beats "short dark hair").
  const look: Record<string, string> = {};
  for (const field of appearance) {
    const matched = text
      ? field.options
          .map((o) => ({ o, s: scoreText(`${o.label} ${o.value}`) }))
          .sort((a, b) => b.s - a.s)
          .find((x) => x.s > 0)?.o
      : undefined;
    look[field.id] = matched?.value ?? pickFrom(field.options, rng)?.value ?? field.options[0]?.value ?? '';
  }

  // Allocate 10 starting skill points across matching or random skills.
  const startingStats: Record<string, number> = {};
  const topSkills = skills
    .map((sk) => ({ sk, s: scoreText(`${sk.label} ${sk.id}`) }))
    .sort((a, b) => b.s - a.s || nextRand(rng) - 0.5)
    .slice(0, 3);
  const split = [5, 3, 2];
  topSkills.forEach(({ sk }, idx) => {
    const base = bestBg?.stats?.[sk.id] ?? 10;
    startingStats[sk.id] = Math.min(100, base + (split[idx] ?? 0));
  });

  // Allocate balanced Core Attributes around their initial value (keeps total neutral: 50 * N).
  if (attributes.length >= 2) {
    const ranked = attributes
      .map((a) => ({ a, s: scoreText(`${a.label} ${a.description ?? ''} ${a.id}`, a.label) }))
      .sort((x, y) => y.s - x.s || nextRand(rng) - 0.5);
    const offsets = [12, 6, 0, -8, -10];
    ranked.forEach(({ a }, i) => {
      const off = offsets[i] ?? 0;
      const min = a.min ?? 0;
      const max = a.max ?? 100;
      startingStats[a.id] = Math.min(max, Math.max(min, (a.initial ?? 50) + off));
    });
  }

  const name = pickFrom(SAMPLE_NAMES, rng) ?? 'Alex';
  const quirks = text
    ? SAMPLE_QUIRKS.filter((q) => scoreText(q) > 0).slice(0, 2)
    : [pickFrom(SAMPLE_QUIRKS, rng)!, pickFrom(SAMPLE_QUIRKS, rng)!].filter((v, i, a) => v && a.indexOf(v) === i);
  if (!quirks.length) quirks.push(pickFrom(SAMPLE_QUIRKS, rng) ?? 'curious');

  const bio = text
    ? `${prompt
        .trim()
        .replace(/^[a-z]/, (c) => c.toUpperCase())
        .replace(/[.!?]*$/, '.')} Starting a fresh chapter with ${bestBg?.label.toLowerCase() ?? 'an open slate'}.`
    : (bestPreset?.p.bio ?? `Starting fresh with a ${bestBg?.label.toLowerCase() ?? 'clean'} background and room to figure out what comes next.`);

  // Derive speaking voice & structured visual look from traits, appearance, and prompt keywords.
  let voiceStyle = 'auto';
  if (/warm|kind|friendly|gentle|caring/.test(text) || chosenTraits.includes('warm')) voiceStyle = 'warm';
  else if (/shy|quiet|reserved|nervous|introvert/.test(text) || chosenTraits.includes('shy')) voiceStyle = 'shy';
  else if (/witty|sarcastic|funny|sharp|dry|cheeky/.test(text) || chosenTraits.includes('witty')) voiceStyle = 'witty';
  else if (/outgoing|social|bubbly|charismatic/.test(text) || chosenTraits.includes('outgoing')) voiceStyle = 'outgoing';
  else if (/direct|blunt|serious|practical/.test(text) || chosenTraits.includes('ambitious')) voiceStyle = 'direct';
  else if (/thoughtful|curious|artistic|poetic|dreamer/.test(text) || chosenTraits.includes('creative')) voiceStyle = 'thoughtful';

  const visualBase = visualSpecFromCharacter({
    id: `${name}:${seed}`,
    name,
    pronouns,
    traits: chosenTraits,
    flags: { appearance: look, appearanceNote: prompt },
  });
  const visualLook: Record<string, string> = { ...visualBase };
  if (/fair|pale|ivory|porcelain/.test(text)) visualLook.skin = 'porcelain';
  else if (/olive|tan/.test(text)) visualLook.skin = 'olive';
  else if (/brown skin|caramel|golden brown/.test(text)) visualLook.skin = 'caramel';
  else if (/dark skin|deep brown|chestnut|black\b/.test(text) && !/black hair|black jacket|black coat/.test(text)) visualLook.skin = 'chestnut';
  if (/teal|blue hair/.test(text)) visualLook.hairColor = 'teal';
  else if (/pink|rose/.test(text)) visualLook.hairColor = 'rose';
  else if (/silver|grey hair|gray hair/.test(text)) visualLook.hairColor = 'silver';
  else if (/blonde|blond|platinum/.test(text)) visualLook.hairColor = /platinum/.test(text) ? 'platinum' : 'blonde';
  else if (/red|auburn|copper|ginger/.test(text)) visualLook.hairColor = 'auburn';
  if (/green eye/.test(text)) visualLook.eyeColor = 'green';
  else if (/blue eye/.test(text)) visualLook.eyeColor = 'blue';
  else if (/hazel/.test(text)) visualLook.eyeColor = 'hazel';
  else if (/amber eye/.test(text)) visualLook.eyeColor = 'amber';
  if (/hoop|earring/.test(text)) visualLook.earrings = /hoop/.test(text) ? 'hoops' : 'studs';
  if (/freckl/.test(text)) visualLook.freckles = 'light';

  if (/(slender|slim|petite|wiry)\b/.test(text)) {
    visualLook.bodyPreset = 'slender';
    Object.assign(visualLook, BODY_PRESET_VALUES.slender);
    visualLook.bodyFatPct = DEFAULT_BODY_FAT_BY_PRESET.slender!;
    visualLook.muscleTonePct = DEFAULT_MUSCLE_TONE_BY_PRESET.slender!;
  } else if (/(athletic|muscular|fit|runner|gym)\b/.test(text)) {
    visualLook.bodyPreset = 'athletic';
    Object.assign(visualLook, BODY_PRESET_VALUES.athletic);
    visualLook.bodyFatPct = DEFAULT_BODY_FAT_BY_PRESET.athletic!;
    visualLook.muscleTonePct = DEFAULT_MUSCLE_TONE_BY_PRESET.athletic!;
  } else if (/(curvy|hourglass|plus|fuller)\b/.test(text)) {
    visualLook.bodyPreset = 'curvy';
    Object.assign(visualLook, BODY_PRESET_VALUES.curvy);
    visualLook.bodyFatPct = DEFAULT_BODY_FAT_BY_PRESET.curvy!;
    visualLook.muscleTonePct = DEFAULT_MUSCLE_TONE_BY_PRESET.curvy!;
  } else if (/(broad|stocky|tall|burly)\b/.test(text)) {
    visualLook.bodyPreset = 'broad';
    Object.assign(visualLook, BODY_PRESET_VALUES.broad);
    visualLook.bodyFatPct = DEFAULT_BODY_FAT_BY_PRESET.broad!;
    visualLook.muscleTonePct = DEFAULT_MUSCLE_TONE_BY_PRESET.broad!;
  }
  if (/curtain bangs/.test(text)) visualLook.hairBangs = 'curtain';
  else if (/side[- ]swept/.test(text)) visualLook.hairBangs = 'side-swept';
  else if (/ponytail/.test(text)) visualLook.hairBack = 'low-ponytail';
  else if (/half[- ]up/.test(text)) visualLook.hairBack = 'half-up';
  if (/beauty mark|mole/.test(text)) visualLook.beautyMark = 'under-eye';
  if (/brow scar/.test(text)) visualLook.scarStyle = 'brow';
  else if (/cheek scar|scar/.test(text)) visualLook.scarStyle = 'cheek';
  if (/winged liner|eyeliner/.test(text)) visualLook.makeupStyle = 'liner';
  if (/hoodie/.test(text)) visualLook.topStyle = 'hoodie';
  else if (/jacket|blazer|coat/.test(text)) visualLook.topStyle = 'jacket';
  else if (/sweater|cardigan|knit/.test(text)) visualLook.topStyle = 'sweater';
  else if (/tank/.test(text)) visualLook.topStyle = 'tank';
  else if (/dress/.test(text)) visualLook.topStyle = 'dress';
  else if (/button/.test(text)) visualLook.topStyle = 'button-up';
  if (/skirt/.test(text)) visualLook.bottomStyle = 'skirt';
  else if (/shorts/.test(text)) visualLook.bottomStyle = 'shorts';
  else if (/joggers|sweatpants/.test(text)) visualLook.bottomStyle = 'joggers';
  if (/boots/.test(text)) visualLook.shoeStyle = 'boots';
  else if (/sandals/.test(text)) visualLook.shoeStyle = 'sandals';
  else if (/loafers/.test(text)) visualLook.shoeStyle = 'loafers';
  if (/(binder|compressed chest)/.test(text)) visualLook.chestStyle = 'bound';
  else if (/flat chest/.test(text)) visualLook.chestStyle = 'flat';
  else if (/full chest/.test(text)) visualLook.chestStyle = 'developed';

  return {
    source: 'offline',
    note: text
      ? 'Drafted offline from your prompt and this world’s traits, backgrounds, and skills.'
      : 'Rolled a fresh character from this world’s options.',
    player: {
      name,
      pronouns,
      age,
      background: bestBg?.id,
      traits: chosenTraits,
      appearance: Object.keys(look).length ? look : undefined,
      ...(prompt.trim() ? { appearanceNote: prompt.trim().slice(0, 180) } : {}),
      voiceStyle,
      bio,
      quirks,
      visualLook,
      startingStats: Object.keys(startingStats).length ? startingStats : undefined,
    },
  };
}

/**
 * Use the configured AI provider (if enabled and reachable) to draft a structured character strictly
 * constrained to this world's real backgrounds, traits, appearance fields, and skills.
 * Falls back cleanly to `draftCharacterOffline` when AI is disabled or unreachable.
 */
export async function draftCharacterWithAI(prompt: string, content: Content): Promise<DraftResult> {
  const cleanPrompt = prompt.trim();
  const fallback = draftCharacterOffline(cleanPrompt, content);
  if (!cleanPrompt) return fallback;

  const provider = providerFor(content);
  if (!provider) {
    return { ...fallback, note: 'AI model is turned off — drafted offline from your prompt. You can tweak every field below.' };
  }

  const { backgrounds, appearance, traits, skills, attributes } = worldWizardData(content);
  const bgIds = backgrounds.map((b) => b.id);
  const traitIds = traits.map((t) => t.id);
  const skillIds = skills.slice(0, 8).map((s) => s.id);
  const attrIds = attributes.map((a) => a.id);

  const schema = {
    type: 'object' as const,
    additionalProperties: false,
    required: ['name', 'pronouns', 'age', 'bio', 'quirks', 'background', 'traits'],
    properties: {
      name: { type: 'string' as const },
      pronouns: { type: 'string' as const, enum: ['she', 'he', 'they'] },
      age: { type: 'integer' as const },
      bio: { type: 'string' as const },
      quirks: { type: 'array' as const, items: { type: 'string' as const } },
      background: { type: 'string' as const },
      traits: { type: 'array' as const, items: { type: 'string' as const } },
      appearanceNote: { type: 'string' as const },
      voiceStyle: { type: 'string' as const, enum: ['auto', 'warm', 'shy', 'witty', 'outgoing', 'direct', 'thoughtful'] },
      voiceNote: { type: 'string' as const },
      appearance: { type: 'object' as const, properties: {} },
      visualLook: { type: 'object' as const, properties: {} },
      skillBoosts: { type: 'object' as const, properties: {} },
      attributes: { type: 'object' as const, properties: {} },
    },
  };

  const visualHints = `Visual appearance & body choices (optional keys): hairStyle [${CHARACTER_VISUAL_OPTIONS.hairStyle.map((o) => o.id).join(', ')}], hairColor [${CHARACTER_VISUAL_OPTIONS.hairColor.map((o) => o.id).join(', ')}], skin [${CHARACTER_VISUAL_OPTIONS.skin.map((o) => o.id).join(', ')}], eyeColor [${CHARACTER_VISUAL_OPTIONS.eyeColor.map((o) => o.id).join(', ')}], glasses [${CHARACTER_VISUAL_OPTIONS.glasses.map((o) => o.id).join(', ')}], facialHair [${CHARACTER_VISUAL_OPTIONS.facialHair.map((o) => o.id).join(', ')}], earrings [${CHARACTER_VISUAL_OPTIONS.earrings.map((o) => o.id).join(', ')}], bodyPreset [${CHARACTER_BODY_OPTIONS.bodyPreset.map((o) => o.id).join(', ')}], chestStyle [${CHARACTER_BODY_OPTIONS.chestStyle.map((o) => o.id).join(', ')}], topStyle [${CHARACTER_BODY_OPTIONS.topStyle.map((o) => o.id).join(', ')}], outfitColor [${CHARACTER_VISUAL_OPTIONS.outfitColor.map((o) => o.id).join(', ')}], bottomStyle [${CHARACTER_BODY_OPTIONS.bottomStyle.map((o) => o.id).join(', ')}], bottomColor [${CHARACTER_BODY_OPTIONS.bottomColor.map((o) => o.id).join(', ')}], shoeStyle [${CHARACTER_BODY_OPTIONS.shoeStyle.map((o) => o.id).join(', ')}]`;
  const catalogSummary = [
    bgIds.length ? `Backgrounds (pick one id): ${backgrounds.map((b) => `${b.id} (${b.label}: ${b.description})`).join('; ')}` : '',
    traitIds.length ? `Traits (pick 2-3 compatible ids): ${traits.map((t) => `${t.id} (${t.label})`).join(', ')}` : '',
    appearance.length
      ? `Appearance keys & allowed values: ${appearance.map((a) => `${a.id}: [${a.options.map((o) => o.value).join(', ')}]`).join('; ')}`
      : '',
    visualHints,
    attrIds.length
      ? `Core Attributes (each 30-75, average ~50): ${attributes.map((a) => `${a.id} (${a.label}: ${a.description ?? ''})`).join('; ')}`
      : '',
    skillIds.length
      ? `Skills (distribute up to 10 bonus points across ids): ${skills
          .slice(0, 8)
          .map((s) => `${s.id} (${s.label})`)
          .join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const res = await provider.complete({
    schemaName: 'character_draft',
    schema,
    maxTokens: 450,
    temperature: 0.7,
    messages: [
      {
        role: 'system',
        content:
          'You draft grounded, realistic life-sim player characters as strict JSON. Use ONLY the allowed background, trait, appearance, and skill IDs provided. Keep bio to 1-2 vivid sentences and quirks to 2-3 short tags (2-3 words each).',
      },
      {
        role: 'user',
        content: `Player prompt: "${cleanPrompt}"\n\nWorld options:\n${catalogSummary}`,
      },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return {
      ...fallback,
      note: `AI unavailable (${res.ok ? 'invalid reply' : res.error.message}) — drafted offline from your prompt instead.`,
    };
  }

  const raw = res.json as Record<string, unknown>;
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 40) : fallback.player.name;
  const pronouns: Pronouns = raw.pronouns === 'she' || raw.pronouns === 'he' || raw.pronouns === 'they' ? raw.pronouns : fallback.player.pronouns;
  const age = typeof raw.age === 'number' && Number.isFinite(raw.age) ? Math.min(90, Math.max(18, Math.round(raw.age))) : fallback.player.age;
  const background = typeof raw.background === 'string' && bgIds.includes(raw.background) ? raw.background : fallback.player.background;
  const chosenTraits = Array.isArray(raw.traits)
    ? sanitizeTraits(
        content,
        raw.traits.filter((x): x is string => typeof x === 'string'),
        3,
      )
    : (fallback.player.traits ?? []);
  const quirks = Array.isArray(raw.quirks)
    ? raw.quirks
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 28))
        .slice(0, 4)
    : fallback.player.quirks;
  const bio = typeof raw.bio === 'string' && raw.bio.trim() ? raw.bio.trim().slice(0, 360) : fallback.player.bio;
  const appearanceNote = typeof raw.appearanceNote === 'string' && raw.appearanceNote.trim() ? raw.appearanceNote.trim().slice(0, 180) : undefined;
  const voiceStyle =
    typeof raw.voiceStyle === 'string' && ['auto', 'warm', 'shy', 'witty', 'outgoing', 'direct', 'thoughtful'].includes(raw.voiceStyle)
      ? raw.voiceStyle
      : fallback.player.voiceStyle;
  const voiceNote = typeof raw.voiceNote === 'string' && raw.voiceNote.trim() ? raw.voiceNote.trim().slice(0, 160) : undefined;
  const rawVisual = raw.visualLook && typeof raw.visualLook === 'object' ? (raw.visualLook as Record<string, unknown>) : {};
  const visualLook: Record<string, string> = { ...(fallback.player.visualLook ?? {}) };
  for (const { key } of garmentHandles) if (rawVisual[key] !== undefined) visualLook[key] = clampPct(rawVisual[key], 0, 100);
  for (const [k, opts] of Object.entries(CHARACTER_VISUAL_OPTIONS)) {
    const val = rawVisual[k];
    if (typeof val === 'string' && opts.some((o) => o.id === val)) visualLook[k] = val;
  }
  for (const [k, opts] of Object.entries(CHARACTER_BODY_OPTIONS)) {
    const val = rawVisual[k];
    if (typeof val === 'string' && opts.some((o) => o.id === val)) visualLook[k] = val;
  }
  if (typeof rawVisual.hairStyle === 'string' && LEGACY_HAIR_PRESET_MAP[rawVisual.hairStyle]) {
    Object.assign(visualLook, LEGACY_HAIR_PRESET_MAP[rawVisual.hairStyle]);
  }
  for (const [k, opts] of Object.entries(CHARACTER_FACE_OPTIONS)) {
    const val = rawVisual[k];
    if (typeof val === 'string' && opts.some((o) => o.id === val)) visualLook[k] = val;
  }
  for (const [k, opts] of Object.entries(CHARACTER_HAIR_MODULAR_OPTIONS)) {
    const val = rawVisual[k];
    if (typeof val === 'string' && opts.some((o) => o.id === val)) visualLook[k] = val;
  }
  if (typeof rawVisual.bodyPreset === 'string' && BODY_PRESET_VALUES[rawVisual.bodyPreset]) {
    Object.assign(visualLook, BODY_PRESET_VALUES[rawVisual.bodyPreset]);
    if (DEFAULT_BODY_FAT_BY_PRESET[rawVisual.bodyPreset]) visualLook.bodyFatPct = DEFAULT_BODY_FAT_BY_PRESET[rawVisual.bodyPreset]!;
    if (DEFAULT_MUSCLE_TONE_BY_PRESET[rawVisual.bodyPreset]) visualLook.muscleTonePct = DEFAULT_MUSCLE_TONE_BY_PRESET[rawVisual.bodyPreset]!;
  }
  if (rawVisual.heightPct !== undefined) visualLook.heightPct = clampPct(rawVisual.heightPct, 88, 112);
  if (rawVisual.buildPct !== undefined) visualLook.buildPct = clampPct(rawVisual.buildPct, 84, 118);
  if (rawVisual.shoulderPct !== undefined) visualLook.shoulderPct = clampPct(rawVisual.shoulderPct, 85, 118);
  if (rawVisual.hipPct !== undefined) visualLook.hipPct = clampPct(rawVisual.hipPct, 85, 120);
  if (rawVisual.headPct !== undefined) visualLook.headPct = clampPct(rawVisual.headPct, 86, 114);
  if (rawVisual.jawWidthPct !== undefined) visualLook.jawWidthPct = clampPct(rawVisual.jawWidthPct, 80, 120);
  if (rawVisual.snoutPct !== undefined) visualLook.snoutPct = clampPct(rawVisual.snoutPct, 0, 120);
  if (rawVisual.chinLengthPct !== undefined) visualLook.chinLengthPct = clampPct(rawVisual.chinLengthPct, 80, 120);
  if (rawVisual.eyeSizePct !== undefined) visualLook.eyeSizePct = clampPct(rawVisual.eyeSizePct, 85, 118);
  if (rawVisual.bodyFatPct !== undefined) visualLook.bodyFatPct = clampPct(rawVisual.bodyFatPct, 10, 40);
  if (rawVisual.muscleTonePct !== undefined) visualLook.muscleTonePct = clampPct(rawVisual.muscleTonePct, 0, 100);

  const look: Record<string, string> = {};
  const rawLook = raw.appearance && typeof raw.appearance === 'object' ? (raw.appearance as Record<string, unknown>) : {};
  for (const field of appearance) {
    const val = rawLook[field.id];
    const valid = typeof val === 'string' && field.options.some((o) => o.value === val) ? val : fallback.player.appearance?.[field.id];
    if (valid) look[field.id] = valid;
  }

  const startingStats: Record<string, number> = {};
  const rawBoosts = raw.skillBoosts && typeof raw.skillBoosts === 'object' ? (raw.skillBoosts as Record<string, unknown>) : {};
  const bgDef = backgrounds.find((b) => b.id === background);
  let remaining = 10;
  for (const [k, v] of Object.entries(rawBoosts)) {
    if (!skillIds.includes(k) || typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || remaining <= 0) continue;
    const add = Math.min(remaining, Math.round(v));
    remaining -= add;
    startingStats[k] = Math.min(100, (bgDef?.stats?.[k] ?? 10) + add);
  }
  const rawAttrs = raw.attributes && typeof raw.attributes === 'object' ? (raw.attributes as Record<string, unknown>) : {};
  for (const a of attributes) {
    const val = rawAttrs[a.id];
    const min = a.min ?? 0;
    const max = a.max ?? 100;
    if (typeof val === 'number' && Number.isFinite(val)) startingStats[a.id] = Math.min(max, Math.max(min, Math.round(val)));
    else if (fallback.player.startingStats?.[a.id] !== undefined) startingStats[a.id] = fallback.player.startingStats[a.id]!;
  }

  return {
    source: 'ai',
    note: `Drafted with ${res.model}. Review or customize any step below before starting.`,
    player: {
      name,
      pronouns,
      age,
      background,
      traits: chosenTraits.length ? chosenTraits : fallback.player.traits,
      appearance: Object.keys(look).length ? look : fallback.player.appearance,
      ...(appearanceNote ? { appearanceNote } : {}),
      ...(voiceStyle ? { voiceStyle } : {}),
      ...(voiceNote ? { voiceNote } : {}),
      visualLook,
      bio,
      quirks,
      startingStats: Object.keys(startingStats).length ? startingStats : fallback.player.startingStats,
    },
  };
}

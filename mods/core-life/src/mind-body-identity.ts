// Modular Neurodivergence, Mental Wellbeing & Decoupled Gender Identity / Customizable Anatomy Engine.
// - Decoupled Gender Identity (Cis, Trans, Nonbinary, Genderfluid, Agender, Intersex, Custom) + Pronoun Display
// - Independently configurable Anatomy (Frame, Chest, Reproductive/Cycle, Voice, Facial Hair, Custom Note)
// - Seamless sync with food-health.ts Natural Cycle & HRT (E2/T + anti-androgens + progesterone)
// - Gender Euphoria (always available) & Comfort-Toggleable Dysphoria (`cfg.genderDysphoria`)
// - Neurodivergent & Mental Wellbeing: Sensory Load, Social Battery, Executive Spoons,
//   Special-Interest / Hyperfocus Flow strengths, Stimming/Decompression, Therapy/CBT & Low-Spoon Care.
// 100% deterministic, event-sourced, replay-safe, and modular.

import { ADULT_AGE, money, type Game, type Id, type Json, type ModApi, type PlayerSpec } from '@lifesim/engine';
import { setCycleMode, setDiabetesMode, vitalsOf, type CycleMode, type DiabetesMode } from './food-health';
import { chronicHealthOf, mentalAndNeuroConditionIds, toggleChronicCondition } from './health-conditions';
import { pay } from './ledger';
import { medicalConfigOf } from './medical-sim';

// ============================================================================
// 1. Decoupled Gender Identity & Customizable Anatomy
// ============================================================================

export type GenderIdentityId =
  'cis-woman' | 'cis-man' | 'trans-woman' | 'trans-man' | 'nonbinary' | 'genderfluid' | 'agender' | 'intersex' | 'custom';

export type BodyFrameTrait = 'feminine' | 'androgynous' | 'masculine' | 'custom';
export type ChestTrait = 'flat' | 'subtle' | 'developed' | 'bound-compressed' | 'post-top-surgery';
export type ReproductiveAnatomyTrait = 'ovarian-uterine' | 'testicular' | 'intersex-mixed' | 'none-custom';
export type VoicePitchTrait = 'high' | 'mid-androgynous' | 'low';
export type FacialHairTrait = 'none' | 'light' | 'full';

export interface IdentityAnatomyProfile {
  genderIdentity: GenderIdentityId;
  customGenderLabel?: string;
  /** Flexible pronoun display string (e.g. 'she/her', 'he/him', 'they/them', 'she/they', 'he/they', 'xe/xem'). */
  pronounDisplay: string;
  bodyFrame: BodyFrameTrait;
  chestTrait: ChestTrait;
  reproductiveAnatomy: ReproductiveAnatomyTrait;
  /** Freely toggleable independently of gender identity or reproductive anatomy. */
  menstruates: boolean;
  voicePitch: VoicePitchTrait;
  facialHair: FacialHairTrait;
  anatomyNote?: string;
  /** Optional dysphoria discomfort level (0..100); ignored completely when cfg.genderDysphoria is false. */
  dysphoriaLevel: number;
  euphoriaCount: number;
  lastAffirmAt?: number;
  /** Optional key/value extensions registered by external body/anatomy/fantasy/adult mods. */
  customAnatomy?: Record<string, string | boolean | number>;
}

export interface AnatomyModField {
  /** Explicit opt-in to local appearance timelines. Free text is never shared. */
  progression?: boolean;
  /** Optional normalized 3D body control. Missing values leave the original morph untouched. */
  bodyMorph?: 'frame' | 'shoulders' | 'waist' | 'hips' | 'muscle' | 'build';
  key: string;
  label: string;
  kind: 'select' | 'chips' | 'toggle' | 'text' | 'slider' | 'color';
  section?: string;
  placeholder?: string;
  promptChannel?: 'visual' | 'dialogue' | 'both' | 'none';
  options?: { id: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  unit?: 'cm' | 'pct' | 'deg' | 'mm';
  /** The optional helper shares a pure calculation across fields in the same
   * extension for one visibility pass. Older hosts only pass values. */
  visibleWhen?: (
    values: Record<string, string | number | boolean>,
    derive?: <T>(read: (values: Record<string, string | number | boolean>) => T) => T,
  ) => boolean;
  /** Marks primary high-frequency fields surfaced in the top Quick Controls strip when visible. */
  quick?: boolean;
  /** Marks secondary fine-tuning / physics fields so UIs can tuck them under an expandable Advanced drawer. */
  advanced?: boolean;
  /** Marks portable setup controls that can also appear in a focused port configuration panel. */
  quickPort?: boolean;
  /** Editor-only metadata. Shared exports require explicit permission. */
  studio?: {
    /** Trusted host UI. Return a cleanup function. A normal field remains the fallback. */
    render?: (
      host: unknown,
      control: { id: string; label: string; value: string | number | boolean; set: (value: string | number | boolean) => void },
    ) => void | (() => void);
    version?: number;
    dependencies?: string[];
    available?: (read: (id: string) => string | number | boolean | undefined) => string | undefined;
    migrate?: (value: string | number | boolean, from: number) => string | number | boolean;
    region?: string;
    group?: 'View' | 'Body' | 'Look' | 'Anatomy' | 'Animation' | 'Scene';
    rendererSupport?: '2d' | '3d' | 'both';
    camera?: string;
    level?: 'basic' | 'advanced' | 'developer';
    keywords?: string[];
    affects?: ('ui' | 'material' | 'transform' | 'morph' | 'skeleton' | 'regional' | 'physics' | 'attachment' | 'structural')[];
    /** Public two-state outer layer. Requires worn and removed option IDs. */
    garment?: 'fabric' | 'rigid';
    wearable?: import('./wardrobe').WearableSpec;
    share?: boolean;
    validate?: (value: string | number | boolean) => string | undefined;
  };
  defaultValue?: string | boolean | number;
  hint?: string;
}

export interface AnatomyModExtension {
  id: string;
  label: string;
  description?: string;
  adultOnly?: boolean;
  fields: AnatomyModField[];
  /** Suggested field defaults for the current species. Editors only fill unset fields on request. */
  speciesDefaults?: (
    speciesId: string,
    current?: Readonly<Record<string, string | number | boolean>>,
  ) => Readonly<Record<string, string | number | boolean>>;
  studioPresets?: { id?: string; group?: string; label: string; quickPort?: boolean; values: Record<string, string | number | boolean> }[];
  /** Optional body presets. Only declared fields of this extension can be written. */
  shapeSteps?: {
    key: string;
    fields: string[];
    choices: { id: string; label: string; description: string; contour: number; values: Record<string, string | number> }[];
  };
  /** Optional studio anatomy reference glossary surfaced in searchable studio panels. */
  anatomyReference?: {
    group: string;
    terms: { term: string; latin?: string; summary: string }[];
  }[];
  /** Freeze inferred selections before a shape edit. Never receives the game or identity record. */
  preserveShapeDefaults?: (
    values: Readonly<Record<string, string | number | boolean>>,
    current: { chestStyle?: string; pronouns?: string },
  ) => Record<string, string | number | boolean>;
}

const anatomyListeners = new Set<() => void>();
export function onAnatomyChange(fn: () => void) {
  anatomyListeners.add(fn);
  return () => {
    anatomyListeners.delete(fn);
  };
}

const ANATOMY_EXTENSIONS = new Map<string, AnatomyModExtension>();

let adultHooksGate: (age?: number) => boolean = () => false;

/** Connect the edition add-on gate from `@lifesim/bundled` without introducing circular dependencies. */
export function setAdultHooksGate(fn: (age?: number) => boolean): void {
  adultHooksGate = fn;
}

export function adultHooksGateAllowed(age?: number): boolean {
  if (age !== undefined && age < ADULT_AGE) return false;
  try {
    return adultHooksGate(age);
  } catch {
    return false;
  }
}

export interface DialogueContextResult {
  toneRule?: string;
  sceneNotes?: string[];
}

export interface DialogueContextHook {
  id: string;
  adultOnly?: boolean;
  resolve(ctx: {
    game: Game;
    speakerId: Id;
    listenerId: Id;
    customAnatomy?: Record<string, string | boolean | number>;
    romanceAllowed: boolean;
  }): DialogueContextResult | null;
}

const DIALOGUE_CONTEXT_HOOKS = new Map<string, DialogueContextHook>();

export function registerDialogueContextHook(hook: DialogueContextHook): void {
  if (!hook?.id) return;
  DIALOGUE_CONTEXT_HOOKS.set(hook.id, hook);
}

export function unregisterDialogueContextHook(id: string): boolean {
  return DIALOGUE_CONTEXT_HOOKS.delete(id);
}

export function dialogueContextHooksOf(opts?: { includeAdult?: boolean }): DialogueContextHook[] {
  const allowAdult = !!opts?.includeAdult;
  return [...DIALOGUE_CONTEXT_HOOKS.values()].filter((h) => allowAdult || !h.adultOnly);
}

export function resolveDialogueContext(game: Game, speakerId: Id, listenerId: Id): DialogueContextResult {
  const speaker = game.world.characters[speakerId];
  const listener = game.world.characters[listenerId];
  if (!speaker || !listener) return {};
  const adults = speaker.age >= ADULT_AGE && listener.age >= ADULT_AGE;
  const romanceAllowed = adults && game.romanceAllowed(speakerId, listenerId);
  const allowAdult = adults && adultHooksGateAllowed(listener.age) && adultHooksGateAllowed(speaker.age);
  const customAnatomy = identityAnatomyOf(game, listenerId).customAnatomy;
  let toneRule: string | undefined;
  const sceneNotes: string[] = [];

  for (const hook of DIALOGUE_CONTEXT_HOOKS.values()) {
    if (hook.adultOnly && (!allowAdult || !romanceAllowed)) continue;
    try {
      const res = hook.resolve({ game, speakerId, listenerId, customAnatomy, romanceAllowed });
      if (!res) continue;
      if (res.toneRule?.trim()) toneRule = res.toneRule.trim();
      if (Array.isArray(res.sceneNotes)) {
        for (const n of res.sceneNotes) {
          if (typeof n === 'string' && n.trim()) sceneNotes.push(n.trim());
        }
      }
    } catch {
      // Never break dialogue prompt assembly on an external hook error.
    }
  }
  return { ...(toneRule ? { toneRule } : {}), ...(sceneNotes.length ? { sceneNotes } : {}) };
}

/** Register an optional third-party anatomy / body-sim extension (core ships none; external or adult mods can plug in cleanly). */
export function registerAnatomyExtension(ext: AnatomyModExtension): void {
  if (!ext?.id) return;
  ANATOMY_EXTENSIONS.set(ext.id, ext);
  for (const fn of anatomyListeners) fn();
}

export function unregisterAnatomyExtension(id: string): boolean {
  const removed = ANATOMY_EXTENSIONS.delete(id);
  if (removed) for (const fn of anatomyListeners) fn();
  return removed;
}

export function anatomyExtensionsOf(opts?: { includeAdult?: boolean }): AnatomyModExtension[] {
  const allowAdult = !!opts?.includeAdult;
  return [...ANATOMY_EXTENSIONS.values()].filter((ext) => allowAdult || !ext.adultOnly);
}

/** Summarize non-default custom anatomy/extension selections formatted for visual or dialogue prompts. */
export function summarizeCustomAnatomyContext(game: Game, who: Id, opts?: { includeAdult?: boolean; channel?: 'visual' | 'dialogue' }): string {
  const char = game.world.characters[who];
  if (!char) return '';
  const allowAdult = !!opts?.includeAdult && char.age >= ADULT_AGE;
  const custom = identityAnatomyOf(game, who).customAnatomy;
  if (!custom) return '';
  const wantChannel = opts?.channel;
  const parts: string[] = [];

  for (const ext of anatomyExtensionsOf({ includeAdult: allowAdult })) {
    for (const fld of ext.fields) {
      const ch = fld.promptChannel ?? 'none';
      if (ch === 'none') continue;
      if (wantChannel && ch !== 'both' && ch !== wantChannel) continue;
      const namespacedKey = `${ext.id}:${fld.key}`;
      const raw = custom[namespacedKey] ?? custom[fld.key];
      if (raw === undefined || raw === false || raw === '' || raw === 'none' || raw === 'default-profile' || raw === 'unspecified') continue;
      if (raw === fld.defaultValue && fld.kind !== 'text') continue;
      if (fld.kind === 'toggle') {
        if (raw === true) parts.push(fld.label);
      } else if (fld.kind === 'slider') {
        const num = Number(raw);
        if (Number.isFinite(num) && num !== Number(fld.defaultValue)) {
          parts.push(`${fld.label}: ${num}${fld.unit === 'cm' ? ' cm' : fld.unit === 'pct' ? '%' : ''}`);
        }
      } else if (fld.kind === 'text') {
        const clean = String(raw).trim();
        if (clean) parts.push(`${fld.label}: ${clean}`);
      } else {
        const opt = fld.options?.find((o) => o.id === String(raw));
        if (opt) parts.push(`${fld.label}: ${opt.label}`);
      }
    }
  }
  return parts.join(', ');
}

export const GENDER_IDENTITY_OPTIONS: readonly { id: GenderIdentityId; label: string; short: string }[] = [
  { id: 'cis-woman', label: 'Cisgender Woman', short: 'Cis Woman' },
  { id: 'cis-man', label: 'Cisgender Man', short: 'Cis Man' },
  { id: 'trans-woman', label: 'Transgender Woman', short: 'Trans Woman' },
  { id: 'trans-man', label: 'Transgender Man', short: 'Trans Man' },
  { id: 'nonbinary', label: 'Nonbinary', short: 'Nonbinary' },
  { id: 'genderfluid', label: 'Genderfluid', short: 'Genderfluid' },
  { id: 'agender', label: 'Agender', short: 'Agender' },
  { id: 'intersex', label: 'Intersex', short: 'Intersex' },
  { id: 'custom', label: 'Custom / Self-Described', short: 'Custom' },
];

export const PRONOUN_DISPLAY_PRESETS: readonly string[] = ['she/her', 'he/him', 'they/them', 'she/they', 'he/they', 'any pronouns'];

export const BODY_FRAME_OPTIONS: readonly { id: BodyFrameTrait; label: string }[] = [
  { id: 'feminine', label: 'Feminine frame' },
  { id: 'androgynous', label: 'Androgynous frame' },
  { id: 'masculine', label: 'Masculine frame' },
  { id: 'custom', label: 'Custom frame' },
];

export const CHEST_TRAIT_OPTIONS: readonly { id: ChestTrait; label: string }[] = [
  { id: 'flat', label: 'Flat chest' },
  { id: 'subtle', label: 'Subtle chest' },
  { id: 'developed', label: 'Developed chest' },
  { id: 'bound-compressed', label: 'Wearing binder / compression' },
  { id: 'post-top-surgery', label: 'Post top-surgery' },
];

export const REPRODUCTIVE_ANATOMY_OPTIONS: readonly { id: ReproductiveAnatomyTrait; label: string; hint: string }[] = [
  { id: 'ovarian-uterine', label: 'Ovarian / Uterine', hint: 'Supports optional menstrual cycle & reproductive health tracking' },
  { id: 'testicular', label: 'Testicular', hint: 'Standard androgen endocrine baseline' },
  { id: 'intersex-mixed', label: 'Intersex / Varied', hint: 'Fully customizable cycle & hormone profile' },
  { id: 'none-custom', label: 'Custom / Not Tracked', hint: 'Keep reproductive anatomy abstract or custom-noted' },
];

/** Default core UI options mapped onto `ReproductiveAnatomyTrait` for endocrine & cycle tracking. */
export const ENDOCRINE_BASELINE_OPTIONS: readonly { id: ReproductiveAnatomyTrait; label: string; hint: string }[] = [
  { id: 'ovarian-uterine', label: 'Estrogen / Cycle-capable baseline', hint: 'Supports optional 28-day cycle & basic endocrine tracking' },
  { id: 'testicular', label: 'Androgen baseline', hint: 'Standard androgen endocrine baseline' },
  { id: 'intersex-mixed', label: 'Varied / Intersex baseline', hint: 'Customizable cycle & hormone baseline' },
  { id: 'none-custom', label: 'Abstract / Not tracked', hint: 'Keep endocrine baseline untracked in core simulation' },
];

export const VOICE_PITCH_OPTIONS: readonly { id: VoicePitchTrait; label: string }[] = [
  { id: 'high', label: 'Higher pitch' },
  { id: 'mid-androgynous', label: 'Mid / Androgynous' },
  { id: 'low', label: 'Lower pitch' },
];

export const FACIAL_HAIR_OPTIONS: readonly { id: FacialHairTrait; label: string }[] = [
  { id: 'none', label: 'Smooth / None' },
  { id: 'light', label: 'Light / Stubble' },
  { id: 'full', label: 'Full facial hair' },
];

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v * 10) / 10));

export function defaultIdentityAnatomyForPronouns(pronouns: 'she' | 'he' | 'they' = 'they'): IdentityAnatomyProfile {
  if (pronouns === 'she') {
    return {
      genderIdentity: 'cis-woman',
      pronounDisplay: 'she/her',
      bodyFrame: 'feminine',
      chestTrait: 'developed',
      reproductiveAnatomy: 'ovarian-uterine',
      menstruates: false,
      voicePitch: 'high',
      facialHair: 'none',
      dysphoriaLevel: 0,
      euphoriaCount: 0,
    };
  }
  if (pronouns === 'he') {
    return {
      genderIdentity: 'cis-man',
      pronounDisplay: 'he/him',
      bodyFrame: 'masculine',
      chestTrait: 'flat',
      reproductiveAnatomy: 'testicular',
      menstruates: false,
      voicePitch: 'low',
      facialHair: 'light',
      dysphoriaLevel: 0,
      euphoriaCount: 0,
    };
  }
  return {
    genderIdentity: 'nonbinary',
    pronounDisplay: 'they/them',
    bodyFrame: 'androgynous',
    chestTrait: 'flat',
    reproductiveAnatomy: 'none-custom',
    menstruates: false,
    voicePitch: 'mid-androgynous',
    facialHair: 'none',
    dysphoriaLevel: 0,
    euphoriaCount: 0,
  };
}

export function identityAnatomyOf(game: Game, who: Id): IdentityAnatomyProfile {
  const c = game.world.characters[who];
  const base = defaultIdentityAnatomyForPronouns(c?.pronouns ?? 'they');
  const raw = c?.flags.identityAnatomy as unknown as Partial<IdentityAnatomyProfile> | undefined;
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    dysphoriaLevel: clamp(raw.dysphoriaLevel ?? 0),
    euphoriaCount: raw.euphoriaCount ?? 0,
  };
}

export function genderIdentityLabel(profile: IdentityAnatomyProfile): string {
  if (profile.genderIdentity === 'custom' && profile.customGenderLabel?.trim()) {
    return profile.customGenderLabel.trim();
  }
  return GENDER_IDENTITY_OPTIONS.find((o) => o.id === profile.genderIdentity)?.label ?? 'Nonbinary';
}

export function setIdentityAnatomy(
  game: Game,
  who: Id,
  patch: Partial<IdentityAnatomyProfile>,
  opts: { syncCycle?: boolean; silent?: boolean } = {},
): IdentityAnatomyProfile {
  const cur = identityAnatomyOf(game, who);
  const next: IdentityAnatomyProfile = {
    ...cur,
    ...patch,
    ...((patch.customAnatomy ?? cur.customAnatomy) ? { customAnatomy: { ...(patch.customAnatomy ?? cur.customAnatomy) } } : {}),
    dysphoriaLevel: clamp(patch.dysphoriaLevel ?? cur.dysphoriaLevel),
  };
  game.emit('identity.anatomy.update', { who, profile: next as unknown as Json });

  // Optionally keep food-health.ts natural menstrual cycle in sync when toggled
  if (opts.syncCycle !== false && patch.menstruates !== undefined) {
    const cfg = medicalConfigOf(game);
    const curMode = vitalsOf(game, who).cycle.mode;
    if (patch.menstruates && cfg.menstrualCycle && curMode === 'off') {
      setCycleMode(game, who, 'natural');
    } else if (!patch.menstruates && curMode === 'natural') {
      setCycleMode(game, who, 'off');
    }
  }
  return next;
}

export type AffirmationActionId = 'affirming-outfit' | 'voice-practice' | 'affirming-style' | 'peer-support' | 'binder-rest';

export function practiceGenderAffirmation(game: Game, who: Id, kind: AffirmationActionId): { ok: boolean; message: string } {
  const prof = identityAnatomyOf(game, who);
  const minutes = kind === 'voice-practice' ? 15 : kind === 'peer-support' ? 20 : 10;
  const labels: Record<AffirmationActionId, string> = {
    'affirming-outfit': 'You put together an outfit that feels unmistakably like you — a warm wave of gender euphoria settles in.',
    'voice-practice': 'You spend 15 quiet minutes on gentle voice resonance exercises — it feels natural and grounding.',
    'affirming-style': 'You freshen up your hair and look in the mirror with a genuine smile — it really feels like you.',
    'peer-support': 'You check in with supportive friends who see you clearly — feeling understood lifts a real weight.',
    'binder-rest': 'You take a safe binder break, stretch your ribs and shoulders, and breathe deeply.',
  };

  setIdentityAnatomy(
    game,
    who,
    {
      dysphoriaLevel: clamp(prof.dysphoriaLevel - 38),
      euphoriaCount: prof.euphoriaCount + 1,
      lastAffirmAt: game.world.time,
    },
    { syncCycle: false },
  );

  // Gender Euphoria is ALWAYS available even if the user disables dysphoria triggers!
  game.addCondition(who, 'gender-euphoria', 5);
  game.addStats(who, { 'need.fun': 8, 'need.social': kind === 'peer-support' ? 12 : 4 });
  if (kind === 'binder-rest') game.addStats(who, { 'need.energy': 6 });
  game.advance(minutes);
  const msg = labels[kind];
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

// ============================================================================
// 2. Neurodivergence & Mental Wellbeing (Sensory Load, Spoons, Flow & Therapy)
// ============================================================================

export interface MindWellbeingState {
  /** Current sensory overload pressure (0 = calm, 100 = overwhelmed). */
  sensoryLoad: number;
  /** Social battery reserve (100 = fresh, 0 = socially drained). */
  socialBattery: number;
  /** Executive-function "spoons" reserve (100 = steady, 0 = tapped out). */
  executiveSpoons: number;
  /** Active special-interest or hyperfocus flow timestamp. */
  flowKind?: 'special-interest' | 'hyperfocus';
  flowUntil?: number;
  therapySessions: number;
  lastTherapyAt?: number;
  lastDecompressAt?: number;
}

export const DEFAULT_MIND_STATE: MindWellbeingState = {
  sensoryLoad: 18,
  socialBattery: 78,
  executiveSpoons: 76,
  therapySessions: 0,
};

export function mindStateOf(game: Game, who: Id): MindWellbeingState {
  const c = game.world.characters[who];
  const raw = c?.flags.mindWellbeing as unknown as Partial<MindWellbeingState> | undefined;
  if (!raw) return { ...DEFAULT_MIND_STATE };
  return {
    sensoryLoad: clamp(raw.sensoryLoad ?? DEFAULT_MIND_STATE.sensoryLoad),
    socialBattery: clamp(raw.socialBattery ?? DEFAULT_MIND_STATE.socialBattery),
    executiveSpoons: clamp(raw.executiveSpoons ?? DEFAULT_MIND_STATE.executiveSpoons),
    flowKind: raw.flowKind,
    flowUntil: raw.flowUntil,
    therapySessions: raw.therapySessions ?? 0,
    lastTherapyAt: raw.lastTherapyAt,
    lastDecompressAt: raw.lastDecompressAt,
  };
}

function saveMindState(game: Game, who: Id, next: MindWellbeingState): void {
  game.emit('mind.wellbeing.update', { who, state: next as unknown as Json });
}

export interface MindWellbeingReport {
  enabled: boolean;
  sensoryEnabled: boolean;
  state: MindWellbeingState;
  /** Live venue sensory intensity estimate (0..100) based on venue noise & crowd size. */
  venueSensoryScore: number;
  venueSensoryLabel: string;
  inFlow: boolean;
  activeNeuroStrengths: string[];
  activeMentalIds: string[];
  dysphoriaVisible: boolean;
  dysphoriaLevel: number;
  hasEuphoria: boolean;
}

export function mindWellbeingReport(game: Game, who: Id): MindWellbeingReport {
  const cfg = medicalConfigOf(game);
  const st = mindStateOf(game, who);
  const ch = chronicHealthOf(game, who);
  const c = game.world.characters[who];
  const place = c ? game.world.places[c.location] : undefined;
  const crowd = c ? Object.values(game.world.characters).filter((o) => o.id !== who && o.location === c.location).length : 0;
  const noisy = !!(place?.tags.includes('bar') || place?.tags.includes('club') || place?.tags.includes('shop') || place?.tags.includes('cafe'));
  const calmHome = !!(place && (place.tags.includes('home') || place.tags.includes('park') || place.tags.includes('library')));
  const venueSensoryScore = clamp((calmHome ? 12 : noisy ? 46 : 26) + crowd * 9 * cfg.sensoryLoadMult, 5, 100);
  const venueSensoryLabel = venueSensoryScore >= 65 ? 'Loud & busy' : venueSensoryScore >= 38 ? 'Moderate buzz' : 'Calm & quiet';

  const activeMentalIds = mentalAndNeuroConditionIds(game).filter((id) => !!ch[id]);

  const activeNeuroStrengths: string[] = [];
  if (ch.autism) activeNeuroStrengths.push('Autism: Special-Interest Deep Flow (+20% skill & creativity focus when sensory load is calm)');
  if (ch.adhd) activeNeuroStrengths.push('ADHD: Creative Hyperfocus Bursts & rapid ideation when engaged');
  if (ch.anxiety || ch['social-anxiety']) activeNeuroStrengths.push('High perceptiveness & thoughtful preparation when grounded');

  const prof = identityAnatomyOf(game, who);
  return {
    enabled: cfg.mentalHealthAndNeuro,
    sensoryEnabled: cfg.mentalHealthAndNeuro && cfg.sensoryAndExecutiveLoad,
    state: st,
    venueSensoryScore,
    venueSensoryLabel,
    inFlow: !!(st.flowUntil && st.flowUntil > game.world.time),
    activeNeuroStrengths,
    activeMentalIds,
    dysphoriaVisible: cfg.genderDysphoria && prof.dysphoriaLevel >= 15,
    dysphoriaLevel: cfg.genderDysphoria ? prof.dysphoriaLevel : 0,
    hasEuphoria: game.hasCondition(who, 'gender-euphoria'),
  };
}

export type DecompressionMethod = 'headphones' | 'stimming' | 'quiet-room' | 'weighted-rest';

/** Authentic neurodivergent sensory decompression & stimming toolkit. */
export function useSensoryDecompression(game: Game, who: Id, method: DecompressionMethod = 'stimming'): { ok: boolean; message: string } {
  const st = mindStateOf(game, who);
  const drops: Record<DecompressionMethod, { sensory: number; social: number; spoons: number; mins: number; line: string }> = {
    headphones: {
      sensory: 34,
      social: 10,
      spoons: 14,
      mins: 10,
      line: 'You slip on noise-cancelling headphones and let the background hum fade into soft silence.',
    },
    stimming: {
      sensory: 30,
      social: 12,
      spoons: 16,
      mins: 10,
      line: 'You take a few unhurried minutes to stim freely and regulate your nervous system — everything feels sharper and steadier.',
    },
    'quiet-room': {
      sensory: 44,
      social: 24,
      spoons: 22,
      mins: 20,
      line: 'You step into a dim, quiet space away from chatter — your sensory load drops and your social battery recharges.',
    },
    'weighted-rest': {
      sensory: 42,
      social: 18,
      spoons: 24,
      mins: 25,
      line: 'Deep pressure under a weighted blanket settles your pulse and restores your executive spoons.',
    },
  };
  const spec = drops[method];
  saveMindState(game, who, {
    ...st,
    sensoryLoad: clamp(st.sensoryLoad - spec.sensory),
    socialBattery: clamp(st.socialBattery + spec.social),
    executiveSpoons: clamp(st.executiveSpoons + spec.spoons),
    lastDecompressAt: game.world.time,
  });

  // Also ease active sensory/anxiety/autism/ptsd chronic flares gently
  const ch = { ...chronicHealthOf(game, who) };
  let chChanged = false;
  for (const cid of ['autism', 'anxiety', 'social-anxiety', 'ptsd', 'ocd']) {
    if (ch[cid]) {
      ch[cid] = { ...ch[cid]!, flare: clamp(ch[cid]!.flare - 28) };
      chChanged = true;
    }
  }
  if (chChanged) game.emit('chronic.update', { who, map: ch as unknown as Json });

  game.addStats(who, { 'need.energy': 6, 'need.fun': 6 });
  game.advance(spec.mins);
  if (game.char(who).isPlayer) game.narrate(spec.line, 'good');
  return { ok: true, message: spec.line };
}

/** Authentic neurodivergent strength: enter Special-Interest Deep Flow (Autism) or Hyperfocus Burst (ADHD). */
export function channelFocusFlow(
  game: Game,
  who: Id,
  kind: 'special-interest' | 'hyperfocus' = 'special-interest',
): { ok: boolean; message: string } {
  const cfg = medicalConfigOf(game);
  if (!cfg.mentalHealthAndNeuro || !cfg.sensoryAndExecutiveLoad) {
    return { ok: false, message: 'Sensory & Executive Flow mechanics are currently toggled off in Rules & AI.' };
  }
  const st = mindStateOf(game, who);
  if (st.sensoryLoad >= 82) {
    return { ok: false, message: 'Sensory load is too high right now — decompress for a few minutes first.' };
  }
  const until = game.world.time + 180;
  saveMindState(game, who, {
    ...st,
    flowKind: kind,
    flowUntil: until,
    executiveSpoons: clamp(st.executiveSpoons + 18),
  });
  game.addCondition(who, 'neuro-flow', 3);
  game.addStats(who, { 'need.fun': 12 });
  game.advance(10);
  const msg =
    kind === 'special-interest'
      ? 'You lock into Special-Interest Deep Flow — time disappears in the best way (+20% learning & creativity focus for 3h).'
      : 'An ADHD Hyperfocus Burst kicks in — ideas snap together fast (+20% learning & creativity focus for 3h).';
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Attend Counseling / CBT / Affirming Therapy (clinic €35 or community peer support €0). */
export function attendTherapySession(
  game: Game,
  who: Id,
  opts: { fee?: number; style?: 'cbt' | 'affirming' | 'community' } = {},
): { ok: boolean; message: string } {
  const style = opts.style ?? 'cbt';
  const fee = opts.fee ?? (style === 'community' ? 0 : 35);
  if (fee > 0 && game.stat(who, 'money') < fee) {
    return { ok: false, message: `Need ${money(fee, { compact: true })} for a therapy session (Community Peer Support is free).` };
  }
  if (fee > 0) {
    pay(game, who, -fee, {
      with: 'Mental Health & Counseling',
      category: 'health',
      note: style === 'affirming' ? 'Affirming therapy' : 'CBT session',
    });
  }
  const st = mindStateOf(game, who);
  saveMindState(game, who, {
    ...st,
    sensoryLoad: clamp(st.sensoryLoad - 22),
    socialBattery: clamp(st.socialBattery + 14),
    executiveSpoons: clamp(st.executiveSpoons + 28),
    therapySessions: st.therapySessions + 1,
    lastTherapyAt: game.world.time,
  });

  // Calm all active mental/neurodivergent chronic conditions cleanly
  const ch = { ...chronicHealthOf(game, who) };
  let changed = false;
  for (const cid of mentalAndNeuroConditionIds(game)) {
    if (ch[cid]) {
      ch[cid] = { ...ch[cid]!, flare: clamp(ch[cid]!.flare - 42), lastDailyAt: game.world.time };
      changed = true;
    }
  }
  if (changed) game.emit('chronic.update', { who, map: ch as unknown as Json });

  if (style === 'affirming') {
    const prof = identityAnatomyOf(game, who);
    setIdentityAnatomy(game, who, { dysphoriaLevel: clamp(prof.dysphoriaLevel - 35) }, { syncCycle: false });
    game.addCondition(who, 'gender-euphoria', 4);
  }
  game.addCondition(who, 'grounded-mind', 6);
  game.addStats(who, { 'need.fun': 10, 'need.social': 10 });
  game.advance(45);
  const msg =
    style === 'community'
      ? 'You spend 45 minutes in a welcoming peer support group — feeling understood restores your spoons and eases mental pressure.'
      : style === 'affirming'
        ? `Your affirming counseling session (${money(fee, { compact: true })}) leaves you feeling grounded, seen, and steadier.`
        : `Your CBT & counseling session (${money(fee, { compact: true })}) untangles the week's stress and leaves you with fresh coping tools.`;
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

/** Zero-guilt low-spoon self-care reset designed for Depression, Burnout, and tough ADHD mornings. */
export function gentleLowSpoonCare(game: Game, who: Id): { ok: boolean; message: string } {
  const st = mindStateOf(game, who);
  saveMindState(game, who, {
    ...st,
    sensoryLoad: clamp(st.sensoryLoad - 18),
    executiveSpoons: clamp(st.executiveSpoons + 24),
  });
  const ch = { ...chronicHealthOf(game, who) };
  if (ch.depression) {
    ch.depression = { ...ch.depression, flare: clamp(ch.depression.flare - 30) };
    game.emit('chronic.update', { who, map: ch as unknown as Json });
  }
  game.addStats(who, { 'need.energy': 10, 'need.fun': 10, 'need.hygiene': 8 });
  game.advance(15);
  const msg = 'You take one gentle, low-friction step — fresh water, a stretch by the window, zero pressure. Your spoons tick back up.';
  if (game.char(who).isPlayer) game.narrate(msg, 'good');
  return { ok: true, message: msg };
}

// ============================================================================
// 3. Apply Starting Identity, Anatomy & Health Profile from Character Creation
// ============================================================================

export function applyStartingIdentityAndHealth(game: Game, who: Id, spec: PlayerSpec): void {
  const raw = spec.identityAnatomy as
    (Partial<IdentityAnatomyProfile> & { startingCycleMode?: CycleMode; startingDiabetesMode?: DiabetesMode }) | undefined;
  if (raw) {
    const { startingCycleMode, startingDiabetesMode, ...profilePatch } = raw;
    setIdentityAnatomy(game, who, profilePatch, { syncCycle: !startingCycleMode });
    if (startingCycleMode && startingCycleMode !== 'off') {
      setCycleMode(game, who, startingCycleMode);
    }
    if (startingDiabetesMode && startingDiabetesMode !== 'none') {
      setDiabetesMode(game, who, startingDiabetesMode);
    }
  }
  if (Array.isArray(spec.startingConditions)) {
    for (const condId of spec.startingConditions) {
      if (typeof condId === 'string' && condId.trim()) {
        toggleChronicCondition(game, who, condId, true);
      }
    }
  }
}

export function registerMindBodyIdentitySystem(api: ModApi): void {
  api.event<{ who: Id; profile: Json }>({
    id: 'identity.anatomy.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.identityAnatomy = structuredClone(d.profile);
    },
    describe: () => null,
  });

  api.event<{ who: Id; state: Json }>({
    id: 'mind.wellbeing.update',
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      c.flags.mindWellbeing = structuredClone(d.state);
      const needs = c.flags.microNeeds;
      if (!needs || typeof needs !== 'object' || Array.isArray(needs)) return;
      const state = d.state as unknown as MindWellbeingState;
      if ('sensory-load' in needs) needs['sensory-load'] = 100 - state.sensoryLoad;
      if ('executive-spoons' in needs) needs['executive-spoons'] = state.executiveSpoons;
      if ('social-battery' in needs) needs['social-battery'] = state.socialBattery;
    },
    describe: () => null,
  });

  // Positive, authentic conditions for neurodivergent flow, therapy grounding, and gender euphoria
  api.condition({
    id: 'neuro-flow',
    label: 'Deep Flow',
    description: 'Locked into special-interest or hyperfocus flow — learning and creativity click effortlessly.',
    tone: 'good',
    category: 'mood',
    mood: 8,
    gains: { 'attribute.intelligence': 1.2, 'attribute.creativity': 1.25, 'skill.computing': 1.2, 'skill.cooking': 1.15 },
    remedyHint: 'Enjoy the momentum, and remember water and a quiet rest afterward.',
  });

  api.condition({
    id: 'grounded-mind',
    label: 'Grounded & Supported',
    description: 'Steady perspective and fresh coping tools after counseling or peer support.',
    tone: 'good',
    category: 'mood',
    mood: 7,
    gains: { 'attribute.composure': 1.2 },
    drains: { 'need.fun': 0.85 },
    remedyHint: 'Sustained by therapy, journaling, and healthy boundaries.',
  });

  api.condition({
    id: 'gender-euphoria',
    label: 'Gender Euphoria',
    description: 'Feeling deeply comfortable and affirmed in your own skin.',
    tone: 'good',
    category: 'mood',
    mood: 10,
    gains: { 'attribute.presence': 1.2, 'attribute.composure': 1.15 },
    impressions: { social: 0.05, date: 0.05 },
    remedyHint: 'Nurtured by affirming style, supportive people, and self-expression.',
  });

  // Gentle 3-hourly sensory & spoon drift ONLY when the player has an active neurodivergent/mental condition
  // (zero-event fast path when none are enabled so 60-day saves stay ultra-fast!).
  api.system({
    id: 'core-life.mind-sensory-tick',
    each: 'player',
    every: 180,
    run(game) {
      const cfg = medicalConfigOf(game);
      if (!cfg.mentalHealthAndNeuro || !cfg.sensoryAndExecutiveLoad) return;
      const me = game.player;
      const ch = chronicHealthOf(game, me.id);
      const hasNeuro = mentalAndNeuroConditionIds(game).some((id) => !!ch[id]);
      if (!hasNeuro) return;

      const rep = mindWellbeingReport(game, me.id);
      const st = rep.state;
      const noisyVenue = rep.venueSensoryScore >= 55;
      const calmVenue = rep.venueSensoryScore <= 22;

      const sensoryDelta = noisyVenue ? (ch.autism ? 14 : 8) * cfg.sensoryLoadMult : calmVenue ? -14 * cfg.recoverySpeedMult : -3;
      const socialDelta = noisyVenue ? -(ch.autism || ch['social-anxiety'] ? 12 : 6) : calmVenue ? 10 : 0;
      const spoonDelta = game.stat(me.id, 'need.energy') < 30 ? -10 : calmVenue ? 8 : -2;

      const nextSensory = clamp(st.sensoryLoad + sensoryDelta);
      const nextSocial = clamp(st.socialBattery + socialDelta);
      const nextSpoons = clamp(st.executiveSpoons + spoonDelta);

      if (
        Math.abs(nextSensory - st.sensoryLoad) >= 2 ||
        Math.abs(nextSocial - st.socialBattery) >= 2 ||
        Math.abs(nextSpoons - st.executiveSpoons) >= 2
      ) {
        saveMindState(game, me.id, {
          ...st,
          sensoryLoad: nextSensory,
          socialBattery: nextSocial,
          executiveSpoons: nextSpoons,
        });
      }
    },
  });
}

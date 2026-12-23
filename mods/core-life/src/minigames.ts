// Modular Minigame Registry & Reward Engine.
// Supports 8 distinct tactile minigame mechanics (`sequence`, `precision`, `focus`, `breath`,
// `memory`, `sort`, `rhythm`, `observe`) with explicit everyday-life pose & scene bindings
// using the unified Player & NPC Character Actor model.
// Always allows effortless 1-click Auto-Complete (or mid-game partial-progress skip).

import { money, type ActionOption, type Game, type Id, type Json } from '@lifesim/engine';
import { mindStateOf } from './mind-body-identity';

export type MinigameCategory = 'fitness' | 'cooking' | 'chores' | 'work' | 'study' | 'selfcare' | 'social' | 'games';
export type MinigameMechanic = 'sequence' | 'precision' | 'focus' | 'breath' | 'memory' | 'sort' | 'rhythm' | 'observe';
export type MinigameSceneProp =
  | 'cafe-table'
  | 'shower-booth'
  | 'desk-study'
  | 'couch-lounge'
  | 'laundry-station'
  | 'creative-easel'
  | 'cafe-bar'
  | 'desk'
  | 'broom'
  | 'selfcare-aura'
  | 'creative-stage'
  | 'track'
  | 'mat'
  | 'none';
export type MinigameOutfitContext = 'workout' | 'kitchen' | 'dojo' | 'barista' | 'work' | 'study' | 'selfcare' | 'chore' | 'social' | 'casual';

export interface MinigameChoiceToken {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export interface MinigameSortBin {
  id: string;
  label: string;
  icon: string;
  items: readonly string[];
}

export interface MinigameMemoryPair {
  id: string;
  label: string;
  icon: string;
}

export interface MinigameObserveDetail {
  label: string;
  icon: string;
  x: number;
  y: number;
}

export interface MinigameRhythmLane {
  key: string;
  label: string;
  icon: string;
  color: string;
}

export interface MinigameSpec {
  id: string;
  category: MinigameCategory;
  title: string;
  subtitle: string;
  mechanic: MinigameMechanic;
  sceneProp: MinigameSceneProp;
  /** Explicit `[idle/startPose, active/peakPose]` from BUILTIN_POSES — never falls back to mismatched gym/sink poses. */
  posePair: readonly [string, string];
  companionPose?: string;
  outfitContext: MinigameOutfitContext;
  accent: string;
  rounds: number;
  skillId?: string;
  /** Render a present NPC companion/customer beside the player on the same character rig stage. */
  showCompanion?: boolean;
  companionRoleLabel?: string;
  cues: readonly string[];
  sequenceTokens?: readonly MinigameChoiceToken[];
  sortBins?: readonly MinigameSortBin[];
  memoryPairs?: readonly MinigameMemoryPair[];
  observeDetails?: readonly MinigameObserveDetail[];
  rhythmLanes?: readonly MinigameRhythmLane[];
  /** Action ID substrings that trigger this minigame. */
  matchActionIds?: readonly string[];
  /** Label regex matched cleanly when exclusions pass. */
  matchLabelRegex?: string;
  bonus?: {
    moneyMax?: number;
    funMax?: number;
    xpMax?: number;
    sensoryRelief?: number;
    spoonsRestore?: number;
    flowThreshold?: number;
  };
  custom?: boolean;
}

export interface MinigameActivityOverride {
  mode?: 'default' | 'cutscene' | 'interactive' | 'auto';
  mechanic?: MinigameMechanic;
  sceneProp?: MinigameSceneProp;
  posePair?: readonly [string, string];
  rounds?: number;
}

export const DEFAULT_CUTSCENE_CATEGORIES = new Set<MinigameCategory>(['selfcare', 'chores']);

export interface MinigameOutcome {
  score: number; // 0..100
  grade: 'Masterful' | 'Great' | 'Steady' | 'Auto-Finished (Partial Bonus)' | 'Auto (Base Skill)';
  autoCompleted: boolean;
  partialProgress: number;
  bonusMoney: number;
  bonusFun: number;
  bonusXp: number;
  sensoryRelief: number;
  earnedFlow: boolean;
  summary: string;
}

export const MINIGAME_CATEGORIES: readonly { id: MinigameCategory; label: string; description: string }[] = [
  { id: 'fitness', label: 'Fitness & Martial Arts', description: 'Workouts, routines, live classes & dojo drills' },
  { id: 'cooking', label: 'Cooking & Kitchen', description: 'Chopping, searing, baking & plating' },
  { id: 'chores', label: 'Chores & Maintenance', description: 'Laundry sorting, dishwashing, tidying & repairs' },
  { id: 'work', label: 'Work Shifts', description: 'Barista rush, retail stocking & office sprints' },
  { id: 'study', label: 'Study & Skills', description: 'Lessons, exams, reading & deep focus sessions' },
  { id: 'selfcare', label: 'Self-Care & Neuro', description: 'Calm breathing, showers & cozy unwinding' },
  { id: 'social', label: 'Social & Creative', description: 'Sketching, music, writing & shared jams' },
  { id: 'games', label: 'Cards & Board Games', description: 'Poker, solitaire, chess & tabletop play' },
];

export const MINIGAME_MECHANICS: readonly { id: MinigameMechanic; label: string; hint: string }[] = [
  { id: 'sequence', label: 'Order / Sequence', hint: 'Press multi-step recipes or builds in order' },
  { id: 'precision', label: 'Precision Bar', hint: 'Lock in cursor timing inside the green band' },
  { id: 'focus', label: 'Insight Focus', hint: 'Catch converging insight orbs cleanly' },
  { id: 'breath', label: 'Calm Breath', hint: 'Gentle hold & release breathing flow' },
  { id: 'memory', label: 'Memory Match', hint: 'Flip & match concept cards cleanly' },
  { id: 'sort', label: 'Quick Sort', hint: 'Route items into 3 matching bins' },
  { id: 'rhythm', label: 'Rhythm / Beat Pads', hint: 'Hit pulsing 3-lane A / S / D cues' },
  { id: 'observe', label: 'Cozy Observe', hint: 'Zero-fail scene detail spotting' },
];

export const MINIGAME_SCENE_PRESETS: readonly {
  id: MinigameSceneProp;
  label: string;
  posePair: readonly [string, string];
  outfitContext: MinigameOutfitContext;
}[] = [
  { id: 'cafe-table', label: 'Café Table (Seated)', posePair: ['sit-cafe-idle', 'sit-cafe-sip'], outfitContext: 'casual' },
  { id: 'cafe-bar', label: 'Espresso Counter', posePair: ['stand-barista-pour', 'cook-sear'], outfitContext: 'barista' },
  { id: 'shower-booth', label: 'Shower & Steam Stall', posePair: ['stand-shower-wash', 'stand-shower-rinse'], outfitContext: 'selfcare' },
  { id: 'desk-study', label: 'Desk & Study Lamp', posePair: ['sit-desk-type', 'sit-desk-write'], outfitContext: 'study' },
  { id: 'couch-lounge', label: 'Living Room Couch', posePair: ['sit-couch-relax', 'sit-couch-lean'], outfitContext: 'casual' },
  { id: 'laundry-station', label: 'Laundry Folding Station', posePair: ['stand-fold-laundry', 'cook-prep'], outfitContext: 'chore' },
  { id: 'creative-easel', label: 'Creative Studio & Easel', posePair: ['stand-paint-stroke', 'cook-prep'], outfitContext: 'social' },
  { id: 'broom', label: 'Room Tidy & Sweep', posePair: ['cook-prep', 'cook-sear'], outfitContext: 'chore' },
  { id: 'selfcare-aura', label: 'Seated Calm Aura', posePair: ['sit-meditate-out', 'sit-meditate-in'], outfitContext: 'selfcare' },
  { id: 'track', label: 'Outdoor Stride Path', posePair: ['sprint-left', 'sprint-right'], outfitContext: 'workout' },
];

export const BUILTIN_MINIGAMES: readonly MinigameSpec[] = [
  {
    id: 'work.barista-rush',
    category: 'work',
    title: 'Espresso Counter Rush',
    subtitle: 'Build each guest order cleanly to earn bonus tips & regulars’ warmth.',
    mechanic: 'sequence',
    sceneProp: 'cafe-bar',
    posePair: ['stand-barista-pour', 'cook-sear'],
    companionPose: 'sit-cafe-idle',
    outfitContext: 'barista',
    accent: '#f59e0b',
    rounds: 4,
    skillId: 'skill.service',
    showCompanion: true,
    companionRoleLabel: 'Guest',
    cues: [
      'Morning oat latte — pull espresso, steam milk, finish with foam!',
      'Double americano — grind fresh beans, pull shot, top cleanly.',
      'Iced vanilla brew — swirl syrup, pull shot, serve crisp.',
      'Caramel flat white — lock portafilter, velvet foam, serve warm!',
    ],
    sequenceTokens: [
      { id: 'grind', label: 'Pull Shot', icon: '☕', color: '#d97706' },
      { id: 'milk', label: 'Steam Milk', icon: '🥛', color: '#f8fafc' },
      { id: 'syrup', label: 'Flavor', icon: '🍯', color: '#fbbf24' },
      { id: 'serve', label: 'Serve', icon: '✨', color: '#4ade80' },
    ],
    matchActionIds: ['barista-shift', 'cafe-shift'],
    matchLabelRegex: '\\b(barista shift|coffee shift|café shift|cafe shift|espresso shift)\\b',
    bonus: { moneyMax: 14, funMax: 6, xpMax: 18, flowThreshold: 84 },
  },
  {
    id: 'work.shop-sort',
    category: 'work',
    title: 'Stock & Counter Sort',
    subtitle: 'Route deliveries & basket items cleanly to keep shelves moving.',
    mechanic: 'sort',
    sceneProp: 'cafe-bar',
    posePair: ['cook-prep', 'stand-fold-laundry'],
    companionPose: 'sit-cafe-idle',
    outfitContext: 'work',
    accent: '#34d399',
    rounds: 5,
    skillId: 'skill.service',
    showCompanion: true,
    companionRoleLabel: 'Customer',
    cues: [
      'Morning crate arrived — sort each item into the right section!',
      'Keep chilled produce fresh and dry pantry goods stacked.',
      'Wave of express checkout bags — keep pace steady!',
    ],
    sortBins: [
      { id: 'fresh', label: 'Chilled / Fresh', icon: '🥬', items: ['Organic Greens', 'Oat Milk Carton', 'Fresh Berries', 'Free-Range Eggs'] },
      { id: 'pantry', label: 'Dry Pantry', icon: '🥫', items: ['Wholegrain Pasta', 'Wildflower Honey', 'Roasted Coffee', 'Sea Salt Jar'] },
      { id: 'express', label: 'Front Counter', icon: '🛍️', items: ['Warm Baguette', 'Gift Receipt', 'Loyalty Card', 'Craft Pastry'] },
    ],
    matchActionIds: ['shop-shift', 'retail-shift', 'cashier-shift'],
    matchLabelRegex: '\\b(shop shift|store shift|cashier shift|retail shift|stocking)\\b',
    bonus: { moneyMax: 15, funMax: 5, xpMax: 18, flowThreshold: 82 },
  },
  {
    id: 'work.desk-sprint',
    category: 'work',
    title: 'Desk & Focus Shift',
    subtitle: 'Lock in steady focus pulses across your shift for extra pay & mastery.',
    mechanic: 'precision',
    sceneProp: 'desk-study',
    posePair: ['sit-desk-type', 'sit-desk-write'],
    outfitContext: 'work',
    accent: '#38bdf8',
    rounds: 4,
    skillId: 'skill.focus',
    showCompanion: false,
    cues: [
      'Clear the morning queue while your head is sharp.',
      'Steady rhythm through the midday sprint.',
      'Double-check the tricky details before sign-off.',
      'Wrap up the final stretch cleanly.',
    ],
    matchActionIds: ['work.shift', 'core-life.work', 'jobs.work'],
    matchLabelRegex: '\\b(work shift|clock in|take a shift|freelance|code sprint)\\b',
    bonus: { moneyMax: 16, funMax: 5, xpMax: 20, flowThreshold: 82 },
  },
  {
    id: 'study.exam-memory',
    category: 'study',
    title: 'Concept Memory Match',
    subtitle: 'Flip & pair related study concepts to lock lessons & exam prep into memory.',
    mechanic: 'memory',
    sceneProp: 'desk-study',
    posePair: ['sit-desk-write', 'sit-desk-type'],
    outfitContext: 'study',
    accent: '#818cf8',
    rounds: 4,
    skillId: 'skill.study',
    showCompanion: false,
    cues: ['Pair matching concepts cleanly — take your time and watch patterns click.'],
    memoryPairs: [
      { id: 'theory', label: 'Theory', icon: '📘' },
      { id: 'formula', label: 'Logic', icon: '📐' },
      { id: 'lab', label: 'Practice', icon: '🧪' },
      { id: 'thesis', label: 'Thesis', icon: '💡' },
    ],
    matchActionIds: ['learning.exam', 'learning.lesson', 'learning.attend'],
    matchLabelRegex: '\\b(sit exam|take exam|attend class|attend lesson|take a lesson)\\b',
    bonus: { funMax: 8, xpMax: 26, flowThreshold: 82 },
  },
  {
    id: 'study.deep-focus',
    category: 'study',
    title: 'Deep Focus & Study Flow',
    subtitle: 'Catch glowing insight notes at your desk — sparks Flow State & faster learning.',
    mechanic: 'focus',
    sceneProp: 'desk-study',
    posePair: ['sit-desk-type', 'sit-desk-write'],
    outfitContext: 'study',
    accent: '#60a5fa',
    rounds: 4,
    skillId: 'skill.study',
    showCompanion: false,
    cues: [
      'Spot the core idea and anchor it.',
      'Link ideas together before distraction creeps in.',
      'Tune out noise — ride your focus groove.',
      'Synthesize what clicked into lasting mastery!',
    ],
    matchActionIds: ['core-life.study', 'core-life.desk-focus', 'core-life.trait-deep-study', 'study', 'research'],
    matchLabelRegex: '\\b(study|desk focus|deep study|revise|research|write notes)\\b',
    bonus: { funMax: 8, xpMax: 24, sensoryRelief: 6, flowThreshold: 80 },
  },
  {
    id: 'selfcare.grounding',
    category: 'selfcare',
    title: 'Seated Breath & Sensory Calm',
    subtitle: 'Hold & release with the calm halo to soothe sensory overload and restore spoons.',
    mechanic: 'breath',
    sceneProp: 'selfcare-aura',
    posePair: ['sit-meditate-out', 'sit-meditate-in'],
    outfitContext: 'selfcare',
    accent: '#c084fc',
    rounds: 3,
    showCompanion: false,
    cues: [
      'Sit comfortably — inhale gently as the calm ring expands.',
      'Exhale slowly — let shoulders drop away from your ears.',
      'One final unhurried breath — grounded and centered.',
    ],
    matchActionIds: ['core-life.breathe', 'stim', 'decompression', 'quiet-break', 'meditat', 'grounding', 'therapy'],
    matchLabelRegex: '\\b(breather|quiet breath|decompress|stim|ground|meditate|sensory break|quiet break)\\b',
    bonus: { funMax: 12, sensoryRelief: 22, spoonsRestore: 20, flowThreshold: 84 },
  },
  {
    id: 'selfcare.hygiene-refresh',
    category: 'selfcare',
    title: 'Warm Shower & Refresh',
    subtitle: 'Follow the 3 soothing wash beats under warm steam for an extra freshness & mood boost.',
    mechanic: 'rhythm',
    sceneProp: 'shower-booth',
    posePair: ['stand-shower-wash', 'stand-shower-rinse'],
    outfitContext: 'selfcare',
    accent: '#38bdf8',
    rounds: 3,
    showCompanion: false,
    cues: [
      'Step under warm water — let shoulders unwind.',
      'Lather & scrub away the day’s tension.',
      'Cool crisp rinse — step out feeling brand new.',
    ],
    rhythmLanes: [
      { key: 'a', label: 'Warm Steam', icon: '🫧', color: '#38bdf8' },
      { key: 's', label: 'Wash & Scrub', icon: '🧼', color: '#2dd4bf' },
      { key: 'd', label: 'Fresh Rinse', icon: '💧', color: '#60a5fa' },
    ],
    matchActionIds: ['core-life.shower', 'core-life.freshen-up', 'style.groom', 'shower', 'freshen', 'bath'],
    matchLabelRegex: '\\b(take a shower|freshen up|warm bath|groom|skincare)\\b',
    bonus: { funMax: 9, sensoryRelief: 14, spoonsRestore: 10, flowThreshold: 84 },
  },
  {
    id: 'selfcare.cozy-observe',
    category: 'selfcare',
    title: 'Cozy Moment Watching',
    subtitle: 'Notice warm little details unfolding around you — cozy, zero-fail relaxation.',
    mechanic: 'observe',
    sceneProp: 'cafe-table',
    posePair: ['sit-cafe-idle', 'sit-cafe-sip'],
    outfitContext: 'casual',
    accent: '#f59e0b',
    rounds: 3,
    showCompanion: true,
    companionRoleLabel: 'Passerby',
    cues: [
      'Take a slow sip and notice small warm details around the room.',
      'No rush, no score penalty — just soak in the moment (or hit Auto anytime).',
    ],
    observeDetails: [
      { label: 'Sunlight through glass', icon: '☀️', x: 22, y: 26 },
      { label: 'Steaming mug aroma', icon: '☕', x: 66, y: 60 },
      { label: 'Rain & quiet hum', icon: '🪟', x: 76, y: 28 },
      { label: 'Sketchbook across table', icon: '📓', x: 28, y: 66 },
      { label: 'Friendly murmured laugh', icon: '💬', x: 52, y: 24 },
    ],
    matchActionIds: ['core-life.people-watch', 'core-life.unwind', 'core-life.tv'],
    matchLabelRegex: '\\b(people-watch|soak it in|unwind|watch tv|relax on)\\b',
    bonus: { funMax: 11, sensoryRelief: 16, spoonsRestore: 14, flowThreshold: 80 },
  },
  {
    id: 'chores.laundry-sort',
    category: 'chores',
    title: 'Laundry Sort & Fold',
    subtitle: 'Toss each garment into Lights, Darks, or Delicates before folding cleanly.',
    mechanic: 'sort',
    sceneProp: 'laundry-station',
    posePair: ['stand-fold-laundry', 'cook-prep'],
    outfitContext: 'chore',
    accent: '#38bdf8',
    rounds: 4,
    showCompanion: false,
    cues: ['Separate fabrics cleanly so everything stays crisp and soft!'],
    sortBins: [
      { id: 'lights', label: 'Lights & Whites', icon: '🤍', items: ['Crisp White Tee', 'Cream Pillowcase', 'Canvas Tote', 'Cotton Socks'] },
      { id: 'darks', label: 'Darks & Denim', icon: '🖤', items: ['Charcoal Hoodie', 'Raw Denim Jeans', 'Black Joggers', 'Navy Sweater'] },
      { id: 'delicate', label: 'Delicates / Active', icon: '🪻', items: ['Mesh Knit Top', 'Silk Scarf', 'Gym Compression', 'Soft Cardigan'] },
    ],
    matchActionIds: ['style.laundry'],
    matchLabelRegex: '\\b(do laundry|wash clothes|fold laundry|laundry)\\b',
    bonus: { funMax: 7, sensoryRelief: 8, flowThreshold: 82 },
  },
  {
    id: 'chores.tidy-sweep',
    category: 'chores',
    title: 'Tidy & Room Reset',
    subtitle: 'Hit the rhythm zones to sweep, straighten, and refresh your space in record time.',
    mechanic: 'precision',
    sceneProp: 'broom',
    posePair: ['cook-prep', 'cook-sear'],
    outfitContext: 'chore',
    accent: '#4ade80',
    rounds: 4,
    showCompanion: false,
    cues: [
      'Clear surfaces and gather stray clutter.',
      'Sweep the corners until floorboards gleam.',
      'Straighten cushions and air out the room.',
      'Final polish — feels peaceful already!',
    ],
    matchActionIds: ['clean', 'tidy', 'vacuum', 'repair', 'fix'],
    matchLabelRegex: '\\b(tidy|clean up|sweep|vacuum|straighten|repair|fix the)\\b',
    bonus: { funMax: 8, xpMax: 14, sensoryRelief: 10, flowThreshold: 82 },
  },
  {
    id: 'social.creative-jam',
    category: 'social',
    title: 'Creative Beat & Brush Flow',
    subtitle: 'Play the 3 creative pads (A / S / D) to catch sparks and enter creative Flow State.',
    mechanic: 'rhythm',
    sceneProp: 'creative-easel',
    posePair: ['stand-paint-stroke', 'cook-prep'],
    companionPose: 'sit-cafe-idle',
    outfitContext: 'social',
    accent: '#f472b6',
    rounds: 4,
    skillId: 'skill.creativity',
    showCompanion: true,
    companionRoleLabel: 'Company',
    cues: ['Hit the glowing pad as the spark arrives — sketch, strum, or blend!', 'Stay loose and ride the creative rhythm.'],
    rhythmLanes: [
      { key: 'a', label: 'Sketch / Chord', icon: '✏️', color: '#f472b6' },
      { key: 's', label: 'Color / Groove', icon: '🎨', color: '#a855f7' },
      { key: 'd', label: 'Detail / Riff', icon: '🎵', color: '#fbbf24' },
    ],
    matchActionIds: ['core-life.trait-sketch', 'paint', 'sketch', 'music', 'guitar', 'piano', 'journal-write', 'craft', 'sing'],
    matchLabelRegex: '\\b(sketch|paint|draw a picture|drawing|play music|guitar|piano|write a story|compose|jam|karaoke)\\b',
    bonus: { funMax: 14, xpMax: 22, sensoryRelief: 8, flowThreshold: 78 },
  },
  {
    id: 'fitness.outdoor-stride',
    category: 'fitness',
    title: 'Outdoor Stride Rhythm',
    subtitle: 'Find a springy cadence along the street & path for extra stamina and endorphins.',
    mechanic: 'rhythm',
    sceneProp: 'track',
    posePair: ['sprint-left', 'sprint-right'],
    outfitContext: 'workout',
    accent: '#38bdf8',
    rounds: 4,
    skillId: 'skill.fitness',
    showCompanion: false,
    cues: ['Alternate left & right strides in smooth rhythm along the path!'],
    rhythmLanes: [
      { key: 'a', label: 'Left Stride', icon: '👟', color: '#38bdf8' },
      { key: 's', label: 'Breathe Steady', icon: '💨', color: '#4ade80' },
      { key: 'd', label: 'Right Stride', icon: '⚡', color: '#fbbf24' },
    ],
    matchActionIds: ['core-life.trait-jog'],
    matchLabelRegex: '\\b(go for a jog|morning jog|run outside)\\b',
    bonus: { funMax: 10, xpMax: 20, sensoryRelief: 10, flowThreshold: 80 },
  },
];

function customMinigameList(game: Game): MinigameSpec[] {
  const raw = game.world.flags.customMinigames;
  return Array.isArray(raw) ? (raw as unknown as MinigameSpec[]) : [];
}

/** Register or update a modular custom minigame spec (for mods, packs, or AI Story Director). */
export function registerCustomMinigame(game: Game, spec: MinigameSpec): MinigameSpec {
  const normalized: MinigameSpec = {
    ...spec,
    posePair: spec.posePair?.length === 2 ? spec.posePair : ['sit-cafe-idle', 'sit-cafe-sip'],
    custom: true,
  };
  const existing = customMinigameList(game).filter((m) => m.id !== normalized.id);
  const next = [...existing, normalized];
  game.emit('story.custom-minigames', { minigames: next as unknown as Json });
  return normalized;
}

/** Remove a user/mod custom minigame by ID. */
export function removeCustomMinigame(game: Game, id: Id): void {
  const next = customMinigameList(game).filter((m) => m.id !== id);
  game.emit('story.custom-minigames', { minigames: next as unknown as Json });
}

/** Return all custom + built-in minigame specs. */
export function listMinigames(game: Game | null | undefined): MinigameSpec[] {
  const custom = game ? customMinigameList(game) : [];
  const customIds = new Set(custom.map((c) => c.id));
  return [...custom, ...BUILTIN_MINIGAMES.filter((b) => !customIds.has(b.id))];
}

/** Apply player/mod customization overrides cleanly onto any MinigameSpec. */
export function applyMinigameOverride(spec: MinigameSpec, override?: MinigameActivityOverride | null): MinigameSpec {
  if (!override) return spec;
  return {
    ...spec,
    mechanic: override.mechanic ?? spec.mechanic,
    sceneProp: override.sceneProp ?? spec.sceneProp,
    posePair: override.posePair?.length === 2 ? override.posePair : spec.posePair,
    rounds: override.rounds ? Math.max(2, Math.min(6, Math.round(override.rounds))) : spec.rounds,
  };
}

/** Resolve whether an ActionOption has a contextually fitting modular minigame spec. */
export function resolveMinigameForOption(
  game: Game | null | undefined,
  option: Pick<ActionOption, 'actionId' | 'label' | 'category'>,
): MinigameSpec | null {
  const cat = (option.category || '').toLowerCase();
  if (
    cat === 'travel' ||
    cat === 'phone' ||
    cat === 'time' ||
    cat === 'shop' ||
    cat === 'order' ||
    cat === 'games' ||
    cat === 'people' ||
    cat === 'talk' ||
    cat === 'together'
  ) {
    return null;
  }
  const aid = (option.actionId || '').toLowerCase();
  // Dedicated stages handle cooking, workouts, walk travel, talk, and card/board games directly.
  if (
    aid.includes('talk') ||
    aid.includes('chat') ||
    aid.includes('poker') ||
    aid.includes('solitaire') ||
    aid.includes('board') ||
    aid === 'core-life.cook' ||
    aid === 'core-life.walk' ||
    aid === 'core-life.workout' ||
    aid === 'core-life.run-today-routine' ||
    aid === 'core-life.join-live-class' ||
    aid === 'core-life.self-train'
  ) {
    return null;
  }
  const lbl = (option.label || '').toLowerCase();
  if (/^(apply:|buy |order |eat |drink |sleep|nap|wait |pass time|check |call |text |talk|chat|greet|play |five-card|texas hold)/.test(lbl)) {
    return null;
  }

  const specs = listMinigames(game);
  const byId = new Map(specs.map((s) => [s.id, s]));

  // Job-aware dispatch for `work.shift` based on active workplace venue!
  if (aid === 'work.shift' || aid === 'core-life.work') {
    const place = game ? game.place(game.player.location) : null;
    const placeText = `${place?.name ?? ''} ${place?.kind ?? ''} ${(place?.tags ?? []).join(' ')} ${option.label}`.toLowerCase();
    if (/cafe|café|coffee|espresso|roast|tea|bakery|bistro|barista/.test(placeText) && byId.has('work.barista-rush')) {
      return byId.get('work.barista-rush')!;
    }
    if (/shop|store|market|grocer|goods|mart|boutique|retail|stock|cashier/.test(placeText) && byId.has('work.shop-sort')) {
      return byId.get('work.shop-sort')!;
    }
    if (byId.has('work.desk-sprint')) return byId.get('work.desk-sprint')!;
  }

  let matched: MinigameSpec | null = null;
  for (const spec of specs) {
    if (spec.matchActionIds?.some((pat) => aid.includes(pat.toLowerCase()))) {
      matched = spec;
      break;
    }
    if (spec.matchLabelRegex) {
      try {
        if (new RegExp(spec.matchLabelRegex, 'i').test(option.label)) {
          matched = spec;
          break;
        }
      } catch {
        /* ignore invalid custom regex */
      }
    }
  }
  if (!matched) return null;

  // Dynamic living-room couch posture when relaxing/watching TV at home instead of at a café table.
  if (matched.id === 'selfcare.cozy-observe' && (aid.includes('unwind') || aid.includes('.tv') || /couch|sofa|tv|home/.test(lbl))) {
    return {
      ...matched,
      title: aid.includes('.tv') ? 'Couch & Screen Unwind' : 'Living Room Unwind',
      sceneProp: 'couch-lounge',
      posePair: ['sit-couch-relax', 'sit-couch-lean'],
      showCompanion: false,
      observeDetails: [
        { label: 'Warm floor-lamp glow', icon: '🛋️', x: 24, y: 34 },
        { label: 'Soft throw blanket', icon: '🧶', x: 64, y: 64 },
        { label: 'Quiet room cadence', icon: '🌙', x: 74, y: 28 },
      ],
    };
  }
  return matched;
}

/**
 * Apply interactive minigame bonus rewards, mid-game partial-progress auto-finish credit,
 * or clean 1.0× base-skill completion when skipped immediately at the start.
 */
export function applyMinigameOutcome(
  game: Game,
  actorId: Id,
  spec: MinigameSpec,
  rawScore: number,
  autoCompleted = false,
  partialProgress = 0,
): MinigameOutcome {
  const clampedPartial = Math.max(0, Math.min(1, partialProgress));
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  if (autoCompleted && clampedPartial <= 0) {
    return {
      score: 70,
      grade: 'Auto (Base Skill)',
      autoCompleted: true,
      partialProgress: 0,
      bonusMoney: 0,
      bonusFun: 0,
      bonusXp: 0,
      sensoryRelief: 0,
      earnedFlow: false,
      summary: `${spec.title} completed at steady base-skill pace.`,
    };
  }

  const ratio = Math.max(0.25, score / 100);
  // Partial skip mid-minigame awards proportional earned progress (up to 75% scale)
  const scale = autoCompleted ? clampedPartial * 0.75 : 1;
  const b = spec.bonus ?? {};
  const bonusMoney = b.moneyMax ? Math.round(b.moneyMax * ratio * scale) : 0;
  const bonusFun = b.funMax ? Math.round(b.funMax * ratio * scale) : 0;
  const bonusXp = b.xpMax ? Math.round(b.xpMax * ratio * scale) : 0;
  const sensoryRelief = b.sensoryRelief ? Math.round(b.sensoryRelief * ratio * scale) : 0;
  const spoonsRestore = b.spoonsRestore ? Math.round(b.spoonsRestore * ratio * scale) : 0;
  const earnedFlow = !autoCompleted && score >= (b.flowThreshold ?? 85);

  const deltas: Record<string, number> = {};
  if (bonusMoney > 0) deltas.money = bonusMoney;
  if (bonusFun > 0) deltas['need.fun'] = bonusFun;
  if (bonusXp > 0 && spec.skillId && game.content.stats.get(spec.skillId)) {
    deltas[spec.skillId] = Math.max(1, Math.round(bonusXp / 6));
  }
  if (Object.keys(deltas).length > 0) game.addStats(actorId, deltas);
  if (sensoryRelief > 0 || spoonsRestore > 0 || earnedFlow) {
    const neuro = mindStateOf(game, actorId);
    const next = {
      ...neuro,
      sensoryLoad: Math.max(0, neuro.sensoryLoad - sensoryRelief),
      executiveSpoons: Math.min(100, neuro.executiveSpoons + spoonsRestore),
      ...(earnedFlow
        ? { flowKind: neuro.flowKind ?? ('special-interest' as const), flowUntil: Math.max(neuro.flowUntil ?? 0, game.world.time + 90) }
        : {}),
    };
    game.emit('mind.wellbeing.update', { who: actorId, state: next as unknown as Json });
  }
  if (earnedFlow) {
    game.addCondition(actorId, 'flow-state', 2);
  }

  const grade: MinigameOutcome['grade'] = autoCompleted
    ? 'Auto-Finished (Partial Bonus)'
    : score >= 88
      ? 'Masterful'
      : score >= 68
        ? 'Great'
        : 'Steady';
  const parts: string[] = [
    autoCompleted ? `${spec.title} — Skipped rest (${Math.round(clampedPartial * 100)}% played)` : `${spec.title} — ${grade} (${score}/100)`,
  ];
  if (bonusMoney > 0) parts.push(`+${money(bonusMoney, { compact: true })} bonus`);
  if (bonusFun > 0) parts.push(`+${bonusFun} mood`);
  if (sensoryRelief > 0) parts.push(`-${sensoryRelief} sensory load`);
  if (earnedFlow) parts.push('Flow State!');
  const summary = parts.join(' · ');
  if (game.char(actorId).isPlayer) game.narrate(summary, 'good');

  return {
    score,
    grade,
    autoCompleted,
    partialProgress: clampedPartial,
    bonusMoney,
    bonusFun,
    bonusXp,
    sensoryRelief,
    earnedFlow,
    summary,
  };
}

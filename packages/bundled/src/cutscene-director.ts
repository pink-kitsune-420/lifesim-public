// 3-Tier Cutscene Director:
//   Tier 1 (Instant Offline): Animated 2D PoseRigCanvas + Ken-Burns camera + atmospheric backdrops
//   Tier 2 (Image AI): Character-consistent multi-frame storyboard via ImageSource + optional OpenPose reference
//   Tier 3 (Video AI): Pluggable Wan 2.1 / LTX-Video / AnimateDiff / OpenAI video generation (with I2V from Tier 2)

import { ADULT_AGE, type Game } from '@lifesim/engine';
import {
  gpu,
  managedStore,
  type CharacterReference,
  type ImageRequest,
  type ImageSource,
  type LoraReference,
  type VideoSource,
} from '@lifesim/images';
import { BUILTIN_MINIGAMES, identityAnatomyOf, summarizeCustomAnatomyContext } from '@lifesim/mod-core-life';
import { activeEditionAddon, activeRelaxedPromptPolicy, isAdultHooksAllowed } from './edition';
import { characterPromptFromVisualSpec, visualSpecFromCharacter } from './procedural-art';
import { BUILTIN_POSES, renderOpenPosePng, type ActorExpression, type SkeletonPose } from './pose-rig';
import { stableSeed, visualBibleOf } from './visual-bible';

export const cutsceneStore = managedStore();

export type CutsceneAiSourceMode = 'character-model' | 'base-model';
export type CutsceneRenderSource = 'cached-character' | 'cached-base' | 'character-model' | 'base-model' | 'base-model-fallback';

function hashShort(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function negativePromptFor(allowUncensored: boolean): string {
  return allowUncensored
    ? 'minor, child, teen, underage, loli, shota, juvenile, text, watermark, blurry, distorted anatomy, extra limbs'
    : 'text, watermark, blurry, distorted anatomy, extra limbs, nudity, nsfw';
}

export type CutsceneCamera = 'pan-left' | 'pan-right' | 'zoom-in' | 'wide';
export type MilestoneCutsceneId = 'arrival' | 'first-shift' | 'promotion' | 'relationship' | 'moving-up' | 'day-reflection';

export interface CutsceneBeat {
  id: string;
  pose: keyof typeof BUILTIN_POSES;
  companionPose?: keyof typeof BUILTIN_POSES;
  expression: ActorExpression;
  companionExpression?: ActorExpression;
  caption: string;
  narratorLine: string;
  camera: CutsceneCamera;
  durationMs: number;
  prompt: string;
  basePrompt?: string;
  renderSource?: CutsceneRenderSource;
  imageUrl?: string;
  videoUrl?: string;
}

export interface CutsceneVibeChoice {
  id: string;
  label: string;
  effectHint: string;
  narration: string;
  moodDelta?: number;
  energyDelta?: number;
  funDelta?: number;
}

export interface CutscenePlan {
  id: string;
  templateKey?: string;
  charLookHash?: string;
  canToggleUncensored?: boolean;
  title: string;
  subtitle: string;
  kind: 'milestone' | 'adaptive' | 'routine';
  locationName: string;
  mood: string;
  beats: CutsceneBeat[];
  tier: 1 | 2 | 3;
  backdropUrl?: string;
  companionId?: string;
  companionName?: string;
  uncensored?: boolean;
  vignette?: boolean;
  sceneProp?: string;
  outfitContext?: string;
  dressState?: 'clothed' | 'basewear' | 'uncensored';
  activityId?: string;
  vibeChoices?: CutsceneVibeChoice[];
  /** The visual identity bible's part for this plan (style tokens, seed, likeness, LoRAs): see visual-bible.ts. */
  visual?: CutsceneVisual;
}

export interface CutsceneVisual {
  styleId: string;
  positive: string;
  negative: string;
  motion: string;
  /** Base seed of this life and cast: frames derive theirs from it with the template and beat. */
  seed: number;
  characterRef?: CharacterReference;
  loras?: LoraReference[];
}

/** The bible's part for a cutscene with `cast` (player first). */
export function cutsceneVisualOf(game: Game, cast: readonly (string | undefined)[] = []): CutsceneVisual {
  const ids = [game.player.id, ...cast.filter((c): c is string => !!c)];
  const bible = visualBibleOf(game, ids);
  const ref = bible.characters[game.player.id]?.reference;
  return {
    styleId: bible.style.id,
    positive: [bible.style.positive, bible.addon?.positive].filter(Boolean).join(', '),
    negative: [bible.style.negative, bible.addon?.negative].filter(Boolean).join(', '),
    motion: [bible.style.motion, bible.addon?.motion].filter(Boolean).join(', '),
    seed: stableSeed(bible.seed, bible.scene.placeId, ...ids.map((id) => bible.characters[id]?.seed ?? id)),
    ...(ref ? { characterRef: ref } : {}),
    ...(bible.loras.length ? { loras: bible.loras } : {}),
  };
}

function placeOf(game: Game) {
  const loc = game.player.location;
  return loc ? game.world.places[loc] : undefined;
}

function companionInPlace(game: Game): { id: string; name: string; desc: string } | undefined {
  const here = game.player.location;
  if (!here) return undefined;
  const talk = game.world.flags.talk as { with?: string; place?: string } | undefined;
  const match = game.world.flags['activities.match'] as { resident?: string; outcome?: unknown } | undefined;
  const present = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.location === here);
  const npc =
    present.find((c) => talk?.place === here && c.id === talk.with) ?? present.find((c) => !match?.outcome && c.id === match?.resident) ?? present[0];
  if (!npc) return undefined;
  const desc = visualBibleOf(game, [npc.id], false).characters[npc.id]!.descriptor;
  return { id: npc.id, name: npc.name, desc };
}

/** Build a concise character + companion prompt descriptor directly from saved character data. */
export function characterPromptDescriptor(game: Game): string {
  const base = visualBibleOf(game, [game.player.id], false).characters[game.player.id]!.descriptor;
  const comp = companionInPlace(game);
  return comp ? `${base}; accompanied by ${comp.desc}` : base;
}

function timeBandLabel(game: Game): string {
  const m = game.world.time % 1440;
  if (m < 360) return 'late night starlight';
  if (m < 720) return 'crisp morning light';
  if (m < 1050) return 'warm afternoon sunlight';
  if (m < 1260) return 'golden evening twilight';
  return 'indigo night lamps';
}

export function buildBaseMilestoneCutscene(game: Game, milestoneId: MilestoneCutsceneId): CutscenePlan {
  const me = game.player;
  const place = placeOf(game);
  const placeName = place?.name ?? 'Linden';
  const fullCharDesc = characterPromptDescriptor(game);
  const comp = companionInPlace(game);
  const band = timeBandLabel(game);

  const presets: Record<MilestoneCutsceneId, { title: string; subtitle: string; beats: Omit<CutsceneBeat, 'prompt'>[] }> = {
    arrival: {
      title: 'A New Chapter Begins',
      subtitle: `${me.name} · Arrival in ${placeName}`,
      beats: [
        {
          id: 'arrival-1',
          pose: 'squat-stand',
          expression: 'calm',
          caption: 'Stepping onto unfamiliar pavement with your suitcase and keys in hand.',
          narratorLine: `${me.name} pauses at the threshold of ${placeName}, taking a steady breath as the ${band} settles over the street.`,
          camera: 'wide',
          durationMs: 4200,
        },
        {
          id: 'arrival-2',
          pose: 'flow-inhale',
          expression: 'happy',
          caption: 'Looking around the neighborhood—every shopfront and window feels full of possibility.',
          narratorLine: `Today marks the first blank page. Everything you build starts right here.`,
          camera: 'pan-right',
          durationMs: 4200,
        },
        {
          id: 'arrival-3',
          pose: 'sit-couch-relax',
          expression: 'happy',
          caption: 'Setting down your bag and claiming a quiet moment to plan tomorrow.',
          narratorLine: `For the first time in a while, this small space truly feels like yours.`,
          camera: 'zoom-in',
          durationMs: 4400,
        },
      ],
    },
    'first-shift': {
      title: 'First Honest Shift',
      subtitle: `Putting in the work at ${placeName}`,
      beats: [
        {
          id: 'shift-1',
          pose: 'stand-barista-pour',
          expression: 'focused',
          caption: 'Finding the rhythm—hands steady, eyes sharp, matching the hum of the room.',
          narratorLine: `At first every motion takes thought, until muscle memory starts to catch up.`,
          camera: 'pan-left',
          durationMs: 4000,
        },
        {
          id: 'shift-2',
          pose: 'cook-prep',
          expression: 'strained',
          caption: 'The rush hits hard, testing focus and patience minute after minute.',
          narratorLine: `${me.name} keeps moving through the peak hour without dropping a beat.`,
          camera: 'zoom-in',
          durationMs: 4000,
        },
        {
          id: 'shift-3',
          pose: 'flow-exhale',
          expression: 'happy',
          caption: 'Shift complete—tired shoulders, earned pride, and a little heavier pocket.',
          narratorLine: `You earned every coin of today’s pay—and proved you can hold your own.`,
          camera: 'wide',
          durationMs: 4400,
        },
      ],
    },
    promotion: {
      title: 'Stepping Up',
      subtitle: 'Recognition & Hard-Won Growth',
      beats: [
        {
          id: 'promo-1',
          pose: 'sit-desk-type',
          expression: 'focused',
          caption: 'Reviewing the milestone you have been grinding toward week after week.',
          narratorLine: `Consistent days add up quietly—until everyone around you notices the difference.`,
          camera: 'zoom-in',
          durationMs: 4000,
        },
        {
          id: 'promo-2',
          pose: 'combat-guard',
          expression: 'happy',
          caption: 'Confidence settles in as new responsibility lands squarely on your shoulders.',
          narratorLine: `${me.name} steps into the next tier ready for bigger stakes.`,
          camera: 'pan-right',
          durationMs: 4200,
        },
      ],
    },
    relationship: {
      title: comp ? `Moment with ${comp.name}` : 'Shared Connection',
      subtitle: `${placeName} · ${band}`,
      beats: [
        {
          id: 'rel-1',
          pose: 'sit-cafe-idle',
          companionPose: 'sit-cafe-sip',
          expression: 'blush',
          companionExpression: 'happy',
          caption: comp ? `Conversation stretches effortlessly with ${comp.name}.` : 'Across the table, the noise of the city fades.',
          narratorLine: `Some encounters shift the gravity of a whole week.`,
          camera: 'pan-left',
          durationMs: 4200,
        },
        {
          id: 'rel-2',
          pose: 'flow-inhale',
          companionPose: 'flow-exhale',
          expression: 'happy',
          companionExpression: 'blush',
          caption: 'A genuine smile, unhurried and unspoken, lingers in the air.',
          narratorLine: `Neither of you is rushing to leave anytime soon.`,
          camera: 'zoom-in',
          durationMs: 4400,
        },
      ],
    },
    'moving-up': {
      title: 'A Room of Your Own',
      subtitle: `Upgrading life in ${placeName}`,
      beats: [
        {
          id: 'move-1',
          pose: 'stand-fold-laundry',
          expression: 'calm',
          caption: 'Unpacking familiar keepsakes into a brighter, freer space.',
          narratorLine: `New floorboards, fresh air, and room to breathe at your own pace.`,
          camera: 'wide',
          durationMs: 4200,
        },
        {
          id: 'move-2',
          pose: 'sit-couch-relax',
          expression: 'happy',
          caption: 'Catching the first evening glow from your new window.',
          narratorLine: `Home isn’t just a roof anymore—it’s a place shaped around who you’re becoming.`,
          camera: 'pan-right',
          durationMs: 4400,
        },
      ],
    },
    'day-reflection': {
      title: 'Evening Reflection',
      subtitle: `${placeName} · Day Complete`,
      beats: [
        {
          id: 'ref-1',
          pose: 'sit-desk-write',
          expression: 'calm',
          caption: 'Jotting down the small victories and quiet turning points of the day.',
          narratorLine: `Looking back makes it easier to see how far ${me.name} has already come.`,
          camera: 'zoom-in',
          durationMs: 4200,
        },
        {
          id: 'ref-2',
          pose: 'sit-meditate-in',
          expression: 'calm',
          caption: 'Exhaling the weight of today before tomorrow begins.',
          narratorLine: `Rest well. Tomorrow’s skyline is waiting.`,
          camera: 'wide',
          durationMs: 4400,
        },
      ],
    },
  };

  const chosen = presets[milestoneId];
  return {
    id: `milestone:${milestoneId}:${game.world.time}`,
    templateKey: `milestone:${milestoneId}`,
    charLookHash: hashShort(fullCharDesc),
    title: chosen.title,
    subtitle: chosen.subtitle,
    kind: 'milestone',
    visual: cutsceneVisualOf(game, [comp?.id]),
    locationName: placeName,
    mood: 'cinematic',
    tier: 1,
    companionId: comp?.id,
    companionName: comp?.name,
    uncensored: activeRelaxedPromptPolicy(me.age) && me.age >= ADULT_AGE,
    beats: chosen.beats.map((b) => ({
      ...b,
      prompt: `cinematic scene at ${placeName} in ${band}, ${fullCharDesc}, pose ${b.pose}, ${b.caption}, expressive lighting`,
      basePrompt: `cinematic scene at ${placeName} in ${band}, ${b.caption}, atmospheric environment, expressive lighting`,
    })),
  };
}

/** Build an adaptive live 3-beat cutscene tailored to the player's current location, mood, companion & optional prompt. */
export function buildAdaptiveLiveCutscene(game: Game, promptHint?: string): CutscenePlan {
  const me = game.player;
  const place = placeOf(game);
  const placeName = place?.name ?? 'Linden';
  const band = timeBandLabel(game);
  const moodVal = game.derived(me.id, 'mood') ?? 60;
  const energyVal = game.stat(me.id, 'energy') ?? 60;
  const comp = companionInPlace(game);
  const fullCharDesc = characterPromptDescriptor(game);
  const hint = promptHint?.trim();

  const expr: ActorExpression = energyVal < 25 ? 'tired' : moodVal >= 75 ? 'happy' : moodVal <= 35 ? 'strained' : 'calm';
  const focusPose: keyof typeof BUILTIN_POSES =
    place?.tags?.includes('gym') || place?.tags?.includes('dojo')
      ? 'combat-guard'
      : place?.tags?.includes('cafe')
        ? 'sit-cafe-sip'
        : place?.tags?.includes('home') || place?.tags?.includes('residential')
          ? 'sit-couch-relax'
          : 'flow-inhale';

  const recentEvent = [...game.log].reverse().find((e) => typeof e.data?.summary === 'string' || typeof e.data?.note === 'string');
  const recentText =
    typeof recentEvent?.data?.summary === 'string'
      ? recentEvent.data.summary
      : typeof recentEvent?.data?.note === 'string'
        ? recentEvent.data.note
        : '';

  const beatsRaw: Omit<CutsceneBeat, 'prompt'>[] = [
    {
      id: 'live-1',
      pose: 'squat-stand',
      companionPose: comp ? 'flow-inhale' : undefined,
      expression: expr,
      companionExpression: comp ? 'calm' : undefined,
      caption: hint ? `${me.name} at ${placeName}: ${hint}` : `${me.name} takes in ${placeName} beneath the ${band}.`,
      narratorLine: recentText
        ? `Still thinking of what just happened—"${recentText.slice(0, 120)}"—${me.name} takes a beat in ${placeName}.`
        : `${me.name} stands in ${placeName}, sizing up the next move as the ${band} washes across the scene.`,
      camera: 'wide',
      durationMs: 4000,
    },
    {
      id: 'live-2',
      pose: focusPose,
      companionPose: comp ? 'sit-cafe-idle' : undefined,
      expression: moodVal >= 70 ? 'happy' : 'focused',
      companionExpression: comp ? 'happy' : undefined,
      caption: comp ? `Sharing the moment with ${comp.name} before things speed up again.` : hint || 'Zeroing in on what matters most right now.',
      narratorLine: comp
        ? `${comp.name} catches ${me.name}’s eye—a quiet pause between two busy schedules.`
        : `Time slows down for a breath, locking in focus and intention.`,
      camera: 'zoom-in',
      durationMs: 4200,
    },
    {
      id: 'live-3',
      pose: 'flow-exhale',
      companionPose: comp ? 'flow-exhale' : undefined,
      expression: expr === 'tired' ? 'calm' : 'happy',
      companionExpression: comp ? 'happy' : undefined,
      caption: 'Ready for whatever comes next.',
      narratorLine: `With renewed clarity, ${me.name} steps forward into the rest of the day.`,
      camera: 'pan-right',
      durationMs: 4000,
    },
  ];

  return {
    id: `live:${place?.id ?? 'world'}:${game.world.time}`,
    templateKey: `live:${place?.id ?? 'world'}`,
    charLookHash: hashShort(fullCharDesc),
    title: hint ? hint.slice(0, 48) : `${placeName} · Live Cutscene`,
    subtitle: `${me.name}${comp ? ` & ${comp.name}` : ''} · ${band}`,
    kind: 'adaptive',
    visual: cutsceneVisualOf(game, [comp?.id]),
    locationName: placeName,
    mood: expr,
    tier: 1,
    companionId: comp?.id,
    companionName: comp?.name,
    uncensored: activeRelaxedPromptPolicy(me.age) && me.age >= ADULT_AGE,
    beats: beatsRaw.map((b) => ({
      ...b,
      prompt: `cinematic life-sim frame in ${placeName} (${band}), ${fullCharDesc}${hint ? `, action: ${hint}` : ''}, pose ${b.pose}, expressive lighting`,
      basePrompt: `cinematic life-sim frame in ${placeName} (${band})${hint ? `, ${hint}` : ''}, pose ${b.pose}, expressive lighting`,
    })),
  };
}

function resolvePoseKey(key: string | undefined, fallback: keyof typeof BUILTIN_POSES): keyof typeof BUILTIN_POSES {
  return key && key in BUILTIN_POSES ? (key as keyof typeof BUILTIN_POSES) : fallback;
}

/** Build a snappy 2-beat routine vignette cutscene for daily self-care, chores, or customized activities. */
export function buildActivityRoutineCutscene(
  game: Game,
  spec: {
    id: string;
    category: string;
    title: string;
    subtitle?: string;
    sceneProp?: string;
    posePair?: readonly [string, string];
    outfitContext?: string;
  },
  opts: { optionLabel?: string; dressState?: CutscenePlan['dressState'] } = {},
): CutscenePlan {
  const me = game.player;
  const place = placeOf(game);
  const placeName = place?.name ?? 'Home';
  const band = timeBandLabel(game);
  const title = opts.optionLabel || spec.title;
  const isShower = spec.sceneProp === 'shower-booth' || /shower|bath|hygiene/i.test(`${spec.id} ${spec.title} ${opts.optionLabel ?? ''}`);

  const adultAddon = activeEditionAddon(me.age);
  const customAnatomy = identityAnatomyOf(game, me.id).customAnatomy;
  const privateSceneMode = String(customAnatomy?.['lifesim.uncensored.anatomy:privateSceneMode'] ?? customAnatomy?.privateSceneMode ?? 'auto-figure');
  const allowUncensored =
    isShower && me.age >= ADULT_AGE && isAdultHooksAllowed(me.age) && !!adultAddon?.extraWearModes?.some((m) => m.dressState === 'uncensored');
  const dressState: 'clothed' | 'basewear' | 'uncensored' = !isShower
    ? 'clothed'
    : allowUncensored &&
        privateSceneMode !== 'studio-only' &&
        (opts.dressState ? opts.dressState === 'uncensored' : privateSceneMode === 'auto-figure')
      ? 'uncensored'
      : 'basewear';
  const canToggleUncensored = allowUncensored && privateSceneMode !== 'studio-only';
  const relaxedPrompts = dressState === 'uncensored' && activeRelaxedPromptPolicy(me.age);

  const pose1 = resolvePoseKey(spec.posePair?.[0], isShower ? 'stand-shower-wash' : 'squat-stand');
  const pose2 = resolvePoseKey(spec.posePair?.[1], isShower ? 'stand-shower-rinse' : 'flow-inhale');

  const specObj = visualSpecFromCharacter(me);
  const note = typeof me.flags.appearanceNote === 'string' ? me.flags.appearanceNote.trim() : '';
  const pronouns = me.pronouns === 'she' ? 'woman' : me.pronouns === 'he' ? 'man' : 'person';
  const customVisual = summarizeCustomAnatomyContext(game, me.id, {
    includeAdult: allowUncensored,
    channel: 'visual',
  });
  const wearPrompt =
    dressState === 'uncensored'
      ? 'tasteful artistic figure study in warm bathroom steam, bare silhouette'
      : dressState === 'basewear'
        ? 'wearing casual swimwear/towel wrap in warm bathroom steam'
        : characterPromptFromVisualSpec(specObj);
  const charDesc = `${me.name}, ${me.age}-year-old ${pronouns}, ${wearPrompt}${note ? `, ${note}` : ''}${customVisual ? `, ${customVisual}` : ''}`;

  let beat1Caption = `Settling into ${title.toLowerCase()} in ${placeName}.`;
  let beat1Line = spec.subtitle || `A brief unhurried moment to catch your breath during ${band}.`;
  let beat2Caption = `Wrapped up cleanly — refreshed and ready.`;
  let beat2Line = `${me.name} steps out feeling centered for whatever comes next.`;
  let vibeChoices: CutsceneVibeChoice[] = [
    {
      id: 'easy',
      label: 'Take it easy',
      effectHint: '+3 mood',
      narration: 'Zero rush today — even quiet minutes count.',
      moodDelta: 3,
    },
    {
      id: 'zone',
      label: 'Stay in the zone',
      effectHint: '+3 fun',
      narration: 'Smooth rhythm from start to finish.',
      funDelta: 3,
    },
  ];

  if (isShower) {
    beat1Caption = 'Warm steam fills the stall as you turn on the tap.';
    beat1Line = 'Tension washes off slowly beneath steady warm water and gentle mist.';
    beat2Caption = 'Stepping out towel-dried and clear-headed.';
    beat2Line = `${me.name} feels clean, grounded, and lighter on their feet.`;
    vibeChoices = [
      {
        id: 'hot-steam',
        label: 'Hot & steamy',
        effectHint: '+3 comfort',
        narration: 'You lingered in the soothing heat until your shoulders dropped.',
        moodDelta: 3,
      },
      {
        id: 'cold-rinse',
        label: 'Quick cold rinse',
        effectHint: '+4 energy',
        narration: 'A sharp ten-second cool rinse snaps you wide awake.',
        energyDelta: 4,
      },
      {
        id: 'reflect',
        label: 'Think through the day',
        effectHint: '+4 mood',
        narration: 'You sorted out your thoughts cleanly before shutting the faucet.',
        moodDelta: 4,
      },
    ];
  } else if (spec.sceneProp === 'selfcare-aura' || spec.sceneProp === 'couch-lounge') {
    beat1Caption = 'Finding a quiet pocket of calm.';
    beat1Line = 'Your breathing slows and the noise around the room softens.';
    beat2Caption = 'Headspace steadied and unhurried.';
    beat2Line = `${me.name} lets out a long breath with a little more room to think.`;
    vibeChoices = [
      {
        id: 'breaths',
        label: 'Slow deep breaths',
        effectHint: '+4 calm',
        narration: 'Four counts in, six counts out — shoulders unclenched.',
        moodDelta: 4,
      },
      {
        id: 'wander',
        label: 'Let your mind wander',
        effectHint: '+4 fun',
        narration: 'Daydreamed for a couple pleasant, weightless minutes.',
        funDelta: 4,
      },
    ];
  } else if (spec.sceneProp === 'laundry-station' || spec.sceneProp === 'broom' || spec.sceneProp === 'sink') {
    beat1Caption =
      spec.sceneProp === 'sink'
        ? 'Warm soapy suds and a stack of plates waiting by the rack.'
        : spec.sceneProp === 'laundry-station'
          ? 'Sorting, folding, and straightening a fresh pile.'
          : 'Clearing clutter and sweeping the floor bright.';
    beat1Line = 'Little resets around the house make every room feel nicer to come back to.';
    beat2Caption = spec.sceneProp === 'sink' ? 'Rack stacked clean, counter wiped down dry.' : 'Stacks folded neatly, space calm and reset.';
    beat2Line = `Another small chore handled without breaking stride.`;
    vibeChoices = [
      {
        id: 'music',
        label: 'Put on music',
        effectHint: '+5 fun',
        narration: 'Humming through a favorite track turned the chore into a breeze.',
        funDelta: 5,
      },
      {
        id: 'speed',
        label: 'Speed through it',
        effectHint: '+3 energy',
        narration: 'Crisp, brisk tempo — knocked it out in record time.',
        energyDelta: 3,
      },
      {
        id: 'unhurried',
        label: 'Unhurried & methodical',
        effectHint: '+4 mood',
        narration: 'Every fold and corner lined up cleanly.',
        moodDelta: 4,
      },
    ];
  }

  return {
    id: `routine:${spec.id}:${game.world.time}`,
    templateKey: `routine:${spec.id}`,
    charLookHash: hashShort(charDesc),
    canToggleUncensored,
    title,
    subtitle: `${placeName} · Quick Routine`,
    kind: 'routine',
    visual: cutsceneVisualOf(game),
    vignette: true,
    locationName: placeName,
    mood: 'calm',
    tier: 1,
    sceneProp: spec.sceneProp,
    outfitContext: spec.outfitContext,
    dressState,
    activityId: spec.id,
    uncensored: relaxedPrompts,
    vibeChoices,
    beats: [
      {
        id: 'routine-1',
        pose: pose1,
        expression: 'calm',
        caption: beat1Caption,
        narratorLine: beat1Line,
        camera: 'zoom-in',
        durationMs: 2100,
        prompt: `life-sim scene in ${placeName} (${band}), ${charDesc}, ${beat1Caption}, atmospheric lighting`,
        basePrompt: `life-sim scene in ${placeName} (${band}), ${wearPrompt}, ${beat1Caption}, atmospheric lighting`,
      },
      {
        id: 'routine-2',
        pose: pose2,
        expression: 'happy',
        caption: beat2Caption,
        narratorLine: beat2Line,
        camera: 'wide',
        durationMs: 2100,
        prompt: `life-sim scene in ${placeName} (${band}), ${charDesc}, ${beat2Caption}, warm relaxed finish`,
        basePrompt: `life-sim scene in ${placeName} (${band}), ${wearPrompt}, ${beat2Caption}, warm relaxed finish`,
      },
    ],
  };
}

export function cutsceneBeatCacheKey(plan: CutscenePlan, beat: CutsceneBeat, mode: CutsceneAiSourceMode): string {
  const tpl = plan.templateKey ?? plan.id;
  const dress = plan.dressState ?? 'clothed';
  // A different art style is a different picture.
  const style = plan.visual
    ? ':' +
      hashShort(
        JSON.stringify([
          plan.visual.styleId,
          plan.visual.positive,
          plan.visual.negative,
          plan.visual.seed,
          plan.visual.loras,
          mode === 'character-model' ? plan.visual.characterRef : undefined,
          mode === 'base-model' ? (beat.basePrompt ?? beat.prompt) : beat.prompt,
          beat.pose,
          beat.companionPose,
        ]),
      )
    : '';
  if (mode === 'base-model') {
    return `cutscene:base:${tpl}:${beat.id}:${dress}${style}`;
  }
  return `cutscene:char:${tpl}:${beat.id}:${plan.charLookHash ?? 'default'}:${dress}${style}`;
}

export async function hydrateCutsceneFromCache(plan: CutscenePlan, preferredMode: CutsceneAiSourceMode = 'character-model'): Promise<CutscenePlan> {
  const out: CutscenePlan = {
    ...plan,
    beats: plan.beats.map((b) => ({ ...b })),
  };
  let anyCached = false;
  for (const beat of out.beats) {
    if (preferredMode === 'character-model') {
      const charUrl = await cutsceneStore.load(cutsceneBeatCacheKey(out, beat, 'character-model'));
      if (charUrl) {
        beat.imageUrl = charUrl;
        beat.renderSource = 'cached-character';
        anyCached = true;
        continue;
      }
    }
    const baseUrl = await cutsceneStore.load(cutsceneBeatCacheKey(out, beat, 'base-model'));
    if (baseUrl) {
      beat.imageUrl = baseUrl;
      beat.renderSource = 'cached-base';
      anyCached = true;
    }
  }
  if (anyCached) out.tier = Math.max(out.tier, 2) as 1 | 2 | 3;
  return out;
}

export interface RenderCutsceneOptions {
  imageSource?: ImageSource | null;
  videoSource?: VideoSource | null;
  poseRefFn?: (pose: SkeletonPose) => string | Promise<string> | undefined;
  onBeatUpdate?: (index: number, beat: CutsceneBeat, tier: 1 | 2 | 3) => void;
  signal?: AbortSignal;
  uncensored?: boolean;
  sourceMode?: CutsceneAiSourceMode;
  allowBaseFallback?: boolean;
  useCache?: boolean;
  useGpuQueue?: boolean;
  gpuRank?: number;
}

/**
 * Progressively enrich a CutscenePlan across Tiers 1 -> 2 -> 3 with persistent cache + Base-Model backup fallback:
 * - Cache hit: instant cached Character-Specific or Base-Model backup frame
 * - Character-Model: OpenPose ControlNet + full character descriptor
 * - Base-Model / Fallback: generic plain txt2img without OpenPose if ControlNet fails or Base-Model mode is selected
 * - Tier 3: Video AI clip (I2V seeded from Tier 2 frame when available)
 */
export async function renderCutsceneMedia(plan: CutscenePlan, opts: RenderCutsceneOptions = {}): Promise<CutscenePlan> {
  const out: CutscenePlan = {
    ...plan,
    beats: plan.beats.map((b) => ({ ...b })),
  };
  const allowUncensored = opts.uncensored ?? !!plan.uncensored;
  const sourceMode: CutsceneAiSourceMode = opts.sourceMode ?? 'character-model';
  const allowBaseFallback = opts.allowBaseFallback !== false;
  const useCache = opts.useCache !== false;
  const useGpuQueue = opts.useGpuQueue !== false;
  const gpuRank = opts.gpuRank ?? 10;

  if (opts.imageSource) {
    const vis = out.visual;
    const neg = [negativePromptFor(allowUncensored), vis?.negative].filter(Boolean).join(', ');
    const styled = (p: string) => [p, vis?.positive].filter(Boolean).join(', ');
    for (let i = 0; i < out.beats.length; i++) {
      if (opts.signal?.aborted) break;
      const beat = out.beats[i]!;
      const charKey = cutsceneBeatCacheKey(out, beat, 'character-model');
      const baseKey = cutsceneBeatCacheKey(out, beat, 'base-model');

      if (useCache) {
        const hitKey = sourceMode === 'character-model' ? charKey : baseKey;
        const cached = await cutsceneStore.load(hitKey);
        if (cached) {
          beat.imageUrl = cached;
          beat.renderSource = sourceMode === 'character-model' ? 'cached-character' : 'cached-base';
          out.tier = Math.max(out.tier, 2) as 1 | 2 | 3;
          opts.onBeatUpdate?.(i, beat, out.tier);
          continue;
        }
      }

      // Deterministic: the life and cast (via the bible), the template and the beat; never chance.
      const seed = vis
        ? stableSeed(vis.seed, out.templateKey ?? out.id, beat.id)
        : Math.abs(beat.id.split('').reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7));
      const runDraw = async (req: ImageRequest): Promise<string> => {
        const exec = () => opts.imageSource!.draw(req, opts.signal ?? new AbortController().signal);
        return useGpuQueue ? gpu.picture(exec, gpuRank) : exec();
      };

      if (sourceMode === 'character-model') {
        const poseData = opts.poseRefFn
          ? await opts.poseRefFn(BUILTIN_POSES[beat.pose]!)
          : typeof document !== 'undefined'
            ? await renderOpenPosePng(BUILTIN_POSES[beat.pose]!)
            : undefined;
        const charReq: ImageRequest = {
          key: `cutscene:${out.id}:${beat.id}`,
          prompt: styled(beat.prompt),
          negative: neg,
          width: 768,
          height: 448,
          seed,
          ...(poseData ? { pose: { image: poseData, strength: 0.72 } } : {}),
          ...(vis?.characterRef ? { characterRef: vis.characterRef } : {}),
          ...(vis?.loras?.length ? { loras: vis.loras } : {}),
        };
        try {
          const url = await runDraw(charReq);
          beat.imageUrl = url;
          beat.renderSource = 'character-model';
          await cutsceneStore.put(charKey, url);
        } catch (err) {
          if (opts.signal?.aborted || !allowBaseFallback) throw err;
          // Automatic Base-Model backup fallback when pose-guided generation fails.
          const cachedBase = useCache ? await cutsceneStore.load(baseKey) : undefined;
          if (cachedBase) {
            beat.imageUrl = cachedBase;
            beat.renderSource = 'cached-base';
          } else {
            const baseReq: ImageRequest = {
              key: `cutscene:base:${out.id}:${beat.id}`,
              prompt: styled(beat.basePrompt || beat.prompt),
              negative: neg,
              width: 768,
              height: 448,
              seed,
            };
            const url = await runDraw(baseReq);
            beat.imageUrl = url;
            beat.renderSource = 'base-model-fallback';
            await cutsceneStore.put(baseKey, url);
          }
        }
      } else {
        const baseReq: ImageRequest = {
          key: `cutscene:base:${out.id}:${beat.id}`,
          prompt: styled(beat.basePrompt || beat.prompt),
          negative: neg,
          width: 768,
          height: 448,
          seed,
        };
        const url = await runDraw(baseReq);
        beat.imageUrl = url;
        beat.renderSource = 'base-model';
        await cutsceneStore.put(baseKey, url);
      }

      out.tier = Math.max(out.tier, 2) as 1 | 2 | 3;
      opts.onBeatUpdate?.(i, beat, out.tier);
    }
  }

  if (opts.videoSource && out.beats.length > 0 && !opts.signal?.aborted) {
    // Animate the hero beat (or first beat without video yet) via Tier 3 Video AI using I2V when Tier 2 art is present.
    const heroIdx = Math.min(1, out.beats.length - 1);
    const hero = out.beats[heroIdx]!;
    const res = await opts.videoSource.generate(
      {
        key: `cutscene-video:${out.id}:${hero.id}`,
        prompt: [hero.prompt, out.visual?.positive, out.visual?.motion].filter(Boolean).join(', '),
        negativePrompt: [negativePromptFor(allowUncensored), out.visual?.negative].filter(Boolean).join(', '),
        startImage: hero.imageUrl,
        ...(out.visual ? { seed: stableSeed(out.visual.seed, out.templateKey ?? out.id, hero.id, 'video') } : {}),
        seconds: 4,
        width: 640,
        height: 368,
        uncensored: allowUncensored,
      },
      opts.signal,
    );
    hero.videoUrl = res.url;
    out.tier = 3;
    opts.onBeatUpdate?.(heroIdx, hero, 3);
  }

  return out;
}

const PREGEN_MILESTONES: readonly MilestoneCutsceneId[] = ['arrival', 'first-shift', 'promotion', 'relationship', 'moving-up', 'day-reflection'];

/** Canonical list of milestones & routine vignettes eligible for cutscene caching & pre-generation. */
export function listPregenerableCutscenes(game: Game): CutscenePlan[] {
  const plans: CutscenePlan[] = PREGEN_MILESTONES.map((id) => buildBaseMilestoneCutscene(game, id));
  const routineSpecs = BUILTIN_MINIGAMES.filter((m) => m.category === 'selfcare' || m.category === 'chores').slice(0, 5);
  for (const spec of routineSpecs) {
    plans.push(buildActivityRoutineCutscene(game, spec));
  }
  return plans;
}

export async function cutsceneCacheStats(game: Game): Promise<{ totalBeats: number; baseCached: number; charCached: number }> {
  const plans = listPregenerableCutscenes(game);
  let totalBeats = 0;
  let baseCached = 0;
  let charCached = 0;
  for (const plan of plans) {
    for (const beat of plan.beats) {
      totalBeats += 1;
      if (await cutsceneStore.load(cutsceneBeatCacheKey(plan, beat, 'base-model'))) baseCached += 1;
      if (await cutsceneStore.load(cutsceneBeatCacheKey(plan, beat, 'character-model'))) charCached += 1;
    }
  }
  return { totalBeats, baseCached, charCached };
}

export interface PregenProgress {
  done: number;
  total: number;
  made: number;
  cached: number;
  failed: number;
  label: string;
}

export async function pregenerateCutscenes(
  game: Game,
  opts: {
    mode: CutsceneAiSourceMode | 'both';
    imageSource: ImageSource;
    signal?: AbortSignal;
    gpuRank?: number;
    onProgress?: (p: PregenProgress) => void;
  },
): Promise<{ total: number; made: number; cached: number; failed: number }> {
  const plans = listPregenerableCutscenes(game);
  const modes: CutsceneAiSourceMode[] = opts.mode === 'both' ? ['base-model', 'character-model'] : [opts.mode];
  const total = plans.reduce((acc, p) => acc + p.beats.length, 0) * modes.length;
  let done = 0;
  let made = 0;
  let cached = 0;
  let failed = 0;

  for (const mode of modes) {
    for (const plan of plans) {
      if (opts.signal?.aborted) return { total, made, cached, failed };
      try {
        await renderCutsceneMedia(plan, {
          imageSource: opts.imageSource,
          sourceMode: mode,
          allowBaseFallback: mode === 'character-model',
          useCache: true,
          useGpuQueue: true,
          gpuRank: opts.gpuRank ?? 120,
          signal: opts.signal,
          onBeatUpdate: (_idx, b) => {
            done += 1;
            if (b.renderSource === 'cached-character' || b.renderSource === 'cached-base') cached += 1;
            else made += 1;
            opts.onProgress?.({ done, total, made, cached, failed, label: `${plan.title} (${mode})` });
          },
        });
      } catch {
        if (!opts.signal?.aborted) {
          failed += plan.beats.length;
          done += plan.beats.length;
          opts.onProgress?.({ done, total, made, cached, failed, label: `${plan.title} (skipped)` });
        }
      }
    }
  }
  return { total, made, cached, failed };
}

export async function clearCutsceneCache(): Promise<number> {
  cutsceneStore.forget();
  const storage = cutsceneStore.storage;
  let removed = 0;
  if (storage?.keys && storage?.del) {
    const keys = (await storage.keys('cutscene:').catch(() => [])) as string[];
    if (keys.length) {
      await storage.del(keys).catch(() => undefined);
      removed = keys.length;
    }
  }
  return removed;
}

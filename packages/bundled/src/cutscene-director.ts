// 3-Tier Cutscene Director:
//   Tier 1 (Instant Offline): Animated 2D PoseRigCanvas + Ken-Burns camera + atmospheric backdrops
//   Tier 2 (Image AI): Character-consistent multi-frame storyboard via ImageSource + optional OpenPose reference
//   Tier 3 (Video AI): Pluggable Wan 2.1 / LTX-Video / AnimateDiff / OpenAI video generation (with I2V from Tier 2)

import { ADULT_AGE, type Game } from '@lifesim/engine';
import type { ImageRequest, ImageSource, VideoSource } from '@lifesim/images';
import { activeRelaxedPromptPolicy } from './edition';
import { characterPromptFromVisualSpec, visualSpecFromCharacter } from './procedural-art';
import { BUILTIN_POSES, renderOpenPosePng, type ActorExpression, type SkeletonPose } from './pose-rig';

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
  imageUrl?: string;
  videoUrl?: string;
}

export interface CutscenePlan {
  id: string;
  title: string;
  subtitle: string;
  kind: 'milestone' | 'adaptive';
  locationName: string;
  mood: string;
  beats: CutsceneBeat[];
  tier: 1 | 2 | 3;
  backdropUrl?: string;
  companionId?: string;
  companionName?: string;
  uncensored?: boolean;
}

function placeOf(game: Game) {
  const loc = game.player.location;
  return loc ? game.world.places[loc] : undefined;
}

function companionInPlace(game: Game): { id: string; name: string; desc: string } | undefined {
  const here = game.player.location;
  if (!here) return undefined;
  const npc = Object.values(game.world.characters).find((c) => !c.isPlayer && c.location === here);
  if (!npc) return undefined;
  const spec = visualSpecFromCharacter(npc);
  const desc = `${npc.name} (${characterPromptFromVisualSpec(spec)})`;
  return { id: npc.id, name: npc.name, desc };
}

/** Build a concise character + companion prompt descriptor directly from saved character data. */
export function characterPromptDescriptor(game: Game): string {
  const spec = visualSpecFromCharacter(game.player);
  const note = typeof game.player.flags.appearanceNote === 'string' ? game.player.flags.appearanceNote.trim() : '';
  const pronouns = game.player.pronouns === 'she' ? 'woman' : game.player.pronouns === 'he' ? 'man' : 'person';
  const base = `${game.player.name}, ${game.player.age}-year-old ${pronouns}, ${characterPromptFromVisualSpec(spec)}${note ? `, ${note}` : ''}`;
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
  const charDesc = characterPromptDescriptor(game);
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
    title: chosen.title,
    subtitle: chosen.subtitle,
    kind: 'milestone',
    locationName: placeName,
    mood: 'cinematic',
    tier: 1,
    companionId: comp?.id,
    companionName: comp?.name,
    uncensored: activeRelaxedPromptPolicy(me.age) && me.age >= ADULT_AGE,
    beats: chosen.beats.map((b) => ({
      ...b,
      prompt: `cinematic storybook scene at ${placeName} in ${band}, ${charDesc}, pose ${b.pose}, ${b.caption}, expressive lighting, painterly detail`,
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
  const charDesc = characterPromptDescriptor(game);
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
    title: hint ? hint.slice(0, 48) : `${placeName} · Live Cutscene`,
    subtitle: `${me.name}${comp ? ` & ${comp.name}` : ''} · ${band}`,
    kind: 'adaptive',
    locationName: placeName,
    mood: expr,
    tier: 1,
    companionId: comp?.id,
    companionName: comp?.name,
    uncensored: activeRelaxedPromptPolicy(me.age) && me.age >= ADULT_AGE,
    beats: beatsRaw.map((b) => ({
      ...b,
      prompt: `cinematic life-sim frame in ${placeName} (${band}), ${charDesc}${hint ? `, action: ${hint}` : ''}, pose ${b.pose}, expressive lighting, painterly realism`,
    })),
  };
}

export interface RenderCutsceneOptions {
  imageSource?: ImageSource | null;
  videoSource?: VideoSource | null;
  poseRefFn?: (pose: SkeletonPose) => string | Promise<string> | undefined;
  onBeatUpdate?: (index: number, beat: CutsceneBeat, tier: 1 | 2 | 3) => void;
  signal?: AbortSignal;
  uncensored?: boolean;
}

/**
 * Progressively enrich a CutscenePlan across Tiers 1 -> 2 -> 3:
 * - Tier 1: offline instant (always succeeds)
 * - Tier 2: generate storyboard frames with character consistency + OpenPose control when imageSource is connected
 * - Tier 3: generate AI motion video clip (I2V seeded from Tier 2 frame when available) when videoSource is connected
 */
export async function renderCutsceneMedia(plan: CutscenePlan, opts: RenderCutsceneOptions = {}): Promise<CutscenePlan> {
  const out: CutscenePlan = {
    ...plan,
    beats: plan.beats.map((b) => ({ ...b })),
  };
  const allowUncensored = opts.uncensored ?? !!plan.uncensored;

  if (opts.imageSource) {
    for (let i = 0; i < out.beats.length; i++) {
      if (opts.signal?.aborted) break;
      const beat = out.beats[i]!;
      const poseData = opts.poseRefFn
        ? await opts.poseRefFn(BUILTIN_POSES[beat.pose]!)
        : typeof document !== 'undefined'
          ? await renderOpenPosePng(BUILTIN_POSES[beat.pose]!)
          : undefined;
      const req: ImageRequest = {
        key: `cutscene:${out.id}:${beat.id}`,
        prompt: beat.prompt,
        negative: allowUncensored
          ? 'text, watermark, blurry, distorted anatomy, extra limbs'
          : 'text, watermark, blurry, distorted anatomy, extra limbs, nudity, nsfw',
        width: 768,
        height: 448,
        seed: Math.abs(beat.id.split('').reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7)),
        ...(poseData ? { pose: { image: poseData, strength: 0.72 } } : {}),
      };
      const url = await opts.imageSource.draw(req, opts.signal ?? new AbortController().signal);
      beat.imageUrl = url;
      out.tier = Math.max(out.tier, 2) as 1 | 2 | 3;
      opts.onBeatUpdate?.(i, beat, out.tier);
    }
  }

  if (opts.videoSource && out.beats.length > 0) {
    // Animate the hero beat (or first beat without video yet) via Tier 3 Video AI using I2V when Tier 2 art is present.
    const heroIdx = Math.min(1, out.beats.length - 1);
    const hero = out.beats[heroIdx]!;
    const res = await opts.videoSource.generate(
      {
        key: `cutscene-video:${out.id}:${hero.id}`,
        prompt: hero.prompt,
        negativePrompt: allowUncensored ? 'text, watermark, jitter, distortion' : 'text, watermark, jitter, distortion, nsfw, nudity',
        startImage: hero.imageUrl,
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

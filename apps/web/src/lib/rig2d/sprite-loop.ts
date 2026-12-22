import type { ArtStylePreset, MakeupConfig, RigPalette } from '@lifesim/bundled';
import { angleSetsFor, puppetDrawsTilt } from '../presentation/modes';
import {
  cadenceFps,
  resolveEffectiveCadencePolicy,
  type CadenceOverride,
} from '../presentation/motion-cadence';
import { roomStride } from '../garment-stride';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { resolveRenderStyleFromRender } from '../rig3d/render-styles';
import { puppetDrawsCharacter, type PuppetCapabilityOptions } from './puppet-capabilities';

export type SpriteClip = 'walk' | 'idle';
export type SpriteTreatment = 'standard' | 'retro' | 'modern';
export type SpriteRenderer = 'puppet' | 'flat-from-3d';

export type SpriteRequest = {
  palette: RigPalette;
  style: ArtStylePreset;
  makeup?: MakeupConfig;
  expression?: string;
  name: string;
  angleSet: string;
  clip: SpriteClip;
  treatment: SpriteTreatment;
  cadenceOverride?: CadenceOverride;
};

/** Bounded cache budget (~16 MB) for baked animated sprite sheets. */
export const MAX_SPRITE_LOOP_CACHE_BYTES = 16_000_000;

export class SpriteLoopCache<T> {
  private readonly entries = new Map<string, { value: T; bytes: number }>();
  private total = 0;

  constructor(
    readonly maxBytes = MAX_SPRITE_LOOP_CACHE_BYTES,
    private readonly onEvict?: (value: T, key: string) => void,
  ) {}

  get totalBytes(): number {
    return this.total;
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): T | null {
    const found = this.entries.get(key);
    if (!found) return null;
    this.entries.delete(key);
    this.entries.set(key, found);
    return found.value;
  }

  set(key: string, value: T, bytes: number): boolean {
    if (!key || bytes <= 0 || bytes > this.maxBytes) return false;
    const prev = this.entries.get(key);
    if (prev) {
      this.entries.delete(key);
      this.total -= prev.bytes;
      if (prev.value !== value) this.onEvict?.(prev.value, key);
    }
    while (this.entries.size > 0 && this.total + bytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey)!;
      this.entries.delete(oldestKey);
      this.total -= oldest.bytes;
      this.onEvict?.(oldest.value, oldestKey);
    }
    this.entries.set(key, { value, bytes });
    this.total += bytes;
    return true;
  }

  clear(): void {
    const items = Array.from(this.entries.entries());
    this.entries.clear();
    this.total = 0;
    for (const [key, entry] of items) this.onEvict?.(entry.value, key);
  }
}

export function spriteKey(request: SpriteRequest): string {
  const rs = resolveRenderStyleFromRender(request.style.render);
  return JSON.stringify({
    name: request.name,
    angleSet: request.angleSet,
    clip: request.clip,
    treatment: request.treatment,
    expression: request.expression ?? request.palette.expression ?? 'calm',
    makeup: request.makeup ?? null,
    style: { id: request.style.id, renderStyleId: rs.id, render: request.style.render },
    ...(request.cadenceOverride && request.cadenceOverride !== 'auto' ? { cadenceOverride: request.cadenceOverride } : {}),
    palette: request.palette,
  });
}

const COMPASS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'] as const;
const NAMED_VIEW_DIRECTIONS: Readonly<Record<string, SpriteDirection>> = {
  front: 'Front',
  'three-quarter': '3/4',
  side: 'Side',
  'back-three-quarter': '3/4 Back',
  back: 'Back',
  low: 'Low',
  high: 'High',
};
export type SpriteDirection = (typeof COMPASS)[number] | 'Front' | '3/4' | 'Side' | '3/4 Back' | 'Back' | 'Low' | 'High';
const STEP_METRES = 0.4;

const isNone = (v: string | undefined | null) => !v || v === 'none';

/** Whether the 2D puppet can faithfully draw every visible part of this character across the requested view set. */
export function spriteUsesPuppet(
  palette: RigPalette,
  views: readonly { pitchDeg?: number }[],
  opts: Omit<PuppetCapabilityOptions, 'surface'> = {},
): boolean {
  if (!views.every((v) => puppetDrawsTilt(v.pitchDeg ?? 0))) return false;
  return puppetDrawsCharacter(palette, { ...opts, surface: 'sprite' });
}

/** Frame dimensions per visual treatment (~7:8 portrait aspect). */
export function spriteFrameSize(treatment: SpriteTreatment): readonly [number, number] {
  if (treatment === 'retro') return [56, 64] as const;
  if (treatment === 'modern') return [80, 92] as const;
  return [128, 148] as const;
}

// Use two interior steps at constant velocity, without the start/stop ramps.
// The gait starts with the left foot forward and the right foot swinging.
export function spriteStride(phase: number) {
  const stride = roomStride(5 * STEP_METRES, 0, (3 + 2 * phase) / 6, STEP_METRES);
  stride.phase = phase * 2 * Math.PI;
  return stride;
}

export function spriteLayout({ angleSet, clip, treatment, palette, style, name, makeup, cadenceOverride }: SpriteRequest) {
  const set = angleSetsFor('sprite').find((s) => s.id === angleSet);
  if (!set) throw new Error(`Unknown sprite angle set: ${angleSet}`);
  const renderStyle = resolveRenderStyleFromRender(style.render);
  const effectiveCadence = resolveEffectiveCadencePolicy(renderStyle.motion, cadenceOverride);
  const plan = resolveBodyPlanDescriptor(palette);
  const biped = plan.lowerBody === 'biped' && palette.mobilityAid !== 'wheelchair';
  const views = set.views.filter((v) => v.yawDeg !== undefined);
  const puppet = spriteUsesPuppet(palette, views, { makeup });
  const frameCount = 8;
  const frameMs = clip === 'walk' ? 100 : 500;
  const [baseWidth, baseHeight] = spriteFrameSize(treatment);
  // Long forward-sweeping canes extend past the standard box; expand margins while keeping world scale identical.
  const needsWideReach = palette.mobilityAid === 'white-cane';
  const padX = needsWideReach ? Math.round(baseWidth * 0.16) : 0;
  const padBottom = needsWideReach && angleSet !== 'side-scroller' ? Math.round(baseHeight * 0.14) : 0;
  const width = baseWidth + 2 * padX;
  const height = baseHeight + padBottom;
  const anchorYFactor = angleSet === 'side-scroller' ? 0.94 : angleSet === 'studio' || angleSet === 'cutscene' ? 0.92 : 0.73;
  const anchor = { x: Math.round(width / 2), y: Math.round(baseHeight * anchorYFactor) };
  const heightScale = Math.max(0.82, Math.min(1.18, Number.isFinite(palette.heightScale) ? palette.heightScale! : 1));
  const crownExtraM =
    plan.headMorph === 'kemonomimi' ||
    !!palette.wornHeadwear ||
    !isNone(typeof palette.customAnatomy?.geneticHornStyle === 'string' ? palette.customAnatomy.geneticHornStyle : undefined)
      ? 0.16
      : 0;
  const tallExcessM = heightScale > 1.04 ? (heightScale - 1.04) * 1.68 : 0;
  const worldHeightM = heightScale > 1.04 ? 2.4 + tallExcessM * 1.35 + crownExtraM : 2.4;
  const pixelsPerMetre = baseHeight / worldHeightM;
  const useNamedViews = angleSet === 'studio' || angleSet === 'cutscene';
  const directions = views.map(({ id, yawDeg = 0, pitchDeg = 0 }) => ({
    id,
    yawDeg,
    pitchDeg,
    direction: (useNamedViews
      ? (NAMED_VIEW_DIRECTIONS[id] ?? COMPASS[Math.round((((yawDeg % 360) + 360) % 360) / 45) % 8]!)
      : COMPASS[Math.round((((yawDeg % 360) + 360) % 360) / 45) % 8]!) as SpriteDirection,
  }));
  const frames = directions.flatMap((view, row) =>
    Array.from({ length: frameCount }, (_, index) => ({
      ...view,
      index,
      timeMs: index * frameMs,
      durationMs: frameMs,
      x: index * width,
      y: row * height,
      width,
      height,
      anchor,
    })),
  );
  return {
    version: 1,
    image: 'sprites.png',
    character: name,
    artStyle: style.id,
    renderStyleId: renderStyle.id,
    cadence: {
      id: effectiveCadence.cadence,
      fps: cadenceFps(effectiveCadence.cadence) || 60,
      holdFrames: effectiveCadence.holdFrames,
      poseHoldFrames: effectiveCadence.poseHoldFrames,
      stepCameraTurn: effectiveCadence.stepCameraTurn,
      source: cadenceOverride && cadenceOverride !== 'auto' ? ('override' as const) : ('style' as const),
    },
    angleSet,
    treatment,
    renderer: (puppet ? 'puppet' : 'flat-from-3d') as SpriteRenderer,
    clip,
    loop: true,
    frameCount,
    frameMs,
    durationMs: frameCount * frameMs,
    anchor,
    coordinates:
      'Pixels from top left, +x right, +y down. Rectangles in sheet space. Anchor is ground under root, local to each frame. S faces down, W left. Camera yaw and downward pitch in degrees.',
    directionOrder: directions.map((v) => v.direction),
    pixelsPerMetre,
    strideMetres: biped && clip === 'walk' ? 2 * STEP_METRES : 0,
    frameWidth: width,
    frameHeight: height,
    sheetWidth: width * frameCount,
    sheetHeight: height * directions.length,
    frames,
  };
}

export type SpriteManifest = ReturnType<typeof spriteLayout>;

import { isAdultHooksAllowed, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { FullAnimationInput } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import type { Rig2DActorFrame, Rig2DViewAngle } from './rig2d-skeleton';

/**
 * Layered draw slots invoked by the 2D skeletal puppet renderer in strict back-to-front depth order.
 * External add-ons may draw procedural vector/canvas details anchored directly to live 2D bones.
 */
export type Rig2DAttachmentSlot =
  'behind-body' | 'under-clothes' | 'over-torso' | 'over-pelvis' | 'over-clothes' | 'over-head' | 'pair-between' | 'pair-foreground';

export interface Rig2DAttachmentContext {
  ctx: CanvasRenderingContext2D;
  frame: Rig2DActorFrame;
  /** Optional surface locations for accessories on a non-biped lower body. */
  mounts?: ReturnType<typeof import('./species-layers').speciesLayers>['mounts'];
  /** Style-aware lighting in the current Canvas coordinate system. */
  surface?: import('./surface-light').SurfaceLight;
  readRim?: import('./port-section').ReadRim;
  /** Union silhouette of the trunk (neck to crotch) in canvas space, when the puppet inked one.
   *  Lets attached parts solidify and ink only where they extend past the body edge. */
  bodySilhouette?: Path2D;
  partnerFrame?: Rig2DActorFrame | null;
  palette: RigPalette;
  partnerPalette?: RigPalette | null;
  style: ArtStylePreset;
  customAnatomy?: Record<string, string | boolean | number>;
  partnerCustomAnatomy?: Record<string, string | boolean | number>;
  dressState: string;
  partnerDressState?: string;
  actorAge?: number;
  partnerAge?: number;
  elapsedSeconds: number;
  viewAngle: Rig2DViewAngle;
  viewYawRad: number;
  scalePx: number;
  animationState?: Partial<FullAnimationInput>;
  oralState?: Partial<OralAnimationInput>;
  /** Active pair scene action id, if any. */
  pairActionId?: string | null;
  pairPermitted?: boolean;
  /** Normalized pair contact rhythm phase (0..1) when a pair action is running. */
  pairPhase?: number;
}

export type Rig2DFocusContext = Pick<Rig2DAttachmentContext, 'frame' | 'mounts' | 'actorAge' | 'palette' | 'dressState' | 'customAnatomy'>;
export interface Rig2DFocus {
  x: number;
  y: number;
  region: 'face' | 'chest' | 'lower' | 'rear';
  /** Angle to add when entering a target-relative inspection camera. */
  yaw: number;
}

export interface Rig2DAttachmentHook {
  locate?: (id: string, ctx: Rig2DFocusContext) => Rig2DFocus | undefined;
  id: string;
  label?: string;
  adultOnly?: boolean;
  draw: (slot: Rig2DAttachmentSlot, ctx: Rig2DAttachmentContext) => void;
}

const ATTACHMENT_HOOKS_2D = new Map<string, Rig2DAttachmentHook>();
const LISTENERS_2D = new Set<() => void>();

function notifyListeners2D(): void {
  for (const fn of LISTENERS_2D) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors so external mod registration never throws.
    }
  }
}

export function subscribeRig2DModHooks(listener: () => void): () => void {
  LISTENERS_2D.add(listener);
  return () => {
    LISTENERS_2D.delete(listener);
  };
}

export function registerRig2DAttachmentHook(hook: Rig2DAttachmentHook): void {
  if (!hook?.id || typeof hook.draw !== 'function') return;
  ATTACHMENT_HOOKS_2D.set(hook.id, hook);
  notifyListeners2D();
}

export function unregisterRig2DAttachmentHook(id: string): boolean {
  const removed = ATTACHMENT_HOOKS_2D.delete(id);
  if (removed) notifyListeners2D();
  return removed;
}

export function rig2DAttachmentHooksOf(opts?: { includeAdult?: boolean; actorAge?: number }): Rig2DAttachmentHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...ATTACHMENT_HOOKS_2D.values()].filter((h) => allowAdult || !h.adultOnly);
}

// Ask the same eligible attachments that draw the actor. Coordinates are
// measured before the camera transform, so pan and zoom stay independent.
export function locateRig2DTarget(id: string, ctx: Rig2DFocusContext): Rig2DFocus | undefined {
  if (id === 'mouth' || id === 'oral') {
    const { x, y } = ctx.frame.anchors.mouth;
    return { x, y, region: 'face', yaw: 0 };
  }
  for (const hook of rig2DAttachmentHooksOf({ actorAge: ctx.actorAge ?? ctx.palette.age })) {
    try {
      const point = hook.locate?.(id, ctx);
      if (point && [point.x, point.y, point.yaw].every(Number.isFinite)) return point;
    } catch {
      // Invalid add-on geometry must not interrupt ordinary camera framing.
    }
  }
}

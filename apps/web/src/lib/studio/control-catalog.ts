import { speciesCapabilitiesFor, type CharacterVisualSpec } from '@lifesim/bundled';
import { MOTION_CADENCE_OPTIONS } from '../presentation/motion-cadence';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { listRenderStyles } from '../rig3d/render-styles';
import type { ControlContext, Definition, Reader, Registry, RendererMode, RendererSupport } from './registry';
import type { ControlGroup } from './sections';

export function renderStyleControlOptions() {
  return listRenderStyles().map((s) => ({
    id: s.id,
    label: s.label,
    shortLabel: s.shortLabel,
    description: s.description,
    defaultCadence: s.motion.cadence,
    stepCameraTurn: s.motion.stepCameraTurn,
    bodyShapeAmount: s.bodyShape.amount,
    chibiMode: Boolean(s.bodyShape.chibiMode),
  }));
}

export function cadenceControlOptions() {
  return MOTION_CADENCE_OPTIONS;
}

/**
 * Look keys whose full rendering requires the 3D scene (in 2D puppet mode they remain editable and
 * trigger a coherent whole-character flat-from-3D fallback via `puppet-capabilities.ts`).
 */
const THREE_D_FALLBACK_KEYS = new Set<string>([
  'glasses',
  'earrings',
  'fingernails',
  'toenails',
  'mobilityAid',
  'aidSide',
  'armPairs',
  'leftForearm',
  'rightForearm',
  'leftLowerLeg',
  'rightLowerLeg',
  'leftArmSlot',
  'rightArmSlot',
  'leftLegSlot',
  'rightLegSlot',
  'handsSlot',
  'feetSlot',
  'torsoChassisSlot',
  'spineExoskeletonSlot',
  'subdermalVeins',
  'horns',
  'gills',
  'dorsalNodes',
  'boneMaterial',
  'bubbleGum',
  'gumChew',
  'gumColor',
  'garmentEasePct',
  'garmentDrapePct',
  'leftCuffPct',
  'rightCuffPct',
]);

export function rendererSupportForLookKey(key: string): RendererSupport {
  if (THREE_D_FALLBACK_KEYS.has(key)) return '3d';
  if (/^bone(?!Wardrobe)/.test(key)) return '3d';
  if (/^skinMark\d+$/.test(key)) return '3d';
  return 'both';
}

export function buildControlContext(look: Partial<CharacterVisualSpec> | undefined, renderer?: RendererMode): ControlContext {
  const safeLook = look ?? {};
  const descriptor = resolveBodyPlanDescriptor({
    speciesModel: safeLook.speciesModel,
    lowerBody: safeLook.lowerBody,
    legStance: safeLook.legStance,
    armPairs: safeLook.armPairs,
    wingPairs: safeLook.wingPairs,
    wingMount: safeLook.wingMount,
    headMorph: safeLook.headMorph,
    surfaceMedium: safeLook.surfaceMedium,
    tailStyle: safeLook.tailStyle,
  });
  const capabilities = speciesCapabilitiesFor(safeLook) as unknown as Record<string, unknown>;
  return { renderer, descriptor, capabilities };
}

export interface EvaluatedControlState {
  def: Readonly<Definition>;
  visible: boolean;
  disabledReason: string | undefined;
  rendererSupport: RendererSupport;
  rendererHint: string | undefined;
}

export function evaluateControlState(
  registry: Registry,
  id: string,
  read: Reader,
  context?: ControlContext,
): EvaluatedControlState | undefined {
  const def = registry.get(id);
  if (!def) return undefined;
  const rendererSupport = def.rendererSupport ?? 'both';
  return {
    def,
    visible: registry.visible(id, read, context),
    disabledReason: registry.disabled(id, read, new Set(), context),
    rendererSupport,
    rendererHint: registry.rendererHint(id, context?.renderer),
  };
}

export interface ViewControlDescriptor {
  id: string;
  label: string;
  group: ControlGroup;
  control: 'radio' | 'select' | 'toggle';
  rendererSupport: RendererSupport;
  description: string;
  unavailableReason?: (ctx: { imported?: boolean; paired?: boolean; isFlat2D?: boolean; illustrated?: boolean }) => string | undefined;
}

/** Declarative catalog of `View` group controls rendered by `StageHud` / `StageViewPanel`. */
export const STAGE_VIEW_CONTROLS: readonly ViewControlDescriptor[] = [
  {
    id: 'view.renderer',
    label: 'Render mode',
    group: 'View',
    control: 'radio',
    rendererSupport: 'both',
    description: 'Switch between interactive 3D, orthographic 2.5D flat-anime cel, and the 2D puppet.',
    unavailableReason: ({ imported }) => (imported ? '2D puppet mode is unavailable for imported VRM/GLB meshes.' : undefined),
  },
  {
    id: 'view.artStyle',
    label: 'Art style',
    group: 'View',
    control: 'select',
    rendererSupport: 'both',
    description: 'Unified RenderStyle profile covering body shape, shading, line art, color treatment, and default motion cadence.',
  },
  {
    id: 'view.shader',
    label: 'Shader',
    group: 'View',
    control: 'select',
    rendererSupport: 'both',
    description: 'Override the viewport shader in 3D, 2.5D, or 2D.',
  },
  {
    id: 'view.angleSet',
    label: 'Angle set',
    group: 'View',
    control: 'select',
    rendererSupport: 'both',
    description: 'Inspection and camera angle set for the current presentation mode.',
  },
  {
    id: 'view.snap',
    label: 'Snap',
    group: 'View',
    control: 'toggle',
    rendererSupport: '2d',
    description: 'After a turn in 2D drawing mode, settle onto the nearest view of the angle set.',
    unavailableReason: ({ illustrated }) => (!illustrated ? 'Snap applies to the 2D drawing mode.' : undefined),
  },
  {
    id: 'view.tilt',
    label: 'Tilt lock',
    group: 'View',
    control: 'toggle',
    rendererSupport: '2d',
    description: 'Lock level horizon turntable or unlock vertical tilt in 2D / 2.5D modes.',
    unavailableReason: ({ isFlat2D }) => (!isFlat2D ? 'Tilt lock applies in 2.5D and 2D modes.' : undefined),
  },
  {
    id: 'view.framing2d',
    label: '2D framing',
    group: 'View',
    control: 'radio',
    rendererSupport: '2d',
    description: 'Choose Full, VN Bust, or Chibi framing in 2.5D / 2D modes.',
    unavailableReason: ({ isFlat2D }) => (!isFlat2D ? '2D framing applies in 2.5D and 2D modes.' : undefined),
  },
  {
    id: 'view.cadence',
    label: 'Cadence',
    group: 'View',
    control: 'select',
    rendererSupport: 'both',
    description: 'Auto (from style) or explicit Smooth / 24 FPS / 12 FPS stepped presentation timing and camera turns.',
  },
  {
    id: 'view.vitalsFx',
    label: 'Vitals FX',
    group: 'View',
    control: 'toggle',
    rendererSupport: '2d',
    description: 'Show 2D vitals overlays.',
    unavailableReason: ({ isFlat2D }) => (!isFlat2D ? 'Vitals FX overlay applies in 2.5D and 2D modes.' : undefined),
  },
  {
    id: 'view.bones',
    label: 'Bones',
    group: 'View',
    control: 'toggle',
    rendererSupport: '2d',
    description: 'Show 2D skeleton joint overlay.',
    unavailableReason: ({ isFlat2D }) => (!isFlat2D ? '2D Bones overlay applies in 2.5D and 2D modes.' : undefined),
  },
  {
    id: 'view.passMode',
    label: 'Inspection pass',
    group: 'View',
    control: 'radio',
    rendererSupport: 'both',
    description: 'Switch between Anime, Depth, Normal, OpenPose, Lineart, Zebra, and Curvature passes.',
    unavailableReason: ({ paired }) => (paired ? 'Multi-pass inspection is unavailable during pair preview.' : undefined),
  },
  {
    id: 'view.sprites',
    label: 'Sprites',
    group: 'View',
    control: 'toggle',
    rendererSupport: 'both',
    description: 'Open animated sprite sheet preview, bake, and optional AI Sprite Polish.',
    unavailableReason: ({ paired, imported }) =>
      paired ? 'Sprites preview is unavailable during pair preview.' : imported ? 'Sprites preview requires the built-in rig.' : undefined,
  },
];

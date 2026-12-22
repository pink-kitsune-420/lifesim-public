import type * as THREE from 'three';
import type { ArtStylePreset, CharacterVisualSpec, MakeupConfig, RigPalette, SkeletonPose } from '@lifesim/bundled';
import {
  exportAiTrainingKitZip,
  exportAiVideoSequenceZip,
  exportRigToGlbBlob,
  type Flat2DRenderStyle,
  type FullAnimationInput,
  type Rig3DInstance,
} from '../../lib/rig3d';
import {
  composePolished2DTurnaroundSheet,
  exportFlatAnimeSpriteSheetZip,
  liveClipFromAnimationState,
  type Flat2DFramingMode,
  type HydratedPolishRecord,
} from '../../lib/rig2d';
import type { CadenceOverride } from '../../lib/presentation/motion-cadence';
import { angleSet } from '../../lib/presentation/modes';

export function triggerStageDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function slugifyCharacterName(name: string): string {
  return (name || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export async function exportStageGlb(params: {
  rig: Rig3DInstance;
  camera: THREE.PerspectiveCamera | null;
  playerLabel: string;
}): Promise<string> {
  const { rig, camera, playerLabel } = params;
  try {
    // The portable mesh can be viewed from any angle after export.
    rig.updateVisibility?.();
    const blob = await exportRigToGlbBlob(rig.root);
    triggerStageDownload(blob, `${slugifyCharacterName(playerLabel)}-lifesim.glb`);
    return 'Exported .glb mesh';
  } finally {
    if (camera) rig.updateVisibility?.(camera);
  }
}

export async function exportStageAiKit(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: Rig3DInstance;
  playerLabel: string;
  visualSpec: Partial<CharacterVisualSpec>;
  palette: RigPalette;
}): Promise<string> {
  const blob = await exportAiTrainingKitZip({
    renderer: params.renderer,
    scene: params.scene,
    camera: params.camera,
    rig: params.rig,
    name: params.playerLabel,
    spec: params.visualSpec,
    pal: params.palette,
  });
  triggerStageDownload(blob, `${slugifyCharacterName(params.playerLabel)}-ai-training-kit.zip`);
  return 'Downloaded 8-angle + multi-pass LoRA kit ZIP';
}

export async function exportStageVideoSeq(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: Rig3DInstance;
  playerLabel: string;
}): Promise<string> {
  const blob = await exportAiVideoSequenceZip({
    renderer: params.renderer,
    scene: params.scene,
    camera: params.camera,
    rig: params.rig,
    name: params.playerLabel,
    frames: 24,
  });
  triggerStageDownload(blob, `${slugifyCharacterName(params.playerLabel)}-ai-video-sequence.zip`);
  return 'Downloaded 24-frame Color/Depth/OpenPose ZIP';
}

export async function exportStageSpriteSheet2D(params: {
  setId: string;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  perspCam: THREE.PerspectiveCamera;
  orthoCam: THREE.OrthographicCamera;
  rig: Rig3DInstance;
  palette: RigPalette;
  style: ArtStylePreset;
  framingMode: Flat2DFramingMode;
  renderStyle: Flat2DRenderStyle;
  cadenceOverride?: CadenceOverride;
  showVitalsFx: boolean;
  playerLabel: string;
  hemiLight: THREE.HemisphereLight | null;
  keyLight: THREE.DirectionalLight | null;
  rimLight: THREE.DirectionalLight | null;
  fillLight: THREE.DirectionalLight | null;
  floorGroup: THREE.Group | null;
  shadowMesh: THREE.Object3D | null;
  animationState?: Partial<FullAnimationInput>;
  pose: SkeletonPose;
  showAiPolish2D: boolean;
  hydratedPolishRecords: readonly HydratedPolishRecord[];
  drawingSeconds: number;
  makeupConfig?: MakeupConfig;
  expressionOverride?: string;
}): Promise<string> {
  const set = params.setId === 'studio' ? undefined : angleSet(params.setId);
  let appliedPolish = false;
  const activeClip = liveClipFromAnimationState(params.animationState, params.pose) ?? 'idle';
  const blob = await exportFlatAnimeSpriteSheetZip({
    renderer: params.renderer,
    scene: params.scene,
    perspCam: params.perspCam,
    orthoCam: params.orthoCam,
    rig: params.rig,
    palette: params.palette,
    style: params.style,
    framingMode: params.framingMode,
    renderStyle: params.renderStyle,
    cadenceOverride: params.cadenceOverride,
    showVitalsFx: params.showVitalsFx,
    name: params.playerLabel,
    hemiLight: params.hemiLight,
    keyLight: params.keyLight,
    rimLight: params.rimLight,
    fillLight: params.fillLight,
    floorGroup: params.floorGroup,
    shadowMesh: params.shadowMesh,
    ...(set ? { views: set.views, angleSetId: set.id } : {}),
    ...(params.showAiPolish2D && params.hydratedPolishRecords.length > 0
      ? {
          aiPolishOverlay: (sheetCtx, slots, frameWidth, frameHeight) => {
            const res = composePolished2DTurnaroundSheet({
              sheetCtx,
              slots,
              frameWidth,
              frameHeight,
              hydrated: [...params.hydratedPolishRecords],
              preferredAngleSet: params.setId,
              clip: activeClip,
              elapsedSeconds: params.drawingSeconds,
              palette: params.palette,
              style: params.style,
              name: params.playerLabel,
              makeup: params.makeupConfig,
              expression: params.expressionOverride,
            });
            if (res) appliedPolish = true;
            return res;
          },
        }
      : {}),
  });
  const suffix = appliedPolish ? '-ai' : '';
  triggerStageDownload(blob, `${slugifyCharacterName(params.playerLabel)}-2d-${set?.id ?? 'turnaround'}-sheet${suffix}.zip`);
  return set
    ? `Downloaded transparent ${set.views.length}-view${appliedPolish ? ' AI-polished' : ''} sprite sheet ZIP (${set.label})`
    : `Downloaded transparent 5-angle${appliedPolish ? ' AI-polished' : ''} 2D Sprite Sheet ZIP`;
}

export function captureCanvasReferenceDataUrl(params: {
  baseCanvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement | null;
  mergeOverlay: boolean;
}): string {
  const { baseCanvas, overlayCanvas, mergeOverlay } = params;
  if (mergeOverlay && overlayCanvas?.width && overlayCanvas?.height) {
    const merged = document.createElement('canvas');
    merged.width = baseCanvas.width;
    merged.height = baseCanvas.height;
    const mctx = merged.getContext('2d');
    if (mctx) {
      mctx.drawImage(baseCanvas, 0, 0);
      mctx.drawImage(overlayCanvas, 0, 0, baseCanvas.width, baseCanvas.height);
      const image = merged.toDataURL('image/png');
      if (image.startsWith('data:image/png')) return image;
    }
  }
  const image = baseCanvas.toDataURL('image/png');
  if (!image.startsWith('data:image/png')) throw Error('Canvas capture did not produce a PNG.');
  return image;
}

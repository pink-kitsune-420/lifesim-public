import * as THREE from 'three';
import type { ArtStylePreset, MakeupConfig, RigPalette, SkeletonPose } from '@lifesim/bundled';
import {
  alignRigToFurniture,
  buildProceduralAnimeRig,
  createInspectionController,
  createInteriorCameraController,
  createRebuildScheduler,
  getActiveAnatomyDetail,
  inkHullPx,
  INNER_LINE_RATIO,
  lineArtAmount,
  loadVrmOrGlbFromBuffer,
  resolveRenderStyleFromRender,
  resolveStyleProfile,
  resolveStudioLighting,
  type AnatomyDetailPreset,
  type FlatAnimeLineartPass,
  type FullAnimationInput,
  type FurnitureId,
  type InteriorCameraController,
  type OralAnimationInput,
  type Rig3DBuildOptions,
  type Rig3DInspectionController,
  type Rig3DInstance,
  type RigDebugOverlayOptions,
  type RigPlaybackOptions,
} from '../../lib/rig3d';
import { characterExposure } from '../../lib/rig3d/tone-mapping';
import { createStageShadow } from '../../lib/rig3d/stage-shadow';
import { measure, timed } from '../../lib/studio/profile';

export const STAGE_SETTLE_MS = 250;

export function draftDetailPreset(): AnatomyDetailPreset {
  return { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false };
}

export function buildFloorStage(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  g.userData.isStageHelper = true;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 40),
    new THREE.MeshBasicMaterial({ color: '#090b12', transparent: true, opacity: 0.55 }),
  );
  disc.rotation.x = -Math.PI * 0.5;
  disc.position.y = 0.002;
  disc.userData.isStageHelper = true;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.51, 0.535, 48),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }),
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.004;
  ring.userData.isStageHelper = true;
  g.add(disc, ring);
  return g;
}

export function disposeFloorStage(
  scene: THREE.Scene | null,
  floorGroup: THREE.Group | null,
  shadow: ReturnType<typeof createStageShadow> | undefined,
): void {
  shadow?.dispose();
  if (!floorGroup) return;
  scene?.remove(floorGroup);
  floorGroup.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}

export function applyStudioLightingPreset(
  targets: {
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    hemiLight: THREE.HemisphereLight | null;
    keyLight: THREE.DirectionalLight | null;
    rimLight: THREE.DirectionalLight | null;
    fillLight: THREE.DirectionalLight | null;
  },
  render: ArtStylePreset['render'],
): void {
  if (!targets.renderer || !targets.scene) return;
  const preset = resolveStudioLighting(render);
  targets.renderer.toneMappingExposure = characterExposure(preset.exposure);
  if (targets.hemiLight) {
    targets.hemiLight.color.set(preset.hemiSky);
    targets.hemiLight.groundColor.set(preset.hemiGround);
    targets.hemiLight.intensity = preset.hemiIntensity;
  }
  if (targets.keyLight) {
    targets.keyLight.color.set(preset.keyColor);
    targets.keyLight.intensity = preset.keyIntensity;
    targets.keyLight.position.set(...preset.keyPos);
  }
  if (targets.rimLight) {
    targets.rimLight.color.set(preset.rimColor);
    targets.rimLight.intensity = preset.rimIntensity;
    targets.rimLight.position.set(...preset.rimPos);
  }
  if (targets.fillLight) {
    targets.fillLight.color.set(preset.fillColor);
    targets.fillLight.intensity = preset.fillIntensity;
    targets.fillLight.position.set(...preset.fillPos);
  }
}

export function renderLineArtOverlay3D(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  render: ArtStylePreset['render'];
  lineartPass: FlatAnimeLineartPass;
  inkColorScratch: THREE.Color;
  inkColor?: THREE.Color;
  idCacheVersion?: number;
}): void {
  const profile = resolveStyleProfile(params.render);
  const lineArt = lineArtAmount(profile);
  if (lineArt <= 0) return;
  const rs = resolveRenderStyleFromRender(params.render);
  const innerPx = inkHullPx(profile) * (profile.innerLineRatio ?? INNER_LINE_RATIO);
  params.lineartPass.overlay(params.renderer, params.scene, params.camera, {
    inkColor: params.inkColor ?? params.inkColorScratch.set(rs.lineArt.inkColor || params.render.lineColor || '#231928'),
    inkGain: 1,
    lineArt,
    innerPx,
    enableCreaseLines: rs.lineArt.enableCreases,
    idCacheVersion: params.idCacheVersion,
  });
}

export function computeCustomSignature(
  pal: RigPalette,
  getRegistryMeta?: (id: string) => { private?: boolean; affects?: readonly string[] } | undefined,
): string {
  const entries = Object.entries(pal.customAnatomy ?? {});
  const skipAdult = pal.dressState !== 'uncensored';
  return JSON.stringify(
    entries.filter(([id]) => {
      if (skipAdult && (id.startsWith('adult.') || getRegistryMeta?.(id)?.private)) return false;
      if (!getRegistryMeta) return true;
      const systems = getRegistryMeta(id)?.affects;
      return !systems?.length || systems.some((system) => system !== 'ui');
    }),
  );
}

export function computePaletteSignature(pal: RigPalette): string {
  return JSON.stringify({
    ...pal,
    customAnatomy: undefined,
    customBodyLayers: undefined,
    fingernails: undefined,
    toenails: undefined,
    expression: undefined,
    exertionPct: undefined,
    makeupConfig: undefined,
    oralState: undefined,
  });
}

export function computeHandleSignature(pal: RigPalette): string {
  return computePaletteSignature({
    ...pal,
    garmentAdjustments: undefined,
    stowedJacket: undefined,
    topStyle: pal.stowedJacket?.style ?? pal.topStyle,
    topLayer: pal.stowedJacket ? undefined : pal.topLayer,
    top: pal.stowedJacket?.color ?? pal.top,
    topAccent: pal.stowedJacket?.accent ?? pal.topAccent,
  });
}

export function computeFitSignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, garmentEasePct: undefined, garmentDrapePct: undefined });
}

export function computeHairGeometrySignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, hairStyle: undefined, hairBangs: undefined, hairBack: undefined, hairTexture: undefined });
}

export function computeGarmentColorSignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, top: '', bottom: '', topAccent: '' });
}

export function computePreviewSignature(pal: RigPalette): string {
  return JSON.stringify({
    ...pal,
    customAnatomy: undefined,
    customBodyLayers: undefined,
    fingernails: undefined,
    toenails: undefined,
    expression: undefined,
    exertionPct: undefined,
    makeupConfig: undefined,
    oralState: undefined,
    chestScale: undefined,
    chestContourPct: undefined,
    pectoralPct: undefined,
    bellySoftnessPct: undefined,
    abdominalPct: undefined,
    ribDepthPct: undefined,
    ribWidthPct: undefined,
  });
}

export interface StageRigControllerDeps {
  getScene: () => THREE.Scene | null;
  getCamera: () => THREE.PerspectiveCamera | null;
  getPalette: () => RigPalette;
  getArt: () => ArtStylePreset;
  getImportedBuffer: () => ArrayBuffer | null;
  clearImported: () => void;
  getPose: () => SkeletonPose;
  getExpressionOverride: () => string | undefined;
  getOralState: () => OralAnimationInput | undefined;
  getFurnitureId: () => FurnitureId | undefined;
  getAnimationState: () => Partial<FullAnimationInput> | undefined;
  getMakeupConfig: () => MakeupConfig | undefined;
  getPlayback: () => RigPlaybackOptions | undefined;
  getDebugOverlay: () => RigDebugOverlayOptions | undefined;
  getReviewMode: () => 'creator' | 'lab' | undefined;
  isPaired: () => boolean;
  isFallback2D: () => boolean;
  isDisposed: () => boolean;
  isDraggingSlider: () => boolean;
  cancelWardrobe: () => void;
  applyLighting: (render: ArtStylePreset['render']) => void;
  onLiveUpdate?: () => void;
  getRegistryMeta?: (id: string) => { private?: boolean; affects?: readonly string[] } | undefined;
}

export function createStageRigController(deps: StageRigControllerDeps) {
  let rig: Rig3DInstance | null = null;
  let inspectionController: Rig3DInspectionController | null = null;
  let interiorController: InteriorCameraController | null = null;
  let inspectionSignature = '';
  let interiorSignature = '';
  let floorGroup: THREE.Group | null = null;
  let shadow: ReturnType<typeof createStageShadow> | undefined;
  const retiredRigs: Rig3DInstance[] = [];
  const fitScope = {};

  let hooksChanged = false;
  let builtSignature = '';
  let builtHandleSignature = '';
  let builtFitSignature = '';
  let builtHairGeomSignature = '';
  let builtGarmentColorSignature = '';
  let builtPreviewSignature = '';
  let builtCustomSignature = '';
  let builtArtKey = '';
  let builtImport: ArrayBuffer | null = null;
  let previewed = false;
  let exchangeOwner: string | undefined;

  const artKeyOf = (art: ArtStylePreset) => `${art.id}:${art.renderStyleId ?? ''}`;

  const disposeRetiredRigs = () => {
    for (const r of retiredRigs.splice(0)) {
      const finish = measure('retired rig disposal');
      r.dispose();
      finish();
    }
  };

  const customSig = (pal: RigPalette) => computeCustomSignature(pal, deps.getRegistryMeta);

  const sameRigInputs = () =>
    !!rig &&
    !hooksChanged &&
    artKeyOf(deps.getArt()) === builtArtKey &&
    deps.getImportedBuffer() === builtImport &&
    computePaletteSignature(deps.getPalette()) === builtSignature;

  const enterLiveDraft = () => {
    if (rig?.getDetailState && !rig.getDetailState().override) rig.setDetailPreset?.(getActiveAnatomyDetail());
  };

  const scheduler = createRebuildScheduler({
    dragging: deps.isDraggingSlider,
    settleMs: STAGE_SETTLE_MS,
    unchanged: () => !previewed && sameRigInputs() && customSig(deps.getPalette()) === builtCustomSignature,
    applyLive: () => {
      const pal = deps.getPalette();
      if (!rig || hooksChanged || artKeyOf(deps.getArt()) !== builtArtKey || deps.getImportedBuffer() !== builtImport) return false;
      const syncAllSigs = () => {
        builtHandleSignature = computeHandleSignature(pal);
        builtSignature = computePaletteSignature(pal);
        builtFitSignature = computeFitSignature(pal);
        builtHairGeomSignature = computeHairGeometrySignature(pal);
        builtGarmentColorSignature = computeGarmentColorSignature(pal);
        builtPreviewSignature = computePreviewSignature(pal);
      };
      if (!previewed && computePaletteSignature(pal) === builtSignature) {
        if (!rig.setCustomAnatomy?.(pal.customAnatomy)) return false;
        builtCustomSignature = customSig(pal);
        enterLiveDraft();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        (rig.dressing || rig.adjustments) &&
        computeHandleSignature(pal) === builtHandleSignature &&
        customSig(pal) === builtCustomSignature
      ) {
        const values = pal.stowedJacket?.handles ?? pal.garmentAdjustments ?? {};
        if (rig.dressing && (pal.stowedJacket || rig.dressing.stowed)) {
          if (!timed('jacket layer', () => rig?.syncJacket?.(!!pal.stowedJacket, values))) return false;
        } else if (!timed('garment adjustment', () => rig?.adjustments?.set(values))) return false;
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeFitSignature(pal) === builtFitSignature &&
        customSig(pal) === builtCustomSignature &&
        rig.refitGarments?.(pal.garmentEasePct ?? 0, pal.garmentDrapePct ?? 0)
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeHairGeometrySignature(pal) === builtHairGeomSignature &&
        customSig(pal) === builtCustomSignature &&
        timed('hair live rebuild', () => !!rig?.updateHairLive?.(pal))
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeGarmentColorSignature(pal) === builtGarmentColorSignature &&
        customSig(pal) === builtCustomSignature &&
        timed('garment color update', () => !!rig?.updateGarmentColorsLive?.(pal))
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (computePreviewSignature(pal) !== builtPreviewSignature || !rig.previewPalette?.(pal)) return false;
      builtCustomSignature = customSig(pal);
      previewed = true;
      enterLiveDraft();
      deps.onLiveUpdate?.();
      return true;
    },
    build: (draft) => rebuildRig(draft && !deps.getImportedBuffer()),
    settle: () => {
      if (previewed) {
        if (computePaletteSignature(deps.getPalette()) !== builtSignature) return true;
        previewed = false;
      }
      if (rig?.getDetailState?.()?.override) rig.setDetailPreset?.(null);
    },
  });

  async function rebuildRig(draft = false) {
    const scene = deps.getScene();
    const camera = deps.getCamera();
    if (!scene || !camera || deps.isFallback2D() || deps.isDisposed()) return;
    const currentArt = deps.getArt();
    deps.applyLighting(currentArt.render);
    const pal = deps.getPalette();
    const endBuild = measure(draft ? 'draft build' : 'full build');
    const oldRig = rig;
    const oldDetail = oldRig?.getDetailState?.();
    const owner = JSON.stringify([pal.actorId, pal.speciesModel, pal.age, pal.lungType, pal.pumpType, pal.internalOrganOverride, pal.biology]);
    const options: Rig3DBuildOptions = {
      previousCirculation: pal.exchangeModel === 'dynamic' && owner === exchangeOwner ? oldRig?.getAnatomyTelemetry?.()?.circulatory : undefined,
      fitScope,
      ...(oldDetail && typeof oldDetail.viewDistanceM === 'number'
        ? { distanceLod: { viewDistanceM: oldDetail.viewDistanceM, far: oldDetail.far } }
        : {}),
      ...(draft ? { detailPreset: draftDetailPreset() } : {}),
    };

    let nextRig: Rig3DInstance;
    const buffer = deps.getImportedBuffer();
    if (buffer) {
      try {
        nextRig = await loadVrmOrGlbFromBuffer(buffer.slice(0));
      } catch {
        if (deps.isDisposed() || buffer !== deps.getImportedBuffer()) return;
        deps.clearImported();
        nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
      }
    } else {
      nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
    }

    const activeScene = deps.getScene();
    if (
      deps.isDisposed() ||
      !activeScene ||
      (buffer &&
        deps.getImportedBuffer() &&
        (buffer !== deps.getImportedBuffer() || pal !== deps.getPalette() || artKeyOf(currentArt) !== artKeyOf(deps.getArt()))) ||
      (buffer && !deps.getImportedBuffer() && nextRig.kind !== 'procedural')
    ) {
      nextRig.dispose();
      return;
    }

    interiorController?.dispose();
    interiorController = null;
    inspectionController?.dispose();
    inspectionController = null;
    inspectionSignature = '';
    interiorSignature = '';
    deps.cancelWardrobe();
    exchangeOwner = owner;
    rig = nextRig;
    if (deps.isPaired()) rig.root.visible = false;
    hooksChanged = false;
    builtHandleSignature = computeHandleSignature(pal);
    builtSignature = computePaletteSignature(pal);
    builtFitSignature = computeFitSignature(pal);
    builtHairGeomSignature = computeHairGeometrySignature(pal);
    builtGarmentColorSignature = computeGarmentColorSignature(pal);
    builtPreviewSignature = computePreviewSignature(pal);
    previewed = false;
    builtCustomSignature = customSig(pal);
    builtArtKey = artKeyOf(currentArt);
    builtImport = deps.getImportedBuffer();
    activeScene.add(nextRig.root);
    if (oldRig) {
      activeScene.remove(oldRig.root);
      retiredRigs.push(oldRig);
    }
    inspectionController = createInspectionController(nextRig.root);
    interiorController = createInteriorCameraController({
      camera,
      scene: activeScene,
      getPort: (id) => nextRig.getInspectionPort?.(id),
    });
    nextRig.applyPose(deps.getPose());
    endBuild();
    const expr = deps.getExpressionOverride();
    if (expr) nextRig.setExpression?.(expr);
    const oral = deps.getOralState();
    if (oral) nextRig.setOralState?.(oral);
    const furniture = deps.getFurnitureId();
    if (furniture) alignRigToFurniture(nextRig, furniture);
    const anim = deps.getAnimationState();
    if (anim) nextRig.setAnimationState?.(anim);
    nextRig.setNailFinishes?.(deps.getPalette());
    const makeup = deps.getMakeupConfig();
    if (makeup) nextRig.setMakeup?.(makeup);
    const playback = deps.getPlayback();
    if (playback) nextRig.setPlayback?.(playback);
    const debugOverlay = deps.getDebugOverlay();
    if (debugOverlay) nextRig.setDebugOverlay?.(debugOverlay);

    if (!floorGroup) {
      floorGroup = buildFloorStage('#f5b942');
      activeScene.add(floorGroup);
      if (deps.getReviewMode() === 'lab') {
        shadow = createStageShadow();
        activeScene.add(shadow.mesh);
      }
    }
    if (computePaletteSignature(deps.getPalette()) !== builtSignature || artKeyOf(deps.getArt()) !== builtArtKey) scheduler.request();
  }

  return {
    scheduler,
    sameRigInputs,
    disposeRetiredRigs,
    markHooksChanged() {
      rig?.dressing?.cancel();
      rig?.adjustments?.cancel();
      hooksChanged = true;
    },
    get rig() {
      return rig;
    },
    get inspectionController() {
      return inspectionController;
    },
    get interiorController() {
      return interiorController;
    },
    get inspectionSignature() {
      return inspectionSignature;
    },
    set inspectionSignature(v: string) {
      inspectionSignature = v;
    },
    get interiorSignature() {
      return interiorSignature;
    },
    set interiorSignature(v: string) {
      interiorSignature = v;
    },
    get floorGroup() {
      return floorGroup;
    },
    get shadow() {
      return shadow;
    },
    get hasRetiredRigs() {
      return retiredRigs.length > 0;
    },
    dispose() {
      scheduler.dispose();
      disposeRetiredRigs();
      disposeFloorStage(deps.getScene(), floorGroup, shadow);
      floorGroup = null;
      shadow = undefined;
      interiorController?.dispose();
      interiorController = null;
      inspectionController?.dispose();
      inspectionController = null;
      if (rig) {
        rig.dispose();
        rig = null;
      }
    },
  };
}

export type StageRigController = ReturnType<typeof createStageRigController>;

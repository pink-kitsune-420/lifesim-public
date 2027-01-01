<script lang="ts">
  import * as THREE from 'three';
  import { onDestroy, onMount } from 'svelte';
  import { BUILTIN_POSES, CHIBI_PRESETS, artStylePresets, chibiLook, resolveArtStyle, type RigPalette } from '@lifesim/bundled';
  import { customAssetOverrides } from '../../lib/export/asset-importer';
  import {
    PROPORTION_PRESETS,
    applyProportionToPalette,
    chibiPresetIdForProportion,
    defaultProportionConfig,
    isChibiProportion,
    presetDefaults,
    type ProportionConfig,
    type ProportionPresetId,
  } from '../../lib/creator/proportion-presets';
  import { evaluateRig2DFrame } from '../../lib/rig2d/rig2d-skeleton';
  import { paintRigActor } from '../../lib/rig2d/rig2d-puppet';
  import { chibiRig, fitChibi, supportsChibi, type ChibiRig } from '../../lib/rig2d/chibi-rig';
  import { illustrationForFlatStyle } from '../../lib/rig2d/illustration';
  import { getActiveAnatomyDetail } from '../../lib/rig3d/anatomy-detail';
  import { buildProceduralAnimeRig } from '../../lib/rig3d/procedural-anime-rig';
  import { resolveRenderStyleFromRender } from '../../lib/rig3d/render-styles';
  import { loadVrmOrGlbFromBuffer } from '../../lib/rig3d/vrm-loader';
  import type { BodyAnimationId, Rig3DInstance } from '../../lib/rig3d/rig3d-types';
  import { canUseWearMode } from '../../lib/scene3d/scene3d-bridge';
  import { CHIBI_SCALE, buildChibiRig } from '../../lib/world/chibi-figure';

  const cachedChibiRigs2D = new Map<'rounded' | 'compact', ChibiRig>();
  function resolveChibiRig2D(presetId: 'rounded' | 'compact'): ChibiRig {
    let cached = cachedChibiRigs2D.get(presetId);
    if (!cached) {
      const preset = CHIBI_PRESETS.find((p) => p.id === presetId) ?? CHIBI_PRESETS[0]!;
      cached = chibiRig(chibiLook(preset.label, preset.shape));
      cachedChibiRigs2D.set(presetId, cached);
    }
    return cached;
  }

  export type PreviewMode = 'split' | '3d' | '2d';
  export type PreviewTimePreset = 'dawn' | 'noon' | 'golden' | 'night';

  let {
    palette,
    clip = 'idle',
    expression = 'neutral',
    frame = 0,
    fps = 30,
    mode = $bindable<PreviewMode>('split'),
    timePreset = $bindable<PreviewTimePreset>('golden'),
    wear = $bindable<'clothed' | 'basewear' | 'uncensored'>('clothed'),
    proportion = $bindable<ProportionConfig>(defaultProportionConfig()),
    artStyleId = $bindable<string>('semi-realistic-anime'),
    customRigSlotKey = null,
    label = '',
  }: {
    palette: RigPalette;
    clip?: string;
    expression?: string;
    frame?: number;
    fps?: number;
    mode?: PreviewMode;
    timePreset?: PreviewTimePreset;
    wear?: 'clothed' | 'basewear' | 'uncensored';
    proportion?: ProportionConfig;
    artStyleId?: string;
    customRigSlotKey?: string | null;
    label?: string;
  } = $props();

  const LIGHT_PRESETS: Record<PreviewTimePreset, { bg: string; key: number; keyHex: number; hemi: number; rim: number; label: string }> = {
    dawn: { bg: '#2c3552', key: 1.75, keyHex: 0xffd2b8, hemi: 0.95, rim: 1.2, label: 'Dawn' },
    noon: { bg: '#2c3b52', key: 2.3, keyHex: 0xfff8ee, hemi: 1.25, rim: 0.9, label: 'Noon' },
    golden: { bg: '#2b2838', key: 2.4, keyHex: 0xffc684, hemi: 1.0, rim: 1.5, label: 'Golden' },
    night: { bg: '#111624', key: 0.95, keyHex: 0x8fb4ff, hemi: 0.45, rim: 1.35, label: 'Night' },
  };

  const styles = artStylePresets();

  let canvas3D = $state<HTMLCanvasElement | undefined>();
  let canvas2D = $state<HTMLCanvasElement | undefined>();
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let keyLight: THREE.DirectionalLight | null = null;
  let hemiLight: THREE.HemisphereLight | null = null;
  let rimLight: THREE.DirectionalLight | null = null;
  let rig: Rig3DInstance | null = null;
  let customRig: Rig3DInstance | null = null;
  let hasCustomRig = $state(false);
  let lastRigSig = '';
  let lastCustomSlot = '';
  let orbitYaw = $state(0.32);
  let orbiting = false;
  let lastPtrX = 0;
  let webglError = $state('');

  const show3D = $derived(mode === '3d' || mode === 'split');
  const show2D = $derived(mode === '2d' || mode === 'split');
  const adultWearAllowed = $derived(canUseWearMode(palette, 'uncensored'));
  const scaledPalette = $derived(applyProportionToPalette(palette, proportion));
  const chibiActive = $derived(isChibiProportion(proportion));
  const activeArt = $derived(resolveArtStyle(artStyleId));

  function dispose3D() {
    if (rig) {
      scene?.remove(rig.root);
      rig.dispose();
      rig = null;
    }
    if (customRig) {
      scene?.remove(customRig.root);
      customRig.dispose();
      customRig = null;
    }
    hasCustomRig = false;
    lastRigSig = '';
    lastCustomSlot = '';
    renderer?.dispose();
    renderer = null;
    scene = null;
    camera = null;
  }

  function ensure3D() {
    if (!canvas3D || renderer) return;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas3D, antialias: true, alpha: false, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(36, Math.max(0.5, canvas3D.clientWidth / Math.max(1, canvas3D.clientHeight)), 0.08, 40);
      camera.position.set(0, 1.15, 3.6);
      camera.lookAt(0, 0.92, 0);

      keyLight = new THREE.DirectionalLight(0xffc684, 2.2);
      keyLight.position.set(3, 5, 4);
      rimLight = new THREE.DirectionalLight(0x9fc2ff, 1.2);
      rimLight.position.set(-3, 4, -3);
      hemiLight = new THREE.HemisphereLight(0xdce8ff, 0x3b384c, 1.0);
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(1.4, 36),
        new THREE.MeshStandardMaterial({ color: 0x262d3d, roughness: 0.9, metalness: 0.05 }),
      );
      floor.rotation.x = -Math.PI / 2;
      scene.add(keyLight, rimLight, hemiLight, floor);
      webglError = '';
    } catch {
      webglError = 'WebGL unavailable — showing 2D preview.';
      dispose3D();
    }
  }

  function render3D() {
    if (!show3D || !canvas3D) return;
    ensure3D();
    if (!renderer || !scene || !camera || !keyLight || !hemiLight || !rimLight) return;
    const w = Math.max(180, Math.round(canvas3D.clientWidth || 420));
    const h = Math.max(180, Math.round(canvas3D.clientHeight || 360));
    if (canvas3D.width !== w || canvas3D.height !== h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    const safeWear = canUseWearMode(palette, wear) ? wear : 'clothed';
    const propKey = `${proportion.preset}:${proportion.headScale.toFixed(2)}:${proportion.heightScale.toFixed(2)}:${proportion.limbRatio.toFixed(2)}`;
    const slotKey = customRigSlotKey ?? '';

    if (slotKey !== lastCustomSlot) {
      if (customRig) {
        scene.remove(customRig.root);
        customRig.dispose();
        customRig = null;
      }
      hasCustomRig = false;
      lastCustomSlot = slotKey;
      if (slotKey) {
        const buf = customAssetOverrides.getBuffer(slotKey);
        if (buf) {
          void loadVrmOrGlbFromBuffer(buf)
            .then((loaded) => {
              if (lastCustomSlot !== slotKey || !scene) {
                loaded.dispose();
                return;
              }
              customRig = loaded;
              hasCustomRig = true;
              if (rig) rig.root.visible = false;
              scene.add(loaded.root);
              render3D();
            })
            .catch(() => {});
        }
      } else if (rig) {
        rig.root.visible = true;
      }
    }

    const chibiPresetId = chibiPresetIdForProportion(proportion);
    const useRealChibi3D = !!chibiPresetId && safeWear !== 'uncensored' && supportsChibi(palette);
    const sig = `${palette.speciesModel ?? 'human'}|${palette.hair}|${palette.top}|${palette.bottom}|${palette.skin}|${safeWear}|${activeArt.id}|${propKey}|chibi:${useRealChibi3D ? `${chibiPresetId}:${expression}` : '0'}`;
    if (!rig || lastRigSig !== sig) {
      if (rig) {
        scene.remove(rig.root);
        rig.dispose();
      }
      if (useRealChibi3D) {
        const rs = resolveRenderStyleFromRender(activeArt.render);
        rig = buildChibiRig({ ...palette, dressState: safeWear, expression }, activeArt.render, {
          cel: rs.shading.toneBands > 0,
          ink: rs.lineArt.lineArtAmount > 0.1 ? rs.lineArt.inkColor : '#2a1622',
          lift: (m) => m,
        });
        rig.root.scale.setScalar(chibiPresetId === 'compact' ? CHIBI_SCALE * 0.92 : CHIBI_SCALE);
      } else {
        rig = buildProceduralAnimeRig({ ...scaledPalette, dressState: safeWear }, activeArt.render, {
          detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
        });
        rig.setDetailViewDistance?.(2.0);
      }
      rig.root.visible = !customRig;
      scene.add(rig.root);
      lastRigSig = sig;
    }

    if (useRealChibi3D && !customRig) {
      camera.position.set(0, 0.92, 2.85);
      camera.lookAt(0, 0.72, 0);
    } else {
      camera.position.set(0, 1.15, 3.6);
      camera.lookAt(0, 0.92, 0);
    }

    const lp = LIGHT_PRESETS[timePreset];
    scene.background = new THREE.Color(lp.bg);
    keyLight.color.setHex(lp.keyHex);
    keyLight.intensity = lp.key;
    hemiLight.intensity = lp.hemi;
    rimLight.intensity = lp.rim;

    const secs = frame / Math.max(1, fps);
    const activeRig = customRig ?? rig;
    activeRig.setAnimationState?.({ bodyLoop: clip as BodyAnimationId });
    activeRig.setExpression?.(expression);
    activeRig.update(0.016, secs, undefined, false);
    activeRig.root.rotation.y = orbitYaw;
    renderer.render(scene, camera);
  }

  function render2D() {
    if (!show2D || !canvas2D) return;
    const ctx = canvas2D.getContext('2d');
    if (!ctx) return;
    const w = Math.max(180, Math.round(canvas2D.clientWidth || 420));
    const h = Math.max(180, Math.round(canvas2D.clientHeight || 360));
    if (canvas2D.width !== w || canvas2D.height !== h) {
      canvas2D.width = w;
      canvas2D.height = h;
    }
    const lp = LIGHT_PRESETS[timePreset];
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, lp.bg);
    grad.addColorStop(1, '#141821');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.88, Math.min(w * 0.34, 150), 16, 0, 0, Math.PI * 2);
    ctx.fill();

    const safeWear = canUseWearMode(palette, wear) ? wear : 'clothed';
    const chibiPresetId = chibiPresetIdForProportion(proportion);
    const useRealChibi2D = !!chibiPresetId && (!safeWear || safeWear === 'clothed') && supportsChibi(palette);
    const cRig = useRealChibi2D ? resolveChibiRig2D(chibiPresetId) : null;
    const drawPalette = useRealChibi2D ? { ...palette, dressState: safeWear } : { ...scaledPalette, dressState: safeWear };
    // Let evaluateRig2DFrame + fitChibi apply real chibi/body proportions once.
    const figH = Math.min(h * 0.78, 390);
    const rawFrame = evaluateRig2DFrame({
      actorId: 'creator-preview',
      pose: BUILTIN_POSES['studio-stand']!,
      palette: drawPalette,
      stageWidth: w,
      stageHeight: h,
      centerX: w * 0.5,
      groundY: h * 0.88,
      figureHeightPx: figH,
      body2D: cRig?.body,
      representationMode: 'anime',
      yawDeg: Math.round((orbitYaw * 180) / Math.PI),
      elapsedSeconds: frame / Math.max(1, fps),
      animationState: { bodyLoop: clip as BodyAnimationId },
      expressionOverride: expression,
    });
    const rigFrame = cRig ? fitChibi(rawFrame, cRig) : rawFrame;
    paintRigActor(
      ctx,
      rigFrame,
      {
        palette: drawPalette,
        chibiRig: cRig,
        illustration: illustrationForFlatStyle('auto', activeArt.render),
        pose: BUILTIN_POSES['studio-stand']!,
        actorAge: palette.age ?? 24,
      },
      activeArt,
    );
  }

  onMount(() => {
    const ro = new ResizeObserver(() => {
      render3D();
      render2D();
    });
    if (canvas3D) ro.observe(canvas3D);
    if (canvas2D) ro.observe(canvas2D);
    render3D();
    render2D();
    return () => {
      ro.disconnect();
      dispose3D();
    };
  });

  onDestroy(() => dispose3D());

  $effect(() => {
    void mode;
    void timePreset;
    void wear;
    void palette;
    void proportion.preset;
    void proportion.headScale;
    void proportion.heightScale;
    void proportion.limbRatio;
    void artStyleId;
    void customRigSlotKey;
    void clip;
    void expression;
    void frame;
    void orbitYaw;
    void canvas3D;
    void canvas2D;
    if (mode === '2d') dispose3D();
    render3D();
    render2D();
  });
</script>

<div class="sps" data-testid="studio-preview-stage">
  <div class="sps-bar">
    <div class="sps-pills" role="group" aria-label="Preview render dimension">
      {#each [['split', 'Split 3D | 2D'], ['3d', '3D'], ['2d', '2D']] as [id, text]}
        <button type="button" data-testid={`preview-mode-${id}`} class:active={mode === id} onclick={() => (mode = id as PreviewMode)}>
          {text}
        </button>
      {/each}
    </div>

    <div class="sps-selects">
      <select
        aria-label="Body proportions"
        data-testid="preview-proportion-select"
        value={proportion.preset}
        onchange={(e) => (proportion = presetDefaults(e.currentTarget.value as ProportionPresetId))}
      >
        {#each PROPORTION_PRESETS as pr (pr.id)}
          <option value={pr.id}>{pr.label}</option>
        {/each}
      </select>
      <select aria-label="Art style" data-testid="preview-artstyle-select" bind:value={artStyleId}>
        {#each styles as st (st.id)}
          <option value={st.id}>{st.label}</option>
        {/each}
      </select>
      <select aria-label="Preview wear mode" bind:value={wear}>
        <option value="clothed">Outfit</option>
        <option value="basewear">Basewear</option>
        {#if adultWearAllowed}<option value="uncensored">Figure (18+)</option>{/if}
      </select>
    </div>

    <div class="sps-pills" role="group" aria-label="Preview lighting">
      {#each Object.entries(LIGHT_PRESETS) as [id, info]}
        <button type="button" class:active={timePreset === id} onclick={() => (timePreset = id as PreviewTimePreset)}>
          {info.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="sps-panes" class:split={mode === 'split'}>
    {#if show3D}
      <div
        class="sps-pane"
        role="img"
        aria-label="3D character preview stage — drag horizontally to rotate"
        onpointerdown={(e) => {
          orbiting = true;
          lastPtrX = e.clientX;
        }}
        onpointermove={(e) => {
          if (!orbiting) return;
          orbitYaw += (e.clientX - lastPtrX) * 0.012;
          lastPtrX = e.clientX;
        }}
        onpointerup={() => (orbiting = false)}
        onpointercancel={() => (orbiting = false)}
      >
        <span class="sps-tag">3D{label ? ` · ${label}` : ''}{hasCustomRig ? ' · Custom Rig' : ''}</span>
        {#if webglError}
          <div class="sps-fallback">{webglError}</div>
        {:else}
          <canvas bind:this={canvas3D} data-testid="preview-canvas-3d" aria-label="3D character preview"></canvas>
        {/if}
      </div>
    {/if}
    {#if show2D}
      <div
        class="sps-pane"
        role="img"
        aria-label="2D character preview stage — drag horizontally to rotate"
        onpointerdown={(e) => {
          orbiting = true;
          lastPtrX = e.clientX;
        }}
        onpointermove={(e) => {
          if (!orbiting) return;
          orbitYaw += (e.clientX - lastPtrX) * 0.012;
          lastPtrX = e.clientX;
        }}
        onpointerup={() => (orbiting = false)}
        onpointercancel={() => (orbiting = false)}
      >
        <span class="sps-tag">2D · {activeArt.label}</span>
        <canvas bind:this={canvas2D} data-testid="preview-canvas-2d" aria-label="2D character preview"></canvas>
      </div>
    {/if}
  </div>
</div>

<style>
  .sps {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .sps-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .sps-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    background: #141821;
    padding: 3px;
    border: 1px solid #2b3446;
    border-radius: 8px;
  }
  .sps-pills button {
    background: transparent;
    color: #b7c3d8;
    border: 0;
    border-radius: 5px;
    padding: 4px 8px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .sps-pills button.active {
    background: #ffb64d;
    color: #221704;
  }
  .sps-selects {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .sps-selects select {
    background: #1d2330;
    color: #f4f1ea;
    border: 1px solid #334057;
    border-radius: 7px;
    padding: 5px 8px;
    font-size: 12px;
  }
  .sps-panes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .sps-panes.split {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .sps-pane {
    position: relative;
    height: 360px;
    background: #141821;
    border: 1px solid #2b3446;
    border-radius: 12px;
    overflow: hidden;
    cursor: ew-resize;
    touch-action: pan-y;
  }
  .sps-pane canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  .sps-tag {
    position: absolute;
    top: 8px;
    left: 8px;
    z-index: 2;
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 700;
    border-radius: 999px;
    background: rgba(15, 20, 30, 0.78);
    color: #f4f1ea;
    border: 1px solid rgba(255, 255, 255, 0.14);
    pointer-events: none;
  }
  .sps-fallback {
    display: grid;
    place-items: center;
    height: 100%;
    color: #9aa8bf;
    font-size: 13px;
    padding: 12px;
    text-align: center;
  }
  @media (max-width: 680px) {
    .sps-panes.split {
      grid-template-columns: minmax(0, 1fr);
    }
    .sps-pane {
      height: 260px;
    }
  }
</style>

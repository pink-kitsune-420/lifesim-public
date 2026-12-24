<script module lang="ts">
  let rigUidSeq = 0;
</script>

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import {
    OPENPOSE_BONES,
    OPENPOSE_JOINT_COLORS,
    resolvePoseAsset,
    gradeHex,
    buildActorSvgLayers,
    type ActorRenderData,
    type OpenPoseJointName,
    type RigPalette,
    type RigViewAngle,
    type SkeletonPose,
    type ArtStylePreset,
  } from '@lifesim/bundled';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import {
    bakeFlatAnimeSprite2D,
    getCachedFlatAnimeSprite2D,
    paintRig2DStudioBackdrop,
    renderRig2DStage,
    subscribeRig2DModHooks,
    viewAngleToYawDeg,
    yawDegToViewAngle,
    type BakedSpriteEntry,
    type BakeFlatAnimeSpriteRequest,
    type Rig2DPosePresetId,
    type Rig2DRepresentationMode,
    type Rig2DViewAngle,
  } from '../lib/rig2d';
  import { rig3DAnimationHooksOf, subscribeRig3DModHooks } from '../lib/rig3d/mod-hooks';
  import { ChoreographySession } from '../lib/rig3d/choreography';
  import type { FullAnimationInput, JointWorldMap, Rig3DCameraPreset, RigPlaybackOptions } from '../lib/rig3d/rig3d-types';
  import type { OralAnimationInput } from '../lib/rig3d/oral-anatomy';

  export type RigPropKind =
    | 'none'
    | 'barbell'
    | 'pullup-bar'
    | 'mat'
    | 'heavy-bag'
    | 'track'
    | 'yoga-aura'
    | 'skillet'
    | 'oven'
    | 'board'
    | 'simmer'
    | 'sink'
    | 'cafe-bar'
    | 'cafe-table'
    | 'shower-booth'
    | 'desk'
    | 'desk-study'
    | 'couch-lounge'
    | 'laundry-station'
    | 'broom'
    | 'selfcare-aura'
    | 'creative-stage'
    | 'creative-easel';

  let {
    pose,
    poseAssetId,
    palette,
    prop = 'none',
    propValue = 0,
    propActive = false,
    accent = '#4ade80',
    showSkeleton = false,
    stationBackdrop = null,
    recoilX = 0,
    recoilY = 0,
    companionPose = null,
    companionPalette = null,
    companionLabel = '',
    playerLabel = '',
    theater = false,
    studioMode = false,
    cameraMode = 'full',
    viewAngle = null,
    artStyle = null,
    usePuppet2D = false,
    animationState = undefined,
    oralState = undefined,
    expressionOverride = undefined,
    playback = undefined,
    yawDeg = undefined,
    actorAge = undefined,
    companionAge = undefined,
    pairActionId = null,
    pairPermitted = false,
    liveJoints3D = null,
    choreographyGraphId = null,
    choreographyAllowContact = false,
  }: {
    pose: SkeletonPose;
    poseAssetId?: string;
    palette: RigPalette;
    prop?: RigPropKind;
    propValue?: number;
    propActive?: boolean;
    accent?: string;
    showSkeleton?: boolean;
    stationBackdrop?: string | null;
    recoilX?: number;
    recoilY?: number;
    companionPose?: SkeletonPose | null;
    companionPalette?: RigPalette | null;
    companionLabel?: string;
    playerLabel?: string;
    theater?: boolean;
    studioMode?: boolean;
    cameraMode?: Rig3DCameraPreset | 'full' | 'upper' | 'lower' | 'bust';
    viewAngle?: Rig2DViewAngle | null;
    /** Explicit style (e.g. the wizard's live preview); defaults to the life's / browser's active style. */
    artStyle?: ArtStylePreset | null;
    /** Enable the 60 FPS Hybrid Textured 2D Skeletal Puppet renderer (Canvas 2D). */
    usePuppet2D?: boolean;
    animationState?: Partial<FullAnimationInput>;
    oralState?: Partial<OralAnimationInput>;
    expressionOverride?: string;
    playback?: RigPlaybackOptions;
    yawDeg?: number;
    actorAge?: number;
    companionAge?: number;
    pairActionId?: string | null;
    pairPermitted?: boolean;
    liveJoints3D?: JointWorldMap | null;
    choreographyGraphId?: string | null;
    choreographyAllowContact?: boolean;
  } = $props();

  const uid = `pr${++rigUidSeq}`;
  const style = $derived(artStyle ?? currentArtStyle());
  const R = $derived(style.render);

  const W = 420;
  const H = 220;
  const BOX = 196;
  const hasCompanion = $derived(!!companionPose && !!companionPalette);
  const OX = $derived(hasCompanion ? 54 : (W - BOX) / 2);
  const effectiveAngle = $derived<RigViewAngle>(
    (viewAngle === 'side' || viewAngle === 'three-quarter-back' ? 'three-quarter' : viewAngle) ??
      palette.viewAngle ??
      (studioMode ? 'three-quarter' : 'front'),
  );
  const isGloved = $derived(prop === 'heavy-bag');

  let puppetWrapEl = $state<HTMLDivElement | null>(null);
  let puppetCanvasEl = $state<HTMLCanvasElement | null>(null);
  let puppetAngleOverride = $state<Rig2DViewAngle | null>(null);
  let puppetDragYaw = $state<number | null>(null);
  let puppetRepMode = $state<Rig2DRepresentationMode>('anime');
  let puppetPosePreset = $state<Rig2DPosePresetId>('auto');
  let puppetShowVitals = $state(true);
  let puppetShowSkeleton = $state(false);
  let puppetTouchMode = $state<'pan' | 'turn'>('pan');
  let puppetPanX = $state(0);
  let puppetPanY = $state(0);
  let puppetZoom = $state(1);
  let modHookVersion = $state(0);
  let bakedPrimary = $state.raw<BakedSpriteEntry<HTMLCanvasElement> | null>(null);
  let bakedCompanion = $state.raw<BakedSpriteEntry<HTMLCanvasElement> | null>(null);
  let backdropImg = $state.raw<HTMLImageElement | null>(null);
  let bakeRevision = 0;

  $effect(() => {
    const url = stationBackdrop;
    if (!url || typeof Image === 'undefined') {
      backdropImg = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (stationBackdrop === url) backdropImg = img;
    };
    img.src = url;
  });

  $effect(() => {
    if (!usePuppet2D || studioMode) {
      bakedPrimary = null;
      bakedCompanion = null;
      return;
    }
    const pAngle = (viewAngle ?? (palette.viewAngle as Rig2DViewAngle | undefined) ?? 'three-quarter') as Rig2DViewAngle;
    const reqPrimary: BakeFlatAnimeSpriteRequest = {
      palette,
      pose,
      style,
      viewAngle: pAngle,
      framingMode: cameraMode === 'bust' ? 'vn-portrait' : 'auto',
      width: 280,
      height: 420,
      animationState,
      oralState,
      expressionOverride,
      showVitalsFx: true,
      playerLabel,
    };
    bakedPrimary = getCachedFlatAnimeSprite2D(reqPrimary);
    const compReq: BakeFlatAnimeSpriteRequest | null =
      companionPose && companionPalette
        ? {
            palette: companionPalette,
            pose: companionPose,
            style,
            viewAngle: (companionPalette.viewAngle as Rig2DViewAngle | undefined) ?? 'three-quarter',
            framingMode: cameraMode === 'bust' ? 'vn-portrait' : 'auto',
            width: 260,
            height: 390,
            animationState,
            showVitalsFx: true,
            playerLabel: companionLabel,
          }
        : null;
    bakedCompanion = compReq ? getCachedFlatAnimeSprite2D(compReq) : null;

    const rev = ++bakeRevision;
    void Promise.all([
      bakedPrimary ? Promise.resolve(bakedPrimary) : bakeFlatAnimeSprite2D(reqPrimary),
      compReq ? (bakedCompanion ? Promise.resolve(bakedCompanion) : bakeFlatAnimeSprite2D(compReq)) : Promise.resolve(null),
    ]).then(([primRes, compRes]) => {
      if (rev !== bakeRevision) return;
      if (primRes) bakedPrimary = primRes;
      if (compRes) bakedCompanion = compRes;
    });
  });

  const puppetPointers = new Map<number, { x: number; y: number }>();
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartYaw = 0;
  let dragStartPanX = 0;
  let dragStartPanY = 0;
  let pinchStartDist2D = 0;
  let pinchStartZoom2D = 1;
  let lastMidX2D = 0;
  let lastMidY2D = 0;
  let mousePan2D = false;

  function clamp2DPan(v: number, lim = 220): number {
    return Math.max(-lim, Math.min(lim, v));
  }
  function clamp2DZoom(z: number): number {
    return Math.max(0.65, Math.min(3.8, z));
  }
  function resetPuppetView() {
    puppetPanX = 0;
    puppetPanY = 0;
    puppetZoom = 1;
    puppetDragYaw = null;
  }
  function pointerPairStats2D() {
    const pts = [...puppetPointers.values()];
    if (pts.length < 2) return { dist: 0, mx: 0, my: 0 };
    const a = pts[0]!;
    const b = pts[1]!;
    return {
      dist: Math.hypot(a.x - b.x, a.y - b.y),
      mx: (a.x + b.x) * 0.5,
      my: (a.y + b.y) * 0.5,
    };
  }

  function onPuppetPointerDown(e: PointerEvent) {
    if (!studioMode || !usePuppet2D) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    puppetPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement)?.setPointerCapture?.(e.pointerId);
    mousePan2D = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey);
    if (puppetPointers.size >= 2) {
      const st = pointerPairStats2D();
      pinchStartDist2D = Math.max(12, st.dist);
      pinchStartZoom2D = puppetZoom;
      lastMidX2D = st.mx;
      lastMidY2D = st.my;
    } else {
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartPanX = puppetPanX;
      dragStartPanY = puppetPanY;
      dragStartYaw =
        puppetDragYaw ?? (puppetAngleOverride ? viewAngleToYawDeg(puppetAngleOverride) : (yawDeg ?? viewAngleToYawDeg(viewAngle ?? 'three-quarter')));
    }
  }

  function onPuppetPointerMove(e: PointerEvent) {
    if (!puppetPointers.has(e.pointerId)) return;
    puppetPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (puppetPointers.size >= 2 && pinchStartDist2D > 0) {
      const st = pointerPairStats2D();
      puppetPanX = clamp2DPan(puppetPanX + (st.mx - lastMidX2D));
      puppetPanY = clamp2DPan(puppetPanY + (st.my - lastMidY2D));
      lastMidX2D = st.mx;
      lastMidY2D = st.my;
      if (st.dist > 10) {
        puppetZoom = clamp2DZoom(pinchStartZoom2D * (st.dist / pinchStartDist2D));
      }
      return;
    }
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (mousePan2D || puppetTouchMode === 'pan') {
      puppetPanX = clamp2DPan(dragStartPanX + dx);
      puppetPanY = clamp2DPan(dragStartPanY + dy);
    } else {
      puppetDragYaw = ((((dragStartYaw + dx * 0.85) % 360) + 540) % 360) - 180;
      puppetAngleOverride = null;
    }
  }

  function onPuppetPointerUp(e: PointerEvent) {
    if (!puppetPointers.has(e.pointerId)) return;
    puppetPointers.delete(e.pointerId);
    (e.currentTarget as HTMLElement)?.releasePointerCapture?.(e.pointerId);
    if (puppetPointers.size < 2) {
      pinchStartDist2D = 0;
    }
    if (puppetPointers.size === 1) {
      const rem = [...puppetPointers.values()][0]!;
      dragStartX = rem.x;
      dragStartY = rem.y;
      dragStartPanX = puppetPanX;
      dragStartPanY = puppetPanY;
      dragStartYaw =
        puppetDragYaw ?? (puppetAngleOverride ? viewAngleToYawDeg(puppetAngleOverride) : (yawDeg ?? viewAngleToYawDeg(viewAngle ?? 'three-quarter')));
    }
    if (puppetPointers.size === 0) mousePan2D = false;
  }

  function onPuppetWheel(e: WheelEvent) {
    if (!studioMode || !usePuppet2D) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    puppetZoom = clamp2DZoom(puppetZoom * factor);
  }

  function selectPuppetAngle(ang: Rig2DViewAngle) {
    puppetAngleOverride = ang;
    puppetDragYaw = null;
  }

  $effect(() => {
    const el = puppetWrapEl;
    if (!el || !studioMode || !usePuppet2D) return;
    const blockTouchScroll = (ev: TouchEvent) => {
      if ((ev.target as HTMLElement)?.closest('button')) return;
      if (ev.cancelable) ev.preventDefault();
    };
    el.addEventListener('touchmove', blockTouchScroll, { passive: false });
    return () => el.removeEventListener('touchmove', blockTouchScroll);
  });

  let rafId = 0;
  let elapsedSec = 0;
  let lastTs = 0;
  const poseChoreoSession = new ChoreographySession();
  let lastChoreoKey = '';

  onMount(() => {
    const unsub2D = subscribeRig2DModHooks(() => {
      modHookVersion += 1;
    });
    const unsub3D = subscribeRig3DModHooks(() => {
      modHookVersion += 1;
    });
    const step = (ts: number) => {
      if (document.hidden) {
        lastTs = 0;
        return;
      }
      if (!lastTs) lastTs = ts;
      const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      const isPaused = playback?.paused ?? false;
      const speed = playback?.speed ?? 1;
      if (!isPaused) elapsedSec += rawDt * speed;

      if (usePuppet2D && puppetCanvasEl) {
        const box = puppetWrapEl ?? puppetCanvasEl;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = Math.max(220, Math.round(box.clientWidth || 380));
        const cssH = Math.max(160, Math.round(box.clientHeight || 260));
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (puppetCanvasEl.width !== targetW || puppetCanvasEl.height !== targetH) {
          puppetCanvasEl.width = targetW;
          puppetCanvasEl.height = targetH;
        }
        const ctx = puppetCanvasEl.getContext('2d');
        if (ctx) {
          void modHookVersion;
          ctx.save();
          ctx.scale(dpr, dpr);
          const effectivePuppetAngle = puppetDragYaw !== null ? yawDegToViewAngle(puppetDragYaw) : (puppetAngleOverride ?? viewAngle ?? undefined);
          if (!studioMode && bakedPrimary && !showSkeleton) {
            paintRig2DStudioBackdrop(ctx, cssW, cssH, style);
            if (backdropImg?.complete && backdropImg.naturalWidth > 0) {
              ctx.save();
              ctx.globalAlpha = 0.5;
              const scale = Math.max(cssW / backdropImg.naturalWidth, cssH / backdropImg.naturalHeight);
              const bw = backdropImg.naturalWidth * scale;
              const bh = backdropImg.naturalHeight * scale;
              ctx.drawImage(backdropImg, (cssW - bw) * 0.5, (cssH - bh) * 0.5, bw, bh);
              ctx.restore();
            }
            const drawBakedActor = (entry: BakedSpriteEntry<HTMLCanvasElement>, cx: number, flip: boolean, breathPhase: number) => {
              const targetH = cssH * (bakedCompanion ? 0.88 : 0.92);
              const targetW = targetH * (entry.width / Math.max(1, entry.height));
              const bob = Math.sin(elapsedSec * 2.1 + breathPhase) * 1.4;
              const scaleY = 1 + Math.sin(elapsedSec * 2.1 + breathPhase) * 0.006;
              const footY = cssH * 0.915;
              ctx.save();
              ctx.fillStyle = 'rgba(8, 10, 18, 0.36)';
              ctx.beginPath();
              ctx.ellipse(cx, footY, targetW * 0.24, 5.5, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.translate(cx, footY + bob);
              ctx.scale(flip ? -1 : 1, scaleY);
              ctx.drawImage(entry.canvas, -targetW * 0.5, -targetH, targetW, targetH);
              ctx.restore();
            };
            if (bakedCompanion) {
              drawBakedActor(bakedCompanion, cssW * 0.68, true, 1.4);
              drawBakedActor(bakedPrimary, cssW * 0.34, false, 0);
            } else {
              drawBakedActor(bakedPrimary, cssW * 0.5, false, 0);
            }
          } else {
            const effAge = actorAge ?? palette.age;
            let resolvedPrimaryYaw = puppetDragYaw !== null ? puppetDragYaw : puppetAngleOverride ? undefined : yawDeg;
            let resolvedCompanionYaw = companionPalette?.viewAngle ? undefined : yawDeg;
            if (choreographyGraphId && companionPose && companionPalette) {
              const compAge = companionAge ?? companionPalette.age ?? 24;
              const cKey = `${choreographyGraphId}|${effAge}|${compAge}|${choreographyAllowContact}`;
              if (cKey !== lastChoreoKey) {
                lastChoreoKey = cKey;
                poseChoreoSession.startGraph(
                  choreographyGraphId,
                  [
                    {
                      actorId: 'player',
                      age: effAge ?? 24,
                      bodyPlan: 'plantigrade',
                      allowContact: choreographyAllowContact,
                      position: [-0.35, 0, 0],
                      yawRad: Math.PI / 2,
                    },
                    {
                      actorId: 'companion',
                      age: compAge,
                      bodyPlan: 'plantigrade',
                      allowContact: choreographyAllowContact,
                      position: [0.35, 0, 0],
                      yawRad: -Math.PI / 2,
                    },
                  ],
                  { includeAdult: pairPermitted && (effAge ?? 0) >= 18 && compAge >= 18 },
                );
              }
              if (poseChoreoSession.active) {
                poseChoreoSession.tick(isPaused ? 0 : rawDt * speed);
                const proj = poseChoreoSession.project2D({ stageWidth: cssW, stageHeight: cssH });
                const pa = proj?.actors.find((a) => a.actorId === 'player');
                const pb = proj?.actors.find((a) => a.actorId === 'companion');
                if (pa && resolvedPrimaryYaw === undefined) resolvedPrimaryYaw = pa.yawDeg;
                if (pb) resolvedCompanionYaw = pb.yawDeg;
              }
            } else if (lastChoreoKey) {
              lastChoreoKey = '';
              poseChoreoSession.stop();
            }
            const modAnimations = rig3DAnimationHooksOf({ actorAge: effAge });
            renderRig2DStage(ctx, {
              width: cssW,
              height: cssH,
              style,
              cameraMode,
              representationMode: puppetRepMode,
              posePreset: puppetPosePreset,
              showVitalsFx: puppetShowVitals,
              userPanX: puppetPanX,
              userPanY: puppetPanY,
              userZoom: puppetZoom,
              elapsedSeconds: elapsedSec,
              accent,
              showSkeleton: showSkeleton || puppetShowSkeleton,
              modAnimations,
              pairActionId,
              pairPermitted,
              pairPhase: (elapsedSec * 0.85) % 1,
              primary: {
                actorId: 'player',
                label: playerLabel,
                pose,
                palette,
                actorAge: effAge,
                viewAngle: effectivePuppetAngle,
                yawDeg: resolvedPrimaryYaw,
                animationState,
                oralState,
                expressionOverride,
                liveJoints3D,
              },
              companion:
                companionPose && companionPalette
                  ? {
                      actorId: 'companion',
                      label: companionLabel,
                      pose: companionPose,
                      palette: companionPalette,
                      actorAge: companionAge ?? companionPalette.age,
                      viewAngle: companionPalette.viewAngle ?? 'three-quarter',
                      yawDeg: resolvedCompanionYaw,
                      flipX: true,
                      animationState,
                    }
                  : null,
            });
          }
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(step);
    };
    const onVisibility = () => {
      if (!document.hidden && !rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(step);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(rafId);
      rafId = 0;
      unsub2D();
      unsub3D();
    };
  });

  onDestroy(() => {
    if (rafId) cancelAnimationFrame(rafId);
  });

  const mainActor = $derived(
    buildActorSvgLayers({
      pose,
      ox: OX,
      flipX: false,
      pal: palette,
      R,
      uid,
      skinGradId: `${uid}-skin`,
      topGradId: `${uid}-top`,
      viewAngle: effectiveAngle,
      isMain: true,
      gloved: isGloved,
      studioMode,
      theater,
      styleId: style.id,
    }),
  );
  const npcActor = $derived(
    !studioMode && companionPose && companionPalette
      ? buildActorSvgLayers({
          pose: companionPose,
          ox: W - BOX - 48,
          flipX: true,
          pal: companionPalette,
          R,
          uid: `${uid}-c`,
          skinGradId: `${uid}-cskin`,
          topGradId: `${uid}-ctop`,
          viewAngle: companionPalette.viewAngle ?? 'three-quarter',
          isMain: false,
          gloved: false,
          studioMode: false,
          theater,
          styleId: style.id,
        })
      : null,
  );
  const mainRig = $derived(mainActor.geom.rig);
  const svgViewBox = $derived.by(() => {
    if (cameraMode === 'bust') {
      const cx = mainRig.nose.x;
      const cy = (mainRig.nose.y + mainRig.neck.y) / 2 + 10;
      const vw = 166;
      const vh = 104;
      const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
      const vy = Math.max(0, Math.min(H - vh, cy - vh * 0.48));
      return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw} ${vh}`;
    }
    if (cameraMode === 'upper') {
      const cx = mainRig.neck.x;
      const hipMidY = (mainRig.lHip.y + mainRig.rHip.y) / 2;
      const cy = (mainRig.nose.y + hipMidY) / 2;
      const vw = 178;
      const vh = 142;
      const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
      const vy = Math.max(0, Math.min(H - vh, cy - vh * 0.48));
      return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw} ${vh}`;
    }
    if (cameraMode === 'lower') {
      const cx = (mainRig.lHip.x + mainRig.rHip.x) / 2;
      const hipMidY = (mainRig.lHip.y + mainRig.rHip.y) / 2;
      const waistY = (mainRig.neck.y + hipMidY) / 2;
      const vw = 148;
      const vh = 128;
      const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
      const vy = Math.max(0, Math.min(H - vh, waistY + 4));
      return `${vx.toFixed(1)} ${vy.toFixed(1)} ${vw} ${vh}`;
    }
    if (studioMode) {
      const vw = 196;
      const vh = 204;
      const vx = Math.max(0, OX + BOX / 2 - vw / 2);
      const vy = 4;
      return `${vx.toFixed(1)} ${vy} ${vw} ${vh}`;
    }
    return `0 0 ${W} ${H}`;
  });

  const aiPose = $derived.by(() => {
    if (!poseAssetId) return null;
    const res = resolvePoseAsset(poseAssetId);
    return res.generated ? res.url : null;
  });

  const barCenterX = $derived((mainRig.lWr.x + mainRig.rWr.x) / 2);
  const barCenterY = $derived((mainRig.lWr.y + mainRig.rWr.y) / 2);
  const barAngle = $derived((Math.atan2(mainRig.lWr.y - mainRig.rWr.y, Math.max(24, Math.abs(mainRig.lWr.x - mainRig.rWr.x))) * 180) / Math.PI);
  const isKitchen = $derived(prop === 'skillet' || prop === 'oven' || prop === 'board' || prop === 'simmer' || prop === 'sink');
  const isDojo = $derived(prop === 'heavy-bag' || palette.outfitKind === 'dojo');
  const isWarmRoom = $derived(
    isKitchen ||
      prop === 'cafe-bar' ||
      prop === 'cafe-table' ||
      prop === 'couch-lounge' ||
      prop === 'laundry-station' ||
      prop === 'broom' ||
      prop === 'creative-stage' ||
      prop === 'creative-easel',
  );
  function anchorPoint(
    anchor: 'torso' | 'chest' | 'hips' | 'head' | undefined,
    anchors: ActorRenderData['anchors'],
  ): { x: number; y: number } | null {
    if (!anchor) return null;
    return anchors[anchor] ?? null;
  }
</script>

{#snippet customLayersSlot(
  layers: RigPalette['customBodyLayers'],
  slot: 'under-clothes' | 'over-skin' | 'over-clothes' | 'accessory',
  anchors: ActorRenderData['anchors'],
)}
  {#if layers?.length}
    {#each layers.filter((l) => l.slot === slot) as layer (layer.id)}
      {@const pt = anchorPoint(layer.anchor, anchors)}
      <g data-rig-layer-id={layer.id} transform={pt ? `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})` : undefined}>
        {#if layer.shape === 'path' && layer.attrs}
          <path
            d={String(layer.attrs.d ?? '')}
            fill={String(layer.attrs.fill ?? 'none')}
            stroke={String(layer.attrs.stroke ?? 'none')}
            stroke-width={Number(layer.attrs['stroke-width'] ?? 1.5)}
            stroke-linecap={layer.attrs['stroke-linecap'] ? (String(layer.attrs['stroke-linecap']) as 'round' | 'butt' | 'square') : undefined}
            opacity={Number(layer.attrs.opacity ?? 1)}
          />
        {:else if layer.shape === 'circle' && layer.attrs}
          <circle
            cx={Number(layer.attrs.cx ?? 0)}
            cy={Number(layer.attrs.cy ?? 0)}
            r={Number(layer.attrs.r ?? 4)}
            fill={String(layer.attrs.fill ?? 'currentColor')}
            stroke={layer.attrs.stroke ? String(layer.attrs.stroke) : undefined}
            stroke-width={layer.attrs['stroke-width'] ? Number(layer.attrs['stroke-width']) : undefined}
            opacity={Number(layer.attrs.opacity ?? 1)}
          />
        {:else if layer.shape === 'ellipse' && layer.attrs}
          <ellipse
            cx={Number(layer.attrs.cx ?? 0)}
            cy={Number(layer.attrs.cy ?? 0)}
            rx={Number(layer.attrs.rx ?? 4)}
            ry={Number(layer.attrs.ry ?? 4)}
            fill={String(layer.attrs.fill ?? 'currentColor')}
            stroke={layer.attrs.stroke ? String(layer.attrs.stroke) : undefined}
            stroke-width={layer.attrs['stroke-width'] ? Number(layer.attrs['stroke-width']) : undefined}
            opacity={Number(layer.attrs.opacity ?? 1)}
          />
        {:else if layer.shape === 'rect' && layer.attrs}
          <rect
            x={Number(layer.attrs.x ?? 0)}
            y={Number(layer.attrs.y ?? 0)}
            width={Number(layer.attrs.width ?? 4)}
            height={Number(layer.attrs.height ?? 4)}
            rx={layer.attrs.rx ? Number(layer.attrs.rx) : undefined}
            fill={String(layer.attrs.fill ?? 'currentColor')}
            stroke={layer.attrs.stroke ? String(layer.attrs.stroke) : undefined}
            stroke-width={layer.attrs['stroke-width'] ? Number(layer.attrs['stroke-width']) : undefined}
            opacity={Number(layer.attrs.opacity ?? 1)}
          />
        {/if}
      </g>
    {/each}
  {/if}
{/snippet}

{#snippet actorFigure(actor: ActorRenderData, pal: RigPalette, tagLabel: string)}
  <g
    class:studio-breathe={studioMode}
    data-rig-actor={actor.dataAttrs['data-rig-actor']}
    data-rig-hair={actor.dataAttrs['data-rig-hair']}
    data-rig-top={actor.dataAttrs['data-rig-top']}
    data-rig-bottom={actor.dataAttrs['data-rig-bottom']}
    data-rig-chest={actor.dataAttrs['data-rig-chest']}
    data-rig-style={actor.dataAttrs['data-rig-style']}
    data-rig-angle={actor.dataAttrs['data-rig-angle']}
    data-rig-earrings={actor.dataAttrs['data-rig-earrings']}
  >
    <defs>{@html actor.defsMarkup}</defs>
    <g>{@html actor.auraAndShadowMarkup}</g>
    <g>{@html actor.backHairMarkup}</g>
    <g>{@html actor.backLimbsMarkup}</g>
    {@render customLayersSlot(pal.customBodyLayers, 'under-clothes', actor.anchors)}
    <g>{@html actor.torsoSkinMarkup}</g>
    {@render customLayersSlot(pal.customBodyLayers, 'over-skin', actor.anchors)}
    <g>{@html actor.clothesMarkup}</g>
    {@render customLayersSlot(pal.customBodyLayers, 'over-clothes', actor.anchors)}
    <g>{@html actor.frontLimbsAndHeadMarkup}</g>
    {@render customLayersSlot(pal.customBodyLayers, 'accessory', actor.anchors)}
    {#if tagLabel}
      <g transform={`translate(${actor.headCenter.x.toFixed(1)} ${Math.max(14, actor.headCenter.y - actor.headR - 14).toFixed(1)})`}>
        <rect x="-34" y="-8" width="68" height="14" rx="7" fill="rgba(18,16,24,0.8)" stroke="rgba(255,255,255,0.16)" stroke-width="0.8" />
        <text x="0" y="2" text-anchor="middle" fill="#ece6da" font-size="7.5" font-weight="700">{tagLabel.slice(0, 14)}</text>
      </g>
    {/if}
  </g>
{/snippet}

{#if usePuppet2D}
  <div
    bind:this={puppetWrapEl}
    class="pr-puppet-wrap"
    class:theater
    class:studio={studioMode}
    role={studioMode ? 'application' : 'region'}
    aria-label="2D animated character stage"
    data-rig-actor={mainActor.dataAttrs['data-rig-actor']}
    data-rig-hair={mainActor.dataAttrs['data-rig-hair']}
    data-rig-top={mainActor.dataAttrs['data-rig-top']}
    data-rig-bottom={mainActor.dataAttrs['data-rig-bottom']}
    data-rig-chest={mainActor.dataAttrs['data-rig-chest']}
    data-rig-style={mainActor.dataAttrs['data-rig-style']}
    data-rig-angle={puppetAngleOverride ?? viewAngle ?? mainActor.dataAttrs['data-rig-angle']}
    data-rig-earrings={mainActor.dataAttrs['data-rig-earrings']}
    data-rig-renderer="puppet-2d"
    onpointerdown={onPuppetPointerDown}
    onpointermove={onPuppetPointerMove}
    onpointerup={onPuppetPointerUp}
    onpointercancel={onPuppetPointerUp}
    onwheel={onPuppetWheel}
    oncontextmenu={(e) => studioMode && e.preventDefault()}
  >
    <canvas bind:this={puppetCanvasEl} class="pr-puppet-canvas" aria-label="Animated 2D skeletal puppet stage"></canvas>
    {#if studioMode}
      <div class="pr-puppet-nav" role="group" aria-label="2D pan and zoom">
        <button
          type="button"
          class="pr-hud-btn"
          class:on={puppetTouchMode === 'pan'}
          onclick={() => (puppetTouchMode = puppetTouchMode === 'pan' ? 'turn' : 'pan')}
        >
          {puppetTouchMode === 'pan' ? 'Touch: Pan' : 'Touch: Turn'}
        </button>
        <button type="button" class="pr-hud-btn" aria-label="Zoom in 2D" onclick={() => (puppetZoom = clamp2DZoom(puppetZoom * 1.25))}>+</button>
        <button type="button" class="pr-hud-btn" aria-label="Zoom out 2D" onclick={() => (puppetZoom = clamp2DZoom(puppetZoom / 1.25))}>−</button>
        <button type="button" class="pr-hud-btn" aria-label="Reset 2D view" onclick={resetPuppetView}>⟲</button>
      </div>
    {/if}
    {#if palette.customBodyLayers?.length}
      <div class="pr-layer-meta" aria-hidden="true">
        {#each palette.customBodyLayers as layer (layer.id)}
          <span data-rig-layer-id={layer.id}></span>
        {/each}
      </div>
    {/if}
    {#if studioMode}
      <div class="pr-puppet-hud" role="toolbar" aria-label="2D puppet controls">
        {#if palette.speciesModel && palette.speciesModel !== 'human'}
          <div class="pr-hud-row">2D simplifies limb shapes. Check joint placement and fittings in 3D.</div>
        {/if}
        <div class="pr-hud-row">
          {#each [{ id: 'front', lbl: 'Front' }, { id: 'three-quarter', lbl: '3/4' }, { id: 'side', lbl: 'Side' }, { id: 'three-quarter-back', lbl: '3/4 Back' }, { id: 'back', lbl: 'Back' }] as ang (ang.id)}
            <button
              type="button"
              class="pr-hud-btn"
              class:on={(puppetDragYaw !== null ? yawDegToViewAngle(puppetDragYaw) : (puppetAngleOverride ?? viewAngle ?? 'three-quarter')) ===
                ang.id}
              onclick={() => selectPuppetAngle(ang.id as Rig2DViewAngle)}
            >
              {ang.lbl}
            </button>
          {/each}
          <span class="pr-hud-sep" aria-hidden="true"></span>
          {#each [{ id: 'anime', lbl: 'Anime Rig' }, { id: 'vn-portrait', lbl: 'VN Portrait' }, { id: 'chibi', lbl: 'Chibi' }, { id: 'hybrid-3d', lbl: '3D Hybrid' }] as rep (rep.id)}
            <button
              type="button"
              class="pr-hud-btn"
              class:on={puppetRepMode === rep.id}
              onclick={() => (puppetRepMode = rep.id as Rig2DRepresentationMode)}
            >
              {rep.lbl}
            </button>
          {/each}
        </div>
        <div class="pr-hud-row">
          {#each [{ id: 'auto', lbl: 'Pose: Auto' }, { id: 'contrapposto', lbl: 'Hip-Pop' }, { id: 'look-back', lbl: 'Look-Back' }, { id: 'lounge', lbl: 'Lounge' }] as pp (pp.id)}
            <button
              type="button"
              class="pr-hud-btn"
              class:on={puppetPosePreset === pp.id}
              onclick={() => (puppetPosePreset = pp.id as Rig2DPosePresetId)}
            >
              {pp.lbl}
            </button>
          {/each}
          <span class="pr-hud-sep" aria-hidden="true"></span>
          <button type="button" class="pr-hud-btn" class:on={puppetShowVitals} onclick={() => (puppetShowVitals = !puppetShowVitals)}>
            Vitals FX
          </button>
          <button type="button" class="pr-hud-btn" class:on={puppetShowSkeleton} onclick={() => (puppetShowSkeleton = !puppetShowSkeleton)}>
            Bones
          </button>
        </div>
      </div>
    {/if}
  </div>
{:else}
  <svg viewBox={svgViewBox} class="pr-svg" class:theater class:studio={studioMode} role="img" aria-label="Animated 2D rigged character stage">
    <defs>
      <radialGradient id="{uid}-spot" cx="50%" cy="18%" r="72%">
        <stop offset="0%" stop-color={accent} stop-opacity={propActive ? '0.3' : '0.18'} />
        <stop offset="68%" stop-color={gradeHex('#1a1a26', R)} stop-opacity="0.45" />
        <stop offset="100%" stop-color={gradeHex('#0c0c14', R)} stop-opacity="0.92" />
      </radialGradient>
      <linearGradient id="{uid}-floor" x1="0" y1="164" x2="0" y2={H} gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color={isWarmRoom ? '#3b3026' : isDojo ? '#3b2f24' : gradeHex('#252735', R)} />
        <stop offset="100%" stop-color={isWarmRoom ? '#1d1712' : isDojo ? '#1c1611' : gradeHex('#10121a', R)} />
      </linearGradient>
      <linearGradient id="{uid}-skin" x1="60" y1="20" x2="340" y2="200" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color={palette.skin} />
        <stop offset="100%" stop-color={palette.skinShade} />
      </linearGradient>
      <linearGradient id="{uid}-top" x1="60" y1="45" x2="340" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color={palette.top} />
        <stop offset="100%" stop-color={palette.topAccent} />
      </linearGradient>
      {#if companionPalette}
        <linearGradient id="{uid}-cskin" x1="160" y1="20" x2="380" y2="200" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color={companionPalette.skin} />
          <stop offset="100%" stop-color={companionPalette.skinShade} />
        </linearGradient>
        <linearGradient id="{uid}-ctop" x1="160" y1="45" x2="380" y2="160" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color={companionPalette.top} />
          <stop offset="100%" stop-color={companionPalette.topAccent} />
        </linearGradient>
      {/if}
      <linearGradient id="{uid}-counter" x1="0" y1="120" x2="0" y2="195" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#9e6d3d" />
        <stop offset="100%" stop-color="#6b4423" />
      </linearGradient>
    </defs>

    {#if stationBackdrop}
      <image href={stationBackdrop} x="0" y="0" width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity="0.54" />
    {/if}

    <rect x="0" y="0" width={W} height={H} fill={`url(#${uid}-spot)`} />

    <!-- Contextual Illustrated Environments -->
    {#if isKitchen || prop === 'cafe-bar'}
      <g opacity="0.22" stroke="#cbd5e1" stroke-width="0.9">
        <line x1="0" y1="48" x2={W} y2="48" />
        <line x1="0" y1="84" x2={W} y2="84" />
        <line x1="0" y1="120" x2={W} y2="120" />
        <line x1="70" y1="24" x2="70" y2="132" />
        <line x1="140" y1="24" x2="140" y2="132" />
        <line x1="280" y1="24" x2="280" y2="132" />
        <line x1="350" y1="24" x2="350" y2="132" />
      </g>
      <line x1={W / 2} y1="0" x2={W / 2} y2="14" stroke="#94a3b8" stroke-width="2" />
      <path d="M 194 18 Q 210 8 226 18 Z" fill="#475569" stroke="#cbd5e1" stroke-width="1" />
      <ellipse cx={W / 2} cy="21" rx="16" ry="4" fill="#fde68a" opacity="0.7" />
      <rect x="26" y="44" width="76" height="5" rx="2" fill="#7c5331" />
      <rect x="34" y="29" width="12" height="15" rx="3" fill="#eab308" opacity="0.7" />
      <rect x="52" y="32" width="10" height="12" rx="2.5" fill="#4ade80" opacity="0.65" />
      <rect x="68" y="27" width="14" height="17" rx="3" fill="#f97316" opacity="0.65" />
    {:else if isDojo}
      <g opacity="0.24" stroke="#f5d0a9" stroke-width="1.2">
        <rect x="28" y="20" width="96" height="132" fill="rgba(253,230,138,0.08)" rx="4" />
        <line x1="60" y1="20" x2="60" y2="152" />
        <line x1="92" y1="20" x2="92" y2="152" />
        <line x1="28" y1="62" x2="124" y2="62" />
        <line x1="28" y1="104" x2="124" y2="104" />
      </g>
    {:else if prop === 'cafe-table'}
      <!-- Sunlit Café Window + Bistro Chair -->
      <rect x="28" y="24" width="112" height="84" rx="8" fill="rgba(253,230,138,0.12)" stroke="rgba(217,119,6,0.35)" stroke-width="1.6" />
      <line x1="84" y1="24" x2="84" y2="108" stroke="rgba(217,119,6,0.28)" stroke-width="1.2" />
      <line x1="28" y1="66" x2="140" y2="66" stroke="rgba(217,119,6,0.28)" stroke-width="1.2" />
      <rect x="336" y="42" width="52" height="68" rx="4" fill="rgba(56,189,248,0.08)" stroke="rgba(148,163,184,0.25)" stroke-width="1.2" />
    {:else if prop === 'shower-booth'}
      <!-- Bathroom Tile Stall + Overhead Chrome Showerhead -->
      <g opacity="0.22" stroke="#7dd3fc" stroke-width="0.9">
        <line x1="90" y1="20" x2="90" y2="164" />
        <line x1="150" y1="20" x2="150" y2="164" />
        <line x1="210" y1="20" x2="210" y2="164" />
        <line x1="270" y1="20" x2="270" y2="164" />
        <line x1="330" y1="20" x2="330" y2="164" />
        <line x1="90" y1="60" x2="330" y2="60" />
        <line x1="90" y1="100" x2="330" y2="100" />
        <line x1="90" y1="140" x2="330" y2="140" />
      </g>
      <rect x="88" y="14" width="244" height="150" rx="6" fill="rgba(56,189,248,0.05)" stroke="rgba(125,211,252,0.28)" stroke-width="1.6" />
      <line x1={W / 2} y1="14" x2={W / 2} y2="26" stroke="#cbd5e1" stroke-width="3" />
      <path d={`M ${W / 2 - 14} 28 L ${W / 2 + 14} 28 L ${W / 2 + 8} 22 L ${W / 2 - 8} 22 Z`} fill="#94a3b8" stroke="#e2e8f0" stroke-width="1" />
    {:else if prop === 'desk' || prop === 'desk-study'}
      <!-- Study Lamp & Window + Floating Insight Motes -->
      <rect x="292" y="24" width="96" height="64" rx="6" fill="rgba(56,189,248,0.08)" stroke="rgba(148,163,184,0.28)" stroke-width="1.2" />
      <line x1="340" y1="24" x2="340" y2="88" stroke="rgba(148,163,184,0.2)" />
      <line x1="292" y1="56" x2="388" y2="56" stroke="rgba(148,163,184,0.2)" />
      <circle cx="96" cy="46" r="24" fill="rgba(253,224,71,0.1)" />
      <rect x="50" y="34" width="44" height="28" rx="4" fill="rgba(255,255,255,0.05)" stroke="rgba(253,224,71,0.25)" stroke-width="1" />
    {:else if prop === 'couch-lounge'}
      <!-- Warm Evening Floor Lamp + Framed Wall Print -->
      <line x1="72" y1="36" x2="72" y2="164" stroke="#64748b" stroke-width="3" />
      <polygon points="56,36 88,36 82,18 62,18" fill="#fde68a" opacity="0.82" />
      <circle cx="72" cy="44" r="34" fill="rgba(253,230,138,0.12)" />
      <rect x="290" y="34" width="70" height="48" rx="4" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)" stroke-width="1.4" />
    {:else if prop === 'laundry-station'}
      <rect x="28" y="32" width="110" height="10" rx="3" fill="#7c5331" opacity="0.7" />
      <rect x="38" y="14" width="18" height="18" rx="3" fill="#38bdf8" opacity="0.55" />
      <rect x="64" y="16" width="18" height="16" rx="3" fill="#f59e0b" opacity="0.55" />
    {:else if prop === 'creative-easel'}
      <circle cx={W / 2} cy="96" r={44 + propValue * 18} fill="none" stroke={accent} stroke-width="1.4" opacity="0.25" stroke-dasharray="7 5" />
      <rect x="34" y="30" width="52" height="64" rx="4" fill="rgba(244,114,182,0.08)" stroke="rgba(244,114,182,0.28)" stroke-width="1.2" />
    {:else if prop === 'selfcare-aura' || prop === 'yoga-aura'}
      {@const auraR = 32 + propValue * 38}
      <circle cx={W / 2} cy="108" r={auraR + 28} fill="rgba(192,132,252,0.08)" stroke="rgba(192,132,252,0.28)" stroke-width="1.4" />
      <circle
        cx={W / 2}
        cy="108"
        r={auraR}
        fill={propActive ? 'rgba(74,222,128,0.24)' : 'rgba(192,132,252,0.16)'}
        stroke={propActive ? '#4ade80' : '#c084fc'}
        stroke-width={propActive ? '2.8' : '1.6'}
      />
    {:else if prop === 'creative-stage'}
      <circle cx={W / 2} cy="104" r={42 + propValue * 22} fill="none" stroke={accent} stroke-width="1.4" opacity="0.28" stroke-dasharray="8 6" />
      <circle cx={W / 2} cy="104" r={66 + propValue * 18} fill="none" stroke={accent} stroke-width="1" opacity="0.18" />
    {:else if prop === 'barbell' || prop === 'pullup-bar'}
      <g opacity="0.16" stroke="#94a3b8" stroke-width="1">
        <line x1="64" y1="18" x2="64" y2="164" />
        <line x1="356" y1="18" x2="356" y2="164" />
        <line x1="0" y1="98" x2={W} y2="98" />
      </g>
    {/if}

    <!-- Perspective Floor -->
    <polygon points="0,164 {W},164 {W},{H} 0,{H}" fill={`url(#${uid}-floor)`} />
    <line x1="0" y1="164" x2={W} y2="164" stroke="rgba(255,255,255,0.14)" stroke-width="1.3" />

    <!-- Back-Layer Props -->
    {#if prop === 'track'}
      <polygon points="170,26 250,26 382,{H} 38,{H}" fill="rgba(56,189,248,0.1)" stroke="rgba(56,189,248,0.28)" stroke-width="1.2" />
      <line x1={W / 2} y1="26" x2={W / 2} y2={H} stroke="rgba(255,255,255,0.18)" stroke-width="2" stroke-dasharray="10 10" />
      {#each [0, 0.25, 0.5, 0.75] as offset (offset)}
        {@const p = (propValue + offset) % 1}
        {@const ly = 30 + p * p * (H - 34)}
        {@const hw = 36 + p * p * 134}
        <line x1={W / 2 - hw} y1={ly} x2={W / 2 + hw} y2={ly} stroke="rgba(125,211,252,0.34)" stroke-width={1 + p * 2.5} />
      {/each}
    {:else if prop === 'mat'}
      <polygon points="104,178 316,178 338,198 82,198" fill="rgba(74,222,128,0.2)" stroke="rgba(74,222,128,0.5)" stroke-width="1.5" />
    {:else if prop === 'barbell'}
      <rect x="92" y="22" width="9" height="156" rx="3" fill="#334155" stroke="#475569" stroke-width="1" />
      <rect x="319" y="22" width="9" height="156" rx="3" fill="#334155" stroke="#475569" stroke-width="1" />
      <rect
        x="82"
        y="26"
        width="256"
        height="26"
        rx="6"
        fill={propActive ? 'rgba(74,222,128,0.32)' : 'rgba(74,222,128,0.12)'}
        stroke="#4ade80"
        stroke-width={propActive ? '2.2' : '1.2'}
        stroke-dasharray="5 4"
      />
      <text x={W / 2} y="43" text-anchor="middle" fill="#bbf7d0" font-size="9.5" font-weight="800" letter-spacing="0.08em">
        {propActive ? '✦ RELEASE TO LOCK OUT! ✦' : 'LOCKOUT ZONE'}
      </text>
    {:else if prop === 'cafe-table'}
      <!-- Café Wooden Chair behind Seated Player -->
      <rect x={OX + 46} y="106" width="8" height="64" rx="2" fill="#7c5331" />
      <rect x={OX + 46} y="138" width="52" height="7" rx="3" fill="#9e6d3d" />
      <rect x={OX + 88} y="144" width="6" height="36" rx="2" fill="#7c5331" />
    {:else if prop === 'desk-study'}
      <rect x={OX + 48} y="108" width="7" height="64" rx="2" fill="#334155" />
      <rect x={OX + 48} y="138" width="50" height="7" rx="3" fill="#475569" />
      <rect x={OX + 88} y="144" width="6" height="36" rx="2" fill="#334155" />
    {:else if prop === 'couch-lounge'}
      <!-- Plush Sofa Cushion Behind Seated Actor -->
      <rect x={OX + 36} y="108" width="128" height="68" rx="14" fill="#334155" stroke="#475569" stroke-width="1.6" />
      <rect x={OX + 46} y="138" width="108" height="22" rx="8" fill="#475569" />
    {:else if prop === 'pullup-bar'}
      <rect x="104" y="20" width="8" height="158" rx="3" fill="#334155" />
      <rect x="308" y="20" width="8" height="158" rx="3" fill="#334155" />
      <rect x="100" y="32" width="220" height="7" rx="3.5" fill="#cbd5e1" stroke="#475569" stroke-width="1.2" />
    {/if}

    <!-- Companion / NPC Actor (when sharing the stage!) -->
    {#if npcActor && companionPalette}
      {@render actorFigure(npcActor, companionPalette, companionLabel || companionPalette.displayName || '')}
    {/if}

    <!-- Primary Player Actor -->
    <g transform={`translate(${recoilX} ${recoilY})`}>
      {#if aiPose && !showSkeleton && !hasCompanion && !studioMode}
        <image href={aiPose} x={OX - 8} y="4" width={BOX + 16} height={H - 8} preserveAspectRatio="xMidYMid meet" opacity="0.96" />
      {:else}
        {@render actorFigure(mainActor, palette, hasCompanion ? playerLabel || palette.displayName || 'You' : '')}
      {/if}
    </g>

    <!-- Front-Layer Interactive Props -->
    {#if prop === 'barbell'}
      <g transform={`translate(${barCenterX} ${barCenterY}) rotate(${barAngle})`}>
        <rect x="-118" y="-3.2" width="236" height="6.4" rx="3" fill={propActive ? '#fde047' : '#e2e8f0'} stroke="#0f172a" stroke-width="1" />
        <rect x="-106" y="-23" width="12" height="46" rx="3" fill="#f59e0b" stroke="#0f172a" stroke-width="1.4" />
        <rect x="-91" y="-17" width="9" height="34" rx="2.5" fill="#fbbf24" stroke="#0f172a" stroke-width="1.4" />
        <rect x="94" y="-23" width="12" height="46" rx="3" fill="#f59e0b" stroke="#0f172a" stroke-width="1.4" />
        <rect x="82" y="-17" width="9" height="34" rx="2.5" fill="#fbbf24" stroke="#0f172a" stroke-width="1.4" />
      </g>
    {:else if prop === 'heavy-bag'}
      <line x1="296" y1="0" x2="296" y2="22" stroke="#94a3b8" stroke-width="3" />
      <g transform={`rotate(${propValue * 16} 296 22)`}>
        <rect x="268" y="24" width="56" height="128" rx="22" fill="#273449" stroke="#94a3b8" stroke-width="2" />
        <rect x="268" y="54" width="56" height="14" fill="rgba(248,113,113,0.35)" />
        <rect x="268" y="98" width="56" height="14" fill="rgba(248,113,113,0.2)" />
      </g>
    {:else if prop === 'cafe-bar'}
      <rect x="132" y="136" width="156" height="12" rx="4" fill={`url(#${uid}-counter)`} stroke="#c28e59" stroke-width="1.2" />
      <rect x="138" y="148" width="144" height="56" rx="4" fill="#1e293b" stroke="#334155" stroke-width="1.2" />
      <!-- Brass Espresso Machine + Steaming Cup -->
      <rect x="152" y="108" width="44" height="28" rx="4" fill="#334155" stroke="#d97706" stroke-width="1.4" />
      <circle cx="166" cy="118" r="3.5" fill="#fbbf24" />
      <circle cx="182" cy="118" r="3.5" fill="#fbbf24" />
      <rect x="218" y="122" width="18" height="14" rx="3" fill="#f8fafc" stroke="#94a3b8" stroke-width="1" />
      {#if propActive}
        <path d="M 224 118 Q 221 108 227 100 M 231 118 Q 235 108 229 100" fill="none" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round" />
      {/if}
    {:else if prop === 'cafe-table'}
      <!-- Bistro Table & Steaming Coffee Mugs between seated actors -->
      {@const tx = hasCompanion ? 156 : 194}
      {@const tw = hasCompanion ? 116 : 98}
      <rect x={tx} y="132" width={tw} height="9" rx="3.5" fill={`url(#${uid}-counter)`} stroke="#c28e59" stroke-width="1.2" />
      <line x1={tx + tw / 2} y1="141" x2={tx + tw / 2} y2="196" stroke="#475569" stroke-width="5" />
      <ellipse cx={tx + tw / 2} cy="197" rx="24" ry="4" fill="#334155" />
      <rect x={tx + 18} y="119" width="14" height="13" rx="3" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
      <path
        d={`M ${tx + 23} 115 Q ${tx + 20} 107 ${tx + 26} 101 M ${tx + 29} 115 Q ${tx + 32} 107 ${tx + 27} 101`}
        fill="none"
        stroke="#fde68a"
        stroke-width="1.5"
        stroke-linecap="round"
        opacity="0.78"
      />
      {#if hasCompanion}
        <rect x={tx + tw - 32} y="119" width="14" height="13" rx="3" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1" />
      {/if}
    {:else if prop === 'shower-booth'}
      <!-- Falling Water Droplets & Warm Rising Steam -->
      {#each [0, 1, 2, 3, 4, 5] as drop (drop)}
        {@const dy = 34 + ((propValue * 110 + drop * 23) % 132)}
        {@const dx = W / 2 - 22 + drop * 9}
        <line x1={dx} y1={dy} x2={dx - 1} y2={dy + 12} stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round" opacity="0.72" />
      {/each}
      <ellipse cx={W / 2 - 28} cy="168" rx="34" ry="8" fill="rgba(226,232,240,0.16)" />
      <ellipse cx={W / 2 + 26} cy="164" rx="30" ry="7" fill="rgba(226,232,240,0.14)" />
    {:else if prop === 'desk' || prop === 'desk-study'}
      <rect x="218" y="132" width="144" height="10" rx="3" fill={`url(#${uid}-counter)`} stroke="#c28e59" stroke-width="1.1" />
      <rect x="232" y="142" width="7" height="58" fill="#475569" />
      <rect x="342" y="142" width="7" height="58" fill="#475569" />
      <!-- Glowing Laptop / Open Study Notebook + Warm Desk Lamp -->
      <polygon points="244,132 288,132 298,108 254,108" fill="#1e293b" stroke={propActive ? accent : '#64748b'} stroke-width="1.5" />
      <polygon points="256,111 294,111 286,129 248,129" fill={propActive ? 'rgba(56,189,248,0.34)' : 'rgba(56,189,248,0.18)'} />
      <line x1="334" y1="132" x2="340" y2="104" stroke="#94a3b8" stroke-width="2.5" />
      <polygon points="326,104 348,104 342,94 332,94" fill="#fde68a" opacity="0.88" />
    {:else if prop === 'laundry-station'}
      <rect x="232" y="134" width="128" height="9" rx="3" fill={`url(#${uid}-counter)`} stroke="#c28e59" stroke-width="1.1" />
      <rect x="252" y="122" width="38" height="12" rx="3" fill="#e2e8f0" stroke="#94a3b8" stroke-width="1" />
      <rect x="256" y="114" width="32" height="8" rx="2.5" fill="#60a5fa" />
      <rect x="308" y="152" width="42" height="36" rx="6" fill="#475569" stroke="#cbd5e1" stroke-width="1.2" />
    {:else if prop === 'creative-easel'}
      <line x1="290" y1="48" x2="264" y2="188" stroke="#9e6d3d" stroke-width="4" stroke-linecap="round" />
      <line x1="290" y1="48" x2="322" y2="188" stroke="#9e6d3d" stroke-width="4" stroke-linecap="round" />
      <rect x="262" y="56" width="60" height="72" rx="3" fill="#f8fafc" stroke="#c28e59" stroke-width="2" />
      <path d="M 274 84 Q 292 66 308 86 T 278 108" fill="none" stroke={accent} stroke-width="4" stroke-linecap="round" opacity="0.85" />
    {:else if prop === 'broom'}
      <line
        x1={mainRig.lWr.x}
        y1={mainRig.lWr.y}
        x2={mainRig.lWr.x + 36 + Math.sin(propValue * Math.PI * 2) * 18}
        y2="188"
        stroke="#c28e59"
        stroke-width="3.5"
        stroke-linecap="round"
      />
      <polygon
        points={`${mainRig.lWr.x + 26 + Math.sin(propValue * Math.PI * 2) * 18},184 ${mainRig.lWr.x + 48 + Math.sin(propValue * Math.PI * 2) * 18},184 ${mainRig.lWr.x + 52 + Math.sin(propValue * Math.PI * 2) * 18},196 ${mainRig.lWr.x + 22 + Math.sin(propValue * Math.PI * 2) * 18},196`}
        fill="#eab308"
        stroke="#854d0e"
        stroke-width="1"
      />
    {:else if isKitchen}
      <rect x="218" y="128" width="176" height="12" rx="4" fill={`url(#${uid}-counter)`} stroke="#c28e59" stroke-width="1.3" />
      <rect x="224" y="140" width="164" height="62" rx="4" fill="#1e293b" stroke="#334155" stroke-width="1.2" />
      {#if prop === 'oven'}
        <rect
          x="244"
          y="150"
          width="124"
          height="40"
          rx="5"
          fill={propActive ? 'rgba(251,146,60,0.48)' : 'rgba(251,146,60,0.24)'}
          stroke="#94a3b8"
          stroke-width="1.6"
        />
        <rect x="256" y="122" width="96" height="6" rx="2.5" fill="#cbd5e1" stroke="#64748b" stroke-width="1" />
        <ellipse cx="286" cy="119" rx="14" ry="5" fill="#e2a452" />
        <ellipse cx="322" cy="119" rx="12" ry="4.5" fill="#fde047" />
      {:else if prop === 'simmer'}
        <rect x="266" y="104" width="66" height="24" rx="5" fill="#334155" stroke="#cbd5e1" stroke-width="1.6" />
        <ellipse cx="299" cy="104" rx="33" ry="6" fill="#38bdf8" opacity="0.45" />
        <path
          d="M 286 94 Q 282 84 288 76 M 306 92 Q 310 82 304 74"
          fill="none"
          stroke="#e2e8f0"
          stroke-width="2"
          stroke-linecap="round"
          opacity="0.55"
        />
      {:else if prop === 'board'}
        <rect x="246" y="121" width="110" height="7" rx="3" fill="#c28e59" stroke="#78350f" stroke-width="1" />
        <ellipse cx="278" cy="118" rx="11" ry="5" fill="#dc5b4a" />
        <ellipse cx="316" cy="118" rx="11" ry="5" fill="#4ade80" />
      {:else if prop === 'sink'}
        <path d="M 306 128 V 104 C 306 94 288 94 288 104 V 112" fill="none" stroke="#cbd5e1" stroke-width="4.5" stroke-linecap="round" />
        <ellipse cx="298" cy="130" rx="46" ry="7" fill="rgba(56,189,248,0.45)" stroke="#94a3b8" stroke-width="1.2" />
      {:else}
        <ellipse cx="298" cy="128" rx="36" ry="6" fill={propActive ? 'rgba(251,146,60,0.52)' : 'rgba(251,146,60,0.22)'} />
        <line x1={mainRig.lWr.x} y1={mainRig.lWr.y} x2="268" y2="122" stroke="#475569" stroke-width="4.5" stroke-linecap="round" />
        <ellipse cx="298" cy="122" rx="32" ry="8" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.6" />
      {/if}
    {/if}

    <!-- Optional OpenPose 18-Keypoint Skeleton Overlay -->
    {#if showSkeleton}
      <g opacity="0.94">
        {#each OPENPOSE_BONES as bone (`${bone.from}-${bone.to}`)}
          {@const a = mainRig.pt(bone.from)}
          {@const b = mainRig.pt(bone.to)}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={bone.color} stroke-width="4.2" stroke-linecap="round" />
        {/each}
        {#each Object.keys(pose) as jointKey (jointKey)}
          {@const jk = jointKey as OpenPoseJointName}
          {@const p = mainRig.pt(jk)}
          <circle cx={p.x} cy={p.y} r="3.4" fill={OPENPOSE_JOINT_COLORS[jk]} stroke="#000" stroke-width="0.8" />
        {/each}
      </g>
    {/if}
  </svg>
{/if}

<style>
  .pr-puppet-wrap {
    position: relative;
    width: 100%;
    height: 17.5rem;
    min-height: 200px;
    border-radius: 12px;
    overflow: hidden;
    background: #10121a;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .pr-puppet-wrap.theater {
    height: min(44vh, 360px);
  }
  .pr-puppet-wrap.studio {
    height: 17.5rem;
    min-height: 200px;
  }
  .pr-puppet-canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    user-select: none;
    touch-action: none;
  }
  .pr-puppet-nav {
    position: absolute;
    top: 8px;
    right: 8px;
    display: flex;
    gap: 4px;
    align-items: center;
    z-index: 3;
  }
  .pr-layer-meta {
    display: none;
  }
  .pr-puppet-hud {
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    z-index: 2;
    pointer-events: none;
  }
  .pr-hud-row {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 4px;
    align-items: center;
    pointer-events: auto;
  }
  .pr-hud-row::-webkit-scrollbar {
    display: none;
  }
  .pr-hud-sep {
    width: 1px;
    height: 14px;
    background: rgba(255, 255, 255, 0.22);
    flex: none;
    margin: 0 2px;
  }
  .pr-hud-btn {
    flex: none;
    white-space: nowrap;
    padding: 3px 8px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(14, 16, 24, 0.8);
    color: #e6dfd3;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
  }
  .pr-hud-btn.on {
    border-color: rgba(245, 185, 66, 0.85);
    background: rgba(245, 185, 66, 0.22);
    color: #fff6e0;
  }
  .pr-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 240px;
    user-select: none;
    touch-action: none;
  }
  .pr-svg.theater {
    max-height: min(44vh, 360px);
  }
  .pr-svg.studio {
    max-height: none;
    height: 100%;
    border-radius: 12px;
    transition: transform 180ms ease-out;
  }
  .studio-breathe {
    transform-box: fill-box;
    transform-origin: center bottom;
    animation: studioBreathe 3.8s ease-in-out infinite;
  }
  @keyframes studioBreathe {
    0%,
    100% {
      transform: translateY(0px) scaleY(1);
    }
    50% {
      transform: translateY(-0.8px) scaleY(1.006);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .studio-breathe {
      animation: none;
    }
  }
</style>

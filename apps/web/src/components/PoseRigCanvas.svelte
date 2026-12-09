<script module lang="ts">
  let rigUidSeq = 0;
</script>

<script lang="ts">
  import {
    OPENPOSE_BONES,
    OPENPOSE_JOINT_COLORS,
    resolvePoseAsset,
    rigFeatureFlags,
    gradeHex,
    type OpenPoseJointName,
    type RigPalette,
    type SkeletonPose,
    type ArtStylePreset,
  } from '@lifesim/bundled';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import {
    contourLimb,
    eyeGeometry,
    f1,
    footShapes,
    hairBackShapes,
    hairFrontShapes,
    handShape,
    headPath,
    limbAt,
    limbLight,
    P,
    rgba,
    tone,
    type Shape,
  } from '@lifesim/bundled';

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
    artStyle = null,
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
    cameraMode?: 'full' | 'upper' | 'lower' | 'bust';
    /** Explicit style (e.g. the wizard's live preview); defaults to the life's / browser's active style. */
    artStyle?: ArtStylePreset | null;
  } = $props();

  const uid = `pr${++rigUidSeq}`;
  const style = $derived(artStyle ?? currentArtStyle());
  const R = $derived(style.render);

  const W = 420;
  const H = 220;
  const BOX = 196;
  const hasCompanion = $derived(!studioMode && !!companionPose && !!companionPalette);
  const OX = $derived(hasCompanion ? 54 : (W - BOX) / 2);
  const OY = 12;

  function projectPose(p: SkeletonPose, ox: number, flipX = false, buildScale = 1, heightScale = 1, torsoLenScale = 1, legLenScale = 1) {
    const cx = ox + BOX / 2;
    const cy = OY + BOX * 0.56;
    const groundY = OY + BOX * 0.92;
    const hScale = Math.max(0.82, Math.min(1.18, heightScale));
    const bScale = Math.max(0.76, Math.min(1.32, buildScale));
    const tLen = Math.max(0.84, Math.min(1.16, torsoLenScale));
    const lLen = Math.max(0.84, Math.min(1.16, legLenScale));
    const hipY = OY + ((p.rHip.y + p.lHip.y) / 2) * BOX;
    const mapPt = (k: OpenPoseJointName) => {
      const rawX = ox + (flipX ? 1 - p[k].x : p[k].x) * BOX;
      let rawY = OY + p[k].y * BOX;
      if (k === 'rHip' || k === 'lHip' || k === 'rKnee' || k === 'lKnee' || k === 'rAnkle' || k === 'lAnkle') {
        // Leg segments stretch/compress vertically relative to hip -> keeping floor groundY anchored below
        const legSpan = rawY - hipY;
        rawY = hipY + legSpan * lLen;
      } else {
        // Upper torso/head shifts around hips when torso length or leg length changes
        const legHipOffset = (OY + p.rAnkle.y * BOX - hipY) * (lLen - 1);
        rawY = hipY + (rawY - hipY) * tLen - legHipOffset * 0.55;
      }
      const bx = cx + (rawX - cx) * (0.55 + bScale * 0.45);
      const by = cy + (rawY - cy) * (0.65 + hScale * 0.35);
      return {
        x: bx,
        y: groundY + (by - groundY) * hScale,
      };
    };
    return {
      nose: mapPt('nose'),
      neck: mapPt('neck'),
      rSh: mapPt('rShoulder'),
      rEl: mapPt('rElbow'),
      rWr: mapPt('rWrist'),
      lSh: mapPt('lShoulder'),
      lEl: mapPt('lElbow'),
      lWr: mapPt('lWrist'),
      rHip: mapPt('rHip'),
      rKn: mapPt('rKnee'),
      rAn: mapPt('rAnkle'),
      lHip: mapPt('lHip'),
      lKn: mapPt('lKnee'),
      lAn: mapPt('lAnkle'),
      pt: mapPt,
    };
  }

  function lerpPt(a: { x: number; y: number }, b: { x: number; y: number }, t: number) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function torsoGeometry(rig: ReturnType<typeof projectPose>, pal: RigPalette) {
    const shScale = pal.shoulderScale ?? 1;
    const hpScale = pal.hipScale ?? 1;
    const wScale = pal.waistScale ?? 1;
    const chScale = pal.chestScale ?? 1;
    const bScale = pal.buildScale ?? 1;
    const rShOut = 4.2 * shScale * bScale;
    const lShOut = 4.2 * shScale * bScale;
    const rHpOut = 3.6 * hpScale * bScale;
    const lHpOut = 3.6 * hpScale * bScale;

    const ms = lerpPt(rig.rSh, rig.lSh, 0.5);
    const mh = lerpPt(rig.rHip, rig.lHip, 0.5);
    const ax = mh.x - ms.x;
    const ay = mh.y - ms.y;
    const alen = Math.hypot(ax, ay) || 1;
    const rx = rig.lSh.x - rig.rSh.x;
    const ry = rig.lSh.y - rig.rSh.y;
    const rlen = Math.hypot(rx, ry) || 1;
    const ux = rx / rlen;
    const uy = ry / rlen;

    const shL = { x: rig.rSh.x - ux * rShOut, y: rig.rSh.y - uy * rShOut - 2 };
    const shR = { x: rig.lSh.x + ux * lShOut, y: rig.lSh.y + uy * lShOut - 2 };
    const hpL = { x: rig.rHip.x - ux * rHpOut, y: rig.rHip.y - uy * rHpOut + 3 };
    const hpR = { x: rig.lHip.x + ux * lHpOut, y: rig.lHip.y + uy * lHpOut + 3 };

    const waistBase = lerpPt(ms, mh, 0.56);
    const halfSh = Math.hypot(shR.x - shL.x, shR.y - shL.y) / 2;
    const halfHp = Math.hypot(hpR.x - hpL.x, hpR.y - hpL.y) / 2;
    const waistFactor = pal.dressState === 'basewear' ? 0.78 : 0.84;
    const waistHalf = Math.max(6.5, (halfSh + halfHp) * 0.5 * waistFactor * wScale * Math.max(0.86, bScale * 0.96));
    const wL = { x: waistBase.x - ux * waistHalf, y: waistBase.y - uy * waistHalf };
    const wR = { x: waistBase.x + ux * waistHalf, y: waistBase.y + uy * waistHalf };

    const torsoPath = `M ${shL.x.toFixed(1)} ${shL.y.toFixed(1)} L ${shR.x.toFixed(1)} ${shR.y.toFixed(1)} Q ${wR.x.toFixed(1)} ${wR.y.toFixed(1)} ${hpR.x.toFixed(1)} ${hpR.y.toFixed(1)} Q ${mh.x.toFixed(1)} ${(mh.y + 5).toFixed(1)} ${hpL.x.toFixed(1)} ${hpL.y.toFixed(1)} Q ${wL.x.toFixed(1)} ${wL.y.toFixed(1)} ${shL.x.toFixed(1)} ${shL.y.toFixed(1)} Z`;

    const chestCenter = lerpPt(ms, mh, 0.3);
    const chestSpan = Math.max(7.5, halfSh * 0.62 * chScale);
    const skirtBottomL = { x: hpL.x - ux * 6, y: hpL.y + Math.hypot(rig.rKn.x - rig.rHip.x, rig.rKn.y - rig.rHip.y) * 0.76 };
    const skirtBottomR = { x: hpR.x + ux * 6, y: hpR.y + Math.hypot(rig.lKn.x - rig.lHip.x, rig.lKn.y - rig.lHip.y) * 0.76 };
    const skirtPath = `M ${hpL.x.toFixed(1)} ${hpL.y.toFixed(1)} L ${hpR.x.toFixed(1)} ${hpR.y.toFixed(1)} L ${skirtBottomR.x.toFixed(1)} ${skirtBottomR.y.toFixed(1)} Q ${mh.x.toFixed(1)} ${((skirtBottomL.y + skirtBottomR.y) / 2 + 4).toFixed(1)} ${skirtBottomL.x.toFixed(1)} ${skirtBottomL.y.toFixed(1)} Z`;
    const dressBottomL = { x: wL.x - ux * 9, y: skirtBottomL.y + 10 };
    const dressBottomR = { x: wR.x + ux * 9, y: skirtBottomR.y + 10 };
    const dressPath = `M ${shL.x.toFixed(1)} ${shL.y.toFixed(1)} L ${shR.x.toFixed(1)} ${shR.y.toFixed(1)} Q ${wR.x.toFixed(1)} ${wR.y.toFixed(1)} ${dressBottomR.x.toFixed(1)} ${dressBottomR.y.toFixed(1)} Q ${mh.x.toFixed(1)} ${((dressBottomL.y + dressBottomR.y) / 2 + 5).toFixed(1)} ${dressBottomL.x.toFixed(1)} ${dressBottomL.y.toFixed(1)} Q ${wL.x.toFixed(1)} ${wL.y.toFixed(1)} ${shL.x.toFixed(1)} ${shL.y.toFixed(1)} Z`;

    return { ms, mh, shL, shR, hpL, hpR, wL, wR, ux, uy, chestCenter, chestSpan, torsoPath, skirtPath, dressPath, alen };
  }

  const mainRig = $derived(
    projectPose(pose, OX, false, palette.buildScale ?? 1, palette.heightScale ?? 1, palette.torsoLenScale ?? 1, palette.legLenScale ?? 1),
  );
  const npcRig = $derived(
    !studioMode && companionPose && companionPalette
      ? projectPose(
          companionPose,
          W - BOX - 48,
          true,
          companionPalette.buildScale ?? 1,
          companionPalette.heightScale ?? 1,
          companionPalette.torsoLenScale ?? 1,
          companionPalette.legLenScale ?? 1,
        )
      : null,
  );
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
  const isGloved = $derived(prop === 'heavy-bag');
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
    tg: ReturnType<typeof torsoGeometry>,
    rig: ReturnType<typeof projectPose>,
  ): { x: number; y: number } | null {
    if (!anchor) return null;
    if (anchor === 'chest') return tg.chestCenter;
    if (anchor === 'hips') return tg.mh;
    if (anchor === 'head') return rig.nose;
    if (anchor === 'torso') return { x: (tg.ms.x + tg.mh.x) / 2, y: (tg.ms.y + tg.mh.y) / 2 };
    return null;
  }
</script>

{#snippet customLayersSlot(
  layers: RigPalette['customBodyLayers'],
  slot: 'under-clothes' | 'over-skin' | 'over-clothes' | 'accessory',
  tg: ReturnType<typeof torsoGeometry>,
  rig: ReturnType<typeof projectPose>,
)}
  {#if layers?.length}
    {#each layers.filter((l) => l.slot === slot) as layer (layer.id)}
      {@const pt = anchorPoint(layer.anchor, tg, rig)}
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

{#snippet shapes(list: Shape[])}
  {#each list as s, i (i)}
    <path
      d={s.d}
      fill={s.fill ?? 'none'}
      stroke={s.stroke}
      stroke-width={s.sw}
      opacity={s.op}
      stroke-linecap={s.cap}
      stroke-linejoin={s.join}
      transform={s.tf}
    />
  {/each}
{/snippet}

{#snippet actorFigure(
  rig: ReturnType<typeof projectPose>,
  pal: RigPalette,
  skinGradId: string,
  topGradId: string,
  gloved: boolean,
  tagLabel: string,
  isMain = false,
)}
  {@const bScale = pal.buildScale ?? 1}
  {@const headR = 13.6 * (0.9 + bScale * 0.1) * (pal.headScale ?? 1)}
  {@const faceDx = Math.max(-4, Math.min(4, (rig.nose.x - rig.neck.x) * 0.42))}
  {@const tg = torsoGeometry(rig, pal)}
  {@const shadowCx = (rig.rAn.x + rig.lAn.x + rig.rHip.x + rig.lHip.x) / 4}
  {@const floorY = Math.min(H - 12, Math.max(rig.rAn.y, rig.lAn.y) + 6)}
  {@const expr = pal.expression ?? 'calm'}
  {@const hStyle = pal.hairStyle ?? 'short'}
  {@const tStyle = pal.topStyle ?? 'tee'}
  {@const bStyle = pal.bottomStyle ?? 'jeans'}
  {@const sStyle = pal.shoeStyle ?? 'sneakers'}
  {@const chest = pal.chestStyle ?? 'flat'}
  {@const feat = rigFeatureFlags(pal)}
  {@const glStyle = feat.glasses}
  {@const aScale = pal.armScale ?? 1}
  {@const tScale = pal.thighScale ?? 1}
  {@const armUpperR = 5.4 * bScale * aScale}
  {@const armMidR = 4.4 * bScale * aScale}
  {@const armWristR = 3.4 * bScale * (0.7 + aScale * 0.3)}
  {@const thighR = 6.9 * bScale * tScale * ((pal.hipScale ?? 1) * 0.42 + 0.58)}
  {@const kneeR = 5.3 * bScale * (0.65 + tScale * 0.35)}
  {@const ankleR = 3.9 * bScale}
  {@const isUnclothed = pal.dressState === 'uncensored'}
  {@const isShorts = !isUnclothed && bStyle === 'shorts'}
  {@const isSkirtOrDress = !isUnclothed && (bStyle === 'skirt' || tStyle === 'dress')}
  {@const legColor = isUnclothed || isShorts || isSkirtOrDress ? pal.skinShade : pal.bottom}
  {@const sleeveRatio =
    isUnclothed || tStyle === 'tank' ? 0 : tStyle === 'hoodie' || tStyle === 'jacket' || tStyle === 'sweater' || tStyle === 'button-up' ? 0.9 : 0.44}
  {@const dir = isMain ? 1 : -1}
  {@const cx = rig.nose.x}
  {@const cy = rig.nose.y}
  {@const ink = rgba(R.lineColor, 0.5)}
  {@const inkW = Math.max(0.35, 1.15 * R.line)}
  {@const skinDark = tone(pal.skinShade, 0.8)}
  {@const handSize = 3.05 * bScale * (0.82 + aScale * 0.18)}
  {@const farThighFill = isUnclothed ? pal.skinShade : isShorts || isSkirtOrDress ? (pal.bottomShade ?? pal.bottom) : pal.bottom}
  {@const nearThighFill = isUnclothed ? pal.skin : isShorts || isSkirtOrDress ? (pal.bottomShade ?? pal.bottom) : pal.bottom}
  {@const nearShinFill = isUnclothed || isShorts || isSkirtOrDress ? pal.skin : pal.bottom}
  {@const garment = tStyle === 'dress' ? tg.dressPath : tg.torsoPath}
  {@const chin = { x: cx + faceDx * 0.2, y: cy + headR * 0.86 }}
  {@const neckR = 3.7 * (0.9 + bScale * 0.1)}
  {@const eyeOff = 4.1 + (R.eyeScale - 1) * 1.4}
  {@const eyeY = cy + 0.6}
  {@const eyeL = eyeGeometry(cx - eyeOff + faceDx, eyeY, -1, R)}
  {@const eyeR = eyeGeometry(cx + eyeOff + faceDx, eyeY, 1, R)}
  {@const lidHappy = expr === 'happy' || expr === 'blush'}
  {@const browBase = eyeY - eyeL.h * 1.95 - 0.5}
  {@const browInnerDy = expr === 'focused' ? 1.1 : expr === 'strained' ? -0.9 : 0.3}
  {@const browOuterDy = expr === 'tired' ? 1 : 0.2}
  {@const browArch = lidHappy ? 1.5 : 0.9}
  {@const noseX = cx + faceDx * 1.15}
  {@const noseY = cy + 3.7}
  {@const mouthY = cy + headR * 0.44}
  {@const lipCol = tone(pal.skinShade, 0.62)}
  {@const glassR = 3.1 * Math.max(1, R.eyeScale * 0.92)}
  {@const hasEarrings = feat.earrings !== 'none'}
  {@const isBeard = feat.facialHair === 'full-beard'}

  <g
    class:studio-breathe={studioMode}
    data-rig-actor={isMain ? 'player' : 'companion'}
    data-rig-hair={`${hStyle}:${pal.hair}`}
    data-rig-top={`${tStyle}:${pal.top}`}
    data-rig-bottom={`${bStyle}:${pal.bottom}`}
    data-rig-chest={chest}
    data-rig-style={style.id}
  >
    <defs>
      <linearGradient id={`${skinGradId}-iris`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color={tone(pal.eyeColor ?? '#4f3323', 0.45)} />
        <stop offset="55%" stop-color={pal.eyeColor ?? '#4f3323'} />
        <stop offset="100%" stop-color={tone(pal.eyeColor ?? '#4f3323', 1.5)} />
      </linearGradient>
      <linearGradient id={`${skinGradId}-lens`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10151e" stop-opacity="0.96" />
        <stop offset="100%" stop-color="#3d4c60" stop-opacity="0.86" />
      </linearGradient>
      <clipPath id={`${skinGradId}-tclip`}><path d={tg.torsoPath} /></clipPath>
      <clipPath id={`${topGradId}-gclip`}><path d={garment} /></clipPath>
      <clipPath id={`${skinGradId}-hclip`}><path d={headPath(cx, cy, headR)} /></clipPath>
      <clipPath id={`${skinGradId}-eyeL`}><path d={eyeL.sclera} /></clipPath>
      <clipPath id={`${skinGradId}-eyeR`}><path d={eyeR.sclera} /></clipPath>
    </defs>

    <!-- Ground Contact Shadow -->
    <ellipse cx={shadowCx} cy={floorY} rx={36 * bScale} ry="6.5" fill="rgba(8, 6, 14, 0.5)" />
    {#if studioMode && isMain}
      <ellipse cx={shadowCx} cy={floorY + 1} rx={54} ry="10" fill="none" stroke="rgba(245,185,66,0.28)" stroke-width="1.2" />
    {/if}

    <!-- Optional Flow State / Euphoria Aura -->
    {#if pal.flowAura}
      <ellipse
        cx={(rig.rHip.x + rig.lHip.x) / 2}
        cy={(rig.nose.y + rig.rHip.y) / 2}
        rx="40"
        ry="70"
        fill="none"
        stroke={pal.aura}
        stroke-width="2"
        stroke-dasharray="6 5"
        opacity="0.45"
      />
    {/if}

    <!-- Back Hair Mass (braids hang in front of the shoulders instead; see below) -->
    {#if hStyle !== 'braids'}
      {@render shapes(hairBackShapes(hStyle, cx, cy, headR, rig.neck.y, faceDx, pal.hair, R))}
    {/if}

    <!-- Back Limbs (far arm & far leg): contoured silhouettes with form shadow and rim light -->
    <g opacity="0.95">
      <path d={contourLimb(rig.rSh, rig.rEl, armUpperR, armMidR)} fill={pal.skinShade} />
      {@render shapes(limbLight(rig.rSh, rig.rEl, armUpperR, armMidR, R, skinDark))}
      {#if sleeveRatio > 0}
        {@const rSlEnd = lerpPt(rig.rSh, rig.rEl, Math.min(1, sleeveRatio))}
        <path d={contourLimb(rig.rSh, rSlEnd, armUpperR + 1, armMidR + 0.8, 0.08)} fill={pal.topAccent} stroke={ink} stroke-width={inkW * 0.6} />
        {#if sleeveRatio > 0.7}
          {@const rForeEnd = lerpPt(rig.rEl, rig.rWr, 0.72)}
          <path
            d={contourLimb(rig.rEl, rForeEnd, armMidR + 0.8, armWristR + 0.9, 0.06)}
            fill={pal.topAccent}
            stroke={ink}
            stroke-width={inkW * 0.6}
          />
        {/if}
      {/if}
      <path d={contourLimb(rig.rEl, rig.rWr, armMidR, armWristR, 0.1)} fill={pal.skinShade} />
      {#if sleeveRatio > 0.7}
        {@const rCuff = lerpPt(rig.rEl, rig.rWr, 0.72)}
        <path
          d={`M ${P(limbAt(rig.rEl, rCuff, armMidR + 0.8, armWristR + 0.9, 1, 1))} L ${P(limbAt(rig.rEl, rCuff, armMidR + 0.8, armWristR + 0.9, 1, -1))}`}
          stroke={tone(pal.topAccent, 0.7)}
          stroke-width="1.6"
          stroke-linecap="round"
        />
      {/if}
      {#if gloved}
        <circle cx={rig.rWr.x} cy={rig.rWr.y} r="8.5" fill="#b91c1c" stroke={ink} stroke-width={inkW} />
        <ellipse cx={rig.rWr.x - 2.4} cy={rig.rWr.y - 3} rx="3" ry="1.8" fill="#ffffff" opacity="0.28" />
      {:else}
        {@render shapes(handShape(rig.rWr, rig.rEl, handSize, dir, pal.skinShade, ink))}
      {/if}

      <path d={contourLimb(rig.rHip, rig.rKn, thighR, kneeR, 0.12)} fill={farThighFill} />
      {#if isShorts}
        {@const rShortMid = lerpPt(rig.rHip, rig.rKn, 0.56)}
        <path d={contourLimb(rig.rHip, rShortMid, thighR + 0.5, kneeR + 0.4, 0.05)} fill={pal.bottom} stroke={ink} stroke-width={inkW * 0.5} />
        <path d={contourLimb(rShortMid, rig.rKn, kneeR + 0.2, kneeR, 0.04)} fill={pal.skinShade} />
      {/if}
      <path d={contourLimb(rig.rKn, rig.rAn, kneeR, ankleR, 0.18)} fill={legColor} />
      {@render shapes(limbLight(rig.rHip, rig.rKn, thighR, kneeR, R, tone(farThighFill, 0.72)))}
      {@render shapes(limbLight(rig.rKn, rig.rAn, kneeR, ankleR, R, tone(legColor, 0.72)))}
      {#if !isUnclothed && sStyle === 'boots'}
        {@const rBootTop = lerpPt(rig.rKn, rig.rAn, 0.74)}
        <path d={contourLimb(rBootTop, rig.rAn, ankleR + 1.2, ankleR + 1.4, 0.02)} fill={pal.shoes} stroke={ink} stroke-width={inkW * 0.6} />
      {/if}
      {@render shapes(footShapes(rig.rAn, sStyle, dir, pal.shoes, pal.skinShade, isUnclothed, ink))}
    </g>

    {@render customLayersSlot(pal.customBodyLayers, 'under-clothes', tg, rig)}

    <!-- Contoured Anatomical Torso & Chest -->
    <path d={tg.torsoPath} fill={`url(#${skinGradId})`} stroke={isUnclothed ? ink : 'none'} stroke-width={inkW} />
    <g clip-path={`url(#${skinGradId}-tclip)`}>
      <path
        d={`M ${P(tg.shR)} Q ${P(tg.wR)} ${P(tg.hpR)}`}
        fill="none"
        stroke={skinDark}
        stroke-width={R.cel ? 7 : 9}
        opacity={R.shading * (R.cel ? 0.42 : 0.3)}
      />
      <path d={`M ${P(tg.shR)} Q ${P(tg.wR)} ${P(tg.hpR)}`} fill="none" stroke={R.rimColor} stroke-width="1.3" opacity={R.rimLight * 0.5} />
    </g>
    {#if isUnclothed || pal.dressState === 'basewear' || tStyle === 'tank'}
      <!-- Collarbones & sternal notch -->
      <path
        d={`M ${f1(rig.neck.x - 2)} ${f1(rig.neck.y + 4.2)} Q ${f1(rig.neck.x - 7)} ${f1(rig.neck.y + 3)} ${f1(tg.shL.x + 4)} ${f1(tg.shL.y + 3.4)} M ${f1(rig.neck.x + 2)} ${f1(rig.neck.y + 4.2)} Q ${f1(rig.neck.x + 7)} ${f1(rig.neck.y + 3)} ${f1(tg.shR.x - 4)} ${f1(tg.shR.y + 3.4)}`}
        fill="none"
        stroke={skinDark}
        stroke-width="0.9"
        stroke-linecap="round"
        opacity={0.25 + R.shading * 0.3}
      />
    {/if}
    {#if isUnclothed || pal.dressState === 'basewear'}
      <path
        d={`M ${rig.neck.x - 8} ${rig.neck.y + 4} Q ${rig.neck.x} ${rig.neck.y + 7.5} ${rig.neck.x + 8} ${rig.neck.y + 4}`}
        fill="none"
        stroke="rgba(65,36,24,0.22)"
        stroke-width="1"
        stroke-linecap="round"
      />
      {#if studioMode || theater}
        <path
          d={`M ${tg.shL.x + 2} ${tg.shL.y + 5} Q ${tg.wL.x + 1.8} ${tg.wL.y} ${tg.hpL.x + 2.5} ${tg.hpL.y - 4}`}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          stroke-width="1.3"
          stroke-linecap="round"
        />
      {/if}
    {/if}

    {@render customLayersSlot(pal.customBodyLayers, 'over-skin', tg, rig)}

    {#if !isUnclothed}
      <!-- Clothing Layer: Top / Dress with draped shading -->
      <path d={garment} fill={`url(#${topGradId})`} stroke={ink} stroke-width={inkW} stroke-linejoin="round" />
      {#if tStyle === 'tank'}
        <circle cx={rig.rSh.x} cy={rig.rSh.y + 0.5} r={armUpperR + 0.4} fill={pal.skinShade} />
        <circle cx={rig.lSh.x} cy={rig.lSh.y + 0.5} r={armUpperR + 0.4} fill={pal.skin} />
      {:else if tStyle !== 'dress'}
        <circle cx={rig.rSh.x} cy={rig.rSh.y} r={armUpperR + 0.6} fill={pal.top} />
        <circle cx={rig.lSh.x} cy={rig.lSh.y} r={armUpperR + 0.6} fill={pal.top} />
      {/if}
      <g clip-path={`url(#${topGradId}-gclip)`}>
        <path
          d={`M ${P(tg.shR)} Q ${P(tg.wR)} ${P(tg.hpR)}${tStyle === 'dress' ? ` L ${f1(tg.hpR.x + 9)} ${f1(tg.hpR.y + 30)}` : ''}`}
          fill="none"
          stroke={tone(pal.top, 0.55)}
          stroke-width={R.cel ? 7 : 9}
          opacity={R.shading * (R.cel ? 0.5 : 0.38)}
        />
        <path d={`M ${P(tg.shR)} Q ${P(tg.wR)} ${P(tg.hpR)}`} fill="none" stroke={R.rimColor} stroke-width="1.2" opacity={R.rimLight * 0.42} />
        <!-- Drape folds from chest to waist -->
        <path
          d={`M ${f1(tg.chestCenter.x - tg.chestSpan * 0.4)} ${f1(tg.chestCenter.y + 6)} Q ${f1(tg.wL.x + 3)} ${f1((tg.chestCenter.y + tg.mh.y) / 2 + 3)} ${f1(tg.wL.x + 5)} ${f1(tg.mh.y - 3)} M ${f1(tg.chestCenter.x + tg.chestSpan * 0.5)} ${f1(tg.chestCenter.y + 7)} Q ${f1(tg.wR.x - 4)} ${f1((tg.chestCenter.y + tg.mh.y) / 2 + 4)} ${f1(tg.wR.x - 6)} ${f1(tg.mh.y - 2)}`}
          fill="none"
          stroke={tone(pal.top, 0.62)}
          stroke-width="0.8"
          stroke-linecap="round"
          opacity={0.12 + R.shading * 0.4}
        />
        <!-- Shoulder seams -->
        {#if tStyle !== 'tank' && tStyle !== 'dress'}
          <path
            d={`M ${P(lerpPt(tg.shL, tg.ms, 0.35))} L ${f1(tg.shL.x + 1)} ${f1(tg.shL.y + 6)} M ${P(lerpPt(tg.shR, tg.ms, 0.35))} L ${f1(tg.shR.x - 1)} ${f1(tg.shR.y + 6)}`}
            fill="none"
            stroke={tone(pal.top, 0.6)}
            stroke-width="0.6"
            opacity="0.55"
          />
        {/if}
      </g>
      <!-- Hem -->
      {#if tStyle !== 'dress'}
        <path
          d={`M ${f1(tg.hpL.x + 1)} ${f1(tg.hpL.y - 3.2)} Q ${f1(tg.mh.x)} ${f1(tg.mh.y + 2.4)} ${f1(tg.hpR.x - 1)} ${f1(tg.hpR.y - 3.2)}`}
          fill="none"
          stroke={tone(pal.top, 0.6)}
          stroke-width={tStyle === 'sweater' || tStyle === 'hoodie' ? 2.6 : 1}
          stroke-dasharray={tStyle === 'sweater' || tStyle === 'hoodie' ? '0.8 1' : undefined}
          opacity="0.75"
        />
      {/if}

      <!-- Collars, plackets & style detailing -->
      {#if tStyle === 'tee' || tStyle === 'sweater'}
        <path
          d={`M ${f1(tg.ms.x - 5.2)} ${f1(tg.ms.y - 1.8)} Q ${f1(tg.ms.x)} ${f1(tg.ms.y + 4.4)} ${f1(tg.ms.x + 5.2)} ${f1(tg.ms.y - 1.8)} Z`}
          fill={pal.skin}
        />
        <path
          d={`M ${f1(tg.ms.x - 5.8)} ${f1(tg.ms.y - 1.6)} Q ${f1(tg.ms.x)} ${f1(tg.ms.y + 5.2)} ${f1(tg.ms.x + 5.8)} ${f1(tg.ms.y - 1.6)}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width={tStyle === 'sweater' ? 2.4 : 1.6}
          stroke-linecap="round"
        />
      {:else if tStyle === 'tank'}
        <path
          d={`M ${f1(tg.ms.x - 6.4)} ${f1(tg.ms.y - 1.8)} Q ${f1(tg.ms.x)} ${f1(tg.ms.y + 7.4)} ${f1(tg.ms.x + 6.4)} ${f1(tg.ms.y - 1.8)} Z`}
          fill={pal.skin}
        />
        <path
          d={`M ${f1(tg.ms.x - 6.8)} ${f1(tg.ms.y - 1.6)} Q ${f1(tg.ms.x)} ${f1(tg.ms.y + 8)} ${f1(tg.ms.x + 6.8)} ${f1(tg.ms.y - 1.6)}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width="1.2"
        />
      {:else if tStyle === 'dress'}
        <path
          d={`M ${f1(tg.ms.x - 6)} ${f1(tg.ms.y - 1.8)} Q ${f1(tg.ms.x)} ${f1(tg.ms.y + 6.4)} ${f1(tg.ms.x + 6)} ${f1(tg.ms.y - 1.8)} Z`}
          fill={pal.skin}
        />
        <path
          d={`M ${P(tg.wL)} Q ${f1(tg.mh.x)} ${f1((tg.wL.y + tg.wR.y) / 2 + 2.4)} ${P(tg.wR)}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width="1.4"
        />
        <path
          d={`M ${f1(tg.mh.x - 7)} ${f1(tg.mh.y + 8)} L ${f1(tg.mh.x - 9)} ${f1(tg.mh.y + 22)} M ${f1(tg.mh.x + 1)} ${f1(tg.mh.y + 10)} L ${f1(tg.mh.x + 1)} ${f1(tg.mh.y + 24)} M ${f1(tg.mh.x + 8)} ${f1(tg.mh.y + 8)} L ${f1(tg.mh.x + 10)} ${f1(tg.mh.y + 22)}`}
          stroke={tone(pal.top, 0.6)}
          stroke-width="0.8"
          stroke-linecap="round"
          opacity={0.2 + R.shading * 0.4}
        />
      {:else if tStyle === 'jacket'}
        <polygon
          points={`${tg.ms.x - 5.5},${tg.ms.y - 1} ${tg.ms.x + 5.5},${tg.ms.y - 1} ${tg.mh.x + 4},${tg.mh.y + 2} ${tg.mh.x - 4},${tg.mh.y + 2}`}
          fill="#ece8e1"
          opacity="0.92"
        />
        <path
          d={`M ${f1(tg.ms.x - 6)} ${f1(tg.ms.y - 1)} L ${f1(tg.ms.x - 9.5)} ${f1(tg.ms.y + 9)} L ${f1(tg.ms.x - 5)} ${f1(tg.ms.y + 13)} Z M ${f1(tg.ms.x + 6)} ${f1(tg.ms.y - 1)} L ${f1(tg.ms.x + 9.5)} ${f1(tg.ms.y + 9)} L ${f1(tg.ms.x + 5)} ${f1(tg.ms.y + 13)} Z`}
          fill={pal.topAccent}
          stroke={ink}
          stroke-width={inkW * 0.6}
        />
        <line x1={tg.ms.x - 6} y1={tg.ms.y} x2={tg.mh.x - 4.5} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="1.8" />
        <line x1={tg.ms.x + 6} y1={tg.ms.y} x2={tg.mh.x + 4.5} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="1.8" />
      {:else if tStyle === 'hoodie'}
        <path
          d={`M ${tg.ms.x - 10} ${tg.ms.y - 1.5} Q ${tg.ms.x} ${tg.ms.y + 10.5} ${tg.ms.x + 10} ${tg.ms.y - 1.5}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width="3.4"
          stroke-linecap="round"
        />
        <path
          d={`M ${f1(tg.ms.x - 2.4)} ${f1(tg.ms.y + 5)} L ${f1(tg.ms.x - 2.8)} ${f1(tg.ms.y + 14)} M ${f1(tg.ms.x + 2.4)} ${f1(tg.ms.y + 5)} L ${f1(tg.ms.x + 2.8)} ${f1(tg.ms.y + 14)}`}
          stroke="#ece8e1"
          stroke-width="0.9"
          stroke-linecap="round"
        />
        <path
          d={`M ${f1(tg.mh.x - 9)} ${f1(tg.mh.y - 2)} L ${f1(tg.mh.x - 6.5)} ${f1(tg.mh.y - 11)} L ${f1(tg.mh.x + 6.5)} ${f1(tg.mh.y - 11)} L ${f1(tg.mh.x + 9)} ${f1(tg.mh.y - 2)}`}
          fill={pal.topAccent}
          fill-opacity="0.45"
          stroke={tone(pal.top, 0.6)}
          stroke-width="0.7"
        />
      {:else if tStyle === 'button-up'}
        <path
          d={`M ${f1(tg.ms.x - 6.4)} ${f1(tg.ms.y - 1.4)} L ${f1(tg.ms.x - 1)} ${f1(tg.ms.y + 6)} L ${f1(tg.ms.x - 4)} ${f1(tg.ms.y + 7.4)} Z M ${f1(tg.ms.x + 6.4)} ${f1(tg.ms.y - 1.4)} L ${f1(tg.ms.x + 1)} ${f1(tg.ms.y + 6)} L ${f1(tg.ms.x + 4)} ${f1(tg.ms.y + 7.4)} Z`}
          fill={tone(pal.top, 1.18)}
          stroke={pal.topAccent}
          stroke-width="0.8"
        />
        <line x1={tg.ms.x} y1={tg.ms.y + 5} x2={tg.mh.x} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="1.2" />
        {#each [0.3, 0.5, 0.7, 0.88] as t (t)}
          {@const bp = lerpPt(tg.ms, tg.mh, t)}
          <circle cx={bp.x + 1.4} cy={bp.y} r="0.75" fill={tone(pal.top, 1.5)} />
        {/each}
      {/if}
    {/if}

    <!-- Anatomical Chest Silhouette Cues -->
    {#if chest === 'developed'}
      <path
        d={`M ${tg.chestCenter.x - tg.chestSpan} ${tg.chestCenter.y} Q ${tg.chestCenter.x - tg.chestSpan * 0.45} ${tg.chestCenter.y + 6.5} ${tg.chestCenter.x - 1.5} ${tg.chestCenter.y + 2}`}
        fill="none"
        stroke={rgba(R.lineColor, 0.3)}
        stroke-width="1.4"
        stroke-linecap="round"
      />
      <path
        d={`M ${tg.chestCenter.x + 1.5} ${tg.chestCenter.y + 2} Q ${tg.chestCenter.x + tg.chestSpan * 0.45} ${tg.chestCenter.y + 6.5} ${tg.chestCenter.x + tg.chestSpan} ${tg.chestCenter.y}`}
        fill="none"
        stroke={rgba(R.lineColor, 0.3)}
        stroke-width="1.4"
        stroke-linecap="round"
      />
      <path
        d={`M ${tg.chestCenter.x + tg.chestSpan * 0.15} ${tg.chestCenter.y + 7.2} Q ${tg.chestCenter.x + tg.chestSpan * 0.6} ${tg.chestCenter.y + 8.4} ${tg.chestCenter.x + tg.chestSpan * 0.95} ${tg.chestCenter.y + 3.4}`}
        fill="none"
        stroke={isUnclothed ? skinDark : tone(pal.top, 0.55)}
        stroke-width="2"
        stroke-linecap="round"
        opacity={R.shading * 0.35}
      />
    {:else if chest === 'subtle'}
      <path
        d={`M ${tg.chestCenter.x - tg.chestSpan * 0.8} ${tg.chestCenter.y + 1} Q ${tg.chestCenter.x - tg.chestSpan * 0.4} ${tg.chestCenter.y + 4.5} ${tg.chestCenter.x - 2} ${tg.chestCenter.y + 1.5} M ${tg.chestCenter.x + 2} ${tg.chestCenter.y + 1.5} Q ${tg.chestCenter.x + tg.chestSpan * 0.4} ${tg.chestCenter.y + 4.5} ${tg.chestCenter.x + tg.chestSpan * 0.8} ${tg.chestCenter.y + 1}`}
        fill="none"
        stroke={rgba(R.lineColor, 0.22)}
        stroke-width="1.2"
        stroke-linecap="round"
      />
    {:else if chest === 'bound'}
      <line
        x1={tg.wL.x}
        y1={tg.chestCenter.y + 4}
        x2={tg.wR.x}
        y2={tg.chestCenter.y + 4}
        stroke="rgba(255,255,255,0.22)"
        stroke-width="1.5"
        stroke-dasharray="3 2"
      />
    {:else if chest === 'post-top' && (pal.dressState === 'basewear' || isUnclothed)}
      <path
        d={`M ${tg.chestCenter.x - tg.chestSpan * 0.78} ${tg.chestCenter.y + 2} Q ${tg.chestCenter.x - tg.chestSpan * 0.42} ${tg.chestCenter.y + 4} ${tg.chestCenter.x - 2.5} ${tg.chestCenter.y + 2} M ${tg.chestCenter.x + 2.5} ${tg.chestCenter.y + 2} Q ${tg.chestCenter.x + tg.chestSpan * 0.42} ${tg.chestCenter.y + 4} ${tg.chestCenter.x + tg.chestSpan * 0.78} ${tg.chestCenter.y + 2}`}
        fill="none"
        stroke="#fca5a5"
        stroke-width="1.2"
        opacity="0.7"
        stroke-linecap="round"
      />
    {/if}

    {#if !isUnclothed}
      <!-- Skirt overlay when wearing a skirt -->
      {#if bStyle === 'skirt' && tStyle !== 'dress' && pal.dressState !== 'basewear'}
        <path d={tg.skirtPath} fill={pal.bottom} stroke={pal.bottomShade ?? ink} stroke-width="1.3" stroke-linejoin="round" />
        <path
          d={`M ${f1(tg.mh.x - 6)} ${f1(tg.mh.y + 6)} L ${f1(tg.mh.x - 8)} ${f1(tg.mh.y + 18)} M ${f1(tg.mh.x + 6)} ${f1(tg.mh.y + 6)} L ${f1(tg.mh.x + 8)} ${f1(tg.mh.y + 18)}`}
          stroke={pal.bottomShade ?? ink}
          stroke-width="0.8"
          opacity="0.7"
        />
      {/if}

      <!-- Context Work/Activity Apron / Gi Overlays -->
      {#if pal.outfitKind === 'kitchen'}
        <polygon
          points={`${rig.rSh.x + 2},${rig.rSh.y + 8} ${rig.lSh.x - 2},${rig.lSh.y + 8} ${rig.lHip.x + 2},${rig.lHip.y + 14} ${rig.rHip.x - 2},${rig.rHip.y + 14}`}
          fill="#fef3c7"
          stroke="#d97706"
          stroke-width="0.9"
          opacity="0.92"
        />
      {:else if pal.outfitKind === 'barista'}
        <polygon
          points={`${rig.rSh.x + 1},${rig.rSh.y + 8} ${rig.lSh.x - 1},${rig.lSh.y + 8} ${rig.lHip.x + 3},${rig.lHip.y + 16} ${rig.rHip.x - 3},${rig.rHip.y + 16}`}
          fill="#451a03"
          stroke="#d97706"
          stroke-width="1.1"
          opacity="0.94"
        />
      {:else if pal.outfitKind === 'dojo'}
        <line x1={rig.rSh.x} y1={rig.rSh.y} x2={tg.mh.x} y2={tg.mh.y} stroke="#a39e93" stroke-width="2" />
        <line x1={rig.lSh.x} y1={rig.lSh.y} x2={tg.mh.x} y2={tg.mh.y} stroke="#a39e93" stroke-width="2" />
      {:else if pal.outfitKind === 'work'}
        <polygon
          points={`${rig.neck.x - 4},${rig.neck.y + 1} ${rig.neck.x + 4},${rig.neck.y + 1} ${rig.neck.x},${rig.neck.y + 15}`}
          fill="#38bdf8"
          opacity="0.88"
        />
      {/if}

      <!-- Waistband / Belt -->
      {#if tStyle !== 'dress'}
        <line
          x1={tg.hpL.x + 1}
          y1={tg.hpL.y - 2}
          x2={tg.hpR.x - 1}
          y2={tg.hpR.y - 2}
          stroke={pal.outfitKind === 'dojo' ? '#1e293b' : pal.topAccent}
          stroke-width={pal.outfitKind === 'dojo' ? '5' : '3'}
          stroke-linecap="round"
        />
      {/if}
    {/if}

    {@render customLayersSlot(pal.customBodyLayers, 'over-clothes', tg, rig)}

    {#if hStyle === 'braids'}
      <!-- Plaited braids falling from behind the ears over the shoulders -->
      {@render shapes(hairBackShapes('braids', cx, cy, headR, rig.neck.y, faceDx, pal.hair, R))}
    {/if}

    <!-- Neck with chin cast shadow -->
    <path d={contourLimb(rig.neck, chin, neckR * 1.08, neckR, 0.04)} fill={pal.skinShade} />
    <path
      d={`M ${f1(chin.x - headR * 0.42)} ${f1(chin.y + 0.6)} Q ${f1(chin.x)} ${f1(chin.y + 5.2)} ${f1(chin.x + headR * 0.42)} ${f1(chin.y + 0.6)} Z`}
      fill={skinDark}
      opacity={0.18 + R.shading * 0.32}
    />

    <!-- Ears -->
    <ellipse cx={cx - headR * 0.95} cy={cy + 1} rx="2.4" ry="3.6" fill={pal.skinShade} stroke={ink} stroke-width={inkW * 0.5} />
    <ellipse cx={cx + headR * 0.95} cy={cy + 1} rx="2.4" ry="3.6" fill={pal.skinShade} stroke={ink} stroke-width={inkW * 0.5} />
    <path
      d={`M ${f1(cx - headR * 0.97)} ${f1(cy - 1)} Q ${f1(cx - headR * 1.02)} ${f1(cy + 1.4)} ${f1(cx - headR * 0.94)} ${f1(cy + 3)} M ${f1(cx + headR * 0.97)} ${f1(cy - 1)} Q ${f1(cx + headR * 1.02)} ${f1(cy + 1.4)} ${f1(cx + headR * 0.94)} ${f1(cy + 3)}`}
      fill="none"
      stroke={skinDark}
      stroke-width="0.7"
      opacity="0.7"
    />
    {#if hasEarrings}
      {#if feat.earrings === 'hoops'}
        <circle cx={cx - headR * 0.97} cy={cy + 6.2} r="2" fill="none" stroke="#e7b84f" stroke-width="0.9" data-rig-earrings="hoops" />
        <circle cx={cx + headR * 0.97} cy={cy + 6.2} r="2" fill="none" stroke="#e7b84f" stroke-width="0.9" />
      {:else}
        <circle cx={cx - headR * 0.96} cy={cy + 4.4} r="1.2" fill="#f3d27a" stroke="#b7862d" stroke-width="0.3" data-rig-earrings={feat.earrings} />
        <circle cx={cx + headR * 0.96} cy={cy + 4.4} r="1.2" fill="#f3d27a" stroke="#b7862d" stroke-width="0.3" />
      {/if}
    {/if}

    <!-- Sculpted head: cranium, cheekbones, jaw & chin -->
    <path d={headPath(cx, cy, headR)} fill={`url(#${skinGradId})`} stroke={ink} stroke-width={inkW} stroke-linejoin="round" />
    <g clip-path={`url(#${skinGradId}-hclip)`}>
      <!-- Form shadow down the shadow-side cheek & jaw -->
      <path
        d={`M ${f1(cx + headR * 0.95)} ${f1(cy - headR * 0.5)} C ${f1(cx + headR * 0.98)} ${f1(cy + headR * 0.3)} ${f1(cx + headR * 0.62)} ${f1(cy + headR * 0.84)} ${f1(cx + headR * 0.1)} ${f1(cy + headR * 1.08)}`}
        fill="none"
        stroke={skinDark}
        stroke-width={R.cel ? 3.6 : 4.6}
        opacity={R.shading * (R.cel ? 0.45 : 0.3)}
      />
      <path
        d={`M ${f1(cx + headR * 0.92)} ${f1(cy - headR * 0.3)} C ${f1(cx + headR * 0.92)} ${f1(cy + headR * 0.3)} ${f1(cx + headR * 0.6)} ${f1(cy + headR * 0.78)} ${f1(cx + headR * 0.2)} ${f1(cy + headR * 1.0)}`}
        fill="none"
        stroke={R.rimColor}
        stroke-width="0.8"
        opacity={R.rimLight * 0.6}
      />
      <!-- Hair cast shadow on the forehead -->
      <path
        d={`M ${f1(cx - headR)} ${f1(cy - headR * 0.3)} Q ${f1(cx)} ${f1(cy - headR * 0.12)} ${f1(cx + headR)} ${f1(cy - headR * 0.3)}`}
        fill="none"
        stroke={skinDark}
        stroke-width="2.4"
        opacity={hStyle === 'buzz' ? 0 : R.shading * 0.22}
      />
    </g>
    <!-- Ambient cheek warmth -->
    <ellipse cx={cx - 6.2 + faceDx} cy={cy + 3.8} rx="2.6" ry="1.3" fill="#e8766e" opacity={R.blush * 0.35} />
    <ellipse cx={cx + 6.2 + faceDx} cy={cy + 3.8} rx="2.6" ry="1.3" fill="#e8766e" opacity={R.blush * 0.35} />

    <!-- Hair Crown, Layered Bangs, Side Locks & Sheen (All 9 Styles) -->
    {@render shapes(hairFrontShapes(hStyle, cx, cy, headR, faceDx, pal.hair, pal.hairHighlight ?? pal.hair, R))}

    <!-- Sensory-Protective Headphones -->
    {#if pal.headphones}
      <path
        d={`M ${cx - headR - 1},${cy - 1} A ${headR + 2} ${headR + 2} 0 0 1 ${cx + headR + 1},${cy - 1}`}
        fill="none"
        stroke="#38bdf8"
        stroke-width="2.8"
      />
      <rect x={cx - headR - 4} y={cy - 4} width="4.5" height="9" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="1" />
      <rect x={cx + headR - 0.5} y={cy - 4} width="4.5" height="9" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="1" />
    {/if}

    <!-- Blush & Freckles -->
    {#if expr === 'blush'}
      <ellipse cx={cx - 6 + faceDx} cy={cy + 3.6} rx="2.8" ry="1.4" fill="#fb7185" opacity="0.5" />
      <ellipse cx={cx + 6 + faceDx} cy={cy + 3.6} rx="2.8" ry="1.4" fill="#fb7185" opacity="0.5" />
    {/if}
    {#if pal.freckles}
      <g fill={pal.skinShade} opacity="0.72">
        <circle cx={cx - 6.2 + faceDx} cy={cy + 3.2} r="0.6" />
        <circle cx={cx - 4.6 + faceDx} cy={cy + 4} r="0.6" />
        <circle cx={cx - 5.6 + faceDx} cy={cy + 4.6} r="0.5" />
        <circle cx={cx + 6.2 + faceDx} cy={cy + 3.2} r="0.6" />
        <circle cx={cx + 4.6 + faceDx} cy={cy + 4} r="0.6" />
        <circle cx={cx + 5.6 + faceDx} cy={cy + 4.6} r="0.5" />
      </g>
    {/if}

    <!-- Multi-layer soft-anime eyes: sclera, dual-tone iris, pupil, catchlights, lashes & lids -->
    {#each [{ g: eyeL, side: -1, clip: `${skinGradId}-eyeL` }, { g: eyeR, side: 1, clip: `${skinGradId}-eyeR` }] as eye (eye.side)}
      <path d={eye.g.sclera} fill="#fbf7f2" data-rig-eye={eye.side < 0 ? 'left' : 'right'} />
      <g clip-path={`url(#${eye.clip})`}>
        <circle
          cx={eye.g.iris.x}
          cy={eye.g.iris.y}
          r={eye.g.irisR}
          fill={R.irisGradient ? `url(#${skinGradId}-iris)` : (pal.eyeColor ?? '#4f3323')}
        />
        <circle cx={eye.g.iris.x} cy={eye.g.iris.y} r={eye.g.irisR} fill="none" stroke={tone(pal.eyeColor ?? '#4f3323', 0.4)} stroke-width="0.35" />
        <circle cx={eye.g.iris.x} cy={eye.g.iris.y + 0.1} r={eye.g.irisR * 0.46} fill="#16121b" />
        <ellipse cx={eye.g.iris.x} cy={eye.g.iris.y - eye.g.h * 0.95} rx={eye.g.w * 1.3} ry={eye.g.h * 0.55} fill="#3a2a35" opacity="0.2" />
        <circle cx={eye.g.iris.x - eye.g.irisR * 0.36} cy={eye.g.iris.y - eye.g.irisR * 0.38} r={eye.g.irisR * 0.3} fill="#ffffff" opacity="0.92" />
        {#if R.catchlights === 2}
          <circle
            cx={eye.g.iris.x + eye.g.irisR * 0.38}
            cy={eye.g.iris.y + eye.g.irisR * 0.42}
            r={eye.g.irisR * 0.15}
            fill="#ffffff"
            opacity="0.75"
          />
        {/if}
        {#if expr === 'tired'}
          <rect x={eye.g.iris.x - eye.g.w - 2} y={eyeY - eye.g.h * 2} width={eye.g.w * 2 + 4} height={eye.g.h * 2.05} fill={pal.skin} />
        {:else if lidHappy}
          <ellipse cx={eye.g.iris.x} cy={eyeY + eye.g.h * 1.35} rx={eye.g.w * 1.3} ry={eye.g.h * 0.78} fill={pal.skin} />
        {/if}
      </g>
      {#if expr === 'tired'}
        <path
          d={`M ${f1(eye.g.iris.x - eye.g.w)} ${f1(eyeY + 0.1)} Q ${f1(eye.g.iris.x)} ${f1(eyeY + 0.7)} ${f1(eye.g.iris.x + eye.g.w)} ${f1(eyeY + 0.1)}`}
          fill="none"
          stroke={R.lineColor}
          stroke-width={0.6 + R.lashes * 0.6}
          stroke-linecap="round"
        />
      {:else}
        <path d={eye.g.lash} fill="none" stroke={R.lineColor} stroke-width={0.55 + R.lashes * 0.75} stroke-linecap="round" stroke-linejoin="round" />
      {/if}
      <path d={eye.g.lower} fill="none" stroke={R.lineColor} stroke-width="0.4" opacity="0.4" stroke-linecap="round" />
      <path d={eye.g.crease} fill="none" stroke={skinDark} stroke-width="0.45" opacity={0.25 + R.shading * 0.3} stroke-linecap="round" />
      <!-- Tapered brow -->
      {@const inner = { x: eye.g.iris.x - eye.side * eye.g.w * 0.95, y: browBase + browInnerDy }}
      {@const outer = { x: eye.g.iris.x + eye.side * eye.g.w * 1.15, y: browBase + browOuterDy }}
      {@const mid = { x: eye.g.iris.x + eye.side * eye.g.w * 0.2, y: browBase - browArch }}
      <path
        d={`M ${P(inner)} Q ${P(mid)} ${P(outer)} Q ${f1(mid.x)} ${f1(mid.y + 1.15)} ${f1(inner.x)} ${f1(inner.y + 1.05)} Z`}
        fill={tone(pal.hair, 0.85)}
        opacity="0.9"
      />
    {/each}

    <!-- Delicate shaded nose -->
    {#if R.nose === 'dot'}
      <ellipse cx={noseX} cy={noseY} rx="0.8" ry="0.45" fill={skinDark} opacity="0.55" />
    {:else if R.nose === 'shaded'}
      <path
        d={`M ${f1(noseX + 0.3)} ${f1(noseY - 2.6)} Q ${f1(noseX + 1.3)} ${f1(noseY - 0.2)} ${f1(noseX + 0.5)} ${f1(noseY + 0.6)} Q ${f1(noseX - 0.4)} ${f1(noseY + 0.9)} ${f1(noseX - 0.9)} ${f1(noseY + 0.5)}`}
        fill="none"
        stroke={skinDark}
        stroke-width="0.7"
        stroke-linecap="round"
        opacity="0.75"
      />
      <circle cx={noseX - 0.4} cy={noseY - 0.5} r="0.45" fill="#ffffff" opacity="0.35" />
    {:else}
      <path
        d={`M ${f1(noseX - 0.2)} ${f1(noseY - 4.2)} L ${f1(noseX + 0.6)} ${f1(noseY - 0.2)} M ${f1(noseX - 1.6)} ${f1(noseY + 0.6)} Q ${f1(noseX)} ${f1(noseY + 1.5)} ${f1(noseX + 1.7)} ${f1(noseY + 0.5)}`}
        fill="none"
        stroke={skinDark}
        stroke-width="0.65"
        stroke-linecap="round"
        opacity="0.7"
      />
    {/if}

    <!-- Glasses (Round, Square, Cat-Eye, Tinted Sunglasses) -->
    {#if glStyle === 'round'}
      <circle cx={cx - eyeOff + faceDx} cy={eyeY} r={glassR} fill="rgba(220,235,255,0.08)" stroke="#d9c28c" stroke-width="0.9" />
      <circle cx={cx + eyeOff + faceDx} cy={eyeY} r={glassR} fill="rgba(220,235,255,0.08)" stroke="#d9c28c" stroke-width="0.9" />
      <line x1={cx - eyeOff + glassR + faceDx} y1={eyeY} x2={cx + eyeOff - glassR + faceDx} y2={eyeY} stroke="#d9c28c" stroke-width="0.9" />
    {:else if glStyle === 'cat-eye'}
      <path
        d={`M ${cx - 7.8 + faceDx} ${cy - 2.2} L ${cx - 1.4 + faceDx} ${cy - 1.2} L ${cx - 2.2 + faceDx} ${cy + 2.4} Q ${cx - 5.2 + faceDx} ${cy + 2.8} ${cx - 7.8 + faceDx} ${cy - 2.2} Z`}
        fill="none"
        stroke="#f5b942"
        stroke-width="1"
      />
      <path
        d={`M ${cx + 7.8 + faceDx} ${cy - 2.2} L ${cx + 1.4 + faceDx} ${cy - 1.2} L ${cx + 2.2 + faceDx} ${cy + 2.4} Q ${cx + 5.2 + faceDx} ${cy + 2.8} ${cx + 7.8 + faceDx} ${cy - 2.2} Z`}
        fill="none"
        stroke="#f5b942"
        stroke-width="1"
      />
      <line x1={cx - 1.4 + faceDx} y1={cy - 1} x2={cx + 1.4 + faceDx} y2={cy - 1} stroke="#f5b942" stroke-width="1" />
    {:else if glStyle === 'sunglasses'}
      <g data-rig-glasses="sunglasses">
        {#each [-1, 1] as side (side)}
          {@const gx = cx + side * eyeOff + faceDx}
          <path
            d={`M ${f1(gx - glassR * 1.15)} ${f1(eyeY - glassR * 0.75)} L ${f1(gx + glassR * 1.15)} ${f1(eyeY - glassR * 0.75)} Q ${f1(gx + glassR * 1.2)} ${f1(eyeY + glassR * 0.95)} ${f1(gx)} ${f1(eyeY + glassR * 0.95)} Q ${f1(gx - glassR * 1.2)} ${f1(eyeY + glassR * 0.95)} ${f1(gx - glassR * 1.15)} ${f1(eyeY - glassR * 0.75)} Z`}
            fill={`url(#${skinGradId}-lens)`}
            stroke="#11151c"
            stroke-width="0.9"
          />
          <path
            d={`M ${f1(gx - glassR * 0.7)} ${f1(eyeY - glassR * 0.4)} L ${f1(gx - glassR * 0.1)} ${f1(eyeY - glassR * 0.4)}`}
            stroke="#ffffff"
            stroke-width="0.7"
            stroke-linecap="round"
            opacity="0.55"
          />
        {/each}
        <line
          x1={cx - eyeOff + glassR + faceDx}
          y1={eyeY - glassR * 0.6}
          x2={cx + eyeOff - glassR + faceDx}
          y2={eyeY - glassR * 0.6}
          stroke="#11151c"
          stroke-width="1"
        />
      </g>
    {:else if glStyle !== 'none'}
      <rect
        x={cx - eyeOff - glassR * 1.1 + faceDx}
        y={eyeY - glassR * 0.8}
        width={glassR * 2.2}
        height={glassR * 1.65}
        rx="1.4"
        fill="rgba(220,235,255,0.07)"
        stroke="#2a2d36"
        stroke-width="0.95"
      />
      <rect
        x={cx + eyeOff - glassR * 1.1 + faceDx}
        y={eyeY - glassR * 0.8}
        width={glassR * 2.2}
        height={glassR * 1.65}
        rx="1.4"
        fill="rgba(220,235,255,0.07)"
        stroke="#2a2d36"
        stroke-width="0.95"
      />
      <line
        x1={cx - eyeOff + glassR * 1.1 + faceDx}
        y1={eyeY - 0.2}
        x2={cx + eyeOff - glassR * 1.1 + faceDx}
        y2={eyeY - 0.2}
        stroke="#2a2d36"
        stroke-width="0.95"
      />
    {/if}

    <!-- Facial Hair Overlay -->
    {#if feat.facialHair === 'stubble'}
      <path
        d={`M ${f1(cx - headR * 0.82 + faceDx * 0.5)} ${f1(cy + headR * 0.3)} C ${f1(cx - headR * 0.7)} ${f1(cy + headR * 0.86)} ${f1(cx + headR * 0.7)} ${f1(cy + headR * 0.86)} ${f1(cx + headR * 0.82 + faceDx * 0.5)} ${f1(cy + headR * 0.3)} C ${f1(cx + headR * 0.5)} ${f1(cy + headR * 0.62)} ${f1(cx - headR * 0.5)} ${f1(cy + headR * 0.62)} ${f1(cx - headR * 0.82 + faceDx * 0.5)} ${f1(cy + headR * 0.3)} Z`}
        fill={pal.hair}
        opacity="0.22"
      />
    {:else if feat.facialHair === 'mustache'}
      <path
        d={`M ${cx - 4.8 + faceDx} ${mouthY - 1} Q ${cx - 2 + faceDx} ${mouthY - 2.8} ${cx + faceDx} ${mouthY - 1.8} Q ${cx + 2 + faceDx} ${mouthY - 2.8} ${cx + 4.8 + faceDx} ${mouthY - 1} Q ${cx + faceDx} ${mouthY - 0.6} ${cx - 4.8 + faceDx} ${mouthY - 1} Z`}
        fill={pal.hair}
      />
    {:else if feat.facialHair === 'goatee'}
      <path
        d={`M ${cx - 4.2 + faceDx} ${cy + 7.2} Q ${cx + faceDx} ${cy + 13.8} ${cx + 4.2 + faceDx} ${cy + 7.2} Z`}
        fill={pal.hair}
        opacity="0.88"
      />
    {:else if isBeard}
      <path
        data-rig-beard={pal.facialHair}
        d={`M ${f1(cx - headR * 0.92)} ${f1(cy + headR * 0.22)} C ${f1(cx - headR * 0.86)} ${f1(cy + headR * 0.82)} ${f1(cx - headR * 0.42)} ${f1(cy + headR * 1.2)} ${f1(cx + faceDx * 0.3)} ${f1(cy + headR * 1.22)} C ${f1(cx + headR * 0.42)} ${f1(cy + headR * 1.2)} ${f1(cx + headR * 0.86)} ${f1(cy + headR * 0.82)} ${f1(cx + headR * 0.92)} ${f1(cy + headR * 0.22)} C ${f1(cx + headR * 0.7)} ${f1(cy + headR * 0.5)} ${f1(cx + headR * 0.4)} ${f1(cy + headR * 0.6)} ${f1(cx + faceDx)} ${f1(mouthY - 1.2)} C ${f1(cx - headR * 0.4)} ${f1(cy + headR * 0.6)} ${f1(cx - headR * 0.7)} ${f1(cy + headR * 0.5)} ${f1(cx - headR * 0.92)} ${f1(cy + headR * 0.22)} Z`}
        fill={pal.hair}
        opacity="0.93"
      />
      <path
        d={`M ${f1(cx - headR * 0.3)} ${f1(cy + headR * 0.95)} Q ${f1(cx)} ${f1(cy + headR * 1.1)} ${f1(cx + headR * 0.3)} ${f1(cy + headR * 0.95)}`}
        fill="none"
        stroke={pal.hairHighlight ?? pal.hair}
        stroke-width="0.7"
        opacity={0.2 + R.hairSheen * 0.3}
      />
    {/if}

    <!-- Mouth Expression -->
    {#if expr === 'happy' || expr === 'blush'}
      <path
        d={`M ${cx - 3.6 + faceDx} ${mouthY - 0.4} Q ${cx + faceDx} ${mouthY + 3} ${cx + 3.6 + faceDx} ${mouthY - 0.4}`}
        fill="none"
        stroke={lipCol}
        stroke-width="1.15"
        stroke-linecap="round"
      />
      <path
        d={`M ${cx - 1.6 + faceDx} ${mouthY + 2.6} Q ${cx + faceDx} ${mouthY + 3.4} ${cx + 1.6 + faceDx} ${mouthY + 2.6}`}
        fill="none"
        stroke={skinDark}
        stroke-width="0.6"
        opacity="0.5"
      />
    {:else if expr === 'strained' || expr === 'tired'}
      <path
        d={`M ${cx - 2.8 + faceDx} ${mouthY + 0.8} Q ${cx + faceDx} ${mouthY} ${cx + 2.8 + faceDx} ${mouthY + 0.8}`}
        fill="none"
        stroke={lipCol}
        stroke-width="1.05"
        stroke-linecap="round"
      />
    {:else}
      <path
        d={`M ${cx - 3 + faceDx} ${mouthY} Q ${cx + faceDx} ${mouthY + 2} ${cx + 3 + faceDx} ${mouthY}`}
        fill="none"
        stroke={lipCol}
        stroke-width="1.05"
        stroke-linecap="round"
      />
      <path
        d={`M ${cx - 1.4 + faceDx} ${mouthY + 2.4} Q ${cx + faceDx} ${mouthY + 3.1} ${cx + 1.4 + faceDx} ${mouthY + 2.4}`}
        fill="none"
        stroke={skinDark}
        stroke-width="0.55"
        opacity="0.4"
      />
    {/if}

    <!-- Effort Sweat Droplet -->
    {#if pal.sweat}
      <path
        d={`M ${cx + headR - 2} ${cy - 7} Q ${cx + headR + 1} ${cy - 2} ${cx + headR - 2} ${cy - 1} Q ${cx + headR - 5} ${cy - 2} ${cx + headR - 2} ${cy - 7} Z`}
        fill="#7dd3fc"
        opacity="0.85"
      />
    {/if}

    <!-- Front Limbs (near leg & near arm) -->
    <path d={contourLimb(rig.lHip, rig.lKn, thighR, kneeR, 0.12)} fill={nearThighFill} stroke={ink} stroke-width={inkW * 0.55} />
    {#if isShorts}
      {@const lShortMid = lerpPt(rig.lHip, rig.lKn, 0.56)}
      <path d={contourLimb(rig.lHip, lShortMid, thighR + 0.5, kneeR + 0.4, 0.05)} fill={pal.bottom} stroke={ink} stroke-width={inkW * 0.55} />
      <path d={contourLimb(lShortMid, rig.lKn, kneeR + 0.2, kneeR, 0.04)} fill={pal.skin} />
    {/if}
    <path d={contourLimb(rig.lKn, rig.lAn, kneeR, ankleR, 0.18)} fill={nearShinFill} stroke={ink} stroke-width={inkW * 0.55} />
    {@render shapes(limbLight(rig.lHip, rig.lKn, thighR, kneeR, R, tone(nearThighFill, 0.68)))}
    {@render shapes(limbLight(rig.lKn, rig.lAn, kneeR, ankleR, R, tone(nearShinFill, 0.68)))}
    {#if !isUnclothed && sStyle === 'boots'}
      {@const lBootTop = lerpPt(rig.lKn, rig.lAn, 0.74)}
      <path d={contourLimb(lBootTop, rig.lAn, ankleR + 1.2, ankleR + 1.4, 0.02)} fill={pal.shoes} stroke={ink} stroke-width={inkW * 0.7} />
    {/if}
    {@render shapes(footShapes(rig.lAn, sStyle, dir, pal.shoes, pal.skin, isUnclothed, ink))}

    <path d={contourLimb(rig.lSh, rig.lEl, armUpperR, armMidR)} fill={`url(#${skinGradId})`} stroke={ink} stroke-width={inkW * 0.5} />
    {@render shapes(limbLight(rig.lSh, rig.lEl, armUpperR, armMidR, R, skinDark))}
    {#if sleeveRatio > 0}
      {@const lSlEnd = lerpPt(rig.lSh, rig.lEl, Math.min(1, sleeveRatio))}
      <path d={contourLimb(rig.lSh, lSlEnd, armUpperR + 1, armMidR + 0.8, 0.08)} fill={pal.top} stroke={ink} stroke-width={inkW * 0.6} />
      {@render shapes(limbLight(rig.lSh, lSlEnd, armUpperR + 1, armMidR + 0.8, R, tone(pal.top, 0.6)))}
      {#if sleeveRatio <= 0.7}
        <path
          d={`M ${P(limbAt(rig.lSh, lSlEnd, armUpperR + 1, armMidR + 0.8, 1, 1))} L ${P(limbAt(rig.lSh, lSlEnd, armUpperR + 1, armMidR + 0.8, 1, -1))}`}
          stroke={tone(pal.top, 0.62)}
          stroke-width="1.1"
          stroke-linecap="round"
        />
      {/if}
    {/if}
    <path d={contourLimb(rig.lEl, rig.lWr, armMidR, armWristR, 0.1)} fill={`url(#${skinGradId})`} stroke={ink} stroke-width={inkW * 0.5} />
    {@render shapes(limbLight(rig.lEl, rig.lWr, armMidR, armWristR, R, skinDark))}
    {#if sleeveRatio > 0.7}
      {@const lForeEnd = lerpPt(rig.lEl, rig.lWr, 0.72)}
      <path d={contourLimb(rig.lEl, lForeEnd, armMidR + 0.8, armWristR + 0.9, 0.06)} fill={pal.top} stroke={ink} stroke-width={inkW * 0.6} />
      {@render shapes(limbLight(rig.lEl, lForeEnd, armMidR + 0.8, armWristR + 0.9, R, tone(pal.top, 0.6)))}
      <path
        d={`M ${P(limbAt(rig.lEl, lForeEnd, armMidR + 0.8, armWristR + 0.9, 1, 1))} L ${P(limbAt(rig.lEl, lForeEnd, armMidR + 0.8, armWristR + 0.9, 1, -1))}`}
        stroke={tone(pal.top, 0.62)}
        stroke-width="1.6"
        stroke-linecap="round"
      />
    {/if}
    {#if pal.bandage}
      <rect
        x={(rig.lSh.x + rig.lEl.x) / 2 - 4}
        y={(rig.lSh.y + rig.lEl.y) / 2 - 2.5}
        width="8"
        height="5"
        rx="1.5"
        fill="#fef3c7"
        stroke="#d97706"
        stroke-width="0.9"
      />
    {/if}
    {#if gloved}
      <circle cx={rig.lWr.x} cy={rig.lWr.y} r="9" fill="#ef4444" stroke="#fef2f2" stroke-width="1.2" />
      <ellipse cx={rig.lWr.x - 2.6} cy={rig.lWr.y - 3.2} rx="3.2" ry="1.9" fill="#ffffff" opacity="0.32" />
    {:else}
      {@render shapes(handShape(rig.lWr, rig.lEl, handSize * 1.04, dir, pal.skin, ink))}
    {/if}

    {@render customLayersSlot(pal.customBodyLayers, 'accessory', tg, rig)}

    <!-- Optional Subtle Name Badge above actor when multiple actors share the stage -->
    {#if tagLabel}
      <g transform={`translate(${cx} ${Math.max(14, cy - headR - 14)})`}>
        <rect x="-34" y="-8" width="68" height="14" rx="7" fill="rgba(18,16,24,0.8)" stroke="rgba(255,255,255,0.16)" stroke-width="0.8" />
        <text x="0" y="2" text-anchor="middle" fill="#ece6da" font-size="7.5" font-weight="700">{tagLabel.slice(0, 14)}</text>
      </g>
    {/if}
  </g>
{/snippet}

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
  {#if npcRig && companionPalette}
    {@render actorFigure(npcRig, companionPalette, `${uid}-cskin`, `${uid}-ctop`, false, companionLabel || companionPalette.displayName || '')}
  {/if}

  <!-- Primary Player Actor -->
  <g transform={`translate(${recoilX} ${recoilY})`}>
    {#if aiPose && !showSkeleton && !hasCompanion && !studioMode}
      <image href={aiPose} x={OX - 8} y="4" width={BOX + 16} height={H - 8} preserveAspectRatio="xMidYMid meet" opacity="0.96" />
    {:else}
      {@render actorFigure(
        mainRig,
        palette,
        `${uid}-skin`,
        `${uid}-top`,
        isGloved,
        hasCompanion ? playerLabel || palette.displayName || 'You' : '',
        true,
      )}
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

<style>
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

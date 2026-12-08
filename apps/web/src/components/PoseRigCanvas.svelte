<script module lang="ts">
  let rigUidSeq = 0;
</script>

<script lang="ts">
  import {
    OPENPOSE_BONES,
    OPENPOSE_JOINT_COLORS,
    resolvePoseAsset,
    type OpenPoseJointName,
    type RigPalette,
    type SkeletonPose,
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
  } = $props();

  const uid = `pr${++rigUidSeq}`;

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

  /** Tapered anatomical limb polygon path from joint A (radius r1) to joint B (radius r2). */
  function limbPath(a: { x: number; y: number }, b: { x: number; y: number }, r1: number, r2: number): string {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      return `M ${a.x - r1} ${a.y} A ${r1} ${r1} 0 1 0 ${a.x + r1} ${a.y} A ${r1} ${r1} 0 1 0 ${a.x - r1} ${a.y} Z`;
    }
    const nx = -dy / len;
    const ny = dx / len;
    const a1x = (a.x + nx * r1).toFixed(2);
    const a1y = (a.y + ny * r1).toFixed(2);
    const b1x = (b.x + nx * r2).toFixed(2);
    const b1y = (b.y + ny * r2).toFixed(2);
    const b2x = (b.x - nx * r2).toFixed(2);
    const b2y = (b.y - ny * r2).toFixed(2);
    const a2x = (a.x - nx * r1).toFixed(2);
    const a2y = (a.y - ny * r1).toFixed(2);
    return `M ${a1x} ${a1y} L ${b1x} ${b1y} A ${r2} ${r2} 0 0 0 ${b2x} ${b2y} L ${a2x} ${a2y} A ${r1} ${r1} 0 0 0 ${a1x} ${a1y} Z`;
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
  {@const glStyle = pal.glassesStyle ?? (pal.glasses ? 'square' : 'none')}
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

  <g
    class:studio-breathe={studioMode}
    data-rig-actor={isMain ? 'player' : 'companion'}
    data-rig-hair={`${hStyle}:${pal.hair}`}
    data-rig-top={`${tStyle}:${pal.top}`}
    data-rig-bottom={`${bStyle}:${pal.bottom}`}
    data-rig-chest={chest}
  >
    <!-- Ground Contact Shadow -->
    <ellipse cx={shadowCx} cy={floorY} rx={36 * bScale} ry="6.5" fill="rgba(2, 6, 23, 0.52)" />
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

    <!-- Back Hair Layer -->
    {#if hStyle === 'long'}
      <path
        d={`M ${rig.nose.x - headR * 1.04},${rig.nose.y - 3} Q ${rig.nose.x - headR * 1.24},${rig.neck.y + 24} ${rig.nose.x - headR * 0.65},${rig.neck.y + 34} L ${rig.nose.x + headR * 0.65},${rig.neck.y + 34} Q ${rig.nose.x + headR * 1.24},${rig.neck.y + 24} ${rig.nose.x + headR * 1.04},${rig.nose.y - 3} Z`}
        fill={pal.hair}
        opacity="0.96"
      />
    {:else if hStyle === 'wavy'}
      <path
        d={`M ${rig.nose.x - headR * 1.06},${rig.nose.y - 2} C ${rig.nose.x - headR * 1.25},${rig.neck.y + 8} ${rig.nose.x - headR * 1.15},${rig.neck.y + 20} ${rig.nose.x - headR * 0.6},${rig.neck.y + 24} L ${rig.nose.x + headR * 0.6},${rig.neck.y + 24} C ${rig.nose.x + headR * 1.15},${rig.neck.y + 20} ${rig.nose.x + headR * 1.25},${rig.neck.y + 8} ${rig.nose.x + headR * 1.06},${rig.nose.y - 2} Z`}
        fill={pal.hair}
        opacity="0.96"
      />
    {:else if hStyle === 'bob'}
      <path
        d={`M ${rig.nose.x - headR * 1.05},${rig.nose.y - 2} Q ${rig.nose.x - headR * 1.14},${rig.neck.y + 10} ${rig.nose.x - headR * 0.56},${rig.neck.y + 13} L ${rig.nose.x + headR * 0.56},${rig.neck.y + 13} Q ${rig.nose.x + headR * 1.14},${rig.neck.y + 10} ${rig.nose.x + headR * 1.05},${rig.nose.y - 2} Z`}
        fill={pal.hair}
        opacity="0.95"
      />
    {:else if hStyle === 'curly'}
      <g fill={pal.hair} opacity="0.96">
        <circle cx={rig.nose.x - headR * 0.88} cy={rig.nose.y - 2} r="7.5" />
        <circle cx={rig.nose.x + headR * 0.88} cy={rig.nose.y - 2} r="7.5" />
        <circle cx={rig.nose.x - headR * 0.94} cy={rig.nose.y + 6} r="6.2" />
        <circle cx={rig.nose.x + headR * 0.94} cy={rig.nose.y + 6} r="6.2" />
        <circle cx={rig.nose.x - headR * 0.45} cy={rig.nose.y - headR * 0.85} r="8" />
        <circle cx={rig.nose.x + headR * 0.45} cy={rig.nose.y - headR * 0.85} r="8" />
        <circle cx={rig.nose.x} cy={rig.nose.y - headR * 0.95} r="8.4" />
      </g>
    {:else if hStyle === 'bun'}
      <circle cx={rig.nose.x - faceDx * 0.45} cy={rig.nose.y - headR * 1.18} r="7.4" fill={pal.hair} />
      <circle cx={rig.nose.x - faceDx * 0.45 - 1.5} cy={rig.nose.y - headR * 1.24} r="3.4" fill={pal.hairHighlight ?? pal.hair} opacity="0.32" />
    {:else if hStyle === 'braids'}
      <g fill={pal.hair}>
        <circle cx={rig.nose.x - headR * 0.9} cy={rig.neck.y + 2} r="3.2" />
        <circle cx={rig.nose.x - headR * 0.92} cy={rig.neck.y + 9} r="3.2" />
        <circle cx={rig.nose.x - headR * 0.9} cy={rig.neck.y + 16} r="3" />
        <circle cx={rig.nose.x + headR * 0.9} cy={rig.neck.y + 2} r="3.2" />
        <circle cx={rig.nose.x + headR * 0.92} cy={rig.neck.y + 9} r="3.2" />
        <circle cx={rig.nose.x + headR * 0.9} cy={rig.neck.y + 16} r="3" />
      </g>
    {/if}

    <!-- Back Limbs (Far Arm & Far Leg, Tapered Anatomical Silhouettes) -->
    <g opacity="0.94">
      <path d={limbPath(rig.rSh, rig.rEl, armUpperR, armMidR)} fill={pal.skinShade} />
      {#if sleeveRatio > 0}
        {@const rSlEnd = lerpPt(rig.rSh, rig.rEl, Math.min(1, sleeveRatio))}
        <path d={limbPath(rig.rSh, rSlEnd, armUpperR + 1, armMidR + 0.8)} fill={pal.topAccent} />
        {#if sleeveRatio > 0.7}
          {@const rForeEnd = lerpPt(rig.rEl, rig.rWr, 0.72)}
          <path d={limbPath(rig.rEl, rForeEnd, armMidR + 0.8, armWristR + 0.9)} fill={pal.topAccent} />
        {/if}
      {/if}
      <path d={limbPath(rig.rEl, rig.rWr, armMidR, armWristR)} fill={pal.skinShade} />
      <circle cx={rig.rWr.x} cy={rig.rWr.y} r={gloved ? 8.5 : 4.5 * bScale} fill={gloved ? '#dc2626' : pal.skinShade} />

      <path
        d={limbPath(rig.rHip, rig.rKn, thighR, kneeR)}
        fill={isUnclothed ? pal.skinShade : isShorts || isSkirtOrDress ? (pal.bottomShade ?? pal.bottom) : pal.bottom}
      />
      {#if isShorts}
        {@const rShortMid = lerpPt(rig.rHip, rig.rKn, 0.56)}
        <path d={limbPath(rig.rHip, rShortMid, thighR + 0.5, kneeR + 0.4)} fill={pal.bottom} />
        <path d={limbPath(rShortMid, rig.rKn, kneeR + 0.2, kneeR)} fill={pal.skinShade} />
      {/if}
      <path d={limbPath(rig.rKn, rig.rAn, kneeR, ankleR)} fill={legColor} />
      {#if !isUnclothed}
        {#if sStyle === 'boots'}
          {@const rBootTop = lerpPt(rig.rKn, rig.rAn, 0.74)}
          <path d={limbPath(rBootTop, rig.rAn, ankleR + 1.2, ankleR + 1.4)} fill={pal.shoes} />
          <ellipse cx={rig.rAn.x + 3.2} cy={rig.rAn.y + 3} rx="8.8" ry="4.6" fill={pal.shoes} stroke="rgba(15,23,42,0.5)" stroke-width="1" />
        {:else if sStyle === 'sandals'}
          <ellipse cx={rig.rAn.x + 2.6} cy={rig.rAn.y + 3.5} rx="8.2" ry="3.2" fill={pal.shoes} stroke="rgba(15,23,42,0.4)" stroke-width="1" />
          <ellipse cx={rig.rAn.x + 1} cy={rig.rAn.y + 1} rx="4" ry="2.2" fill={pal.skinShade} />
        {:else}
          <ellipse cx={rig.rAn.x + 3} cy={rig.rAn.y + 3} rx="8.6" ry="4.4" fill={pal.shoes} stroke="rgba(15,23,42,0.45)" stroke-width="1" />
        {/if}
      {:else}
        <ellipse cx={rig.rAn.x + 2.2} cy={rig.rAn.y + 2.4} rx="7.2" ry="3.4" fill={pal.skinShade} />
      {/if}
    </g>

    {@render customLayersSlot(pal.customBodyLayers, 'under-clothes', tg, rig)}

    <!-- Contoured Anatomical Torso & Chest -->
    <path d={tg.torsoPath} fill={`url(#${skinGradId})`} stroke={isUnclothed ? 'rgba(15,23,42,0.42)' : 'none'} stroke-width="1.15" />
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
      <!-- Clothing Layer: Top / Dress -->
      {#if tStyle === 'dress'}
        <path d={tg.dressPath} fill={`url(#${topGradId})`} stroke="rgba(15,23,42,0.52)" stroke-width="1.3" stroke-linejoin="round" />
      {:else if tStyle === 'tank'}
        <path d={tg.torsoPath} fill={`url(#${topGradId})`} stroke="rgba(15,23,42,0.48)" stroke-width="1.2" stroke-linejoin="round" />
        <circle cx={rig.rSh.x} cy={rig.rSh.y + 0.5} r={armUpperR + 0.4} fill={pal.skinShade} />
        <circle cx={rig.lSh.x} cy={rig.lSh.y + 0.5} r={armUpperR + 0.4} fill={pal.skin} />
      {:else}
        <path d={tg.torsoPath} fill={`url(#${topGradId})`} stroke="rgba(15,23,42,0.52)" stroke-width="1.3" stroke-linejoin="round" />
        <circle cx={rig.rSh.x} cy={rig.rSh.y} r={armUpperR + 0.6} fill={pal.top} />
        <circle cx={rig.lSh.x} cy={rig.lSh.y} r={armUpperR + 0.6} fill={pal.top} />
      {/if}

      <!-- Top Style Detailing -->
      {#if tStyle === 'jacket'}
        <polygon
          points={`${tg.ms.x - 5.5},${tg.ms.y - 1} ${tg.ms.x + 5.5},${tg.ms.y - 1} ${tg.mh.x + 4},${tg.mh.y + 2} ${tg.mh.x - 4},${tg.mh.y + 2}`}
          fill="#f1f5f9"
          opacity="0.9"
        />
        <line x1={tg.ms.x - 6} y1={tg.ms.y} x2={tg.mh.x - 4.5} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="2" />
        <line x1={tg.ms.x + 6} y1={tg.ms.y} x2={tg.mh.x + 4.5} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="2" />
      {:else if tStyle === 'hoodie'}
        <path
          d={`M ${tg.ms.x - 9} ${tg.ms.y - 1} Q ${tg.ms.x} ${tg.ms.y + 10} ${tg.ms.x + 9} ${tg.ms.y - 1}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width="3.2"
          stroke-linecap="round"
        />
        <rect x={tg.mh.x - 8} y={tg.mh.y - 11} width="16" height="9" rx="3" fill={pal.topAccent} opacity="0.55" />
      {:else if tStyle === 'button-up'}
        <line x1={tg.ms.x} y1={tg.ms.y + 2} x2={tg.mh.x} y2={tg.mh.y} stroke={pal.topAccent} stroke-width="1.6" />
        <path
          d={`M ${tg.ms.x - 6} ${tg.ms.y} L ${tg.ms.x} ${tg.ms.y + 7} L ${tg.ms.x + 6} ${tg.ms.y}`}
          fill="none"
          stroke={pal.topAccent}
          stroke-width="1.8"
        />
      {/if}
    {/if}

    <!-- Anatomical Chest Silhouette Cues -->
    {#if chest === 'developed'}
      <path
        d={`M ${tg.chestCenter.x - tg.chestSpan} ${tg.chestCenter.y} Q ${tg.chestCenter.x - tg.chestSpan * 0.45} ${tg.chestCenter.y + 6.5} ${tg.chestCenter.x - 1.5} ${tg.chestCenter.y + 2}`}
        fill="none"
        stroke="rgba(15,23,42,0.34)"
        stroke-width="1.5"
        stroke-linecap="round"
      />
      <path
        d={`M ${tg.chestCenter.x + 1.5} ${tg.chestCenter.y + 2} Q ${tg.chestCenter.x + tg.chestSpan * 0.45} ${tg.chestCenter.y + 6.5} ${tg.chestCenter.x + tg.chestSpan} ${tg.chestCenter.y}`}
        fill="none"
        stroke="rgba(15,23,42,0.34)"
        stroke-width="1.5"
        stroke-linecap="round"
      />
    {:else if chest === 'subtle'}
      <path
        d={`M ${tg.chestCenter.x - tg.chestSpan * 0.8} ${tg.chestCenter.y + 1} Q ${tg.chestCenter.x - tg.chestSpan * 0.4} ${tg.chestCenter.y + 4.5} ${tg.chestCenter.x - 2} ${tg.chestCenter.y + 1.5} M ${tg.chestCenter.x + 2} ${tg.chestCenter.y + 1.5} Q ${tg.chestCenter.x + tg.chestSpan * 0.4} ${tg.chestCenter.y + 4.5} ${tg.chestCenter.x + tg.chestSpan * 0.8} ${tg.chestCenter.y + 1}`}
        fill="none"
        stroke="rgba(15,23,42,0.24)"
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
        <path d={tg.skirtPath} fill={pal.bottom} stroke={pal.bottomShade ?? 'rgba(15,23,42,0.45)'} stroke-width="1.3" stroke-linejoin="round" />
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
        <line x1={rig.rSh.x} y1={rig.rSh.y} x2={tg.mh.x} y2={tg.mh.y} stroke="#94a3b8" stroke-width="2" />
        <line x1={rig.lSh.x} y1={rig.lSh.y} x2={tg.mh.x} y2={tg.mh.y} stroke="#94a3b8" stroke-width="2" />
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

    <!-- Neck, Ears & Sculpted Oval Head -->
    <line x1={rig.neck.x} y1={rig.neck.y} x2={rig.nose.x} y2={rig.nose.y + 4} stroke={pal.skinShade} stroke-width="7.2" stroke-linecap="round" />
    <ellipse cx={rig.nose.x - headR * 0.96} cy={rig.nose.y + 1} rx="2.4" ry="3.5" fill={pal.skinShade} />
    <ellipse cx={rig.nose.x + headR * 0.96} cy={rig.nose.y + 1} rx="2.4" ry="3.5" fill={pal.skinShade} />
    {#if pal.earrings}
      <circle cx={rig.nose.x - headR * 0.96} cy={rig.nose.y + 4.4} r="1.4" fill="#fbbf24" />
      <circle cx={rig.nose.x + headR * 0.96} cy={rig.nose.y + 4.4} r="1.4" fill="#fbbf24" />
    {/if}
    <ellipse
      cx={rig.nose.x}
      cy={rig.nose.y}
      rx={headR * 0.95}
      ry={headR * 1.04}
      fill={`url(#${skinGradId})`}
      stroke="rgba(15,23,42,0.45)"
      stroke-width="1.2"
    />

    <!-- Hair Crown & Front Fringes (All 9 Styles) -->
    {#if hStyle === 'buzz'}
      <path
        d={`M ${rig.nose.x - headR * 0.88},${rig.nose.y - 4.2} A ${headR} ${headR} 0 0 1 ${rig.nose.x + headR * 0.88},${rig.nose.y - 4.2}`}
        fill="none"
        stroke={pal.hair}
        stroke-width="2.8"
        opacity="0.62"
      />
    {:else if hStyle === 'side-part'}
      <path
        d={`M ${rig.nose.x - headR * 0.98},${rig.nose.y - 1.5} A ${headR} ${headR} 0 0 1 ${rig.nose.x + headR * 0.98},${rig.nose.y - 1.5} Q ${rig.nose.x + headR * 0.35},${rig.nose.y - headR * 0.25} ${rig.nose.x - headR * 0.98},${rig.nose.y - 1.5} Z`}
        fill={pal.hair}
      />
      <path
        d={`M ${rig.nose.x - headR * 0.45},${rig.nose.y - headR * 0.78} Q ${rig.nose.x + headR * 0.25},${rig.nose.y - headR * 0.88} ${rig.nose.x + headR * 0.72},${rig.nose.y - headR * 0.35}`}
        fill="none"
        stroke={pal.hairHighlight ?? pal.hair}
        stroke-width="1.6"
        opacity="0.38"
        stroke-linecap="round"
      />
    {:else if hStyle === 'curly'}
      <g fill={pal.hair}>
        <circle cx={rig.nose.x - headR * 0.55} cy={rig.nose.y - headR * 0.65} r="5.2" />
        <circle cx={rig.nose.x} cy={rig.nose.y - headR * 0.72} r="5.6" />
        <circle cx={rig.nose.x + headR * 0.55} cy={rig.nose.y - headR * 0.65} r="5.2" />
      </g>
    {:else}
      <path
        d={`M ${rig.nose.x - headR * 0.96},${rig.nose.y - 1.5} A ${headR} ${headR} 0 0 1 ${rig.nose.x + headR * 0.96},${rig.nose.y - 1.5} Q ${rig.nose.x + faceDx * 0.4},${rig.nose.y - headR * 0.56} ${rig.nose.x - headR * 0.96},${rig.nose.y - 1.5} Z`}
        fill={pal.hair}
      />
      <path
        d={`M ${rig.nose.x - headR * 0.55},${rig.nose.y - headR * 0.72} Q ${rig.nose.x},${rig.nose.y - headR * 0.96} ${rig.nose.x + headR * 0.55},${rig.nose.y - headR * 0.72}`}
        fill="none"
        stroke={pal.hairHighlight ?? pal.hair}
        stroke-width="1.6"
        opacity="0.34"
        stroke-linecap="round"
      />
    {/if}

    <!-- Sensory-Protective Headphones -->
    {#if pal.headphones}
      <path
        d={`M ${rig.nose.x - headR - 1},${rig.nose.y - 1} A ${headR + 2} ${headR + 2} 0 0 1 ${rig.nose.x + headR + 1},${rig.nose.y - 1}`}
        fill="none"
        stroke="#38bdf8"
        stroke-width="2.8"
      />
      <rect x={rig.nose.x - headR - 4} y={rig.nose.y - 4} width="4.5" height="9" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="1" />
      <rect x={rig.nose.x + headR - 0.5} y={rig.nose.y - 4} width="4.5" height="9" rx="2" fill="#1e293b" stroke="#38bdf8" stroke-width="1" />
    {/if}

    <!-- Blush & Freckles -->
    {#if expr === 'blush'}
      <ellipse cx={rig.nose.x - 6 + faceDx} cy={rig.nose.y + 3.2} rx="2.6" ry="1.4" fill="#fb7185" opacity="0.52" />
      <ellipse cx={rig.nose.x + 6 + faceDx} cy={rig.nose.y + 3.2} rx="2.6" ry="1.4" fill="#fb7185" opacity="0.52" />
    {/if}
    {#if pal.freckles}
      <g fill={pal.skinShade} opacity="0.72">
        <circle cx={rig.nose.x - 6.2 + faceDx} cy={rig.nose.y + 2.8} r="0.7" />
        <circle cx={rig.nose.x - 4.6 + faceDx} cy={rig.nose.y + 3.6} r="0.7" />
        <circle cx={rig.nose.x + 6.2 + faceDx} cy={rig.nose.y + 2.8} r="0.7" />
        <circle cx={rig.nose.x + 4.6 + faceDx} cy={rig.nose.y + 3.6} r="0.7" />
      </g>
    {/if}

    <!-- Eyes & Eyebrows -->
    {#if expr === 'tired'}
      <line
        x1={rig.nose.x - 5.5 + faceDx}
        y1={rig.nose.y + 0.8}
        x2={rig.nose.x - 2.3 + faceDx}
        y2={rig.nose.y + 0.8}
        stroke={pal.eyeColor ?? '#1e293b'}
        stroke-width="1.6"
        stroke-linecap="round"
      />
      <line
        x1={rig.nose.x + 2.3 + faceDx}
        y1={rig.nose.y + 0.8}
        x2={rig.nose.x + 5.5 + faceDx}
        y2={rig.nose.y + 0.8}
        stroke={pal.eyeColor ?? '#1e293b'}
        stroke-width="1.6"
        stroke-linecap="round"
      />
    {:else}
      <circle cx={rig.nose.x - 4 + faceDx} cy={rig.nose.y + 0.5} r="1.7" fill={pal.eyeColor ?? '#1e293b'} />
      <circle cx={rig.nose.x + 4 + faceDx} cy={rig.nose.y + 0.5} r="1.7" fill={pal.eyeColor ?? '#1e293b'} />
      <circle cx={rig.nose.x - 4.4 + faceDx} cy={rig.nose.y - 0.1} r="0.55" fill="#ffffff" opacity="0.75" />
      <circle cx={rig.nose.x + 3.6 + faceDx} cy={rig.nose.y - 0.1} r="0.55" fill="#ffffff" opacity="0.75" />
      {#if expr === 'focused' || expr === 'strained'}
        <line
          x1={rig.nose.x - 6 + faceDx}
          y1={rig.nose.y - 2.8}
          x2={rig.nose.x - 2 + faceDx}
          y2={rig.nose.y - 1.8}
          stroke={pal.hair}
          stroke-width="1.2"
          stroke-linecap="round"
        />
        <line
          x1={rig.nose.x + 6 + faceDx}
          y1={rig.nose.y - 2.8}
          x2={rig.nose.x + 2 + faceDx}
          y2={rig.nose.y - 1.8}
          stroke={pal.hair}
          stroke-width="1.2"
          stroke-linecap="round"
        />
      {:else}
        <line
          x1={rig.nose.x - 5.8 + faceDx}
          y1={rig.nose.y - 2.6}
          x2={rig.nose.x - 2.2 + faceDx}
          y2={rig.nose.y - 2.8}
          stroke={pal.hair}
          stroke-width="1"
          opacity="0.85"
          stroke-linecap="round"
        />
        <line
          x1={rig.nose.x + 2.2 + faceDx}
          y1={rig.nose.y - 2.8}
          x2={rig.nose.x + 5.8 + faceDx}
          y2={rig.nose.y - 2.6}
          stroke={pal.hair}
          stroke-width="1"
          opacity="0.85"
          stroke-linecap="round"
        />
      {/if}
    {/if}

    <!-- Glasses (Round, Square, Cat-Eye) -->
    {#if glStyle === 'round'}
      <circle cx={rig.nose.x - 4.2 + faceDx} cy={rig.nose.y + 0.5} r="3.1" fill="none" stroke="#e2e8f0" stroke-width="1" />
      <circle cx={rig.nose.x + 4.2 + faceDx} cy={rig.nose.y + 0.5} r="3.1" fill="none" stroke="#e2e8f0" stroke-width="1" />
      <line
        x1={rig.nose.x - 1.1 + faceDx}
        y1={rig.nose.y + 0.5}
        x2={rig.nose.x + 1.1 + faceDx}
        y2={rig.nose.y + 0.5}
        stroke="#e2e8f0"
        stroke-width="1"
      />
    {:else if glStyle === 'cat-eye'}
      <path
        d={`M ${rig.nose.x - 7.8 + faceDx} ${rig.nose.y - 2.2} L ${rig.nose.x - 1.4 + faceDx} ${rig.nose.y - 1.2} L ${rig.nose.x - 2.2 + faceDx} ${rig.nose.y + 2.4} Q ${rig.nose.x - 5.2 + faceDx} ${rig.nose.y + 2.8} ${rig.nose.x - 7.8 + faceDx} ${rig.nose.y - 2.2} Z`}
        fill="none"
        stroke="#f5b942"
        stroke-width="1"
      />
      <path
        d={`M ${rig.nose.x + 7.8 + faceDx} ${rig.nose.y - 2.2} L ${rig.nose.x + 1.4 + faceDx} ${rig.nose.y - 1.2} L ${rig.nose.x + 2.2 + faceDx} ${rig.nose.y + 2.4} Q ${rig.nose.x + 5.2 + faceDx} ${rig.nose.y + 2.8} ${rig.nose.x + 7.8 + faceDx} ${rig.nose.y - 2.2} Z`}
        fill="none"
        stroke="#f5b942"
        stroke-width="1"
      />
      <line x1={rig.nose.x - 1.4 + faceDx} y1={rig.nose.y - 1} x2={rig.nose.x + 1.4 + faceDx} y2={rig.nose.y - 1} stroke="#f5b942" stroke-width="1" />
    {:else if glStyle !== 'none'}
      <rect x={rig.nose.x - 7.5 + faceDx} y={rig.nose.y - 2.2} width="6.2" height="5" rx="1.4" fill="none" stroke="#e2e8f0" stroke-width="1" />
      <rect x={rig.nose.x + 1.3 + faceDx} y={rig.nose.y - 2.2} width="6.2" height="5" rx="1.4" fill="none" stroke="#e2e8f0" stroke-width="1" />
      <line
        x1={rig.nose.x - 1.3 + faceDx}
        y1={rig.nose.y + 0.2}
        x2={rig.nose.x + 1.3 + faceDx}
        y2={rig.nose.y + 0.2}
        stroke="#e2e8f0"
        stroke-width="1"
      />
    {/if}

    <!-- Facial Hair Overlay -->
    {#if pal.facialHair === 'stubble'}
      <path
        d={`M ${rig.nose.x - 6.8 + faceDx} ${rig.nose.y + 6.5} Q ${rig.nose.x + faceDx} ${rig.nose.y + 13} ${rig.nose.x + 6.8 + faceDx} ${rig.nose.y + 6.5}`}
        fill="none"
        stroke={pal.hair}
        stroke-width="2"
        stroke-dasharray="1.2 1.4"
        opacity="0.58"
      />
    {:else if pal.facialHair === 'mustache'}
      <path
        d={`M ${rig.nose.x - 4.8 + faceDx} ${rig.nose.y + 4.4} Q ${rig.nose.x + faceDx} ${rig.nose.y + 2.8} ${rig.nose.x + 4.8 + faceDx} ${rig.nose.y + 4.4}`}
        fill="none"
        stroke={pal.hair}
        stroke-width="2"
        stroke-linecap="round"
      />
    {:else if pal.facialHair === 'goatee'}
      <path
        d={`M ${rig.nose.x - 4.2 + faceDx} ${rig.nose.y + 7.2} Q ${rig.nose.x + faceDx} ${rig.nose.y + 13.8} ${rig.nose.x + 4.2 + faceDx} ${rig.nose.y + 7.2} Z`}
        fill={pal.hair}
        opacity="0.88"
      />
    {:else if pal.facialHair === 'full-beard'}
      <path
        d={`M ${rig.nose.x - headR * 0.78 + faceDx} ${rig.nose.y + 3.8} Q ${rig.nose.x + faceDx} ${rig.nose.y + headR * 1.28} ${rig.nose.x + headR * 0.78 + faceDx} ${rig.nose.y + 3.8} Q ${rig.nose.x + faceDx} ${rig.nose.y + 8.6} ${rig.nose.x - headR * 0.78 + faceDx} ${rig.nose.y + 3.8} Z`}
        fill={pal.hair}
        opacity="0.92"
      />
    {/if}

    <!-- Mouth Expression -->
    {#if expr === 'happy' || expr === 'blush'}
      <path
        d={`M ${rig.nose.x - 3.6 + faceDx} ${rig.nose.y + 4.8} Q ${rig.nose.x + faceDx} ${rig.nose.y + 8.2} ${rig.nose.x + 3.6 + faceDx} ${rig.nose.y + 4.8}`}
        fill="none"
        stroke="#475569"
        stroke-width="1.35"
        stroke-linecap="round"
      />
    {:else if expr === 'strained' || expr === 'tired'}
      <path
        d={`M ${rig.nose.x - 2.8 + faceDx} ${rig.nose.y + 6} Q ${rig.nose.x + faceDx} ${rig.nose.y + 5.2} ${rig.nose.x + 2.8 + faceDx} ${rig.nose.y + 6}`}
        fill="none"
        stroke="#475569"
        stroke-width="1.2"
        stroke-linecap="round"
      />
    {:else}
      <path
        d={`M ${rig.nose.x - 3 + faceDx} ${rig.nose.y + 5.2} Q ${rig.nose.x + faceDx} ${rig.nose.y + 7.2} ${rig.nose.x + 3 + faceDx} ${rig.nose.y + 5.2}`}
        fill="none"
        stroke="#475569"
        stroke-width="1.2"
        stroke-linecap="round"
      />
    {/if}

    <!-- Effort Sweat Droplet -->
    {#if pal.sweat}
      <path
        d={`M ${rig.nose.x + headR - 2} ${rig.nose.y - 7} Q ${rig.nose.x + headR + 1} ${rig.nose.y - 2} ${rig.nose.x + headR - 2} ${rig.nose.y - 1} Q ${rig.nose.x + headR - 5} ${rig.nose.y - 2} ${rig.nose.x + headR - 2} ${rig.nose.y - 7} Z`}
        fill="#7dd3fc"
        opacity="0.85"
      />
    {/if}

    <!-- Front Limbs (Near Leg & Near Arm, Tapered Anatomical Silhouettes) -->
    <path
      d={limbPath(rig.lHip, rig.lKn, thighR, kneeR)}
      fill={isUnclothed ? pal.skin : isShorts || isSkirtOrDress ? (pal.bottomShade ?? pal.bottom) : pal.bottom}
    />
    {#if isShorts}
      {@const lShortMid = lerpPt(rig.lHip, rig.lKn, 0.56)}
      <path d={limbPath(rig.lHip, lShortMid, thighR + 0.5, kneeR + 0.4)} fill={pal.bottom} />
      <path d={limbPath(lShortMid, rig.lKn, kneeR + 0.2, kneeR)} fill={pal.skin} />
    {/if}
    <path d={limbPath(rig.lKn, rig.lAn, kneeR, ankleR)} fill={isUnclothed || isShorts || isSkirtOrDress ? pal.skin : pal.bottom} />
    {#if !isUnclothed}
      {#if sStyle === 'boots'}
        {@const lBootTop = lerpPt(rig.lKn, rig.lAn, 0.74)}
        <path d={limbPath(lBootTop, rig.lAn, ankleR + 1.2, ankleR + 1.4)} fill={pal.shoes} />
        <ellipse cx={rig.lAn.x + 3.6} cy={rig.lAn.y + 3} rx="9.2" ry="4.8" fill={pal.shoes} stroke="rgba(15,23,42,0.5)" stroke-width="1" />
      {:else if sStyle === 'sandals'}
        <ellipse cx={rig.lAn.x + 3} cy={rig.lAn.y + 3.5} rx="8.6" ry="3.3" fill={pal.shoes} stroke="rgba(15,23,42,0.4)" stroke-width="1" />
        <ellipse cx={rig.lAn.x + 1.2} cy={rig.lAn.y + 1} rx="4.2" ry="2.3" fill={pal.skin} />
      {:else}
        <ellipse cx={rig.lAn.x + 3.5} cy={rig.lAn.y + 3} rx="9" ry="4.6" fill={pal.shoes} stroke="rgba(15,23,42,0.45)" stroke-width="1" />
      {/if}
    {:else}
      <ellipse cx={rig.lAn.x + 2.4} cy={rig.lAn.y + 2.5} rx="7.6" ry="3.6" fill={pal.skin} />
    {/if}

    <path d={limbPath(rig.lSh, rig.lEl, armUpperR, armMidR)} fill={`url(#${skinGradId})`} />
    {#if sleeveRatio > 0}
      {@const lSlEnd = lerpPt(rig.lSh, rig.lEl, Math.min(1, sleeveRatio))}
      <path d={limbPath(rig.lSh, lSlEnd, armUpperR + 1, armMidR + 0.8)} fill={pal.top} />
      {#if sleeveRatio > 0.7}
        {@const lForeEnd = lerpPt(rig.lEl, rig.lWr, 0.72)}
        <path d={limbPath(rig.lEl, lForeEnd, armMidR + 0.8, armWristR + 0.9)} fill={pal.top} />
      {/if}
    {/if}
    <path d={limbPath(rig.lEl, rig.lWr, armMidR, armWristR)} fill={`url(#${skinGradId})`} />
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
    <circle
      cx={rig.lWr.x}
      cy={rig.lWr.y}
      r={gloved ? 9 : 4.8 * bScale}
      fill={gloved ? '#ef4444' : pal.skin}
      stroke={gloved ? '#fef2f2' : 'rgba(15,23,42,0.35)'}
      stroke-width="1.2"
    />

    {@render customLayersSlot(pal.customBodyLayers, 'accessory', tg, rig)}

    <!-- Optional Subtle Name Badge above actor when multiple actors share the stage -->
    {#if tagLabel}
      <g transform={`translate(${rig.nose.x} ${Math.max(14, rig.nose.y - headR - 14)})`}>
        <rect x="-34" y="-8" width="68" height="14" rx="7" fill="rgba(15,23,42,0.78)" stroke="rgba(255,255,255,0.16)" stroke-width="0.8" />
        <text x="0" y="2" text-anchor="middle" fill="#e2e8f0" font-size="7.5" font-weight="700">{tagLabel.slice(0, 14)}</text>
      </g>
    {/if}
  </g>
{/snippet}

<svg viewBox={svgViewBox} class="pr-svg" class:theater class:studio={studioMode} role="img" aria-label="Animated 2D rigged character stage">
  <defs>
    <radialGradient id="{uid}-spot" cx="50%" cy="18%" r="72%">
      <stop offset="0%" stop-color={accent} stop-opacity={propActive ? '0.3' : '0.18'} />
      <stop offset="68%" stop-color="#131c2e" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#090e1a" stop-opacity="0.92" />
    </radialGradient>
    <linearGradient id="{uid}-floor" x1="0" y1="164" x2="0" y2={H} gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color={isWarmRoom ? '#3b3026' : isDojo ? '#3b2f24' : '#1e293b'} />
      <stop offset="100%" stop-color={isWarmRoom ? '#1d1712' : isDojo ? '#1c1611' : '#0b1120'} />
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

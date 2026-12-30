<script lang="ts">
  import { onDestroy } from 'svelte';
  import { BUILTIN_POSES, MAX_SINK_DISHES, characterRigPaletteOf, interpolatePose, resolveStationAsset } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityFigure from './ActivityFigure.svelte';

  let {
    dirtyCount,
    hasDishwasher = false,
    inStage = false,
    onScrubComplete,
    onQuickWash,
  }: {
    dirtyCount: number;
    hasDishwasher?: boolean;
    inStage?: boolean;
    onScrubComplete: () => void;
    onQuickWash: () => void;
  } = $props();

  interface StainSpot {
    id: number;
    x: number;
    y: number;
    r: number;
    color: string;
    dirt: number; // 100 -> 0
  }

  let muted = $state(foley.muted);
  const offFoley = foley.subscribe(() => (muted = foley.muted));
  onDestroy(() => offFoley());

  let cleanedCount = $state(0);
  let rinsing = $state(false);
  let pointerDown = $state(false);
  let sponge = $state({ x: 188, y: 126 });
  let bubbles = $state<{ id: number; x: number; y: number; r: number }[]>([]);
  let bubbleSeq = 0;
  let lastScrubSound = 0;
  let svgEl: SVGSVGElement | undefined = $state();
  let showRig = $state(false);
  const sinkPalette = $derived.by(() => {
    session.version;
    const g = session.game;
    return characterRigPaletteOf(g, g?.player.id, 'kitchen');
  });
  const sinkPose = $derived(
    interpolatePose(BUILTIN_POSES['sink-scrub'], BUILTIN_POSES['cook-prep'], pointerDown ? ((sponge.x - 76) / 232) * 0.45 : 0.1),
  );
  const sinkBackdrop = $derived.by(() => {
    const a = resolveStationAsset('kitchen-sink');
    return a.generated ? a.url : null;
  });

  function makeStains(seed: number): StainSpot[] {
    const palette = ['#b45309', '#dc2626', '#92400e', '#ca8a04'];
    const base: [number, number, number][] = [
      [148, 118, 17],
      [212, 108, 16],
      [182, 146, 18],
    ];
    return base.map(([bx, by, r], i) => ({
      id: seed * 10 + i,
      x: bx + (((seed * 17 + i * 29) % 19) - 9),
      y: by + (((seed * 13 + i * 23) % 15) - 7),
      r,
      color: palette[(seed + i) % palette.length]!,
      dirt: 100,
    }));
  }

  let stains = $state<StainSpot[]>(makeStains(1));
  let totalTarget = $state(0);

  $effect(() => {
    const n = Math.max(0, Math.min(MAX_SINK_DISHES, dirtyCount));
    if (n !== totalTarget) {
      totalTarget = n;
      cleanedCount = 0;
      rinsing = false;
      stains = makeStains(n + 1);
      bubbles = [];
    }
  });

  const allScrubbed = $derived(stains.every((s) => s.dirt <= 0));
  const remaining = $derived(Math.max(0, totalTarget - cleanedCount));

  function scrubAt(x: number, y: number, power = 38) {
    if (rinsing || totalTarget === 0) return;
    sponge = { x: Math.max(76, Math.min(308, x)), y: Math.max(74, Math.min(176, y)) };

    let hit = false;
    const next = stains.map((s) => {
      if (s.dirt <= 0) return s;
      const dist = Math.hypot(s.x - x, s.y - y);
      if (dist <= s.r + 28) {
        hit = true;
        return { ...s, dirt: Math.max(0, s.dirt - power) };
      }
      return s;
    });

    if (hit) {
      stains = next;
      const now = performance.now();
      if (now - lastScrubSound > 110) {
        lastScrubSound = now;
        foley.playScrub();
      }
      const nextBubbles = [
        ...bubbles.slice(-14),
        { id: ++bubbleSeq, x: x + (Math.random() - 0.5) * 22, y: y + (Math.random() - 0.5) * 18, r: 4 + Math.random() * 5 },
      ];
      bubbles = nextBubbles;
    }
  }

  function svgPoint(e: PointerEvent): { x: number; y: number } | null {
    if (!svgEl) return null;
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * 520,
      y: ((e.clientY - rect.top) / rect.height) * 204,
    };
  }

  function onPointerDown(e: PointerEvent) {
    pointerDown = true;
    try {
      (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
    } catch {
      /* ignore capture errors on synthetic events */
    }
    const pt = svgPoint(e);
    if (pt) scrubAt(pt.x, pt.y, 48);
  }

  function onPointerMove(e: PointerEvent) {
    if (!pointerDown) return;
    const pt = svgPoint(e);
    if (pt) scrubAt(pt.x, pt.y, 26);
  }

  function scrubNextSpot() {
    if (allScrubbed) {
      rinseCurrentDish();
      return;
    }
    const target = stains.find((s) => s.dirt > 0);
    if (!target) return;
    scrubAt(target.x, target.y, 55);
  }

  function rinseCurrentDish() {
    if (!allScrubbed || rinsing || totalTarget === 0) return;
    rinsing = true;
    foley.playSplash();
    setTimeout(() => {
      const nextClean = cleanedCount + 1;
      cleanedCount = nextClean;
      bubbles = [];
      rinsing = false;
      if (nextClean >= totalTarget) {
        foley.playSuccess();
        setTimeout(() => onScrubComplete(), 220);
      } else {
        stains = makeStains(nextClean + 2);
      }
    }, 340);
  }

  function onKey(e: KeyboardEvent) {
    if (e.code === 'Space') {
      e.preventDefault();
      if (allScrubbed) rinseCurrentDish();
      else scrubNextSpot();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="sink-card" class:in-world={ui.stageInWorld} role="region" aria-label="Interactive Kitchen Sink">
  <div class="sink-top">
    <div>
      <span class="sink-kicker">Mindful Wash · 5m · −12 Stress · +4 Hygiene · Sparkling Kitchen (+10% next meal)</span>
      {#if !inStage}
        <h4>Kitchen Sink &amp; Drying Rack</h4>
      {/if}
      <p class="muted">
        {#if totalTarget === 0}
          Spotless stainless basin — zero dirty dishes waiting.
        {:else if allScrubbed}
          Dish {cleanedCount + 1} of {totalTarget} is sudsy clean — rinse it under the warm tap!
        {:else}
          Rub the soapy sponge across the grease spots on Dish {cleanedCount + 1} of {totalTarget} (or press Space).
        {/if}
      </p>
    </div>
    <div class="sink-head-right">
      <button type="button" class="icon-btn" aria-pressed={showRig} onclick={() => (showRig = !showRig)} title="Toggle OpenPose 2D skeleton template">
        Rig
      </button>
      <button type="button" class="icon-btn" aria-pressed={muted} onclick={() => foley.toggleMute()}>
        {muted ? '🔇 Muted' : '🔊 Sound'}
      </button>
      <span class="sink-pill" class:warn={remaining >= 4}>{remaining} / {totalTarget} left</span>
    </div>
  </div>

  <div class="sink-rig-banner">
    <ActivityFigure
      pose={sinkPose}
      poseAssetId="pose.sink-scrub"
      palette={sinkPalette}
      prop="sink"
      propValue={totalTarget ? cleanedCount / totalTarget : 1}
      propActive={allScrubbed || rinsing}
      accent="#38bdf8"
      showSkeleton={showRig}
      stationBackdrop={sinkBackdrop}
      theater={inStage}
    />
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <svg
    bind:this={svgEl}
    viewBox={ui.stageInWorld ? '28 68 322 122' : '0 0 520 204'}
    class="sink-svg"
    role="img"
    aria-label={`Kitchen sink with ${remaining} dirty dishes remaining`}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={() => (pointerDown = false)}
    onpointerleave={() => (pointerDown = false)}
  >
    <defs>
      <linearGradient id="sk-steel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#334155" />
        <stop offset="100%" stop-color="#1e293b" />
      </linearGradient>
      <linearGradient id="sk-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.42" />
        <stop offset="100%" stop-color="#0284c7" stop-opacity="0.56" />
      </linearGradient>
    </defs>

    <!-- Countertop & backsplash -->
    <rect width="520" height="204" rx="14" fill="#181e2c" />
    {#if sinkBackdrop}
      <image href={sinkBackdrop} x="0" y="0" width="520" height="204" preserveAspectRatio="xMidYMid slice" opacity="0.34" />
    {/if}
    <rect x="0" y="56" width="520" height="148" fill="#232a3a" opacity={sinkBackdrop ? 0.72 : 1} />
    <line x1="0" y1="56" x2="520" y2="56" stroke="#3c465d" stroke-width="2" />

    <!-- Brushed Chrome Faucet -->
    <path d="M174,60 V28 C174,14 206,14 206,28 V40" fill="none" stroke="#cbd5e1" stroke-width="7.5" stroke-linecap="round" />
    <rect x="163" y="54" width="22" height="8" rx="3" fill="#94a3b8" />
    {#if rinsing || allScrubbed}
      <line
        x1="206"
        y1="42"
        x2="206"
        y2={rinsing ? 156 : 108}
        stroke="#7dd3fc"
        stroke-width={rinsing ? 7 : 4}
        stroke-dasharray={rinsing ? '10 4' : '6 4'}
        opacity={rinsing ? 0.92 : 0.65}
      />
    {/if}

    <!-- Stainless Steel Basin -->
    <rect x="28" y="68" width="322" height="122" rx="14" fill="url(#sk-steel)" stroke="#64748b" stroke-width="2.5" />
    {#if remaining > 0}
      <rect x="36" y="88" width="306" height="94" rx="10" fill="url(#sk-water)" />
      <!-- Close-up active ceramic plate -->
      <g transform={`translate(188, ${rinsing ? 124 : 132})`}>
        <ellipse cx="0" cy="4" rx="94" ry="44" fill="#0f172a" opacity="0.25" />
        <ellipse
          cx="0"
          cy="0"
          rx="92"
          ry="42"
          fill={allScrubbed ? '#f8fafc' : '#ece7dc'}
          stroke={rinsing ? '#38bdf8' : allScrubbed ? '#4ade80' : '#cbd5e1'}
          stroke-width="3"
        />
        <ellipse cx="0" cy="0" rx="64" ry="27" fill="none" stroke="#cbd5e1" stroke-width="1.5" />
        {#if allScrubbed && !rinsing}
          <text x="0" y="5" text-anchor="middle" fill="#0284c7" font-size="12" font-weight="700">✦ Ready to rinse!</text>
        {/if}
      </g>

      <!-- Interactive grease & sauce smudges (fade as scrubbed!) -->
      {#each stains as st (st.id)}
        {#if st.dirt > 0}
          <g transform={`translate(${st.x}, ${st.y})`} opacity={Math.max(0.15, st.dirt / 100)}>
            <ellipse cx="0" cy="0" rx={st.r} ry={st.r * 0.62} fill={st.color} />
            <circle cx={st.r * 0.35} cy={-3} r={st.r * 0.35} fill={st.color} opacity="0.8" />
          </g>
        {/if}
      {/each}

      <!-- Live foam bubbles -->
      {#each bubbles as b (b.id)}
        <circle cx={b.x} cy={b.y} r={b.r} fill="#f0f9ff" stroke="#bae6fd" stroke-width="1" opacity="0.88" />
      {/each}

      <!-- Tactile Yellow & Green Scrub Sponge -->
      {#if !rinsing && !allScrubbed}
        <g transform={`translate(${sponge.x}, ${sponge.y})`} class="sponge">
          <rect x="-20" y="-12" width="40" height="22" rx="6" fill="#facc15" stroke="#ca8a04" stroke-width="2" />
          <rect x="-20" y="-12" width="40" height="7" rx="4" fill="#16a34a" />
          <circle cx="-8" cy="2" r="2" fill="#ca8a04" opacity="0.6" />
          <circle cx="4" cy="4" r="2.2" fill="#ca8a04" opacity="0.6" />
          <circle cx="11" cy="0" r="1.8" fill="#ca8a04" opacity="0.6" />
        </g>
      {/if}
    {:else}
      <circle cx="188" cy="128" r="12" fill="#0f172a" stroke="#64748b" stroke-width="2" />
      <text x="188" y="164" text-anchor="middle" fill="#86efac" font-size="13" font-weight="700">✦ Gleaming &amp; Sparkling Kitchen ready!</text>
    {/if}

    <!-- Drying Rack on the right -->
    <rect x="366" y="74" width="134" height="112" rx="10" fill="#171d29" stroke="#475569" stroke-width="2" />
    <text x="433" y="93" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="700">
      Drying Rack ({cleanedCount}/{totalTarget})
    </text>
    {#each Array.from({ length: cleanedCount }) as _, ci (ci)}
      <g transform={`translate(${384 + ci * 18}, 138)`}>
        <ellipse cx="0" cy="0" rx="8" ry="28" fill="#f1f5f9" stroke="#38bdf8" stroke-width="2" />
        <path d="M-2,-16 L2,-12 M2,-16 L-2,-12" stroke="#38bdf8" stroke-width="1.5" />
      </g>
    {/each}
  </svg>

  {#if remaining > 0}
    <div class="sink-actions">
      {#if allScrubbed}
        <button type="button" class="primary" disabled={rinsing} onclick={rinseCurrentDish}>
          {rinsing ? 'Rinsing…' : `Rinse Dish ${cleanedCount + 1} Under Warm Tap (Space)`}
        </button>
      {:else}
        <button type="button" class="primary" onclick={scrubNextSpot}> Scrub Spot (or Drag Sponge · Space) </button>
      {/if}
      <button type="button" class="link-btn" onclick={onQuickWash}>
        {hasDishwasher ? 'Load Dishwasher (2m)' : 'Quick wash all instead (10m)'}
      </button>
    </div>
  {/if}
</div>

<style>
  /* In the world: the character does the washing, so only the plate and the controls remain. */
  .in-world.sink-card {
    padding: 0;
    border: 0;
    background: none;
  }
  .in-world .sink-kicker,
  .in-world .icon-btn,
  .in-world .sink-rig-banner {
    display: none;
  }
  .in-world .sink-svg {
    max-height: 9rem;
  }
  .sink-card {
    border: 1px solid color-mix(in srgb, var(--sodium) 45%, var(--line));
    background: var(--raised);
    border-radius: 14px;
    padding: 0.65rem 0.72rem;
    display: grid;
    gap: 0.5rem;
    max-width: 100%;
    overflow: hidden;
  }
  .sink-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  .sink-kicker {
    display: block;
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--good);
    margin-bottom: 0.15rem;
  }
  .sink-top h4 {
    margin: 0;
    font-size: 0.98rem;
  }
  .sink-head-right {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .icon-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 8px;
    padding: 0.24rem 0.52rem;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .muted {
    margin: 0.16rem 0 0;
    font-size: var(--t-xs);
    color: var(--ink-dim);
  }
  .sink-pill {
    font-size: var(--t-xs);
    padding: 0.22rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-weight: 700;
  }
  .sink-pill.warn {
    border-color: var(--bad, #f87171);
    color: var(--bad, #fca5a5);
  }
  .sink-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 225px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--line) 80%, #64748b);
    background: #181e2c;
    touch-action: none;
    user-select: none;
    cursor: grab;
  }
  .sink-svg:active {
    cursor: grabbing;
  }
  .sponge {
    pointer-events: none;
  }
  .sink-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  button.primary {
    background: var(--sodium);
    color: #171b24;
    border: 0;
    border-radius: 9px;
    padding: 0.52rem 1rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .link-btn {
    background: none;
    border: 0;
    color: var(--muted);
    font-size: var(--t-xs);
    text-decoration: underline;
    cursor: pointer;
    padding: 0.25rem 0.35rem;
  }
  .link-btn:hover {
    color: var(--paper);
  }
  .sink-rig-banner {
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.1);
    max-height: 126px;
    background: #0b101b;
  }
  .sink-rig-banner :global(.pr-svg) {
    max-height: 126px;
  }
  .sink-card :is(button):focus-visible {
    outline: 2px solid #38bdf8;
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .sink-card {
      padding: 0.5rem;
    }
    .sink-actions {
      justify-content: stretch;
    }
    .sink-actions button {
      flex: 1 1 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sink-card * {
      transition: none;
      animation: none;
    }
  }
</style>

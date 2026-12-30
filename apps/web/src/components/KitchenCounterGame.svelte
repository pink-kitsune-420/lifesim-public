<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { RecipeDef } from '@lifesim/engine';
  import { BUILTIN_POSES, HOUSE_SPICES, characterRigPaletteOf, interpolatePose, resolveRecipeAsset, resolveStationAsset } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityFigure from './ActivityFigure.svelte';

  export interface CounterIngredient {
    id: string;
    label: string;
    color: string;
    accent: string;
  }

  let {
    recipe,
    ingredients,
    sweetHalf = 16,
    inStage = false,
    onFinish,
    onSkipAuto,
    onCancel,
  }: {
    recipe: RecipeDef;
    ingredients: CounterIngredient[];
    sweetHalf?: number;
    inStage?: boolean;
    onFinish: (score: number, garnishLabel: string) => void;
    onSkipAuto: () => void;
    onCancel: () => void;
  } = $props();

  type CookMethod = 'skillet' | 'simmer' | 'bake';

  const method = $derived.by<CookMethod>(() => {
    const hay = `${recipe.id} ${recipe.label} ${recipe.category ?? ''} ${(recipe.tags ?? []).join(' ')} ${recipe.appliance ?? ''}`.toLowerCase();
    if (/oats|porridge|soup|stew|ramen|noodle|pasta|rice|curry|broth|tea|chai|coffee|slow-cooker|kettle/.test(hay)) return 'simmer';
    if (/toast|bake|muffin|cake|cookie|bread|roast|oven|air-fryer|pastry|waffle|sourdough/.test(hay)) return 'bake';
    return 'skillet';
  });

  const isSweet = $derived.by(() => {
    const hay = `${recipe.id} ${recipe.label} ${recipe.category ?? ''} ${ingredients.map((i) => i.id).join(' ')}`.toLowerCase();
    return /baking|sweet|oats|honey|berr|chocolate|pancake|muffin|cake|cinnamon|banana|jam/.test(hay);
  });

  const displayIngredients = $derived.by<CounterIngredient[]>(() => {
    const base = ingredients.length ? ingredients.slice(0, 4) : [{ id: 'main', label: recipe.label, color: '#e2a452', accent: '#fde68a' }];
    if (recipe.appliance === 'appliance:kettle' && base.length === 1) {
      return [...base, { id: '_kettle-water', label: 'Boiling Water', color: '#38bdf8', accent: '#bae6fd' }];
    }
    return base;
  });

  const stationArt = $derived.by(() => {
    const a = resolveStationAsset(`kitchen-${method}`);
    return a.generated ? a.url : null;
  });

  // Floating tactile popup feedback ("Crisp Chop!", "Tossed!", "Golden Sizzle!")
  let popCue = $state('');
  let popSeq = 0;
  function showPop(text: string) {
    popCue = text;
    const seq = ++popSeq;
    setTimeout(() => {
      if (popSeq === seq) popCue = '';
    }, 680);
  }

  let step = $state<1 | 2 | 3>(1);
  let muted = $state(foley.muted);
  const offFoley = foley.subscribe(() => (muted = foley.muted));

  // Stage 1: Interactive Prep (Slice / Measure & Add / Season)
  let prepped = $state<boolean[]>([]);
  let lastPrepAt = 0;
  let prepRhythmHits = $state(0);
  let prepScore = $state(0);
  let prepFeedback = $state('');
  let slicingPointerDown = false;

  $effect(() => {
    const n = displayIngredients.length;
    if (prepped.length !== n) {
      prepped = Array.from({ length: n }, () => false);
      prepRhythmHits = 0;
    }
  });

  // Stage 2: Live Heat & Stir / Golden-Crust Simulation
  let flame = $state<'low' | 'med' | 'high'>('med');
  let temp = $state(42); // 0..100
  let doneness = $state(0); // 0..100
  let inZoneSamples = 0;
  let totalSamples = 0;
  let tossAnim = $state(0); // 0..1 visual toss/stir impulse
  let heatScore = $state(0);
  let heatFeedback = $state('');
  let heatDone = $state(false);
  let phaseTime = $state(0);
  let rafId = 0;

  // Stage 3: Recipe-Matched Finishing Touch
  let pickedGarnish = $state<string | null>(null);

  const zoneLow = $derived(Math.max(38, 66 - sweetHalf));
  const zoneHigh = $derived(Math.min(88, 66 + sweetHalf));
  const inSweetZone = $derived(temp >= zoneLow && temp <= zoneHigh);
  const tooHot = $derived(temp > zoneHigh);

  const finishes = $derived(HOUSE_SPICES.filter((s) => Boolean(s.sweet) === isSweet));

  function stopAnim() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  onDestroy(() => {
    stopAnim();
    offFoley();
  });

  // ---- Stage 1 Interaction ----
  function prepIndex(idx: number) {
    if (step !== 1 || idx < 0 || idx >= prepped.length || prepped[idx]) return;
    const now = performance.now();
    if (lastPrepAt > 0) {
      const gap = now - lastPrepAt;
      if (gap >= 140 && gap <= 950) prepRhythmHits += 1;
    }
    lastPrepAt = now;

    if (method === 'simmer') {
      foley.playBubble();
      showPop('Splash!');
    } else {
      foley.playChop();
      showPop(prepRhythmHits > 0 ? 'Crisp Rhythm!' : 'Chop!');
    }

    const next = prepped.slice();
    next[idx] = true;
    prepped = next;

    const doneCount = next.filter(Boolean).length;
    if (doneCount >= next.length) {
      const rhythmBonus = Math.min(14, prepRhythmHits * 5);
      prepScore = Math.min(100, 84 + rhythmBonus);
      prepFeedback =
        method === 'simmer'
          ? 'Perfectly layered in the pot!'
          : method === 'bake'
            ? 'Evenly prepped & seasoned!'
            : prepScore >= 94
              ? 'Crisp chef knife work!'
              : 'Clean, even prep!';
      setTimeout(() => {
        step = 2;
        startHeatLoop();
      }, 360);
    }
  }

  function prepNext() {
    const idx = prepped.findIndex((p) => !p);
    if (idx >= 0) prepIndex(idx);
  }

  // ---- Stage 2 Live Heat & Stir Loop ----
  function startHeatLoop() {
    stopAnim();
    temp = method === 'bake' ? 28 : 44;
    doneness = 0;
    inZoneSamples = 0;
    totalSamples = 0;
    heatDone = false;
    heatFeedback = '';
    let prev = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        prev = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.08, (now - prev) / 1000);
      prev = now;
      phaseTime += dt;
      tossAnim = Math.max(0, tossAnim - dt * 3.5);

      if (method === 'bake') {
        // Golden-crust baking progression: watch color brown from 0 -> 100, pull at 74..94!
        const rate = flame === 'high' ? 21 : flame === 'med' ? 14.5 : 9.5;
        doneness = Math.min(110, doneness + rate * dt);
        temp = Math.min(100, 35 + doneness * 0.65);
        if (doneness >= 108) {
          finishBake();
          return;
        }
      } else {
        // Live skillet / simmer thermal balance
        const heatRise = flame === 'high' ? 23 : flame === 'med' ? 12.5 : 3.5;
        const passiveCool = temp > 35 ? (temp - 35) * 0.14 : 0;
        temp = Math.max(20, Math.min(100, temp + (heatRise - passiveCool) * dt));

        const cookRate = temp >= zoneLow && temp <= zoneHigh ? 21 : temp > zoneHigh ? 24 : 11;
        doneness = Math.min(100, doneness + cookRate * dt);
        totalSamples += 1;
        if (temp >= zoneLow && temp <= zoneHigh) inZoneSamples += 1;

        if (doneness >= 100) {
          finishStovetop();
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stirOrToss() {
    if (step !== 2 || heatDone) return;
    if (method === 'bake') {
      finishBake();
      return;
    }
    tossAnim = 1;
    showPop(inSweetZone ? 'Golden Sizzle!' : method === 'simmer' ? 'Stirred!' : 'Tossed!');
    // Stirring cools & evens heat toward the golden zone and speeds even cooking!
    if (temp > zoneHigh - 4) temp = Math.max(zoneLow + 4, temp - 15);
    else if (temp < zoneLow) temp = Math.min(zoneLow + 8, temp + 8);
    else {
      temp = Math.max(zoneLow + 3, temp - 6);
      inZoneSamples += 8;
      totalSamples += 8;
    }
    doneness = Math.min(100, doneness + 7);
    if (method === 'simmer') foley.playBubble();
    else foley.playSizzle(0.18);
  }

  function finishStovetop() {
    if (heatDone) return;
    heatDone = true;
    stopAnim();
    const ratio = totalSamples > 0 ? inZoneSamples / totalSamples : 0.75;
    heatScore = Math.max(40, Math.min(100, Math.round(52 + ratio * 48)));
    heatFeedback =
      heatScore >= 90
        ? method === 'simmer'
          ? 'Velvety, aromatic simmer!'
          : 'Golden restaurant sear!'
        : heatScore >= 75
          ? 'Even heat & great aroma!'
          : 'A touch uneven, still tasty';
    foley.playSuccess();
    setTimeout(() => {
      step = 3;
    }, 420);
  }

  function finishBake() {
    if (heatDone) return;
    heatDone = true;
    stopAnim();
    // Sweet spot: 72..94% browning
    if (doneness >= 74 && doneness <= 92) heatScore = 98;
    else if (doneness >= 64 && doneness <= 98) heatScore = 86;
    else if (doneness > 98) heatScore = Math.max(38, Math.round(80 - (doneness - 98) * 3.5));
    else heatScore = Math.max(48, Math.round(52 + (doneness / 74) * 34));
    heatFeedback =
      heatScore >= 92
        ? 'Crisp golden crust!'
        : heatScore >= 80
          ? 'Warm & nicely toasted!'
          : doneness > 98
            ? 'A little over-browned'
            : 'Lightly warmed';
    foley.playSuccess();
    setTimeout(() => {
      step = 3;
    }, 420);
  }

  function pickGarnish(id: string, label: string, bonus: number) {
    if (pickedGarnish) return;
    stopAnim();
    pickedGarnish = id;
    foley.playSuccess();
    const total = Math.max(35, Math.min(100, Math.round(prepScore * 0.42 + heatScore * 0.48 + bonus)));
    setTimeout(() => onFinish(total, label), 240);
  }

  function onKey(e: KeyboardEvent) {
    if (e.code === 'Space') {
      e.preventDefault();
      if (step === 1) prepNext();
      else if (step === 2) stirOrToss();
    } else if (step === 2 && (e.key === '1' || e.key === '2' || e.key === '3')) {
      flame = e.key === '1' ? 'low' : e.key === '2' ? 'med' : 'high';
    }
  }

  const flameScale = $derived((flame === 'high' ? 1.18 : flame === 'med' ? 0.92 : 0.62) + Math.sin(phaseTime * 12) * 0.08);
  const cookBrowning = $derived(Math.min(1, doneness / 100));
  const prepCount = $derived(prepped.filter(Boolean).length);
  const step1Title = $derived(
    method === 'simmer'
      ? '1. Prep Pot — Layer Ingredients'
      : method === 'bake'
        ? '1. Baking Tray — Arrange & Season'
        : '1. Butcher Block — Slice & Prep',
  );
  const step2Title = $derived(
    method === 'simmer'
      ? '2. Saucepan — Simmer & Stir'
      : method === 'bake'
        ? '2. Warm Oven — Watch the Golden Crust'
        : '2. Cast-Iron Skillet — Heat & Toss',
  );
  let showRig = $state(false);
  const rigPalette = $derived.by(() => {
    session.version;
    const g = session.game;
    return characterRigPaletteOf(g, g?.player.id, 'kitchen');
  });
  const chefPose = $derived(
    interpolatePose(
      BUILTIN_POSES['cook-prep'],
      BUILTIN_POSES['cook-sear'],
      step === 2 ? Math.min(1, 0.35 + tossAnim * 0.65) : step === 3 ? 0.85 : (prepCount / Math.max(1, displayIngredients.length)) * 0.45,
    ),
  );
  const dishThumb = $derived(resolveRecipeAsset(recipe).url);
  const rigProp = $derived<'oven' | 'simmer' | 'board' | 'skillet'>(
    method === 'bake' ? 'oven' : method === 'simmer' ? 'simmer' : step === 1 ? 'board' : 'skillet',
  );
  const nextUnpreppedIdx = $derived(prepped.findIndex((d) => !d));
  function cleanIngLabel(label: string): string {
    if (label.length <= 18) return label;
    const words = label.split(/\s+/);
    return words.length > 1 ? words.slice(0, 2).join(' ') : `${label.slice(0, 16)}…`;
  }
  function ingShapeKind(id: string): 'bread' | 'butter' | 'produce' | 'greens' | 'egg' | 'default' {
    const s = id.toLowerCase();
    if (/bread|sourdough|toast|bagel|bun|muffin|tortilla/.test(s)) return 'bread';
    if (/butter|cheddar|cheese|tofu/.test(s)) return 'butter';
    if (/tomato|apple|berry|berries|lemon|onion|garlic|pepper/.test(s)) return 'produce';
    if (/spinach|basil|herb|lettuce|broccoli|greens/.test(s)) return 'greens';
    if (/egg/.test(s)) return 'egg';
    return 'default';
  }
  const primaryColor = $derived(displayIngredients[0]?.color ?? '#e2a452');
  const secondaryColor = $derived(displayIngredients[1]?.color ?? '#7db86a');
  const thirdColor = $derived(displayIngredients[2]?.color ?? '#d95b4b');
</script>

<svelte:window onkeydown={onKey} />

<div class="counter-stage" class:in-world={ui.stageInWorld} role="region" aria-label="Interactive Kitchen Counter">
  <div class="counter-head">
    <div class="head-title-row">
      <img src={dishThumb} alt="" class="head-dish-thumb" />
      <div>
        <span class="step-pill">
          Step {step} of 3 · ★ 2× XP &amp; Chef’s Craft
        </span>
        <h3>
          {#if step === 1}{step1Title}
          {:else if step === 2}{step2Title}
          {:else}3. House Spice Rack — Season &amp; Serve{/if}
        </h3>
      </div>
    </div>
    <div class="head-btns">
      <button
        type="button"
        class="icon-btn"
        aria-pressed={muted}
        onclick={() => foley.toggleMute()}
        title={muted ? 'Unmute cooking sounds' : 'Mute cooking sounds'}
      >
        {muted ? '🔇' : '🔊'}
      </button>
      <button type="button" class="icon-btn" aria-pressed={showRig} onclick={() => (showRig = !showRig)} title="Toggle OpenPose 2D skeleton template">
        Rig
      </button>
      <button type="button" class="link-btn" onclick={onSkipAuto}>⚡ Quick-cook</button>
      {#if !inStage}
        <button type="button" class="ghost" onclick={onCancel}>Cancel</button>
      {/if}
    </div>
  </div>

  <!-- Compact Live 2D Rigged Chef Scene (matched prop: oven / simmering pot / cutting board / skillet) -->
  <div class="chef-rig-box">
    <ActivityFigure
      pose={chefPose}
      poseAssetId="pose.cook-sear"
      palette={rigPalette}
      prop={rigProp}
      propValue={ui.stageInWorld ? (rigProp === 'skillet' ? tossAnim : cookBrowning) : doneness / 100}
      propActive={step === 2 && inSweetZone}
      accent="#f5b942"
      showSkeleton={showRig}
      stationBackdrop={stationArt}
      theater={inStage}
      items={displayIngredients.map((ing, i) => ({ color: ing.color, accent: ing.accent, done: !!prepped[i] }))}
    />
  </div>

  <!-- Step Progress Chips -->
  <div class="step-track" aria-hidden="true">
    <span class="chip" class:active={step === 1} class:done={step > 1}>
      1. {method === 'simmer' ? 'Layer' : method === 'bake' ? 'Season' : 'Slice'}
      {prepScore ? `(${prepScore}%)` : `(${prepCount}/${displayIngredients.length})`}
    </span>
    <span class="sep">›</span>
    <span class="chip" class:active={step === 2} class:done={step > 2}>
      2. {method === 'simmer' ? 'Simmer' : method === 'bake' ? 'Brown' : 'Sear'}
      {heatScore ? `(${heatScore}%)` : ''}
    </span>
    <span class="sep">›</span>
    <span class="chip" class:active={step === 3}>3. Finish</span>
    {#if popCue}
      <span class="pop-toast">{popCue}</span>
    {/if}
  </div>

  {#if step === 1}
    <!-- STAGE 1: METHOD-AWARE REALISTIC PREP -->
    <div
      class="interactive-board"
      role="group"
      aria-label={method === 'simmer' ? 'Click ingredients to add to simmering pot' : 'Swipe or tap ingredients to prep'}
      onpointerdown={() => (slicingPointerDown = true)}
      onpointerup={() => (slicingPointerDown = false)}
      onpointerleave={() => (slicingPointerDown = false)}
    >
      {#if ui.stageInWorld}
        <div class="world-items">
          {#each displayIngredients as ing, idx (ing.id)}
            <button
              type="button"
              class="world-item"
              class:done={prepped[idx]}
              disabled={!!prepped[idx]}
              style:--c={ing.color}
              onclick={() => prepIndex(idx)}
            >
              {ing.label}{prepped[idx] ? ' ✓' : ''}
            </button>
          {/each}
        </div>
      {:else}
        <svg viewBox="0 0 520 226" class="kitchen-svg" role="img" aria-label={step1Title}>
          <defs>
            <linearGradient id="kc-wall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#1e2433" />
              <stop offset="100%" stop-color="#141822" />
            </linearGradient>
            <linearGradient id="kc-wood" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#9e6d3d" />
              <stop offset="50%" stop-color="#87582e" />
              <stop offset="100%" stop-color="#6e4421" />
            </linearGradient>
          </defs>

          <rect width="520" height="226" rx="14" fill="url(#kc-wall)" />
          {#if stationArt}
            <image href={stationArt} x="0" y="0" width="520" height="226" preserveAspectRatio="xMidYMid slice" opacity="0.34" />
          {/if}
          <rect x="0" y="92" width="520" height="134" fill="#232938" opacity={stationArt ? 0.72 : 1} />
          <line x1="0" y1="92" x2="520" y2="92" stroke="#3c465c" stroke-width="2" />

          {#if method === 'simmer'}
            <!-- Simmering saucepan in the center -->
            <rect x="330" y="138" width="106" height="14" rx="7" fill="#334155" stroke="#64748b" stroke-width="2" />
            <path d="M168,128 L342,128 L330,192 C324,202 186,202 180,192 Z" fill="#2c3548" stroke="#94a3b8" stroke-width="2.5" />
            <ellipse cx="255" cy="128" rx="87" ry="18" fill="#1e293b" stroke="#cbd5e1" stroke-width="2" />
            <ellipse cx="255" cy="130" rx="76" ry="13" fill="#38bdf8" opacity={0.22 + prepCount * 0.14} />
            {#each displayIngredients as ing, idx (ing.id)}
              {#if prepped[idx]}
                <circle cx={216 + idx * 26} cy={130 + (idx % 2) * 4} r="9" fill={ing.color} stroke={ing.accent} stroke-width="2" />
              {/if}
            {/each}
            <!-- Clickable ingredient bowls along the top shelf -->
            {#each displayIngredients as ing, idx (ing.id)}
              {@const spacing = 420 / Math.max(1, displayIngredients.length)}
              {@const cx = 50 + spacing * (idx + 0.5)}
              {@const done = !!prepped[idx]}
              <g
                class="ing-target"
                class:done
                role="button"
                tabindex="0"
                aria-label={`Add ${ing.label} to pot`}
                transform={`translate(${cx}, ${done ? 82 : 66})`}
                onclick={() => prepIndex(idx)}
                onpointerenter={() => {
                  if (slicingPointerDown) prepIndex(idx);
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    prepIndex(idx);
                  }
                }}
              >
                {#if !done}
                  <ellipse cx="0" cy="12" rx="30" ry="10" fill="#141822" stroke="#475569" stroke-width="1.5" />
                  <circle cx="0" cy="0" r="17" fill={ing.color} stroke={ing.accent} stroke-width="2.5" />
                  <circle cx="-5" cy="-5" r="5" fill="#fff" opacity="0.28" />
                  <text x="0" y="34" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700">{cleanIngLabel(ing.label)}</text>
                {:else}
                  <text x="0" y="10" text-anchor="middle" fill="#86efac" font-size="11" font-weight="700">✓ In pot</text>
                {/if}
              </g>
            {/each}
          {:else}
            <!-- Oak chopping board (Skillet) or Baking sheet (Bake) -->
            {#if method === 'bake'}
              <rect x="52" y="102" width="416" height="104" rx="12" fill="#334155" stroke="#94a3b8" stroke-width="2.5" />
              <rect x="66" y="114" width="388" height="80" rx="8" fill="#f1eadc" opacity="0.12" stroke="#cbd5e1" stroke-dasharray="5 5" />
            {:else}
              <rect x="52" y="106" width="416" height="100" rx="14" fill="#4f2f15" />
              <rect x="56" y="100" width="408" height="94" rx="12" fill="url(#kc-wood)" stroke="#c28e59" stroke-width="2" />
            {/if}

            <!-- Interactive ingredients with cut-lines / season rings -->
            {#each displayIngredients as ing, idx (ing.id)}
              {@const spacing = 360 / Math.max(1, displayIngredients.length)}
              {@const cx = 80 + spacing * (idx + 0.5)}
              {@const done = !!prepped[idx]}
              <g
                class="ing-target"
                class:done
                role="button"
                tabindex="0"
                aria-label={`${method === 'bake' ? 'Season' : 'Slice'} ${ing.label}`}
                transform={`translate(${cx}, 148)`}
                onclick={() => prepIndex(idx)}
                onpointerenter={() => {
                  if (slicingPointerDown) prepIndex(idx);
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    prepIndex(idx);
                  }
                }}
              >
                <ellipse cx="0" cy="18" rx="30" ry="8" fill="#000" opacity="0.24" />
                {#if done}
                  <circle cx="-13" cy="-2" r="12" fill={ing.color} stroke={ing.accent} stroke-width="2.5" />
                  <circle cx="13" cy="4" r="11" fill={ing.color} stroke={ing.accent} stroke-width="2.5" />
                  <circle cx="1" cy="-12" r="9" fill={ing.accent} opacity="0.9" />
                  <text x="0" y="36" text-anchor="middle" fill="#86efac" font-size="11.5" font-weight="800">✓ Ready</text>
                {:else}
                  {@const shape = ingShapeKind(ing.id)}
                  <!-- Pulsing target ring on the active next item -->
                  {#if idx === nextUnpreppedIdx}
                    <circle cx="0" cy="0" r="32" fill="rgba(245,185,66,0.12)" stroke="#f5b942" stroke-width="2" stroke-dasharray="5 3" />
                    <rect x="-20" y="-44" width="40" height="16" rx="8" fill="#f5b942" />
                    <text x="0" y="-33" text-anchor="middle" fill="#171b24" font-size="9.5" font-weight="900">TAP!</text>
                  {/if}
                  <!-- Distinct recognizable food illustration -->
                  {#if shape === 'bread'}
                    <path d="M-24,14 L-24,-6 Q-24,-22 0,-22 Q24,-22 24,-6 L24,14 Z" fill="#d9a05b" stroke="#925824" stroke-width="3" />
                    <path d="M-18,10 L-18,-4 Q-18,-15 0,-15 Q18,-15 18,-4 L18,10 Z" fill="#f5deb3" />
                  {:else if shape === 'butter'}
                    <rect x="-24" y="-13" width="48" height="26" rx="5" fill="#facc15" stroke="#fef08a" stroke-width="2.5" />
                    <rect x="-18" y="-8" width="16" height="5" rx="2.5" fill="#fff" opacity="0.45" />
                  {:else if shape === 'produce'}
                    <circle cx="0" cy="1" r="20" fill={ing.color} stroke={ing.accent} stroke-width="2.8" />
                    <path d="M0,-18 Q6,-25 10,-19 Q4,-15 0,-18 Z" fill="#4ade80" />
                    <ellipse cx="-6" cy="-5" rx="6" ry="3" fill="#fff" opacity="0.3" />
                  {:else if shape === 'greens'}
                    <ellipse cx="-10" cy="2" rx="14" ry="11" fill="#22c55e" stroke="#86efac" stroke-width="2" />
                    <ellipse cx="10" cy="0" rx="14" ry="11" fill="#16a34a" stroke="#86efac" stroke-width="2" />
                    <ellipse cx="0" cy="-8" rx="12" ry="9" fill="#4ade80" stroke="#bbf7d0" stroke-width="1.8" />
                  {:else if shape === 'egg'}
                    <ellipse cx="0" cy="0" rx="22" ry="16" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2" />
                    <circle cx="2" cy="-1" r="8" fill="#f59e0b" />
                  {:else}
                    <ellipse cx="0" cy="0" rx="24" ry="17" fill={ing.color} stroke={ing.accent} stroke-width="3" />
                    <ellipse cx="-6" cy="-5" rx="7" ry="3.5" fill="#fff" opacity="0.3" />
                  {/if}
                  <!-- Dotted slice / season guide -->
                  <line x1="0" y1="-22" x2="0" y2="20" stroke="#f5b942" stroke-width="2.2" stroke-dasharray="4 3" />
                  <text x="0" y="36" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700">{cleanIngLabel(ing.label)}</text>
                {/if}
              </g>
            {/each}
          {/if}

          <!-- Banner prompt inside scene -->
          {#if prepFeedback}
            <rect x="145" y="10" width="230" height="28" rx="14" fill="#131924" stroke="#4ade80" stroke-width="2" />
            <text x="260" y="28" text-anchor="middle" fill="#dcfce7" font-size="12.5" font-weight="700">{prepFeedback}</text>
          {:else}
            <text x="260" y="24" text-anchor="middle" fill="#cbd5e1" font-size="12.5" font-weight="600">
              {#if method === 'simmer'}
                Tap each ingredient (or press Space) to add it to the pot ({prepCount}/{displayIngredients.length})
              {:else if method === 'bake'}
                Tap or swipe each item on the tray to season &amp; prep ({prepCount}/{displayIngredients.length})
              {:else}
                Swipe or tap across each dotted cut-line to slice ({prepCount}/{displayIngredients.length})
              {/if}
            </text>
          {/if}
        </svg>
      {/if}
    </div>
    <div class="action-bar">
      <button type="button" class="primary big-btn" onclick={prepNext} disabled={prepCount >= displayIngredients.length}>
        {method === 'simmer'
          ? `Add next ingredient (${prepCount}/${displayIngredients.length})`
          : method === 'bake'
            ? `Prep next item (${prepCount}/${displayIngredients.length})`
            : `Slice next ingredient (${prepCount}/${displayIngredients.length}) · Space`}
      </button>
    </div>
  {:else if step === 2}
    <!-- STAGE 2: LIVE HEAT & STIR / GOLDEN-CRUST CONTROL -->
    <div class="interactive-board">
      <!-- In the world the pan is on the stove, so only the gauge is needed here. -->
      <svg viewBox={ui.stageInWorld ? '76 166 368 44' : '0 0 520 226'} class="kitchen-svg" role="img" aria-label={step2Title}>
        <defs>
          <radialGradient id="kc-glow" cx="50%" cy="62%" r="52%">
            <stop offset="0%" stop-color={tooHot ? '#ef4444' : inSweetZone ? '#fbbf24' : '#f97316'} stop-opacity="0.48" />
            <stop offset="100%" stop-color="#171b24" stop-opacity="0" />
          </radialGradient>
        </defs>

        <rect width="520" height="226" rx="14" fill="#141822" />
        <ellipse cx="260" cy="156" rx="160" ry="66" fill="url(#kc-glow)" />

        {#if method === 'bake'}
          <!-- Oven window with visibly browning dish -->
          <rect x="108" y="38" width="304" height="122" rx="12" fill="#1f2533" stroke="#64748b" stroke-width="3" />
          <rect x="122" y="50" width="276" height="98" rx="8" fill="#2a1f16" opacity={0.45 + cookBrowning * 0.45} />
          <!-- Oven rack -->
          <line x1="126" y1="128" x2="394" y2="128" stroke="#94a3b8" stroke-width="3" />
          <!-- Dish visibly turning golden brown -->
          <rect
            x="176"
            y="88"
            width="168"
            height="38"
            rx="14"
            fill={doneness > 96 ? '#6b3416' : doneness >= 72 ? '#d98a2b' : primaryColor}
            stroke={doneness >= 72 && doneness <= 94 ? '#fde047' : '#94a3b8'}
            stroke-width="3"
          />
          <ellipse cx="260" cy="92" rx="70" ry="10" fill={doneness >= 72 ? '#fbbf24' : '#fef3c7'} opacity="0.45" />
          <!-- Golden crust doneness bar -->
          <rect x="86" y="180" width="348" height="22" rx="11" fill="#0f131b" stroke="#475569" stroke-width="1.5" />
          <!-- Sweet zone 72..94% -->
          <rect x={86 + 0.72 * 348} y="182" width={0.22 * 348} height="18" rx="6" fill="#4ade80" opacity="0.34" stroke="#86efac" stroke-width="1.5" />
          <rect
            x="88"
            y="184"
            width={Math.min(344, (doneness / 100) * 344)}
            height="14"
            rx="7"
            fill={doneness > 96 ? '#ef4444' : doneness >= 72 ? '#4ade80' : '#f5b942'}
          />
          <text
            x="260"
            y="24"
            text-anchor="middle"
            fill={doneness >= 72 && doneness <= 94 ? '#86efac' : '#cbd5e1'}
            font-size="12.5"
            font-weight="700"
          >
            {heatFeedback ||
              (doneness >= 72 && doneness <= 94
                ? '✦ GOLDEN CRUST — Pull from heat now! (Space)'
                : `Browning: ${Math.round(Math.min(100, doneness))}% — Wait for the green golden zone`)}
          </text>
        {:else}
          <!-- Stove surface, grate & dynamic gas flames -->
          <rect x="0" y="150" width="520" height="76" fill="#1d2331" />
          <line x1="0" y1="150" x2="520" y2="150" stroke="#364056" stroke-width="2" />
          <rect x="135" y="154" width="250" height="12" rx="6" fill="#0f131b" stroke="#475569" stroke-width="2" />

          <g transform={`translate(260, 156) scale(${flameScale}, ${flameScale})`}>
            {#each [-60, -36, -12, 12, 36, 60] as fx (fx)}
              <path d={`M${fx - 8},0 Q${fx},-26 ${fx + 8},0 Z`} fill="#38bdf8" opacity="0.9" />
              <path d={`M${fx - 5},0 Q${fx},-18 ${fx + 5},0 Z`} fill={tooHot ? '#ef4444' : inSweetZone ? '#fbbf24' : '#fb923c'} opacity="0.95" />
            {/each}
          </g>

          <!-- Vessel: Saucepan (Simmer) or Skillet -->
          <rect x="358" y="106" width="110" height="15" rx="7" fill="#1e2430" stroke="#64748b" stroke-width="2" transform="rotate(-7 358 114)" />
          {#if method === 'simmer'}
            <path d="M162,84 L358,84 L344,148 C338,154 182,154 176,148 Z" fill="#2c3548" stroke="#94a3b8" stroke-width="2.5" />
            <ellipse cx="260" cy="84" rx="98" ry="16" fill="#1e293b" stroke="#cbd5e1" stroke-width="2" />
            <ellipse cx="260" cy="86" rx="88" ry="12" fill={primaryColor} opacity="0.6" />
          {:else}
            <path d="M148,108 L372,108 L354,148 C346,154 174,154 166,148 Z" fill="#252c3b" stroke="#64748b" stroke-width="2.5" />
            <ellipse cx="260" cy="108" rx="112" ry="18" fill="#293040" stroke="#94a3b8" stroke-width="2" />
          {/if}

          <!-- Ingredients tossing / bubbling inside -->
          {#each displayIngredients as ing, idx (ing.id)}
            {@const ix = 200 + idx * 38}
            {@const baseY = method === 'simmer' ? 84 : 104}
            {@const iy = baseY - tossAnim * (28 + (idx % 2) * 10) + Math.sin(phaseTime * 9 + idx) * 2.5}
            <g transform={`translate(${ix}, ${iy})`}>
              <circle cx="0" cy="0" r="11" fill={ing.color} stroke={ing.accent} stroke-width="2" />
            </g>
          {/each}

          <!-- Steam or dark smoke if scorching -->
          {#each [-52, -16, 22, 56] as sx, i (sx)}
            {@const sy = 64 - ((phaseTime * 30 + i * 16) % 40)}
            <path
              d={`M${260 + sx},${sy + 16} Q${260 + sx - 7},${sy + 8} ${260 + sx + 4},${sy}`}
              fill="none"
              stroke={tooHot ? '#f87171' : '#e2e8f0'}
              stroke-width={tooHot ? 3 : 2.2}
              stroke-linecap="round"
              opacity={Math.max(0.08, 0.55 - (64 - sy) / 80)}
            />
          {/each}

          <!-- Heat Meter with Golden Sweet Zone -->
          <text x="86" y="176" fill="#94a3b8" font-size="10" font-weight="700">HEAT</text>
          <text x="434" y="176" text-anchor="end" fill="#cbd5e1" font-size="10" font-weight="700">COOKED {Math.round(doneness)}%</text>
          <rect x="86" y="182" width="348" height="20" rx="10" fill="#0f131b" stroke="#475569" stroke-width="1.5" />
          <rect
            x={86 + (zoneLow / 100) * 348}
            y="184"
            width={((zoneHigh - zoneLow) / 100) * 348}
            height="16"
            rx="6"
            fill={inSweetZone ? '#4ade80' : '#f5b942'}
            opacity={inSweetZone ? 0.35 : 0.22}
            stroke={inSweetZone ? '#86efac' : '#f5b942'}
            stroke-width="1.5"
          />
          <circle
            cx={86 + (temp / 100) * 348}
            cy="192"
            r="8"
            fill={tooHot ? '#ef4444' : inSweetZone ? '#4ade80' : '#f8fafc'}
            stroke="#0f131b"
            stroke-width="2"
          />

          <text
            x="260"
            y="24"
            text-anchor="middle"
            fill={tooHot ? '#fca5a5' : inSweetZone ? '#86efac' : '#cbd5e1'}
            font-size="12.5"
            font-weight="700"
          >
            {heatFeedback ||
              (tooHot
                ? '⚠ Too hot — Stir & lower flame!'
                : inSweetZone
                  ? '✦ Sweet spot — keep steady & stir gently!'
                  : 'Warming up — raise flame to reach the golden zone')}
          </text>
        {/if}
      </svg>
    </div>

    {#if ui.stageInWorld}
      <p class="world-cue">
        {heatFeedback ||
          (method === 'bake'
            ? doneness >= 72 && doneness <= 94
              ? 'Golden crust: take it out now!'
              : 'Browning. Wait for the green zone.'
            : tooHot
              ? 'Too hot: stir and turn it down!'
              : inSweetZone
                ? 'Just right. Keep it there and stir.'
                : 'Warming up. Raise the flame to reach the golden zone.')}
      </p>
    {/if}
    <div class="heat-controls">
      <div class="flame-group" role="group" aria-label="Burner heat">
        <span class="fc-lbl">Flame:</span>
        <button type="button" class="flame-btn" class:active={flame === 'low'} onclick={() => (flame = 'low')}>Low</button>
        <button type="button" class="flame-btn" class:active={flame === 'med'} onclick={() => (flame = 'med')}>Med</button>
        <button type="button" class="flame-btn" class:active={flame === 'high'} onclick={() => (flame = 'high')}>High</button>
      </div>
      <button type="button" class="primary big-btn" onclick={stirOrToss} disabled={heatDone}>
        {#if method === 'bake'}
          Pull from Heat! (Space)
        {:else if method === 'simmer'}
          Stir Pot (Space)
        {:else}
          Toss &amp; Stir Pan (Space)
        {/if}
      </button>
    </div>
  {:else}
    <!-- STAGE 3: RECIPE-MATCHED PLATING & FINISHING TOUCH -->
    <div class="plate-stage">
      <svg viewBox="0 0 520 185" class="kitchen-svg" role="img" aria-label="Ceramic dinner plate ready for garnish">
        <rect width="520" height="185" rx="14" fill="#171c27" />
        <ellipse cx="260" cy="100" rx="156" ry="64" fill="#0d111a" opacity="0.55" />
        <ellipse cx="260" cy="94" rx="150" ry="60" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="3" />
        <ellipse cx="260" cy="94" rx="112" ry="42" fill="#e2e8f0" stroke="#cbd5e1" stroke-width="1.5" />
        <ellipse cx="260" cy="96" rx="76" ry="30" fill={primaryColor} />
        <ellipse cx="242" cy="88" rx="44" ry="18" fill={secondaryColor} opacity="0.92" />
        <ellipse cx="282" cy="98" rx="34" ry="15" fill={thirdColor} opacity="0.9" />
        {#if pickedGarnish}
          <g fill="#fde047" opacity="0.95">
            <circle cx="240" cy="84" r="4" />
            <circle cx="266" cy="90" r="4.5" />
            <circle cx="282" cy="86" r="3.5" />
            <circle cx="254" cy="102" r="4" />
          </g>
        {/if}
        <text x="260" y="22" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="700">
          {isSweet ? 'Sprinkle a house seasoning onto' : 'Add an optional house seasoning to'}
          {recipe.label}
        </text>
      </svg>

      <div class="garnish-grid">
        {#each finishes as f (f.id)}
          <button type="button" class="garnish-btn" disabled={!!pickedGarnish} onclick={() => pickGarnish(f.id, f.label, f.bonus)}>
            <span class="g-dot" style:background={f.color}></span>
            <span class="g-text">
              <strong>{f.label}</strong>
              <small>{f.note}</small>
            </span>
          </button>
        {/each}
        <button type="button" class="garnish-btn plain" disabled={!!pickedGarnish} onclick={() => pickGarnish('plain', 'Plain & simple', 6)}>
          <span class="g-dot" style:background="#64748b"></span>
          <span class="g-text">
            <strong>Keep it plain</strong>
            <small>Pure simple flavor, no extra spice</small>
          </span>
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  /* In the world: the character does the cooking, so only the controls remain. */
  .in-world.counter-stage {
    padding: 0;
    border: 0;
    background: none;
    gap: 0.5rem;
  }
  .in-world .head-dish-thumb,
  .in-world .step-pill,
  .in-world .icon-btn,
  .in-world .step-track,
  .in-world .plate-stage svg {
    display: none;
  }
  .world-cue {
    margin: 0;
    text-align: center;
    font-weight: 700;
    font-size: var(--t-xs);
  }
  .world-items {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    justify-content: center;
    padding: 0.35rem;
  }
  .world-item {
    min-height: 40px;
    padding: 0.3rem 0.8rem;
    border-radius: 999px;
    border: 2px solid var(--c);
    background: color-mix(in srgb, var(--c) 28%, transparent);
    color: var(--paper);
    font-weight: 700;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .world-item.done {
    opacity: 0.55;
  }
  .counter-stage {
    display: grid;
    gap: 0.7rem;
    padding: 0.85rem;
    border-radius: 14px;
    border: 1px solid color-mix(in srgb, var(--sodium) 55%, var(--line));
    background: var(--raised);
  }
  .counter-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  .step-pill {
    display: inline-block;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--sodium);
  }
  .counter-head h3 {
    margin: 0.15rem 0 0;
    font-size: 1.02rem;
  }
  .head-btns {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .icon-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 8px;
    padding: 0.3rem 0.58rem;
    font-size: var(--t-xs);
    font-weight: 600;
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
  .step-track {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
    font-size: var(--t-xs);
  }
  .chip {
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-weight: 600;
  }
  .chip.active {
    border-color: var(--sodium);
    color: var(--sodium);
    font-weight: 700;
  }
  .chip.done {
    border-color: color-mix(in srgb, var(--good) 55%, var(--line));
    color: var(--good);
  }
  .sep {
    color: var(--muted);
  }
  .interactive-board {
    touch-action: none;
    user-select: none;
  }
  .pop-toast {
    margin-left: auto;
    padding: 0.14rem 0.52rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--good, #4ade80) 24%, var(--sunken));
    border: 1px solid color-mix(in srgb, var(--good, #4ade80) 55%, var(--line));
    color: var(--good, #86efac);
    font-size: 0.72rem;
    font-weight: 800;
  }
  .kitchen-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 240px;
    border-radius: 12px;
    border: 1px solid var(--line);
  }
  .ing-target {
    cursor: pointer;
    transition: transform 0.14s ease;
  }
  .ing-target:not(.done):hover {
    filter: brightness(1.15);
  }
  .action-bar {
    display: flex;
    justify-content: center;
  }
  .heat-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }
  .flame-group {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .fc-lbl {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 700;
    margin-right: 0.15rem;
  }
  .flame-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 8px;
    padding: 0.35rem 0.7rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .flame-btn.active {
    background: color-mix(in srgb, var(--sodium) 22%, var(--raised));
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .big-btn {
    min-width: 12rem;
    padding: 0.58rem 1.25rem;
    font-size: var(--t-sm);
  }
  .plate-stage {
    display: grid;
    gap: 0.65rem;
  }
  .garnish-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 0.45rem;
  }
  .garnish-btn {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    text-align: left;
    padding: 0.58rem 0.72rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    cursor: pointer;
  }
  .garnish-btn:hover {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 12%, var(--sunken));
  }
  .g-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex: none;
  }
  .g-text {
    display: grid;
    gap: 0.08rem;
  }
  .g-text strong {
    font-size: var(--t-xs);
  }
  .g-text small {
    font-size: 0.7rem;
    color: var(--muted);
  }
  button.primary {
    background: var(--sodium);
    color: #171b24;
    border: 0;
    border-radius: 9px;
    font-weight: 700;
    cursor: pointer;
  }
  button.primary:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button.ghost {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 9px;
    padding: 0.34rem 0.72rem;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  button.ghost:hover {
    border-color: var(--sodium);
  }
  .head-title-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }
  .head-dish-thumb {
    width: 38px;
    height: 38px;
    border-radius: 8px;
    object-fit: cover;
    border: 1px solid rgba(255, 255, 255, 0.14);
    flex: none;
  }
  .chef-rig-box {
    border-radius: 10px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.1);
    max-height: 128px;
    background: #0b101b;
  }
  .chef-rig-box :global(.pr-svg) {
    max-height: 128px;
  }
  .counter-stage :is(button):focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .counter-stage {
      padding: 0.55rem;
    }
    .heat-controls {
      flex-direction: column;
      align-items: stretch;
    }
    .big-btn {
      width: 100%;
      min-width: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ing-target {
      transition: none;
    }
  }
</style>

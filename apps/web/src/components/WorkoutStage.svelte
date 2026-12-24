<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    BUILTIN_POSES,
    characterRigPaletteOf,
    interpolatePose,
    placeVenueKind,
    resolveStationAsset,
    workoutMechanicOf,
    type ExerciseDef,
    type SkeletonPose,
    type WorkoutMechanicKind,
  } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityFigure from './ActivityFigure.svelte';

  export interface SessionStepPill {
    label: string;
    sets: number;
    done: boolean;
    active: boolean;
  }

  let {
    exercise,
    setIndex,
    totalSets,
    sessionSteps = [],
    nextExerciseLabel = null,
    autoEngage = false,
    onCompleteWithForm,
    onQuickFinishRemaining,
  }: {
    exercise: ExerciseDef;
    setIndex: number;
    totalSets: number;
    sessionSteps?: readonly SessionStepPill[];
    nextExerciseLabel?: string | null;
    autoEngage?: boolean;
    onCompleteWithForm: (formQuality: number, wholeExercise: boolean) => void;
    onQuickFinishRemaining?: () => void;
  } = $props();

  const mechanic = $derived<WorkoutMechanicKind>(workoutMechanicOf(exercise));
  const setsRemaining = $derived(Math.max(1, totalSets - setIndex));

  const MECHANIC_META: Record<WorkoutMechanicKind, { badge: string; title: string; howTo: string; accent: string; targetCount: number }> = {
    lift: {
      badge: 'Lift Drive & Lockout',
      title: 'Drive the bar into the green lockout band',
      howTo: 'Hold LIFT (or Space) to press up, release inside the glowing green band.',
      accent: '#f5b942',
      targetCount: 3,
    },
    bodyweight: {
      badge: 'Tempo Pump',
      title: 'Controlled lower, explosive drive',
      howTo: 'Hold LOWER (or Space) into the glowing depth zone, then release to explode up.',
      accent: '#4ade80',
      targetCount: 4,
    },
    cadence: {
      badge: 'Cadence Sprint',
      title: 'Alternate Left & Right strides into flow',
      howTo: 'Tap alternating LEFT (A/←) & RIGHT (D/→) on the glowing foot beacon.',
      accent: '#38bdf8',
      targetCount: 8,
    },
    combat: {
      badge: 'Target Pad Combos',
      title: 'Strike each glowing target pad as the ring closes',
      howTo: 'Tap/click the glowing target pad directly (or press Space) when the ring locks in.',
      accent: '#f87171',
      targetCount: 5,
    },
    flow: {
      badge: 'Breath & Centering',
      title: 'Track the breath aura to align & recover',
      howTo: 'Hover/drag inside the drifting breath halo — or hold BREATHE (Space) as it expands.',
      accent: '#c084fc',
      targetCount: 100,
    },
  };

  const meta = $derived(MECHANIC_META[mechanic]);
  const isPullingBodyweight = $derived(/pullup|row|hang|chin/.test(`${exercise.id} ${exercise.label}`.toLowerCase()));
  const isLowerBodyweight = $derived(/squat|lunge|bridge|calf/.test(`${exercise.id} ${exercise.label}`.toLowerCase()));

  // ---- Shared Session & Telemetry State ----
  let phaseState = $state<'ready' | 'playing' | 'interlude'>('ready');
  let progressCount = $state(0);
  let formHits = $state<number[]>([]);
  let streak = $state(0);
  let bpm = $state(98);
  let cueText = $state('');
  let popup = $state<{ id: number; text: string; tone: 'great' | 'good' | 'miss'; x: number; y: number } | null>(null);
  let popupSeq = 0;
  let flash = $state<'great' | 'good' | null>(null);
  let showSkeleton = $state(false);
  let recoilX = $state(0);
  let recoilY = $state(0);
  let sparks = $state<{ id: number; x: number; y: number; color: string }[]>([]);
  let sparkSeq = 0;
  let muted = $state(foley.muted);
  const offFoley = foley.subscribe(() => (muted = foley.muted));
  let rafId = 0;
  let interludeTimer: ReturnType<typeof setTimeout> | null = null;
  let sessionContinuous = $state(false);

  // ---- Mechanic States ----
  let liftHeight = $state(0);
  let liftHolding = $state(false);
  let bwDepth = $state(0);
  let bwHolding = $state(false);
  let bwExplode = $state(0);
  let nextFoot = $state<'left' | 'right'>('left');
  let cadenceSpeed = $state(24);
  let trackScroll = $state(0);
  let strideBlend = $state(0);

  interface CombatPad {
    id: number;
    label: string;
    x: number; // SVG 0..380
    y: number; // SVG 0..200
    ring: number; // 1.0 -> 0.0
  }
  const COMBAT_SEQUENCE = [
    { label: 'JAB', x: 256, y: 66 },
    { label: 'CROSS', x: 274, y: 74 },
    { label: 'HOOK', x: 248, y: 94 },
    { label: 'KICK', x: 272, y: 122 },
    { label: 'FINISH', x: 264, y: 78 },
  ];
  let combatPad = $state<CombatPad | null>(null);
  let bagSwing = $state(0);
  let strikePoseKey = $state<'combat-guard' | 'combat-jab' | 'combat-cross' | 'combat-kick'>('combat-guard');
  let strikeTimer = $state(0);
  let shockwave = $state<{ x: number; y: number; t: number } | null>(null);

  let breathWave = $state(0);
  let orbX = $state(190);
  let orbY = $state(98);
  let pointerX = $state<number | null>(null);
  let pointerY = $state<number | null>(null);
  let flowHolding = $state(false);
  let flowFill = $state(0);

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (interludeTimer) {
      clearTimeout(interludeTimer);
      interludeTimer = null;
    }
  }

  onDestroy(() => {
    stopLoop();
    offFoley();
  });

  function spawnSpark(x: number, y: number, color: string) {
    sparkSeq += 1;
    const id = sparkSeq;
    sparks = [...sparks.slice(-5), { id, x, y, color }];
    setTimeout(() => {
      sparks = sparks.filter((s) => s.id !== id);
    }, 420);
  }

  function triggerRecoil(dx: number, dy: number) {
    recoilX = dx;
    recoilY = dy;
    setTimeout(() => {
      recoilX = 0;
      recoilY = 0;
    }, 120);
  }

  function showPopup(text: string, tone: 'great' | 'good' | 'miss', x = 50, y = 30) {
    popupSeq += 1;
    const id = popupSeq;
    popup = { id, text, tone, x, y };
    if (tone !== 'miss') {
      flash = tone;
      spawnSpark(x, y, tone === 'great' ? '#4ade80' : '#f5b942');
      setTimeout(() => {
        if (flash === tone) flash = null;
      }, 210);
    }
    setTimeout(() => {
      if (popup?.id === id) popup = null;
    }, 680);
  }

  function resetMechanicState() {
    progressCount = 0;
    formHits = [];
    streak = 0;
    cueText = '';
    flash = null;
    liftHeight = 0;
    liftHolding = false;
    bwDepth = 0;
    bwHolding = false;
    bwExplode = 0;
    nextFoot = 'left';
    cadenceSpeed = 26;
    trackScroll = 0;
    strideBlend = 0;
    combatPad = null;
    bagSwing = 0;
    strikePoseKey = 'combat-guard';
    strikeTimer = 0;
    shockwave = null;
    breathWave = 0;
    orbX = 190;
    orbY = 98;
    flowHolding = false;
    flowFill = 0;
  }

  function spawnCombatPad(index: number) {
    const spec = COMBAT_SEQUENCE[index % COMBAT_SEQUENCE.length]!;
    combatPad = { id: index + 1, label: spec.label, x: spec.x, y: spec.y, ring: 1 };
  }

  let lastExerciseKey = '';
  $effect(() => {
    const key = `${exercise.id}:${setIndex}`;
    if (key !== lastExerciseKey) {
      const switchedExercise = lastExerciseKey !== '' && !lastExerciseKey.startsWith(`${exercise.id}:`);
      lastExerciseKey = key;
      stopLoop();
      resetMechanicState();
      bpm = Math.min(156, 98 + setIndex * 8 + (switchedExercise ? 10 : 0));
      if (switchedExercise && sessionContinuous) {
        phaseState = 'interlude';
        cueText = `Next station: ${exercise.label} (${setsRemaining} set${setsRemaining === 1 ? '' : 's'})`;
        interludeTimer = setTimeout(() => {
          if (phaseState === 'interlude') startStation();
        }, 1450);
      } else {
        phaseState = 'ready';
        if (autoEngage && !switchedExercise) {
          cueText = `Ready for ${meta.badge} — press Play or Space to begin!`;
        }
      }
    }
  });

  function startStation() {
    stopLoop();
    resetMechanicState();
    sessionContinuous = true;
    phaseState = 'playing';
    cueText = meta.howTo;
    foley.playBeat(true);

    if (mechanic === 'combat') spawnCombatPad(0);

    let prev = performance.now();
    let elapsed = 0;
    const tick = (now: number) => {
      if (document.hidden) {
        prev = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.06, (now - prev) / 1000);
      prev = now;
      elapsed += dt;

      if (mechanic === 'lift') {
        const sticking = liftHeight > 42 && liftHeight < 68 ? 0.68 : 1.05;
        if (liftHolding) {
          liftHeight = Math.min(100, liftHeight + dt * 62 * sticking);
          if (liftHeight >= 99.5) {
            liftHolding = false;
            scoreRep(72, 'Wobbly top — release in green!', 50, 26);
            liftHeight = 0;
          }
        } else {
          liftHeight = Math.max(0, liftHeight - dt * 130);
        }
      } else if (mechanic === 'bodyweight') {
        if (bwHolding) {
          bwDepth = Math.min(100, bwDepth + dt * 66);
          if (bwDepth >= 99.5) {
            bwHolding = false;
            scoreRep(76, 'Deep pause — pop sooner!', 50, 34);
            bwDepth = 0;
          }
        } else {
          bwDepth = Math.max(0, bwDepth - dt * 145);
        }
        bwExplode = Math.max(0, bwExplode - dt * 3.4);
      } else if (mechanic === 'cadence') {
        cadenceSpeed = Math.max(14, cadenceSpeed - dt * 13);
        trackScroll = (trackScroll + dt * (1.2 + cadenceSpeed * 0.065)) % 1;
        const targetBlend = nextFoot === 'left' ? 0 : 1;
        strideBlend += (targetBlend - strideBlend) * Math.min(1, dt * 14);
      } else if (mechanic === 'combat') {
        bagSwing *= Math.pow(0.08, dt);
        if (strikeTimer > 0) {
          strikeTimer = Math.max(0, strikeTimer - dt);
          if (strikeTimer === 0) strikePoseKey = 'combat-guard';
        }
        if (shockwave) {
          shockwave = shockwave.t + dt * 3.2 >= 1 ? null : { ...shockwave, t: shockwave.t + dt * 3.2 };
        }
        if (combatPad) {
          const nextRing = combatPad.ring - dt * 0.62;
          if (nextRing <= 0) {
            combatPad = { ...combatPad, ring: 1 };
            cueText = 'Catch the pad before the ring closes!';
          } else {
            combatPad = { ...combatPad, ring: nextRing };
          }
        }
      } else if (mechanic === 'flow') {
        breathWave = (breathWave + dt * 1.45) % (Math.PI * 2);
        orbX = 190 + Math.sin(elapsed * 0.92) * 46;
        orbY = 98 + Math.cos(elapsed * 0.7) * 20;
        const nearPointer = pointerX !== null && pointerY !== null && Math.hypot(pointerX - orbX, pointerY - orbY) <= 50;
        if (nearPointer || flowHolding) {
          flowFill = Math.min(100, flowFill + dt * 30);
          bpm = Math.max(74, Math.round(bpm - dt * 4));
          if (flowFill >= 100) {
            finishStation(96);
            return;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function scoreRep(quality: number, label: string, px = 50, py = 30) {
    formHits = [...formHits, quality];
    progressCount += 1;
    streak = quality >= 82 ? streak + 1 : 0;
    bpm = Math.min(176, bpm + (mechanic === 'cadence' || mechanic === 'combat' ? 8 : 6));
    const tone: 'great' | 'good' | 'miss' = quality >= 90 ? 'great' : quality >= 78 ? 'good' : 'miss';
    showPopup(label, tone, px, py);
    cueText = label;

    if (mechanic === 'combat') foley.playHit();
    else foley.playBeat(quality >= 80);

    if (progressCount >= meta.targetCount) {
      finishStation();
    } else if (mechanic === 'combat') {
      spawnCombatPad(progressCount);
    }
  }

  function finishStation(overrideQuality?: number) {
    stopLoop();
    const avg = overrideQuality ?? (formHits.length ? Math.round(formHits.reduce((a, b) => a + b, 0) / formHits.length) : 86);
    foley.playSuccess();
    cueText =
      avg >= 75
        ? `✦ Clean Form (${avg}%) across ${setsRemaining} set${setsRemaining === 1 ? '' : 's'} — +30% XP & −20% Fatigue!`
        : `Station complete (${avg}%)`;
    showPopup(avg >= 85 ? `✦ ${avg}% FORM!` : `DONE · ${avg}%`, avg >= 85 ? 'great' : 'good', 50, 28);
    phaseState = nextExerciseLabel ? 'interlude' : 'ready';
    setTimeout(() => onCompleteWithForm(avg, true), 260);
  }

  function releaseLift() {
    if (phaseState !== 'playing' || mechanic !== 'lift' || !liftHolding) return;
    liftHolding = false;
    if (liftHeight >= 72 && liftHeight <= 95) {
      triggerRecoil(0, -5);
      scoreRep(98, '✦ LOCKOUT!', 50, 22);
    } else if (liftHeight >= 55) {
      triggerRecoil(0, -3);
      scoreRep(84, 'Solid Press!', 50, 28);
    } else if (liftHeight >= 22) {
      scoreRep(66, 'Half Rep — hold longer!', 50, 40);
    }
    liftHeight = 0;
  }

  function releaseBodyweight() {
    if (phaseState !== 'playing' || mechanic !== 'bodyweight' || !bwHolding) return;
    bwHolding = false;
    bwExplode = 1;
    if (bwDepth >= 70 && bwDepth <= 95) {
      triggerRecoil(0, -4);
      scoreRep(97, '✦ CRISP PUMP!', 50, 26);
    } else if (bwDepth >= 48) {
      triggerRecoil(0, -2);
      scoreRep(83, 'Good Tempo!', 50, 32);
    } else if (bwDepth >= 20) {
      scoreRep(65, 'Go deeper!', 50, 42);
    }
    bwDepth = 0;
  }

  function hitFoot(side: 'left' | 'right') {
    if (phaseState !== 'playing') {
      startStation();
      return;
    }
    if (mechanic !== 'cadence') return;
    if (side === nextFoot) {
      cadenceSpeed = Math.min(100, cadenceSpeed + 16);
      nextFoot = side === 'left' ? 'right' : 'left';
      triggerRecoil(side === 'left' ? -3 : 3, -2);
      const q = cadenceSpeed >= 62 ? 97 : 86;
      scoreRep(q, cadenceSpeed >= 62 ? '⚡ FLOW STRIDE!' : side === 'left' ? 'LEFT!' : 'RIGHT!', side === 'left' ? 30 : 70, 32);
    } else {
      cadenceSpeed = Math.max(18, cadenceSpeed - 12);
      showPopup('Alternate feet!', 'miss', 50, 42);
      foley.playBeat(false);
    }
  }

  function strikeCombatPad() {
    if (phaseState !== 'playing') {
      startStation();
      return;
    }
    if (mechanic !== 'combat' || !combatPad) return;
    const pad = combatPad;
    const timing = Math.abs(pad.ring - 0.34);
    const quality = timing <= 0.16 ? 98 : timing <= 0.3 ? 86 : 70;
    bagSwing = 1;
    strikePoseKey = pad.label === 'KICK' ? 'combat-kick' : pad.label === 'JAB' ? 'combat-jab' : 'combat-cross';
    strikeTimer = 0.28;
    triggerRecoil(6, -1);
    shockwave = { x: pad.x, y: pad.y, t: 0 };
    const px = Math.round((pad.x / 380) * 100);
    const py = Math.round((pad.y / 200) * 100);
    scoreRep(quality, quality >= 92 ? `✦ ${pad.label}!` : `${pad.label}!`, px, Math.max(18, py - 12));
  }

  function onOverlayPointerMove(e: PointerEvent) {
    if (phaseState !== 'playing' || mechanic !== 'flow') return;
    const svg = e.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerX = ((e.clientX - rect.left) / rect.width) * 380;
    pointerY = ((e.clientY - rect.top) / rect.height) * 200;
  }

  function onOverlayPointerLeave() {
    pointerX = null;
    pointerY = null;
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((phaseState === 'ready' || phaseState === 'interlude') && e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      startStation();
      return;
    }
    if (phaseState !== 'playing') return;
    if (mechanic === 'lift' && e.code === 'Space') {
      e.preventDefault();
      liftHolding = true;
    } else if (mechanic === 'bodyweight' && e.code === 'Space') {
      e.preventDefault();
      bwHolding = true;
    } else if (mechanic === 'cadence' && !e.repeat) {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        e.preventDefault();
        hitFoot('left');
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        e.preventDefault();
        hitFoot('right');
      } else if (e.code === 'Space') {
        e.preventDefault();
        hitFoot(nextFoot);
      }
    } else if (mechanic === 'combat' && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      strikeCombatPad();
    } else if (mechanic === 'flow' && e.code === 'Space') {
      e.preventDefault();
      flowHolding = true;
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space') {
      if (mechanic === 'lift') releaseLift();
      else if (mechanic === 'bodyweight') releaseBodyweight();
      else if (mechanic === 'flow') flowHolding = false;
    }
  }

  // ---- Derive Live 18-Keypoint Skeleton Pose & Props for PoseRigCanvas ----
  const rigPalette = $derived.by(() => {
    session.version;
    const g = session.game;
    return characterRigPaletteOf(g, g?.player.id, mechanic === 'combat' ? 'dojo' : 'workout');
  });

  const stationBackdrop = $derived.by(() => {
    const g = session.game;
    const venue = g ? placeVenueKind(g.world.places[g.player.location], g.player.id) : null;
    const stId = venue === 'dojo' ? 'workout-dojo' : venue === 'gym' ? 'workout-gym' : 'workout-home';
    const a = resolveStationAsset(stId);
    return a.generated ? a.url : null;
  });

  const livePose = $derived.by<SkeletonPose>(() => {
    if (mechanic === 'lift') {
      return interpolatePose(BUILTIN_POSES['lift-rack'], BUILTIN_POSES['lift-lockout'], liftHeight / 100);
    }
    if (mechanic === 'bodyweight') {
      if (isPullingBodyweight) return interpolatePose(BUILTIN_POSES['pullup-hang'], BUILTIN_POSES['pullup-top'], bwDepth / 100);
      if (isLowerBodyweight) return interpolatePose(BUILTIN_POSES['squat-stand'], BUILTIN_POSES['squat-deep'], bwDepth / 100);
      return interpolatePose(BUILTIN_POSES['pushup-high'], BUILTIN_POSES['pushup-low'], bwDepth / 100);
    }
    if (mechanic === 'cadence') {
      return interpolatePose(BUILTIN_POSES['sprint-left'], BUILTIN_POSES['sprint-right'], strideBlend);
    }
    if (mechanic === 'combat') {
      return BUILTIN_POSES[strikePoseKey];
    }
    const b = Math.sin(breathWave) * 0.5 + 0.5;
    return interpolatePose(BUILTIN_POSES['flow-exhale'], BUILTIN_POSES['flow-inhale'], b);
  });

  /** In the world the body shows the movement; this shows how close it is to the good part. */
  const meter = $derived(
    mechanic === 'lift'
      ? { value: liftHeight, from: 72, to: 95 }
      : mechanic === 'bodyweight'
        ? { value: bwDepth, from: 70, to: 95 }
        : mechanic === 'cadence'
          ? { value: cadenceSpeed, from: 62, to: 100 }
          : null,
  );

  const poseAssetId = $derived.by(() => {
    if (mechanic === 'lift') return 'pose.lift-lockout';
    if (mechanic === 'bodyweight') return isPullingBodyweight ? 'pose.pullup-top' : isLowerBodyweight ? 'pose.squat-deep' : 'pose.pushup-drive';
    if (mechanic === 'cadence') return 'pose.sprint-stride';
    if (mechanic === 'combat') return strikePoseKey === 'combat-kick' ? 'pose.combat-kick' : 'pose.combat-cross';
    return 'pose.flow-yoga';
  });

  const rigProp = $derived.by<'barbell' | 'pullup-bar' | 'mat' | 'heavy-bag' | 'track' | 'yoga-aura'>(() => {
    if (mechanic === 'lift') return 'barbell';
    if (mechanic === 'bodyweight') return isPullingBodyweight ? 'pullup-bar' : 'mat';
    if (mechanic === 'cadence') return 'track';
    if (mechanic === 'combat') return 'heavy-bag';
    return 'yoga-aura';
  });

  const rigPropValue = $derived(
    mechanic === 'cadence'
      ? trackScroll
      : mechanic === 'combat'
        ? bagSwing
        : mechanic === 'flow'
          ? Math.sin(breathWave) * 0.5 + 0.5
          : mechanic === 'lift'
            ? liftHeight / 100
            : bwDepth / 100,
  );

  const rigPropActive = $derived(
    mechanic === 'lift'
      ? liftHeight >= 72 && liftHeight <= 95
      : mechanic === 'bodyweight'
        ? bwDepth >= 70 && bwDepth <= 95
        : mechanic === 'cadence'
          ? cadenceSpeed >= 62
          : mechanic === 'flow'
            ? flowHolding || (pointerX !== null && pointerY !== null && Math.hypot(pointerX - orbX, pointerY - orbY) <= 50)
            : strikeTimer > 0,
  );

  const progressPct = $derived(mechanic === 'flow' ? Math.round(flowFill) : Math.min(100, Math.round((progressCount / meta.targetCount) * 100)));
  const breathCue = $derived(Math.cos(breathWave) >= 0 ? 'Inhale…' : 'Exhale…');
  const flowAligned = $derived(flowHolding || (pointerX !== null && pointerY !== null && Math.hypot(pointerX - orbX, pointerY - orbY) <= 50));
</script>

<svelte:window onkeydown={onKeyDown} onkeyup={onKeyUp} />

<div
  class="ws-stage"
  class:in-world={ui.stageInWorld}
  class:metered={!!meter}
  class:flash-great={flash === 'great'}
  class:flash-good={flash === 'good'}
  style={`--ws-accent: ${meta.accent};`}
  aria-label="Interactive workout session arena"
>
  <!-- Whole-Session Routine Progress Rail -->
  {#if sessionSteps.length > 1}
    <ol class="ws-rail" aria-label="Workout session stations">
      {#each sessionSteps as st, idx (`${st.label}-${idx}`)}
        <li class="ws-pill" class:done={st.done} class:active={st.active}>
          <span class="ws-dot">{st.done ? '✓' : idx + 1}</span>
          <span class="ws-pill-lbl">{st.label}</span>
        </li>
      {/each}
    </ol>
  {/if}

  <!-- Telemetry Header -->
  <div class="ws-top">
    <div class="ws-badges">
      <span class="ws-mode-pill">{meta.badge}</span>
      <span class="ws-sets-pill">Completes {setsRemaining} set{setsRemaining === 1 ? '' : 's'}</span>
    </div>
    <div class="ws-telemetry">
      {#if streak >= 2}<span class="ws-streak">🔥 {streak}x</span>{/if}
      <span class="ws-bpm" title="Live heart rate">♥ {bpm} BPM</span>
      <button
        type="button"
        class="ws-util"
        class:on={showSkeleton}
        onclick={() => (showSkeleton = !showSkeleton)}
        title="Toggle 18-keypoint OpenPose skeleton pose template"
      >
        Rig
      </button>
      <button type="button" class="ws-util" onclick={() => foley.toggleMute()} aria-label={muted ? 'Unmute workout audio' : 'Mute workout audio'}>
        {muted ? '🔇' : '🔊'}
      </button>
    </div>
  </div>

  <!-- 2D Rigged Character + Interactive Mechanic HUD Overlay -->
  <div class="ws-canvas-wrap">
    <ActivityFigure
      pose={livePose}
      {poseAssetId}
      palette={rigPalette}
      prop={rigProp}
      propValue={rigPropValue}
      propActive={rigPropActive}
      accent={meta.accent}
      {showSkeleton}
      {stationBackdrop}
      {recoilX}
      {recoilY}
      theater
    />

    {#if ui.stageInWorld && meter}
      <div class="ws-meter" aria-hidden="true">
        <span class="ws-meter-zone" style:left="{meter.from}%" style:right="{100 - meter.to}%"></span>
        <span class="ws-meter-fill" class:hot={rigPropActive} style:width="{Math.max(2, meter.value)}%"></span>
      </div>
    {/if}

    <!-- Mechanic-specific interactive HUD overlay aligned over the 380×200 rig canvas -->
    <svg
      viewBox="0 0 380 200"
      class="ws-hud-svg"
      class:flow-interactive={mechanic === 'flow'}
      role="presentation"
      onpointermove={onOverlayPointerMove}
      onpointerleave={onOverlayPointerLeave}
    >
      {#if mechanic === 'lift'}
        <rect x="348" y="24" width="12" height="148" rx="6" fill="rgba(15,23,42,0.72)" stroke="rgba(255,255,255,0.18)" />
        <rect x="348" y="34" width="12" height="34" rx="4" fill="rgba(74,222,128,0.45)" />
        <rect
          x="350"
          y={170 - liftHeight * 1.44}
          width="8"
          height={Math.max(5, liftHeight * 1.44)}
          rx="4"
          fill={rigPropActive ? '#4ade80' : '#f5b942'}
        />
      {:else if mechanic === 'bodyweight'}
        <rect x="92" y="10" width="196" height="12" rx="6" fill="rgba(15,23,42,0.76)" stroke="rgba(255,255,255,0.14)" />
        <rect x="229" y="10" width="49" height="12" rx="6" fill="rgba(74,222,128,0.38)" />
        <rect x="92" y="10" width={Math.max(8, bwDepth * 1.96)} height="12" rx="6" fill={rigPropActive ? '#4ade80' : '#38bdf8'} />
      {:else if mechanic === 'cadence'}
        <rect x="92" y="10" width="196" height="10" rx="5" fill="rgba(15,23,42,0.75)" />
        <rect x="92" y="10" width={cadenceSpeed * 1.96} height="10" rx="5" fill={cadenceSpeed >= 62 ? '#4ade80' : '#38bdf8'} />
        <text x="190" y="35" text-anchor="middle" fill={cadenceSpeed >= 62 ? '#86efac' : '#bae6fd'} font-size="10.5" font-weight="800">
          {cadenceSpeed >= 62 ? '⚡ FLOW CADENCE!' : `PACE ${Math.round(90 + cadenceSpeed * 0.9)} SPM`}
        </text>
      {:else if mechanic === 'combat'}
        {#if shockwave}
          <circle
            cx={shockwave.x}
            cy={shockwave.y}
            r={12 + shockwave.t * 40}
            fill="none"
            stroke="#fde047"
            stroke-width={3.8 * (1 - shockwave.t)}
            opacity={1 - shockwave.t}
          />
        {/if}
        {#if combatPad && phaseState === 'playing'}
          {@const sweet = Math.abs(combatPad.ring - 0.34) <= 0.18}
          <g
            class="combat-pad-g"
            role="button"
            tabindex="0"
            aria-label={`Strike ${combatPad.label}`}
            onclick={strikeCombatPad}
            onkeydown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                strikeCombatPad();
              }
            }}
          >
            <circle
              cx={combatPad.x}
              cy={combatPad.y}
              r={18 + combatPad.ring * 30}
              fill="none"
              stroke={sweet ? '#4ade80' : '#f87171'}
              stroke-width={sweet ? '3.5' : '2.2'}
            />
            <circle
              cx={combatPad.x}
              cy={combatPad.y}
              r="23"
              fill={sweet ? 'rgba(74,222,128,0.38)' : 'rgba(248,113,113,0.36)'}
              stroke="#fef2f2"
              stroke-width="2"
            />
            <text x={combatPad.x} y={combatPad.y + 4} text-anchor="middle" fill="#ffffff" font-size="10.5" font-weight="800">
              {combatPad.label}
            </text>
          </g>
        {/if}
      {:else if mechanic === 'flow' && phaseState === 'playing'}
        <circle
          cx={orbX}
          cy={orbY}
          r="24"
          fill={flowAligned ? 'rgba(74,222,128,0.22)' : 'rgba(192,132,252,0.18)'}
          stroke={flowAligned ? '#4ade80' : '#c084fc'}
          stroke-width="2"
          stroke-dasharray="4 3"
        />
        <circle cx={orbX} cy={orbY} r="7" fill={flowAligned ? '#86efac' : '#e9d5ff'} />
        <text x={orbX} y={orbY + 38} text-anchor="middle" fill="#f3e8ff" font-size="10.5" font-weight="700">
          {flowAligned ? `✦ ${breathCue} (${Math.round(flowFill)}%)` : 'Guide pointer into orb or hold BREATHE'}
        </text>
        {#if pointerX !== null && pointerY !== null}
          <circle cx={pointerX} cy={pointerY} r="6.5" fill="none" stroke="#fff" stroke-width="2" opacity="0.85" />
        {/if}
      {/if}
    </svg>

    <!-- Impact Spark Particles -->
    {#each sparks as sp (sp.id)}
      <span class="ws-spark" style={`left:${sp.x}%; top:${sp.y}%; --sp-c:${sp.color}`}></span>
    {/each}

    <!-- Floating Tactile Cue Toast -->
    {#if popup}
      <div class="ws-popup {popup.tone}" style={`left:${popup.x}%; top:${popup.y}%`}>{popup.text}</div>
    {/if}
  </div>

  <!-- Station Progress Bar -->
  <div class="ws-prog-row">
    <div class="ws-prog-bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
      <div class="ws-prog-fill" style={`width: ${progressPct}%`}></div>
    </div>
    <span class="ws-prog-lbl">
      {#if mechanic === 'flow'}
        {progressPct}% aligned
      {:else}
        {progressCount} / {meta.targetCount}
      {/if}
    </span>
  </div>

  <!-- Dedicated Exercise-Specific Interactive Controls -->
  <div class="ws-controls">
    {#if phaseState === 'ready'}
      <button type="button" class="ws-main-btn start" onclick={startStation}>
        ▶ Play {meta.badge} ({setsRemaining} set{setsRemaining === 1 ? '' : 's'} · +30% XP)
      </button>
    {:else if phaseState === 'interlude'}
      <button type="button" class="ws-main-btn start" onclick={startStation}>
        ▶ Start {exercise.label} Now →
      </button>
    {:else if mechanic === 'lift'}
      <button
        type="button"
        class="ws-main-btn"
        class:lit={rigPropActive}
        onpointerdown={(e) => {
          e.preventDefault();
          liftHolding = true;
        }}
        onpointerup={releaseLift}
        onpointerleave={releaseLift}
        onpointercancel={releaseLift}
      >
        {rigPropActive ? '✦ RELEASE TO LOCK OUT! ✦' : liftHolding ? 'PRESSING UP…' : 'HOLD TO LIFT (or Space)'}
      </button>
    {:else if mechanic === 'bodyweight'}
      <button
        type="button"
        class="ws-main-btn"
        class:lit={rigPropActive}
        onpointerdown={(e) => {
          e.preventDefault();
          bwHolding = true;
        }}
        onpointerup={releaseBodyweight}
        onpointerleave={releaseBodyweight}
        onpointercancel={releaseBodyweight}
      >
        {rigPropActive ? '✦ RELEASE TO EXPLODE UP! ✦' : bwHolding ? 'LOWERING…' : 'HOLD TO LOWER (or Space)'}
      </button>
    {:else if mechanic === 'cadence'}
      <div class="ws-dual-btns">
        <button type="button" class="ws-main-btn" class:lit={nextFoot === 'left'} onclick={() => hitFoot('left')}> ◀ LEFT (A) </button>
        <button type="button" class="ws-main-btn" class:lit={nextFoot === 'right'} onclick={() => hitFoot('right')}> RIGHT (D) ▶ </button>
      </div>
    {:else if mechanic === 'combat'}
      <button type="button" class="ws-main-btn" class:lit={!!combatPad && Math.abs(combatPad.ring - 0.34) <= 0.18} onclick={strikeCombatPad}>
        {combatPad ? `STRIKE ${combatPad.label}! (or tap pad / Space)` : 'READY…'}
      </button>
    {:else}
      <button
        type="button"
        class="ws-main-btn"
        class:lit={flowAligned}
        onpointerdown={(e) => {
          e.preventDefault();
          flowHolding = true;
        }}
        onpointerup={() => (flowHolding = false)}
        onpointerleave={() => (flowHolding = false)}
        onpointercancel={() => (flowHolding = false)}
      >
        {flowAligned ? `✦ ${breathCue} · ALIGNING…` : 'HOLD TO BREATHE (or guide orb above)'}
      </button>
    {/if}

    <div class="ws-foot-row">
      <p class="ws-cue">{cueText || meta.title}</p>
      {#if onQuickFinishRemaining}
        <button type="button" class="ws-skip-btn" onclick={onQuickFinishRemaining}> ⚡ Quick-Finish Rest </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .ws-stage {
    position: relative;
    border: 1px solid color-mix(in oklab, var(--ws-accent, #5ec2a6) 38%, var(--line));
    border-radius: 12px;
    padding: 0.68rem 0.78rem;
    background: linear-gradient(180deg, rgba(14, 19, 29, 0.94), rgba(10, 14, 22, 0.98));
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    transition:
      border-color 0.18s ease,
      box-shadow 0.18s ease;
  }
  .ws-stage.flash-great {
    border-color: var(--good);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--good) 28%, transparent);
  }
  .ws-stage.flash-good {
    border-color: var(--sodium);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--sodium) 24%, transparent);
  }
  /* In the world: the character does the moving, so only the controls remain. */
  .in-world {
    border: 0;
    padding: 0;
    background: none;
  }
  .in-world .ws-rail,
  .in-world .ws-top,
  .in-world.metered .ws-hud-svg {
    display: none;
  }
  .in-world .ws-canvas-wrap {
    height: 9.5rem;
    border: 0;
    background: none;
    overflow: visible;
  }
  .in-world.metered .ws-canvas-wrap {
    height: 1.1rem;
  }
  .ws-meter {
    position: relative;
    height: 100%;
    border-radius: 999px;
    background: rgba(8, 12, 21, 0.75);
    border: 1px solid rgba(255, 255, 255, 0.2);
    overflow: hidden;
  }
  .ws-meter-zone,
  .ws-meter-fill {
    position: absolute;
    top: 0;
    bottom: 0;
  }
  .ws-meter-zone {
    background: color-mix(in srgb, var(--good) 45%, transparent);
  }
  .ws-meter-fill {
    left: 0;
    background: var(--ws-accent);
    opacity: 0.85;
  }
  .ws-meter-fill.hot {
    background: var(--good);
  }
  .ws-rail {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .ws-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    padding: 0.14rem 0.5rem;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: var(--ink-dim);
  }
  .ws-pill.active {
    border-color: var(--ws-accent, var(--good));
    background: color-mix(in oklab, var(--ws-accent, var(--good)) 20%, transparent);
    color: var(--paper);
    font-weight: 700;
  }
  .ws-pill.done {
    border-color: color-mix(in srgb, var(--good) 48%, transparent);
    color: var(--good);
  }
  .ws-dot {
    font-weight: 800;
    font-size: 0.68rem;
  }
  .ws-pill-lbl {
    max-width: 130px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ws-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .ws-badges,
  .ws-telemetry {
    display: flex;
    align-items: center;
    gap: 0.38rem;
    flex-wrap: wrap;
  }
  .ws-mode-pill {
    font-size: 0.72rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 0.14rem 0.5rem;
    border-radius: 999px;
    background: color-mix(in oklab, var(--ws-accent, #5ec2a6) 20%, transparent);
    border: 1px solid color-mix(in oklab, var(--ws-accent, #5ec2a6) 45%, transparent);
    color: #f8fafc;
  }
  .ws-sets-pill {
    font-size: 0.74rem;
    color: var(--ink-dim);
  }
  .ws-streak {
    font-size: 0.74rem;
    font-weight: 800;
    color: var(--warn);
  }
  .ws-bpm {
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--bad);
  }
  .ws-util {
    min-width: 28px;
    min-height: 28px;
    padding: 0 0.45rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
    font-size: 0.74rem;
    font-weight: 700;
  }
  .ws-util.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
    color: var(--paper);
  }
  .ws-canvas-wrap {
    position: relative;
    border-radius: 11px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    overflow: hidden;
    background: #080c15;
  }
  .ws-hud-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .ws-hud-svg.flow-interactive {
    pointer-events: auto;
    cursor: crosshair;
  }
  .combat-pad-g {
    pointer-events: auto;
    cursor: pointer;
  }
  .ws-spark {
    position: absolute;
    width: 26px;
    height: 26px;
    border-radius: 999px;
    transform: translate(-50%, -50%);
    pointer-events: none;
    border: 2px solid var(--sp-c, #4ade80);
    animation: ws-spark-burst 0.4s ease-out forwards;
  }
  @keyframes ws-spark-burst {
    0% {
      opacity: 0.95;
      transform: translate(-50%, -50%) scale(0.4);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(2.1);
    }
  }
  .ws-popup {
    position: absolute;
    transform: translate(-50%, -50%);
    pointer-events: none;
    font-size: 0.84rem;
    font-weight: 900;
    letter-spacing: 0.04em;
    padding: 0.2rem 0.58rem;
    border-radius: 999px;
    background: rgba(10, 15, 24, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.22);
    animation: ws-pop-rise 0.65s ease-out forwards;
  }
  .ws-popup.great {
    color: var(--good);
    border-color: var(--good);
  }
  .ws-popup.good {
    color: var(--warn);
    border-color: var(--sodium);
  }
  .ws-popup.miss {
    color: var(--bad);
    border-color: var(--bad);
  }
  @keyframes ws-pop-rise {
    0% {
      opacity: 0;
      transform: translate(-50%, -25%) scale(0.85);
    }
    20% {
      opacity: 1;
      transform: translate(-50%, -55%) scale(1.06);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -95%) scale(1);
    }
  }
  .ws-prog-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .ws-prog-bar {
    flex: 1;
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }
  .ws-prog-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--ws-accent, #5ec2a6), #4ade80);
    transition: width 0.14s ease;
  }
  .ws-prog-lbl {
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--muted);
    min-width: 66px;
    text-align: right;
  }
  .ws-controls {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .ws-dual-btns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.45rem;
  }
  .ws-main-btn {
    width: 100%;
    min-height: 44px;
    padding: 0.58rem 0.9rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: 0.88rem;
    font-weight: 800;
    cursor: pointer;
    user-select: none;
    touch-action: manipulation;
    transition:
      transform 0.08s ease,
      background 0.14s ease,
      border-color 0.14s ease;
  }
  .ws-main-btn:active {
    transform: scale(0.985);
  }
  .ws-main-btn.start {
    border-color: var(--ws-accent, var(--good));
    background: color-mix(in oklab, var(--ws-accent, var(--good)) 24%, var(--sunken));
  }
  .ws-main-btn.lit {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 26%, var(--sunken));
    color: var(--paper);
    box-shadow: 0 0 14px color-mix(in srgb, var(--good) 24%, transparent);
  }
  .ws-foot-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .ws-cue {
    margin: 0;
    font-size: 0.76rem;
    color: var(--muted);
  }
  .ws-skip-btn {
    min-height: 28px;
    padding: 0.2rem 0.55rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: 0.73rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ws-skip-btn:hover {
    background: var(--raised);
    color: var(--paper);
  }
</style>

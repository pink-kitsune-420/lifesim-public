<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import {
    BUILTIN_POSES,
    characterRigPaletteOf,
    interpolatePose,
    resolveStationAsset,
    type MinigameSpec,
    type PoseId,
    type SkeletonPose,
  } from '@lifesim/bundled';
  import { foley } from '../lib/foley';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import ActivityFigure from './ActivityFigure.svelte';

  let {
    spec,
    optionLabel = '',
    companionId = undefined,
    onFinish,
    onProgress,
    onSkipRest,
    onAlwaysAuto,
  }: {
    spec: MinigameSpec;
    optionLabel?: string;
    companionId?: string;
    onFinish: (score: number) => void;
    onProgress?: (avgScore: number, roundsDone: number, totalRounds: number) => void;
    onSkipRest?: (avgScore: number, partialRatio: number) => void;
    onAlwaysAuto?: () => void;
  } = $props();

  const totalRounds = $derived(Math.max(2, spec.rounds || 4));
  const relaxed = $derived(session.minigameRelaxed);
  const cozy = $derived(session.minigameCozy);

  let round = $state(0);
  let scores = $state<number[]>([]);
  let streak = $state(0);
  let cue = $state('');
  let popup = $state<{ id: number; text: string; tone: 'great' | 'good' | 'miss' } | null>(null);
  let popSeq = 0;
  let recoilY = $state(0);
  let done = $state(false);
  let finalScore = $state(0);

  // ---- Existing Mechanics State (precision, breath, focus, sequence) ----
  let cursor = $state(0.15);
  let cursorDir = $state(1);
  let breathLevel = $state(0.12);
  let breathHolding = $state(false);
  let focusTargets = $state<{ id: number; x: number; y: number; label: string; ring: number }[]>([]);
  let focusSeq = 0;
  let seqTarget = $state<string[]>([]);
  let seqProgress = $state(0);

  // ---- New Mechanics State (memory, sort, rhythm, observe) ----
  interface MemoryCard {
    uid: number;
    pairId: string;
    label: string;
    icon: string;
    flipped: boolean;
    matched: boolean;
  }
  let memCards = $state<MemoryCard[]>([]);
  let memSelected = $state<number[]>([]);
  let memLock = $state(false);

  interface SortPrompt {
    item: string;
    binId: string;
  }
  let sortPrompt = $state<SortPrompt | null>(null);

  let rhythmLane = $state(0); // 0, 1, 2
  let rhythmRing = $state(1); // 1 -> 0

  interface ObservePin {
    id: number;
    label: string;
    icon: string;
    x: number;
    y: number;
    found: boolean;
  }
  let observePins = $state<ObservePin[]>([]);

  let animPhase = $state(0);
  let actionPulse = $state(0); // transient pose peak blend on interaction
  let rafId = 0;

  const companion = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g || !spec.showCompanion) return null;
    const targetId = companionId && g.world.characters[companionId] ? companionId : g.presentAt(g.player.location, g.player.id)[0]?.id;
    if (!targetId) return null;
    const known = !!g.rel(g.player.id, targetId).flags.knowsName;
    const rawName = g.displayName(g.player.id, targetId);
    const shortName = known
      ? rawName.split(/\s+/)[0] || spec.companionRoleLabel || 'Guest'
      : (() => {
          const noun = rawName
            .replace(/^(a|an|the|someone)\s+/i, '')
            .split(/\s+(?:with|in|who|from|carrying|holding|reading|wearing)\s+/i)[0]!
            .split(/\s+/)
            .slice(-2)
            .join(' ')
            .trim();
          return noun ? noun.charAt(0).toUpperCase() + noun.slice(1) : spec.companionRoleLabel || 'Guest';
        })();
    return {
      id: targetId,
      label: shortName,
      palette: characterRigPaletteOf(g, targetId, 'casual'),
    };
  });

  const playerPalette = $derived.by(() => {
    session.version;
    return characterRigPaletteOf(session.game, session.game?.player.id, spec.outfitContext);
  });

  const stationBackdrop = $derived.by(() => {
    const mapKey =
      spec.sceneProp === 'cafe-bar' || spec.sceneProp === 'cafe-table'
        ? 'station.kitchen-stovetop'
        : spec.sceneProp === 'selfcare-aura' || spec.sceneProp === 'couch-lounge'
          ? 'station.yoga-mat'
          : 'station.gym-floor';
    const res = resolveStationAsset(mapKey);
    return res.generated ? res.url : null;
  });

  function resolvePoseSafe(key: string | undefined, fallback: PoseId): SkeletonPose {
    if (key && key in BUILTIN_POSES) return BUILTIN_POSES[key as PoseId];
    return BUILTIN_POSES[fallback];
  }

  // Strictly bind player animation pose to spec.posePair (never gym/sink fallbacks!).
  const playerPose = $derived.by<SkeletonPose>(() => {
    const poseA = resolvePoseSafe(spec.posePair?.[0], 'sit-cafe-idle');
    const poseB = resolvePoseSafe(spec.posePair?.[1], 'sit-cafe-sip');
    if (spec.mechanic === 'breath') {
      return interpolatePose(poseA, poseB, breathLevel);
    }
    const wave = (Math.sin(animPhase * 2.1) + 1) / 2;
    const blend = Math.max(wave * 0.58, actionPulse);
    return interpolatePose(poseA, poseB, Math.min(1, blend));
  });

  const companionPose = $derived.by<SkeletonPose | null>(() => {
    if (!companion) return null;
    const base = resolvePoseSafe(spec.companionPose, 'sit-cafe-idle');
    const sip = BUILTIN_POSES['sit-cafe-sip'];
    const sway = (Math.sin(animPhase * 1.3 + 1.1) + 1) / 2;
    return interpolatePose(base, sip, sway * 0.32);
  });

  const sweetHalf = $derived(relaxed ? 0.2 : 0.13);
  const inSweetZone = $derived(Math.abs(cursor - 0.5) <= sweetHalf);
  const inBreathSweet = $derived(breathLevel >= (relaxed ? 0.62 : 0.72) && breathLevel <= 0.96);
  const inRhythmSweet = $derived(rhythmRing >= (relaxed ? 0.12 : 0.18) && rhythmRing <= (relaxed ? 0.58 : 0.46));

  const sortBins = $derived(
    spec.sortBins ?? [
      { id: 'a', label: 'Inbox / Quick', icon: '📥', items: ['Quick Note', 'Priority Task', 'Morning Check'] },
      { id: 'b', label: 'Archive / Store', icon: '📦', items: ['Reference File', 'Stock Box', 'Saved Item'] },
      { id: 'c', label: 'Deliver / Share', icon: '✨', items: ['Guest Parcel', 'Finished Folder', 'Ready Pack'] },
    ],
  );
  const rhythmLanes = $derived(
    spec.rhythmLanes ?? [
      { key: 'a', label: 'Beat 1', icon: '🎵', color: '#38bdf8' },
      { key: 's', label: 'Beat 2', icon: '✨', color: '#a855f7' },
      { key: 'd', label: 'Beat 3', icon: '⚡', color: '#fbbf24' },
    ],
  );

  function avgSoFar(): number {
    if (!scores.length) return 75;
    return Math.round(scores.reduce((s, n) => s + n, 0) / scores.length);
  }

  const isSeatedOrCalm = $derived(
    Boolean(spec.posePair?.[0]?.startsWith('sit-')) || spec.mechanic === 'observe' || spec.mechanic === 'breath' || spec.mechanic === 'memory',
  );

  function showPopup(text: string, tone: 'great' | 'good' | 'miss') {
    popup = { id: ++popSeq, text, tone };
    recoilY = isSeatedOrCalm ? 0 : tone === 'great' ? -2 : tone === 'good' ? -1 : 1;
    actionPulse = 1;
  }

  function nextSortPrompt(idx: number): SortPrompt {
    const bIdx = (idx * 7 + 1) % sortBins.length;
    const bin = sortBins[bIdx]!;
    const item = bin.items[idx % bin.items.length] ?? bin.label;
    return { item, binId: bin.id };
  }

  function setupRound(idx: number) {
    const cues = Array.isArray(spec.cues) && spec.cues.length ? spec.cues : null;
    cue = cues ? (cues[idx % cues.length] ?? spec.subtitle) : spec.subtitle;
    if (spec.mechanic === 'sequence') {
      const toks = spec.sequenceTokens ?? [
        { id: 'a', label: 'Prep', icon: '✦', color: '#38bdf8' },
        { id: 'b', label: 'Craft', icon: '⚡', color: '#f59e0b' },
        { id: 'c', label: 'Finish', icon: '✨', color: '#4ade80' },
      ];
      const len = Math.min(3, toks.length);
      const pattern: string[] = [];
      for (let i = 0; i < len; i++) pattern.push(toks[(idx + i) % toks.length]!.id);
      if (toks.length >= 4) pattern[len - 1] = toks[toks.length - 1]!.id;
      seqTarget = pattern;
      seqProgress = 0;
    } else if (spec.mechanic === 'focus') {
      const words = ['Insight', 'Spark', 'Flow', 'Clarity', 'Rhythm', 'Focus'];
      focusTargets = [
        {
          id: ++focusSeq,
          x: 20 + ((idx * 23 + 17) % 60),
          y: 26 + ((idx * 31 + 19) % 48),
          label: words[idx % words.length]!,
          ring: 1,
        },
      ];
    } else if (spec.mechanic === 'breath') {
      breathLevel = 0.14;
      breathHolding = false;
    } else if (spec.mechanic === 'sort') {
      sortPrompt = nextSortPrompt(idx);
    } else if (spec.mechanic === 'rhythm') {
      rhythmLane = (idx * 2 + 1) % rhythmLanes.length;
      rhythmRing = 1;
    }
  }

  function setupBoardOnce() {
    if (spec.mechanic === 'memory') {
      const pairs = (
        spec.memoryPairs ?? [
          { id: 'theory', label: 'Idea', icon: '📘' },
          { id: 'formula', label: 'Logic', icon: '📐' },
          { id: 'lab', label: 'Lab', icon: '🧪' },
        ]
      ).slice(0, Math.min(4, Math.max(2, Math.floor(totalRounds))));
      const deck: MemoryCard[] = [];
      let uid = 1;
      for (const p of pairs) {
        deck.push({ uid: uid++, pairId: p.id, label: p.label, icon: p.icon, flipped: false, matched: false });
        deck.push({ uid: uid++, pairId: p.id, label: p.label, icon: p.icon, flipped: false, matched: false });
      }
      // Deterministic shuffle
      for (let i = deck.length - 1; i > 0; i--) {
        const j = (i * 5 + 3) % (i + 1);
        [deck[i], deck[j]] = [deck[j]!, deck[i]!];
      }
      memCards = deck;
      if (relaxed) {
        memCards = deck.map((c) => ({ ...c, flipped: true }));
        memLock = true;
        setTimeout(() => {
          memCards = memCards.map((c) => (c.matched ? c : { ...c, flipped: false }));
          memLock = false;
        }, 1400);
      }
    } else if (spec.mechanic === 'observe') {
      const details = spec.observeDetails ?? [
        { label: 'Warm sunlit corner', icon: '☀️', x: 24, y: 28 },
        { label: 'Quiet ambient hum', icon: '☕', x: 68, y: 58 },
        { label: 'Unfolding street rhythm', icon: '🪟', x: 74, y: 26 },
      ];
      observePins = details.slice(0, totalRounds).map((d, idx) => ({
        id: idx + 1,
        ...d,
        found: false,
      }));
    }
  }

  function recordRoundScore(val: number, label: string, tone: 'great' | 'good' | 'miss') {
    const safeVal = cozy ? Math.max(76, val) : val;
    const safeTone = cozy && tone === 'miss' ? 'good' : tone;
    scores = [...scores, safeVal];
    if (safeTone === 'miss') {
      streak = 0;
      foley.playBeat(false);
    } else {
      streak++;
      if (safeTone === 'great') foley.playSuccess();
      else foley.playHit();
    }
    showPopup(safeTone === 'miss' && cozy ? 'Cozy Save!' : label, safeTone);
    const nextDone = scores.length;
    onProgress?.(avgSoFar(), nextDone, totalRounds);
    if (round + 1 >= totalRounds) {
      const avg = avgSoFar();
      finalScore = Math.min(100, avg + Math.min(8, streak * 2));
      done = true;
      foley.playSuccess();
      onFinish(finalScore);
    } else {
      round++;
      setupRound(round);
    }
  }

  function handlePrecisionTap() {
    if (done) return;
    const dist = Math.abs(cursor - 0.5);
    if (dist <= sweetHalf * 0.52) recordRoundScore(98, 'PERFECT!', 'great');
    else if (dist <= sweetHalf) recordRoundScore(84, 'GREAT!', 'good');
    else recordRoundScore(62, 'OFF-BEAT', 'miss');
  }

  function handleSequencePick(tokenId: string) {
    if (done) return;
    const expected = seqTarget[seqProgress];
    if (tokenId === expected) {
      foley.playHit();
      seqProgress++;
      if (seqProgress >= seqTarget.length) {
        recordRoundScore(96, 'ORDER PERFECT!', 'great');
      }
    } else if (cozy) {
      foley.playBubble();
      showPopup('Try the glowing step!', 'good');
    } else {
      foley.playBeat(false);
      streak = 0;
      showPopup('Wrong step — reset', 'miss');
      seqProgress = 0;
    }
  }

  function handleFocusCatch(targetId: number) {
    if (done) return;
    const t = focusTargets.find((f) => f.id === targetId);
    if (!t) return;
    const dist = Math.abs(t.ring - 0.32);
    if (dist <= (relaxed ? 0.28 : 0.18)) recordRoundScore(97, 'FLOW CATCH!', 'great');
    else recordRoundScore(82, 'NICE!', 'good');
  }

  function releaseBreath() {
    if (!breathHolding || done) return;
    breathHolding = false;
    if (inBreathSweet) recordRoundScore(96, 'CENTERED ✦', 'great');
    else if (breathLevel >= 0.45) recordRoundScore(82, 'CALM', 'good');
    else recordRoundScore(66, 'TOO QUICK', 'miss');
  }

  function handleMemoryFlip(uid: number) {
    if (done || memLock) return;
    const card = memCards.find((c) => c.uid === uid);
    if (!card || card.flipped || card.matched) return;
    foley.playBubble();
    memCards = memCards.map((c) => (c.uid === uid ? { ...c, flipped: true } : c));
    const sel = [...memSelected, uid];
    memSelected = sel;
    if (sel.length === 2) {
      const a = memCards.find((c) => c.uid === sel[0])!;
      const b = memCards.find((c) => c.uid === sel[1])!;
      if (a.pairId === b.pairId) {
        memCards = memCards.map((c) => (c.uid === a.uid || c.uid === b.uid ? { ...c, matched: true } : c));
        memSelected = [];
        const matchedPairs = memCards.filter((c) => c.matched).length / 2;
        const totalPairs = memCards.length / 2;
        scores = [...scores, 96];
        streak++;
        foley.playSuccess();
        showPopup(`MATCHED ${a.label.toUpperCase()}!`, 'great');
        onProgress?.(avgSoFar(), matchedPairs, totalPairs);
        if (matchedPairs >= totalPairs) {
          finalScore = Math.min(100, avgSoFar() + Math.min(8, streak * 2));
          done = true;
          onFinish(finalScore);
        }
      } else {
        memLock = true;
        foley.playBeat(false);
        scores = [...scores, cozy ? 80 : 68];
        if (!cozy) streak = 0;
        setTimeout(() => {
          memCards = memCards.map((c) => (c.uid === a.uid || c.uid === b.uid ? { ...c, flipped: false } : c));
          memSelected = [];
          memLock = false;
        }, 620);
      }
    }
  }

  function handleSortPick(binId: string) {
    if (done || !sortPrompt) return;
    if (binId === sortPrompt.binId) {
      recordRoundScore(95, 'SORTED!', 'great');
    } else if (cozy) {
      recordRoundScore(80, 'COZY SORT!', 'good');
    } else {
      recordRoundScore(60, 'WRONG BIN', 'miss');
    }
  }

  function handleRhythmHit(laneIdx: number) {
    if (done) return;
    if (laneIdx === rhythmLane) {
      if (inRhythmSweet) recordRoundScore(97, 'ON BEAT! ✦', 'great');
      else recordRoundScore(84, 'GOOD BEAT', 'good');
    } else if (cozy) {
      recordRoundScore(78, 'SOFT BEAT', 'good');
    } else {
      recordRoundScore(62, 'WRONG PAD', 'miss');
    }
  }

  function handleObserveSpot(pinId: number) {
    if (done) return;
    const pin = observePins.find((p) => p.id === pinId);
    if (!pin || pin.found) return;
    observePins = observePins.map((p) => (p.id === pinId ? { ...p, found: true } : p));
    const foundCount = observePins.filter((p) => p.found).length;
    scores = [...scores, 96];
    streak++;
    foley.playSuccess();
    showPopup(`Noticed: ${pin.label}`, 'great');
    onProgress?.(avgSoFar(), foundCount, observePins.length);
    if (foundCount >= observePins.length) {
      finalScore = 96;
      done = true;
      onFinish(finalScore);
    }
  }

  function handleSkipNow() {
    if (done) return;
    const ratio =
      spec.mechanic === 'memory' && memCards.length
        ? memCards.filter((c) => c.matched).length / memCards.length
        : spec.mechanic === 'observe' && observePins.length
          ? observePins.filter((p) => p.found).length / observePins.length
          : scores.length / totalRounds;
    onSkipRest?.(avgSoFar(), ratio);
  }

  function onKey(e: KeyboardEvent) {
    if (done) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

    if (e.key === 's' || e.key === 'S') {
      if (spec.mechanic !== 'rhythm') {
        e.preventDefault();
        handleSkipNow();
        return;
      }
    }

    if (spec.mechanic === 'precision' && (e.code === 'Space' || e.key === 'Enter')) {
      e.preventDefault();
      handlePrecisionTap();
    } else if (spec.mechanic === 'breath' && e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) breathHolding = true;
    } else if (spec.mechanic === 'focus' && e.code === 'Space' && focusTargets[0]) {
      e.preventDefault();
      handleFocusCatch(focusTargets[0].id);
    } else if (spec.mechanic === 'observe' && e.code === 'Space') {
      const next = observePins.find((p) => !p.found);
      if (next) {
        e.preventDefault();
        handleObserveSpot(next.id);
      }
    } else if (spec.mechanic === 'sequence' && /^[1-4]$/.test(e.key)) {
      const tok = (spec.sequenceTokens ?? [])[Number(e.key) - 1];
      if (tok) {
        e.preventDefault();
        handleSequencePick(tok.id);
      }
    } else if (spec.mechanic === 'sort') {
      if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault();
        if (sortBins[0]) handleSortPick(sortBins[0].id);
      } else if (e.key === 'ArrowDown' || e.key === '2') {
        e.preventDefault();
        if (sortBins[1]) handleSortPick(sortBins[1].id);
      } else if (e.key === 'ArrowRight' || e.key === '3') {
        e.preventDefault();
        if (sortBins[2]) handleSortPick(sortBins[2].id);
      }
    } else if (spec.mechanic === 'rhythm') {
      const lk = e.key.toLowerCase();
      if (lk === 'a' || e.key === '1') {
        e.preventDefault();
        handleRhythmHit(0);
      } else if (lk === 's' || e.key === '2') {
        e.preventDefault();
        handleRhythmHit(1);
      } else if (lk === 'd' || e.key === '3') {
        e.preventDefault();
        handleRhythmHit(2);
      }
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (spec.mechanic === 'breath' && e.code === 'Space') {
      e.preventDefault();
      releaseBreath();
    }
  }

  onMount(() => {
    setupBoardOnce();
    setupRound(0);
    let last = performance.now();
    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      animPhase += dt;
      if (actionPulse > 0) actionPulse = Math.max(0, actionPulse - dt * 2.6);
      if (recoilY !== 0) recoilY = Math.abs(recoilY) < 0.08 ? 0 : recoilY * Math.max(0, 1 - dt * 14);
      if (!done) {
        const speedMul = relaxed ? 0.62 : 1;
        if (spec.mechanic === 'precision') {
          cursor += cursorDir * dt * 0.92 * speedMul;
          if (cursor >= 0.96) {
            cursor = 0.96;
            cursorDir = -1;
          } else if (cursor <= 0.04) {
            cursor = 0.04;
            cursorDir = 1;
          }
        } else if (spec.mechanic === 'breath') {
          if (breathHolding) {
            breathLevel = Math.min(1, breathLevel + dt * 0.48 * speedMul);
            if (breathLevel >= 0.99) releaseBreath();
          } else {
            breathLevel = Math.max(0.12, breathLevel - dt * 0.32);
          }
        } else if (spec.mechanic === 'focus' && focusTargets.length) {
          focusTargets = focusTargets.map((t) => {
            let nextRing = t.ring - dt * 0.45 * speedMul;
            if (nextRing < 0.08) nextRing = 1;
            return { ...t, ring: nextRing };
          });
        } else if (spec.mechanic === 'rhythm') {
          rhythmRing -= dt * 0.56 * speedMul;
          if (rhythmRing < 0.06) rhythmRing = 1;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (!document.hidden && !rafId) {
        last = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    rafId = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(rafId);
      rafId = 0;
    };
  });

  onDestroy(() => cancelAnimationFrame(rafId));
</script>

<svelte:window onkeydown={onKey} onkeyup={onKeyUp} />

<div
  class="ums"
  class:in-world={ui.stageInWorld}
  class:pins={spec.mechanic === 'focus' || spec.mechanic === 'observe'}
  style:--ums-accent={spec.accent}
>
  <div class="ums-top-strip">
    <div class="ums-steps" aria-label="Activity progress">
      {#if spec.mechanic === 'memory'}
        {@const donePairs = memCards.filter((c) => c.matched).length / 2}
        {@const totPairs = Math.max(1, memCards.length / 2)}
        <span class="step-label">Pairs {donePairs} / {totPairs}</span>
      {:else if spec.mechanic === 'observe'}
        {@const foundCount = observePins.filter((p) => p.found).length}
        <span class="step-label">Moments {foundCount} / {observePins.length}</span>
      {:else}
        {#each Array.from({ length: totalRounds }) as _, i (i)}
          <span class="step-dot" class:done={i < round || done} class:active={i === round && !done}></span>
        {/each}
        <span class="step-label">Round {Math.min(round + 1, totalRounds)} / {totalRounds}</span>
      {/if}
    </div>
    <div class="ums-meta-pills">
      {#if streak >= 2}<span class="pill streak">🔥 {streak}× Flow</span>{/if}
      {#if relaxed}<span class="pill assist">Relaxed</span>{/if}
      {#if cozy}<span class="pill assist">Cozy</span>{/if}
      {#if companion}<span class="pill npc">With {companion.label}</span>{/if}
    </div>
  </div>

  <div class="ums-arena">
    <ActivityFigure
      pose={playerPose}
      palette={playerPalette}
      prop={spec.sceneProp}
      propValue={spec.mechanic === 'breath' ? breathLevel : spec.mechanic === 'rhythm' ? animPhase * 0.25 : cursor}
      propActive={inSweetZone || inBreathSweet || inRhythmSweet || seqProgress > 0 || actionPulse > 0}
      accent={spec.accent}
      {stationBackdrop}
      {recoilY}
      {companionPose}
      companionPalette={companion?.palette ?? null}
      companionLabel={companion?.label ?? ''}
      playerLabel={playerPalette.displayName ?? 'You'}
      theater
    />

    {#if spec.mechanic === 'focus' && !done}
      <div class="focus-layer">
        {#each focusTargets as t (t.id)}
          <button type="button" class="focus-orb" style:left={`${t.x}%`} style:top={`${t.y}%`} onclick={() => handleFocusCatch(t.id)}>
            <span class="orb-ring" style:transform={`scale(${0.65 + t.ring * 1.15})`}></span>
            <span class="orb-core">{t.label}</span>
          </button>
        {/each}
      </div>
    {:else if spec.mechanic === 'observe' && !done}
      <div class="focus-layer">
        {#each observePins as pin (pin.id)}
          {#if !pin.found}
            <button type="button" class="observe-pin" style:left={`${pin.x}%`} style:top={`${pin.y}%`} onclick={() => handleObserveSpot(pin.id)}>
              <span aria-hidden="true">{pin.icon}</span>
              <strong>{pin.label}</strong>
            </button>
          {/if}
        {/each}
      </div>
    {/if}

    {#if popup}
      {#key popup.id}
        <div class="ums-popup {popup.tone}">{popup.text}</div>
      {/key}
    {/if}
  </div>

  <p class="ums-cue">{cue || optionLabel || spec.subtitle}</p>

  {#if !done}
    <div class="ums-controls">
      {#if spec.mechanic === 'precision'}
        <div class="prec-track" aria-hidden="true">
          <div class="prec-sweet" style:left={`${(0.5 - sweetHalf) * 100}%`} style:width={`${sweetHalf * 200}%`}></div>
          <div class="prec-cursor" class:hot={inSweetZone} style:left={`${cursor * 100}%`}></div>
        </div>
        <button type="button" class="ums-primary-btn" onclick={handlePrecisionTap}>
          ✦ Lock In Rhythm <small>(Space)</small>
        </button>
      {:else if spec.mechanic === 'breath'}
        <div class="breath-track" aria-hidden="true">
          <div class="breath-sweet" style:left={`${relaxed ? 62 : 72}%`} style:width={`${relaxed ? 34 : 24}%`}></div>
          <div class="breath-fill" class:hot={inBreathSweet} style:width={`${breathLevel * 100}%`}></div>
        </div>
        <button
          type="button"
          class="ums-primary-btn"
          class:holding={breathHolding}
          onpointerdown={() => (breathHolding = true)}
          onpointerup={releaseBreath}
          onpointerleave={releaseBreath}
        >
          {breathHolding ? (inBreathSweet ? '✦ Release Gently Now!' : 'Inhaling… Keep Holding') : 'Hold to Breathe In (Space)'}
        </button>
      {:else if spec.mechanic === 'sequence'}
        {@const toks = spec.sequenceTokens ?? []}
        <div class="seq-queue" aria-label="Target order steps">
          {#each seqTarget as tid, idx (idx)}
            {@const tok = toks.find((t) => t.id === tid)}
            <span class="seq-step" class:done={idx < seqProgress} class:next={idx === seqProgress}>
              {tok?.icon ?? '•'}
              {tok?.label ?? tid}
            </span>
          {/each}
        </div>
        <div class="seq-buttons">
          {#each toks as tok, idx (tok.id)}
            <button type="button" class="seq-btn" class:glow={seqTarget[seqProgress] === tok.id} onclick={() => handleSequencePick(tok.id)}>
              <span class="seq-key">{idx + 1}</span>
              <span class="seq-ico" aria-hidden="true">{tok.icon}</span>
              <strong>{tok.label}</strong>
            </button>
          {/each}
        </div>
      {:else if spec.mechanic === 'memory'}
        <div class="mem-grid" role="group" aria-label="Concept memory cards">
          {#each memCards as card (card.uid)}
            <button
              type="button"
              class="mem-card"
              class:flipped={card.flipped || card.matched}
              class:matched={card.matched}
              disabled={card.matched || memLock}
              onclick={() => handleMemoryFlip(card.uid)}
            >
              {#if card.flipped || card.matched}
                <span class="mem-ico" aria-hidden="true">{card.icon}</span>
                <strong>{card.label}</strong>
              {:else}
                <span class="mem-back">?</span>
              {/if}
            </button>
          {/each}
        </div>
      {:else if spec.mechanic === 'sort'}
        {#if sortPrompt}
          <div class="sort-item-card">
            <small>Item to sort</small>
            <strong>{sortPrompt.item}</strong>
          </div>
        {/if}
        <div class="sort-bins">
          {#each sortBins as bin, idx (bin.id)}
            <button type="button" class="seq-btn sort-bin" onclick={() => handleSortPick(bin.id)}>
              <span class="seq-key">{idx + 1}</span>
              <span class="seq-ico" aria-hidden="true">{bin.icon}</span>
              <strong>{bin.label}</strong>
            </button>
          {/each}
        </div>
      {:else if spec.mechanic === 'rhythm'}
        <div class="rhythm-lanes">
          {#each rhythmLanes as lane, idx (lane.key)}
            {@const isTarget = idx === rhythmLane}
            <button
              type="button"
              class="rhythm-pad"
              class:target={isTarget}
              class:hot={isTarget && inRhythmSweet}
              style:--lane-color={lane.color}
              onclick={() => handleRhythmHit(idx)}
            >
              {#if isTarget}
                <span class="rhythm-ring" style:transform={`scale(${0.75 + rhythmRing * 0.75})`}></span>
              {/if}
              <span class="seq-key">{lane.key.toUpperCase()}</span>
              <span class="seq-ico" aria-hidden="true">{lane.icon}</span>
              <strong>{lane.label}</strong>
            </button>
          {/each}
        </div>
      {:else if spec.mechanic === 'observe'}
        <p class="focus-hint">Tap any glowing detail in the scene (or press <strong>Space</strong>) to soak in the moment.</p>
      {:else if spec.mechanic === 'focus'}
        <p class="focus-hint">Click the glowing insight orb on stage (or press <strong>Space</strong>) as its ring converges!</p>
      {/if}

      <div class="ums-skip-strip">
        <button type="button" class="ums-skip-btn" onclick={handleSkipNow}>
          {#if scores.length > 0}
            Skip Rest · Keep Earned Progress
          {:else}
            Quick Auto-Complete (Base Skill)
          {/if}
        </button>
        {#if onAlwaysAuto}
          <button type="button" class="ums-always-btn" onclick={onAlwaysAuto}> Always Auto this activity </button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .ums {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    width: min(860px, 100%);
    margin: 0 auto;
  }
  .ums-top-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
  }
  .ums-steps {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .step-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
    border: 1px solid rgba(255, 255, 255, 0.2);
    transition: all 0.2s ease;
  }
  .step-dot.done {
    background: var(--good);
    border-color: var(--good);
  }
  .step-dot.active {
    width: 24px;
    background: var(--ums-accent);
    border-color: var(--ums-accent);
  }
  .step-label {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--muted);
    margin-left: 0.25rem;
  }
  .ums-meta-pills {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .pill {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
  }
  .pill.streak {
    border-color: var(--warn);
    color: var(--warn);
    background: color-mix(in srgb, var(--warn) 16%, transparent);
  }
  .pill.npc {
    border-color: var(--ums-accent);
    color: var(--paper);
  }
  .ums-arena {
    position: relative;
    width: min(820px, 100%);
    aspect-ratio: 420 / 220;
    margin: 0 auto;
    border-radius: 16px;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #090e1a;
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.48);
  }
  .ums-arena :global(.pr-svg) {
    width: 100%;
    height: 100%;
    max-height: none;
  }
  /* In the world: the character is the scene, so only the controls remain. */
  .in-world .ums-arena {
    aspect-ratio: auto;
    height: 0;
    border: 0;
    background: none;
    box-shadow: none;
    overflow: visible;
  }
  .in-world.pins .ums-arena {
    height: 9rem;
  }
  .in-world .ums-always-btn {
    display: none;
  }
  .focus-layer {
    position: absolute;
    inset: 0;
  }
  .focus-orb {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 84px;
    height: 84px;
    border: 0;
    background: transparent;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .orb-ring {
    position: absolute;
    inset: 4px;
    border-radius: 50%;
    border: 2.5px solid var(--ums-accent);
    opacity: 0.85;
    pointer-events: none;
  }
  .orb-core {
    position: relative;
    z-index: 1;
    padding: 0.35rem 0.65rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.88);
    border: 2px solid var(--ums-accent);
    color: #fff;
    font-size: 0.78rem;
    font-weight: 800;
    box-shadow: 0 0 18px var(--ums-accent);
  }
  .observe-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.32rem 0.72rem;
    border-radius: 999px;
    border: 1.5px solid var(--ums-accent);
    background: rgba(15, 23, 42, 0.86);
    color: #f8fafc;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 0 18px color-mix(in srgb, var(--ums-accent) 40%, transparent);
  }
  .observe-pin:hover {
    background: color-mix(in srgb, var(--ums-accent) 28%, rgba(15, 23, 42, 0.94));
  }
  .ums-popup {
    position: absolute;
    top: 12%;
    left: 50%;
    transform: translateX(-50%);
    padding: 0.28rem 0.85rem;
    border-radius: 999px;
    font-weight: 800;
    font-size: 0.9rem;
    pointer-events: none;
    animation: popRise 0.55s ease forwards;
  }
  .ums-popup.great {
    background: color-mix(in srgb, var(--good) 24%, var(--sunken));
    border: 1.5px solid var(--good);
    color: var(--good);
  }
  .ums-popup.good {
    background: color-mix(in srgb, var(--info) 24%, var(--sunken));
    border: 1.5px solid var(--info);
    color: var(--info);
  }
  .ums-popup.miss {
    background: color-mix(in srgb, var(--bad) 24%, var(--sunken));
    border: 1.5px solid var(--bad);
    color: var(--bad);
  }
  @keyframes popRise {
    from {
      opacity: 0;
      transform: translate(-50%, 8px) scale(0.92);
    }
    30% {
      opacity: 1;
      transform: translate(-50%, 0) scale(1.04);
    }
    to {
      opacity: 0;
      transform: translate(-50%, -14px) scale(0.98);
    }
  }
  .ums-cue {
    margin: 0;
    text-align: center;
    font-size: 0.94rem;
    font-weight: 600;
    color: #e2e8f0;
  }
  .ums-controls {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    align-items: center;
  }
  .prec-track,
  .breath-track {
    position: relative;
    width: min(560px, 100%);
    height: 22px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .prec-sweet,
  .breath-sweet {
    position: absolute;
    top: 0;
    bottom: 0;
    background: rgba(74, 222, 128, 0.28);
    border-left: 2px solid #4ade80;
    border-right: 2px solid #4ade80;
  }
  .prec-cursor {
    position: absolute;
    top: 2px;
    bottom: 2px;
    width: 14px;
    margin-left: -7px;
    border-radius: 999px;
    background: #f8fafc;
    box-shadow: 0 0 12px rgba(255, 255, 255, 0.7);
  }
  .prec-cursor.hot {
    background: #4ade80;
    box-shadow: 0 0 16px #4ade80;
  }
  .breath-fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    background: linear-gradient(90deg, rgba(192, 132, 252, 0.55), var(--ums-accent));
    transition: width 0.04s linear;
  }
  .breath-fill.hot {
    background: linear-gradient(90deg, #4ade80, #86efac);
  }
  .ums-primary-btn {
    min-height: 2.9rem;
    min-width: min(320px, 100%);
    padding: 0.5rem 1.35rem;
    border-radius: 12px;
    border: 1.5px solid var(--ums-accent);
    background: color-mix(in srgb, var(--ums-accent) 24%, var(--sunken));
    color: var(--paper);
    font-size: 0.96rem;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    user-select: none;
  }
  .ums-primary-btn.holding,
  .ums-primary-btn:hover {
    background: color-mix(in srgb, var(--ums-accent) 36%, var(--sunken));
  }
  .ums-primary-btn small {
    opacity: 0.75;
    font-weight: 600;
    margin-left: 0.25rem;
  }
  .seq-queue {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .seq-step {
    font-size: 0.8rem;
    font-weight: 700;
    padding: 0.25rem 0.65rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
  }
  .seq-step.next {
    border-color: var(--ums-accent);
    color: var(--paper);
    background: color-mix(in srgb, var(--ums-accent) 22%, transparent);
  }
  .seq-step.done {
    border-color: var(--good);
    color: var(--good);
    text-decoration: line-through;
  }
  .seq-buttons,
  .sort-bins,
  .rhythm-lanes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
    gap: 0.5rem;
    width: min(620px, 100%);
  }
  .seq-btn,
  .rhythm-pad {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 2.95rem;
    padding: 0.45rem 0.75rem;
    border-radius: 11px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.06);
    color: #f8fafc;
    font-size: 0.85rem;
    cursor: pointer;
    overflow: hidden;
  }
  .seq-btn.glow,
  .rhythm-pad.target {
    border-color: var(--lane-color, var(--ums-accent));
    background: color-mix(in srgb, var(--lane-color, var(--ums-accent)) 22%, rgba(255, 255, 255, 0.06));
    box-shadow: 0 0 18px color-mix(in srgb, var(--lane-color, var(--ums-accent)) 30%, transparent);
  }
  .rhythm-pad.hot {
    border-color: #4ade80;
    background: rgba(74, 222, 128, 0.26);
  }
  .rhythm-ring {
    position: absolute;
    inset: 4px;
    border-radius: 9px;
    border: 2px solid var(--lane-color, var(--ums-accent));
    opacity: 0.65;
    pointer-events: none;
  }
  .seq-key {
    font-size: 0.72rem;
    font-weight: 800;
    padding: 0.05rem 0.35rem;
    border-radius: 5px;
    background: rgba(0, 0, 0, 0.35);
    color: #94a3b8;
  }
  .mem-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(84px, 1fr));
    gap: 0.48rem;
    width: min(560px, 100%);
  }
  .mem-card {
    min-height: 3.6rem;
    padding: 0.35rem;
    border-radius: 11px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.06);
    color: #f8fafc;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.15rem;
    cursor: pointer;
  }
  .mem-card.flipped {
    border-color: var(--ums-accent);
    background: color-mix(in srgb, var(--ums-accent) 22%, rgba(15, 23, 42, 0.9));
  }
  .mem-card.matched {
    border-color: #4ade80;
    background: rgba(74, 222, 128, 0.18);
  }
  .mem-ico {
    font-size: 1.15rem;
  }
  .mem-card strong {
    font-size: 0.72rem;
  }
  .mem-back {
    font-size: 1.1rem;
    font-weight: 800;
    color: #94a3b8;
  }
  .sort-item-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.42rem 1.1rem;
    border-radius: 11px;
    border: 1.5px solid var(--ums-accent);
    background: color-mix(in srgb, var(--ums-accent) 16%, rgba(15, 23, 42, 0.9));
  }
  .sort-item-card small {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #cbd5e1;
  }
  .sort-item-card strong {
    font-size: 0.95rem;
    color: #fff;
  }
  .focus-hint {
    margin: 0;
    font-size: 0.84rem;
    color: #cbd5e1;
  }
  .ums-skip-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.45rem;
    margin-top: 0.25rem;
  }
  .ums-skip-btn,
  .ums-always-btn {
    min-height: 2rem;
    padding: 0.24rem 0.72rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
  }
  .ums-skip-btn:hover,
  .ums-always-btn:hover {
    border-color: var(--ums-accent);
    color: var(--paper);
  }
  .ums :is(button):focus-visible {
    outline: 2px solid var(--ums-accent, #38bdf8);
    outline-offset: 2px;
  }
  @media (max-width: 640px) {
    .ums {
      gap: 0.5rem;
    }
    .mem-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .seq-buttons,
    .sort-bins,
    .rhythm-lanes {
      grid-template-columns: 1fr;
    }
    .ums-arena {
      border-radius: 12px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .step-dot,
    .breath-fill {
      transition: none;
    }
    .ums-popup {
      animation: none;
      opacity: 1;
    }
  }
</style>

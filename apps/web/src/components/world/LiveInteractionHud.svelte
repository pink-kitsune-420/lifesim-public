<script module lang="ts">
  import type { WorldViewMode } from '../../lib/ui.svelte';
  let prevViewBeforeFpv: WorldViewMode | null = null;
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    activeCookSlotsAt,
    advanceKitchenGatherStep,
    advanceLiveInteraction,
    autoFpvOf,
    cancelHomeLive,
    cancelKitchenLive,
    cancelLiveInteraction,
    cancelWorkLive,
    carriedPlateOf,
    carryPlateToTable,
    carryWalkedPlateToTable,
    clearActiveTabletopGame,
    closetGarmentsOf,
    cookMethodsForWorld,
    cookSensoryStageOf,
    eatPlatedMeal,
    finishCarriedPlate,
    fridgeShelvesOf,
    homeLiveOf,
    interactionModeOf,
    kitchenItemColors,
    kitchenLiveOf,
    leaveTabletopSession,
    liveInteractionOf,
    plateKitchenMeal,
    prepMethodsForWorld,
    resolveMidCookDash,
    resumeKitchenCookSlot,
    setAutoFpv,
    setDownCarriedPlate,
    setInteractionMode,
    setLiveInteractionPov,
    startKitchenGatherAndCook,
    startKitchenPrep,
    startKitchenStove,
    stepBedLive,
    stepCafeBarLive,
    stepCouchLive,
    stepDeskLive,
    stepGroomingLive,
    stepKitchenPrep,
    stepKitchenStove,
    stepLaundryLive,
    stepSinkDishwashLive,
    stepTidyLive,
    stepWorkoutLive,
    stepWorkstationLive,
    takeCarriedPlateBite,
    takePlatedBite,
    tickAllKitchenCookSlots,
    tickPassiveHomeRest,
    toggleFridgePick,
    walkAwayFromKitchen,
    workLiveOf,
    type InteractionPlayMode,
    type KitchenCookSlotId,
    type LivePoseClipId,
  } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { poseForLiveClip } from '../../lib/world/acting';
  import { atmosphereAudio, foleyCaption } from '../../lib/world/atmosphere-audio';
  import { playerAct, type RigPropKind } from '../../lib/world/player-act';
  import { ui } from '../../lib/ui.svelte';
  import LiveFirstPerson2D from './LiveFirstPerson2D.svelte';
  import LiveHomeOverlay from './LiveHomeOverlay.svelte';
  import LiveKitchenOverlay from './LiveKitchenOverlay.svelte';
  import LiveTabletopOverlay from './LiveTabletopOverlay.svelte';
  import LiveWorkOverlay from './LiveWorkOverlay.svelte';
  import { peekLiveSessionHooks, takeLiveSessionHooks } from './world-station-dispatch';

  const active = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    return liveInteractionOf(g.world, g.player.id);
  });

  const playMode = $derived.by(() => {
    session.version;
    return interactionModeOf(session.game);
  });

  const autoFpv = $derived.by(() => {
    session.version;
    return autoFpvOf(session.game);
  });

  const isFpv = $derived(Boolean(active?.firstPerson));
  let zoomOverlayOpen = $state(false);

  $effect(() => {
    const fpvOn = Boolean(active?.firstPerson);
    if (!active) {
      zoomOverlayOpen = false;
    }
    if (fpvOn && !zoomOverlayOpen) {
      if (ui.worldViewMode !== '3d' && ui.views.includes('3d')) {
        prevViewBeforeFpv ??= ui.worldViewMode;
        ui.setWorldViewMode('3d');
      }
    } else if (!fpvOn && prevViewBeforeFpv !== null) {
      const restore = prevViewBeforeFpv;
      prevViewBeforeFpv = null;
      ui.setWorldViewMode(restore);
    }
  });

  const currentStep = $derived(active ? (active.steps[active.stepIndex] ?? active.steps[0] ?? null) : null);
  const kitchenLive = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? kitchenLiveOf(g.world, g.player.id) : null;
  });
  const homeLive = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? homeLiveOf(g.world, g.player.id) : null;
  });
  const workLive = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? workLiveOf(g.world, g.player.id) : null;
  });
  const isMinimalHomeRest = $derived(
    Boolean(
      homeLive &&
      (homeLive.domain === 'bed' ||
        homeLive.domain === 'couch' ||
        (homeLive.domain === 'grooming' &&
          (homeLive.groomingActivity === 'shower' || homeLive.groomingActivity === 'bath' || homeLive.groomingActivity === 'toilet'))),
    ),
  );

  // Gentle real-time need regeneration while relaxing on furniture, resting in bed, or in a warm shower/tub
  $effect(() => {
    if (!isMinimalHomeRest) return;
    const timer = setInterval(() => {
      if (session.clockConfig.paused || document.hidden) return;
      const g = session.game;
      if (!g) return;
      session.mutate((game) => {
        tickPassiveHomeRest(game, game.player.id, 2.5);
      });
    }, 2500);
    return () => clearInterval(timer);
  });
  const parkedSlots = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? activeCookSlotsAt(g.world, g.player.location) : [];
  });
  const carriedPlate = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? carriedPlateOf(g.world, g.player.id) : null;
  });
  let trayNotice = $state('');

  // Background tick for persistent parked cooking slots (survives walking away & room switches)
  $effect(() => {
    if (parkedSlots.length === 0) return;
    const timer = setInterval(() => {
      if (session.clockConfig.paused || document.hidden) return;
      const g = session.game;
      if (!g) return;
      if (activeCookSlotsAt(g.world, g.player.location).length === 0) return;
      session.mutate((game) => {
        const res = tickAllKitchenCookSlots(game, game.player.location, 1.5);
        if (res.alerts.length > 0) trayNotice = res.alerts[0]!;
      });
    }, 1500);
    return () => clearInterval(timer);
  });

  function resumeSlot(placeId: string, slotId: KitchenCookSlotId) {
    trayNotice = '';
    session.mutate((g) => {
      resumeKitchenCookSlot(g, g.player.id, placeId, slotId);
    });
    atmosphereAudio.playFoley('sizzle');
  }

  function carriedBite() {
    session.mutate((g) => {
      const r = takeCarriedPlateBite(g, g.player.id);
      trayNotice = r.notice;
    });
    atmosphereAudio.playFoley('clink');
  }

  function carriedSetDown() {
    session.mutate((g) => {
      setDownCarriedPlate(g, g.player.id, 'Nearby Surface');
    });
    atmosphereAudio.playFoley('clink');
  }

  // Auto-advance animated walk-and-gather storage trips (`stage === 'gather'`)
  $effect(() => {
    if (kitchenLive?.stage !== 'gather') return;
    const timer = setInterval(() => {
      if (session.clockConfig.paused || document.hidden) return;
      const g = session.game;
      if (!g) return;
      const k = kitchenLiveOf(g.world, g.player.id);
      if (!k || k.stage !== 'gather') return;
      session.mutate((game) => {
        advanceKitchenGatherStep(game, game.player.id);
      });
    }, 1400);
    return () => clearInterval(timer);
  });

  // Auto-return from sloppy mid-cook dash after 1.8s while the pan keeps heating!
  $effect(() => {
    if (!kitchenLive?.midCookDash?.active) return;
    const timer = setTimeout(() => {
      if (session.clockConfig.paused || document.hidden) return;
      const g = session.game;
      if (!g) return;
      const k = kitchenLiveOf(g.world, g.player.id);
      if (!k?.midCookDash?.active) return;
      session.mutate((game) => {
        resolveMidCookDash(game, game.player.id);
      });
    }, 1800);
    return () => clearTimeout(timer);
  });

  function carriedSitAtTable() {
    session.mutate((g) => {
      carryWalkedPlateToTable(g, g.player.id);
    });
    atmosphereAudio.playFoley('clink');
  }

  function carriedFinish() {
    session.mutate((g) => {
      const r = finishCarriedPlate(g, g.player.id);
      trayNotice = r.notice;
    });
    atmosphereAudio.playFoley('complete');
  }
  const primaryBtnLabel = $derived.by(() => {
    if (kitchenLive) {
      if (kitchenLive.stage === 'picker') return kitchenLive.pickedItems.length > 0 ? 'Gather & Cook' : 'Pick & Cook';
      if (kitchenLive.stage === 'gather') return 'Skip Gather';
      if (kitchenLive.stage === 'fridge') return kitchenLive.cookMethod === 'cold-plate' ? 'Assemble Cold' : 'Start Cooking';
      if (kitchenLive.stage === 'prep') {
        const pm = kitchenLive.prepMethod ?? 'cutting-board';
        if (pm === 'cold-plate') return 'Plate Cold';
        if (kitchenLive.prepDone) return kitchenLive.cookMethod === 'cold-plate' ? 'Plate Cold' : 'To Cook';
        if (pm === 'sink-rinse') return 'Rinse Fresh';
        if (pm === 'mixing-bowl') return 'Whisk & Toss';
        return 'Chop';
      }
      if (kitchenLive.stage === 'stove') {
        const cm = kitchenLive.cookMethod ?? 'skillet';
        if (cm === 'cold-plate') return 'Plate Cold';
        if (kitchenLive.donenessPct >= 82) return 'Plate Meal';
        if (cm === 'oven') return 'Baste';
        if (cm === 'saucepan') return 'Stir Pot';
        if (cm === 'kettle') return 'Steep';
        if (cm === 'microwave') return 'Zap 30s';
        if (cm === 'grill-hearth') return 'Turn';
        return 'Stir Pan';
      }
      if (kitchenLive.stage === 'plate') return 'Carry to Table';
      if (kitchenLive.stage === 'eat') return 'Take Bite';
      if (kitchenLive.stage === 'sink') {
        const s = kitchenLive.sinkState?.step;
        if (s === 'stack') return 'Stack';
        if (s === 'water-soap') return 'Water & Soap';
        if (s === 'soak') return 'Soak';
        if (s === 'scrub') return 'Scrub';
        if (s === 'rinse') return 'Rinse';
        if (s === 'dry') return 'Dry & Shelve';
        return 'Done';
      }
    }
    return active && active.stepIndex + 1 >= active.steps.length ? 'Complete' : 'Next Step';
  });
  const hudTitle = $derived.by(() => {
    if (kitchenLive && session.game) {
      if (kitchenLive.stage === 'prep') {
        const pm = prepMethodsForWorld(session.game.world).find((m) => m.id === (kitchenLive.prepMethod ?? 'cutting-board'));
        if (pm) return pm.label;
      }
      if (kitchenLive.stage === 'stove') {
        const cm = cookMethodsForWorld(session.game.world).find((m) => m.id === (kitchenLive.cookMethod ?? 'skillet'));
        if (cm) return cm.label;
      }
    }
    return active?.label ?? '';
  });
  const hudSub = $derived.by(() => {
    if (kitchenLive) {
      if (kitchenLive.stage === 'picker') return `${kitchenLive.pickedItems.length} item(s) picked · choose any storage`;
      if (kitchenLive.stage === 'gather') {
        const steps = kitchenLive.gatherSteps ?? [];
        const step = steps[kitchenLive.gatherIndex ?? 0];
        return step ? `Trip ${(kitchenLive.gatherIndex ?? 0) + 1}/${steps.length} · ${step.label}` : 'Gathering ingredients…';
      }
      if (kitchenLive.stage === 'fridge') return `${kitchenLive.pickedItems.length} item(s) picked`;
      if (kitchenLive.stage === 'prep') {
        const pm = kitchenLive.prepMethod ?? 'cutting-board';
        const pct = kitchenLive.prepProgressPct ?? 0;
        if (kitchenLive.prepDone) return 'Ready ✓ — pick a cooking station';
        const verb =
          pm === 'mixing-bowl'
            ? 'Whisking in bowl'
            : pm === 'sink-rinse'
              ? 'Rinsing fresh'
              : pm === 'cold-plate'
                ? 'Assembling cold plate'
                : 'Chopping on board';
        return `${verb} · ${pct}%`;
      }
      if (kitchenLive.stage === 'stove') {
        const sensory = cookSensoryStageOf(kitchenLive);
        const dial = (kitchenLive.burnerLevel ?? 'med').toUpperCase();
        return kitchenLive.cookMethod === 'cold-plate' ? sensory.label : `${dial} heat · ${sensory.label}`;
      }
      if (kitchenLive.stage === 'plate') return 'Plated — ready to eat or share';
      if (kitchenLive.stage === 'eat' && kitchenLive.platedMeal) return `${kitchenLive.platedMeal.bitesLeft}/3 bite(s) left`;
      if (kitchenLive.stage === 'sink') return kitchenLive.roleplayCaption ?? 'Multi-step dishwashing';
    }
    return active && currentStep ? `Step ${active.stepIndex + 1}/${active.steps.length} · ${currentStep.label}` : '';
  });
  const progressPct = $derived.by(() => {
    if (kitchenLive) {
      if (kitchenLive.stage === 'picker') return 0;
      if (kitchenLive.stage === 'gather') {
        const steps = kitchenLive.gatherSteps ?? [];
        return steps.length ? Math.round(((kitchenLive.gatherIndex ?? 0) / steps.length) * 100) : 50;
      }
      if (kitchenLive.stage === 'prep') return kitchenLive.prepProgressPct ?? 0;
      if (kitchenLive.stage === 'stove') return Math.round(kitchenLive.donenessPct);
      if (kitchenLive.stage === 'plate') return 100;
      if (kitchenLive.stage === 'eat' && kitchenLive.platedMeal) return Math.round(((3 - kitchenLive.platedMeal.bitesLeft) / 3) * 100);
      if (kitchenLive.stage === 'sink') {
        const s = kitchenLive.sinkState?.step;
        return s === 'stack' ? 10 : s === 'water-soap' ? 28 : s === 'soak' ? 45 : s === 'scrub' ? 62 : s === 'rinse' ? 80 : s === 'dry' ? 92 : 100;
      }
    }
    return active ? Math.round(((active.stepIndex + 0.5) / Math.max(1, active.steps.length)) * 100) : 0;
  });
  const caption = $derived.by(() => {
    if (kitchenLive) {
      if (kitchenLive.stage === 'picker') return 'Choose where & what to cook';
      if (kitchenLive.stage === 'gather') return kitchenLive.roleplayCaption ?? 'Pulling ingredients from storage…';
      if (kitchenLive.stage === 'fridge') return 'Pick ingredients from the shelves';
      if (kitchenLive.stage === 'prep') {
        const pm = kitchenLive.prepMethod ?? 'cutting-board';
        if (kitchenLive.prepDone) return 'Prep finished cleanly';
        if (pm === 'mixing-bowl') return 'Cracking & whisking in the bowl';
        if (pm === 'sink-rinse') return 'Rinsing produce under cool water';
        if (pm === 'cold-plate') return 'Arranging fresh cold plate';
        return 'Chopping on the cutting board';
      }
      if (kitchenLive.stage === 'stove') {
        const cm = kitchenLive.cookMethod ?? 'skillet';
        if (cm === 'oven') return 'Roasting inside the oven';
        if (cm === 'saucepan') return 'Simmering gently in the pot';
        if (cm === 'kettle') return 'Steeping hot water';
        if (cm === 'microwave') return 'Warming in the microwave';
        if (cm === 'grill-hearth') return 'Searing over hot embers';
        if (cm === 'cold-plate') return 'Chilled & ready to serve';
        return 'Cooking in the skillet';
      }
      if (kitchenLive.stage === 'plate') return 'Carry plate to the table';
      if (kitchenLive.stage === 'eat') return 'Enjoying your meal';
      if (kitchenLive.stage === 'sink') return kitchenLive.sinkState?.eraBasin ? 'Washing at the basin' : 'Washing dishes at the sink';
    }
    return currentStep?.foley ? foleyCaption(currentStep.foley) : 'Ready';
  });

  let lastFoleyKey = '';
  let rafId = 0;

  $effect(() => {
    const cur = active;
    const step = currentStep;
    const kEarly = session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
    if (!cur || !step || kEarly?.stage === 'picker') {
      playerAct.end();
      lastFoleyKey = '';
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }

    const foleyKey = `${cur.id}:${cur.stepIndex}`;
    if (foleyKey !== lastFoleyKey) {
      lastFoleyKey = foleyKey;
      if (step.foley) atmosphereAudio.playFoley(step.foley);
    }

    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const propKind = (step.propKind ?? 'none') as RigPropKind;
    const startMs = performance.now();

    const frame = () => {
      const elapsed = reduced ? 0 : (performance.now() - startMs) / 1000;
      const val = (Math.sin(elapsed * 2.2) + 1) / 2;
      const kState = session.game ? kitchenLiveOf(session.game.world, session.game.player.id) : null;
      const hState = session.game ? homeLiveOf(session.game.world, session.game.player.id) : null;
      const wState = session.game ? workLiveOf(session.game.world, session.game.player.id) : null;
      const items = kState
        ? kState.pickedItems.map((id) => {
            const c = kitchenItemColors(id);
            return { color: c.colorHex, accent: c.accentHex, done: kState.chopsDone > 0 || kState.stage === 'stove' || kState.stage === 'eat' };
          })
        : hState?.domain === 'wardrobe' && session.game
          ? closetGarmentsOf(session.game, session.game.player.id)
              .slice(0, 4)
              .map((g) => ({ color: g.colorHex, accent: g.accentHex, done: g.worn }))
          : [];
      let clip: LivePoseClipId = kState?.stage === 'eat' ? 'eat-utensil' : step.clip;
      let effectiveProp: RigPropKind = kState?.stage === 'eat' ? ('plate-utensil' as RigPropKind) : propKind;
      if (kState) {
        if (kState.stage === 'picker') {
          playerAct.end();
          return;
        } else if (kState.stage === 'gather') {
          const step = kState.gatherSteps?.[kState.gatherIndex ?? 0];
          clip = step?.isCold ? 'open-door' : 'reach-shelf';
          effectiveProp = step?.isCold ? 'fridge-door' : 'board';
        } else if (kState.stage === 'prep') {
          const pm = kState.prepMethod ?? 'cutting-board';
          if (pm === 'mixing-bowl') {
            clip = 'stir';
            effectiveProp = 'mixing-whisk';
          } else if (pm === 'sink-rinse') {
            clip = 'wash-scrub';
            effectiveProp = 'rinse-hands';
          } else if (pm === 'cold-plate') {
            clip = 'reach-shelf';
            effectiveProp = 'rinse-hands';
          } else {
            clip = 'chop';
            effectiveProp = 'board';
          }
        } else if (kState.stage === 'stove') {
          if (kState.midCookDash?.active) {
            clip = 'reach-shelf';
            effectiveProp = kState.midCookDash.fromStorage === 'fridge' ? 'fridge-door' : 'board';
          } else {
            const cm = kState.cookMethod ?? 'skillet';
            if (cm === 'oven') {
              clip = 'reach-shelf';
              effectiveProp = 'oven-mitts';
            } else if (cm === 'skillet' || cm === 'grill-hearth') {
              clip = 'stir';
              effectiveProp = 'spatula-pan';
            } else if (cm === 'saucepan') {
              clip = 'stir';
              effectiveProp = 'simmer';
            } else {
              clip = 'reach-shelf';
              effectiveProp = 'rinse-hands';
            }
          }
        } else if (kState.stage === 'sink') {
          clip = 'wash-scrub';
          effectiveProp = 'sink';
        }
      }
      if (hState) {
        if (hState.domain === 'bed') {
          clip = hState.step >= 2 ? 'sit-lean' : 'lie-down';
          effectiveProp = 'bed-blanket';
        } else if (hState.domain === 'grooming') {
          clip = hState.groomingActivity === 'bath' ? 'lie-down' : hState.groomingActivity === 'toilet' ? 'sit-lean' : 'shower-wash';
          effectiveProp =
            hState.groomingActivity === 'toilet'
              ? 'toilet-seat'
              : hState.groomingActivity === 'shower' || hState.groomingActivity === 'bath'
                ? 'shower-booth'
                : 'mirror-vanity';
        } else if (hState.domain === 'wardrobe') {
          clip = hState.doorOpen === false ? 'open-door' : 'fold-laundry';
          effectiveProp = 'wardrobe-doors';
        } else if (hState.domain === 'laundry') {
          clip = hState.laundryStage === 'wash' ? 'wash-scrub' : 'fold-laundry';
          effectiveProp = 'laundry-station';
        } else if (hState.domain === 'tidy') {
          clip = 'sweep-floor';
          effectiveProp = 'broom';
        } else if (hState.domain === 'couch') {
          clip = hState.couchProp === 'mug' ? 'lounge-sip' : hState.couchProp === 'phone' ? 'type-desk' : 'sit-lean';
          effectiveProp =
            !hState.couchProp || hState.couchProp === 'none'
              ? 'seat-idle'
              : hState.couchProp === 'tv'
                ? 'lounge-tv'
                : hState.couchProp === 'mug'
                  ? 'lounge-mug'
                  : hState.couchProp === 'phone'
                    ? 'lounge-phone'
                    : 'couch-lounge';
        }
      }
      if (wState) {
        if (wState.domain === 'workstation') {
          clip = wState.step === 0 ? 'reach-shelf' : 'hammer-forge';
          effectiveProp = 'workstation-forge';
        } else if (wState.domain === 'cafe-bar') {
          clip = wState.step === 0 ? 'pour-drink' : 'carry-tray';
          effectiveProp = 'espresso-bar';
        } else if (wState.domain === 'desk') {
          clip = 'type-desk';
          effectiveProp = 'desk-terminal';
        } else if (wState.domain === 'workout') {
          clip = wState.workoutMode === 'yoga' ? 'yoga-flow' : wState.workoutMode === 'sparring' ? 'spar-punch' : 'barbell-lift';
          effectiveProp = wState.workoutMode === 'yoga' ? 'yoga-aura' : wState.workoutMode === 'sparring' ? 'heavy-bag' : 'barbell';
        }
      }
      const effectiveVal = hState?.domain === 'wardrobe' ? (hState.doorOpen === false ? 0.15 : 0.92) : val;
      playerAct.show({
        pose: poseForLiveClip(clip, elapsed),
        prop: effectiveProp,
        value: effectiveVal,
        active: true,
        items,
      });
      if (!reduced) rafId = requestAnimationFrame(frame);
    };
    frame();

    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  });

  onDestroy(() => {
    if (rafId) cancelAnimationFrame(rafId);
    playerAct.end();
  });

  function nextStep() {
    if (!active) return;
    const sid = active.id;
    const isTabletop = active.stationKind === 'tabletop-game';
    let finished = false;
    session.mutate((g) => {
      const h = homeLiveOf(g.world, g.player.id);
      if (h) {
        if (h.domain === 'bed') finished = stepBedLive(g, g.player.id).done;
        else if (h.domain === 'grooming') finished = stepGroomingLive(g, g.player.id).done;
        else if (h.domain === 'laundry') finished = stepLaundryLive(g, g.player.id).done;
        else if (h.domain === 'tidy') finished = stepTidyLive(g, g.player.id).done;
        else if (h.domain === 'couch') finished = stepCouchLive(g, g.player.id).done;
        else {
          finished = advanceLiveInteraction(g, g.player.id).done;
          if (finished) cancelHomeLive(g, g.player.id);
        }
        return;
      }
      const w = workLiveOf(g.world, g.player.id);
      if (w) {
        if (w.domain === 'workstation') finished = stepWorkstationLive(g, g.player.id).done;
        else if (w.domain === 'cafe-bar') finished = stepCafeBarLive(g, g.player.id).done;
        else if (w.domain === 'desk') finished = stepDeskLive(g, g.player.id).done;
        else finished = stepWorkoutLive(g, g.player.id).done;
        return;
      }
      const k = kitchenLiveOf(g.world, g.player.id);
      if (k) {
        const pid = g.player.id;
        if (k.stage === 'picker') {
          startKitchenGatherAndCook(g, pid);
        } else if (k.stage === 'gather') {
          advanceKitchenGatherStep(g, pid, { skipAll: true });
        } else if (k.stage === 'fridge') {
          if (k.pickedItems.length === 0) {
            const first = fridgeShelvesOf(g, pid)[0];
            if (first) toggleFridgePick(g, pid, first.itemId, k.recipeId);
          }
          startKitchenPrep(g, pid, k.cookMethod === 'cold-plate' ? 'cold-plate' : k.prepMethod);
        } else if (k.stage === 'prep') {
          const pm = k.prepMethod ?? 'cutting-board';
          if (pm === 'cold-plate') {
            plateKitchenMeal(g, pid);
          } else if (k.prepDone) {
            if (k.cookMethod === 'cold-plate') plateKitchenMeal(g, pid);
            else startKitchenStove(g, pid, k.cookMethod);
          } else if (pm === 'sink-rinse') {
            stepKitchenPrep(g, pid, 'rinse');
          } else if (pm === 'mixing-bowl') {
            stepKitchenPrep(g, pid, 'mix');
          } else {
            stepKitchenPrep(g, pid, 'chop');
          }
        } else if (k.stage === 'stove') {
          const cm = k.cookMethod ?? 'skillet';
          if (cm === 'cold-plate' || k.donenessPct >= 82) plateKitchenMeal(g, pid);
          else if (cm === 'microwave') stepKitchenStove(g, pid, 'heat');
          else stepKitchenStove(g, pid, 'stir');
        } else if (k.stage === 'plate') {
          carryPlateToTable(g, pid);
        } else if (k.stage === 'eat') {
          const bite = takePlatedBite(g, pid);
          if (bite.done) finished = true;
        } else if (k.stage === 'sink') {
          const s = k.sinkState?.step;
          if (s === 'done') {
            cancelKitchenLive(g, pid);
            cancelLiveInteraction(g, pid);
            finished = true;
          } else {
            const act =
              s === 'stack'
                ? 'stack'
                : s === 'water-soap'
                  ? 'water-soap'
                  : s === 'soak'
                    ? 'soak'
                    : s === 'rinse'
                      ? 'rinse'
                      : s === 'dry'
                        ? 'put-away-dry'
                        : 'scrub';
            stepSinkDishwashLive(g, pid, act);
          }
        }
        return;
      }
      const res = advanceLiveInteraction(g, g.player.id);
      finished = res.done;
      if (finished && isTabletop) {
        clearActiveTabletopGame(g);
        leaveTabletopSession(g, g.player.id);
      }
    });
    if (finished) {
      atmosphereAudio.playFoley('complete');
      playerAct.end();
      takeLiveSessionHooks(sid)?.onFinish?.();
    }
  }

  function finishAll() {
    if (!active) return;
    const sid = active.id;
    const isTabletop = active.stationKind === 'tabletop-game';
    session.mutate((g) => {
      const h = homeLiveOf(g.world, g.player.id);
      if (h) {
        if (h.domain === 'bed') stepBedLive(g, g.player.id, { finish: true });
        else if (h.domain === 'grooming') stepGroomingLive(g, g.player.id, { finish: true });
        else if (h.domain === 'laundry') stepLaundryLive(g, g.player.id, { finish: true });
        else if (h.domain === 'tidy') stepTidyLive(g, g.player.id, { finish: true });
        else if (h.domain === 'couch') stepCouchLive(g, g.player.id, { finish: true });
        else {
          cancelHomeLive(g, g.player.id);
          const k = kitchenLiveOf(g.world, g.player.id);
          if (k) {
            const pid = g.player.id;
            let cur = k;
            if (cur.stage === 'fridge') {
              if (cur.pickedItems.length === 0) {
                const first = fridgeShelvesOf(g, pid)[0];
                if (first) cur = toggleFridgePick(g, pid, first.itemId, cur.recipeId);
              }
              cur = startKitchenPrep(g, pid) ?? cur;
            }
            if (cur.stage === 'prep') {
              if (cur.chopsDone < 2) cur = stepKitchenPrep(g, pid, 'chop') ?? cur;
              cur = startKitchenStove(g, pid) ?? cur;
            }
            if (cur.stage === 'stove') {
              let guard = 0;
              while (cur.donenessPct < 75 && guard++ < 6) {
                cur = stepKitchenStove(g, pid, 'stir') ?? cur;
              }
              plateKitchenMeal(g, pid);
              cur = kitchenLiveOf(g.world, pid) ?? cur;
            }
            if (cur.stage === 'plate' || cur.stage === 'eat') {
              eatPlatedMeal(g, pid);
            }
            return;
          }
          advanceLiveInteraction(g, g.player.id, { finishAll: true });
        }
        return;
      }
      const w = workLiveOf(g.world, g.player.id);
      if (w) {
        if (w.domain === 'workstation') stepWorkstationLive(g, g.player.id, { finish: true });
        else if (w.domain === 'cafe-bar') stepCafeBarLive(g, g.player.id, { finish: true });
        else if (w.domain === 'desk') stepDeskLive(g, g.player.id, { finish: true });
        else stepWorkoutLive(g, g.player.id, { finish: true });
        return;
      }
      const k = kitchenLiveOf(g.world, g.player.id);
      if (k) {
        const pid = g.player.id;
        let cur = k;
        if (cur.stage === 'fridge') {
          if (cur.pickedItems.length === 0) {
            const first = fridgeShelvesOf(g, pid)[0];
            if (first) cur = toggleFridgePick(g, pid, first.itemId, cur.recipeId);
          }
          cur = startKitchenPrep(g, pid) ?? cur;
        }
        if (cur.stage === 'prep') {
          if (cur.chopsDone < 2) cur = stepKitchenPrep(g, pid, 'chop') ?? cur;
          cur = startKitchenStove(g, pid) ?? cur;
        }
        if (cur.stage === 'stove') {
          let guard = 0;
          while (cur.donenessPct < 75 && guard++ < 6) {
            cur = stepKitchenStove(g, pid, 'stir') ?? cur;
          }
          plateKitchenMeal(g, pid);
          cur = kitchenLiveOf(g.world, pid) ?? cur;
        }
        if (cur.stage === 'plate' || cur.stage === 'eat') {
          eatPlatedMeal(g, pid);
        }
        return;
      }
      advanceLiveInteraction(g, g.player.id, { finishAll: true });
      if (isTabletop) {
        clearActiveTabletopGame(g);
        leaveTabletopSession(g, g.player.id);
      }
    });
    atmosphereAudio.playFoley('complete');
    playerAct.end();
    takeLiveSessionHooks(sid)?.onFinish?.();
  }

  function openPanel() {
    if (!active) return;
    const sid = active.id;
    const open = peekLiveSessionHooks(sid)?.onOpenClassic;
    session.mutate((g) => {
      cancelHomeLive(g, g.player.id);
      cancelWorkLive(g, g.player.id);
      if (active.stationKind === 'tabletop-game') leaveTabletopSession(g, g.player.id);
      cancelLiveInteraction(g, g.player.id);
    });
    playerAct.end();
    takeLiveSessionHooks(sid);
    open?.();
  }

  function cancel() {
    if (!active) return;
    const sid = active.id;
    session.mutate((g) => {
      cancelHomeLive(g, g.player.id);
      cancelWorkLive(g, g.player.id);
      const k = kitchenLiveOf(g.world, g.player.id);
      if (k?.stage === 'stove' && k.cookMethod !== 'cold-plate') {
        const res = walkAwayFromKitchen(g, g.player.id);
        if (res.parked && res.slot) trayNotice = `${res.slot.title} is still cooking — click pill to resume!`;
        return;
      }
      cancelKitchenLive(g, g.player.id);
      if (active.stationKind === 'tabletop-game') clearActiveTabletopGame(g);
      leaveTabletopSession(g, g.player.id);
      cancelLiveInteraction(g, g.player.id);
    });
    playerAct.end();
    takeLiveSessionHooks(sid);
  }

  function changeMode(e: Event) {
    const mode = (e.currentTarget as HTMLSelectElement).value as InteractionPlayMode;
    session.mutate((g) => {
      setInteractionMode(g, mode);
    });
    if (mode === 'classic') openPanel();
    else if (mode === 'quick') finishAll();
  }

  function toggleFpv() {
    if (!active) return;
    session.mutate((g) => {
      setLiveInteractionPov(g, !active.firstPerson, g.player.id);
    });
  }

  function toggleAutoFpv(e: Event) {
    const checked = (e.currentTarget as HTMLInputElement).checked;
    session.mutate((g) => {
      setAutoFpv(g, checked);
      if (checked && active && !active.firstPerson) setLiveInteractionPov(g, true, g.player.id);
    });
  }

  function onKey(e: KeyboardEvent) {
    if (!active) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    } else if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFpv();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

{#if active && currentStep}
  {#if zoomOverlayOpen}
    <LiveFirstPerson2D />
  {:else}
    <LiveHomeOverlay />
    <LiveWorkOverlay />
    <LiveKitchenOverlay />
    <LiveTabletopOverlay />
  {/if}
  {#if !homeLive && !kitchenLive && !workLive}
    <div class="live-hud" role="region" aria-label="Active station interaction" data-testid="live-interaction-hud">
      <div class="live-top">
        <div class="live-title">
          <strong>{hudTitle}</strong>
          <span>{hudSub}</span>
        </div>
        <span class="live-caption" data-testid="live-foley-caption" aria-live="polite">{caption}</span>
      </div>

      <div class="live-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progressPct}>
        <i style="width:{progressPct}%"></i>
      </div>

      <div class="live-controls">
        <button type="button" class="primary" data-testid="live-next-step-btn" onclick={nextStep}>
          {primaryBtnLabel}
        </button>
        <button type="button" data-testid="live-finish-btn" onclick={finishAll}>Finish</button>
        <button type="button" data-testid="live-open-panel-btn" onclick={openPanel}>Open Panel</button>
        <button
          type="button"
          class:active-fpv={isFpv}
          data-testid="live-fpv-btn"
          aria-pressed={isFpv}
          title="Toggle First-Person POV (V) — hides only head so arms & hands remain visible"
          onclick={toggleFpv}
        >
          {isFpv ? 'Exit 1st Person' : '1st Person (V)'}
        </button>
        <button
          type="button"
          class:active-fpv={zoomOverlayOpen}
          data-testid="live-zoom-overlay-btn"
          aria-pressed={zoomOverlayOpen}
          title="Optional zoomed 2D board / kitchen panel overlay"
          onclick={() => (zoomOverlayOpen = !zoomOverlayOpen)}
        >
          {zoomOverlayOpen ? 'Close Zoom' : 'Zoom Overlay'}
        </button>
        <label class="live-auto-fpv" title="Automatically enter First-Person POV at live stations">
          <input type="checkbox" checked={autoFpv} onchange={toggleAutoFpv} />
          <span>Auto-FPV</span>
        </label>
        <select value={playMode} onchange={changeMode} aria-label="Interaction mode" data-testid="live-mode-select">
          <option value="live">Live</option>
          <option value="classic">Panel</option>
          <option value="quick">Quick</option>
        </select>
        <button type="button" data-testid="live-cancel-btn" onclick={cancel}>Esc</button>
      </div>
    </div>
  {/if}
{/if}

{#if parkedSlots.length > 0 || carriedPlate}
  <div class="kitchen-float-tray" role="status" aria-live="polite" data-testid="kitchen-float-tray">
    {#each parkedSlots as sl (`${sl.placeId}:${sl.slotId}`)}
      {@const sens = cookSensoryStageOf(sl)}
      <button
        type="button"
        class="kft-pill"
        class:warn={sens.stage === 'scorched' || sens.stage === 'smoking'}
        class:ready={sens.stage === 'ready'}
        data-testid="active-cook-slot-pill"
        onclick={() => resumeSlot(sl.placeId, sl.slotId)}
      >
        <span>{sl.title}</span>
        <small>{Math.round(sl.donenessPct)}% · {sens.label}</small>
      </button>
    {/each}
    {#if carriedPlate}
      <div class="kft-carried" data-testid="carried-plate-bar">
        <strong>
          {carriedPlate.setDownAt ? 'Plate Set Down:' : 'Carrying:'}
          {carriedPlate.meal.title}
        </strong>
        <small>{carriedPlate.meal.bitesLeft}/3 bite(s)</small>
        <button type="button" class="primary" data-testid="carried-bite-btn" onclick={carriedBite}>Take Bite</button>
        <button type="button" data-testid="carried-sit-table-btn" onclick={carriedSitAtTable}>Sit at Table</button>
        <button type="button" data-testid="carried-setdown-btn" onclick={carriedSetDown}>
          {carriedPlate.setDownAt ? 'Pick Up' : 'Set Down'}
        </button>
        <button type="button" data-testid="carried-finish-btn" onclick={carriedFinish}>Finish</button>
      </div>
    {/if}
    {#if trayNotice}<span class="kft-note">{trayNotice}</span>{/if}
  </div>
{/if}

<style>
  .live-hud {
    position: relative;
    z-index: 30;
    pointer-events: auto;
    display: grid;
    gap: 0.38rem;
    min-width: min(94vw, 24rem);
    max-width: min(96vw, 42rem);
    padding: 0.55rem 0.78rem;
    border-radius: 11px;
    border: 1px solid var(--sodium, #f0c46a);
    background: color-mix(in srgb, var(--sunken, #0f172a) 94%, transparent);
    color: var(--paper, #f1f5f9);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
  }
  .live-top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.35rem 0.75rem;
  }
  .live-title {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
    font-size: 0.82rem;
  }
  .live-title span,
  .live-caption {
    font-size: 0.72rem;
    color: var(--muted, #9aa4b2);
  }
  .live-bar {
    height: 5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .live-bar i {
    display: block;
    height: 100%;
    background: var(--sodium, #f0c46a);
    transition: width 180ms ease;
  }
  .live-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .live-controls button,
  .live-controls select {
    padding: 0.24rem 0.56rem;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: #f1f5f9;
    font-size: 0.74rem;
    cursor: pointer;
  }
  .live-controls button.primary {
    border-color: transparent;
    background: var(--sodium, #f0c46a);
    color: var(--ink-on-accent, #111827);
    font-weight: 700;
  }
  .live-controls button.active-fpv {
    border-color: #38bdf8;
    background: rgba(56, 189, 248, 0.2);
    color: #e0f2fe;
    font-weight: 700;
  }
  .live-auto-fpv {
    display: inline-flex;
    align-items: center;
    gap: 0.24rem;
    font-size: 0.68rem;
    color: var(--muted, #9aa4b2);
    cursor: pointer;
    padding: 0 0.2rem;
  }
  .kitchen-float-tray {
    position: fixed;
    left: 0.9rem;
    bottom: 6.2rem;
    z-index: 28;
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    max-width: min(94vw, 34rem);
  }
  .kft-pill,
  .kft-carried {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.38rem;
    padding: 0.34rem 0.62rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border-accent);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    font-size: 0.72rem;
    box-shadow: var(--glass-pill-shadow);
    cursor: pointer;
  }
  .kft-pill.ready {
    border-color: #86efac;
    color: #dcfce7;
  }
  .kft-pill.warn {
    border-color: #ef4444;
    color: #fca5a5;
  }
  .kft-pill small,
  .kft-carried small {
    color: var(--muted, #9aa4b2);
    font-size: 0.66rem;
  }
  .kft-carried {
    border-radius: 10px;
    border-color: #93c5fd;
    cursor: default;
  }
  .kft-carried button {
    padding: 0.16rem 0.48rem;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    font-size: 0.7rem;
    cursor: pointer;
  }
  .kft-carried button.primary {
    background: var(--sodium, #f0c46a);
    color: #111827;
    border-color: transparent;
    font-weight: 700;
  }
  .kft-note {
    font-size: 0.68rem;
    color: #fde68a;
    background: rgba(15, 23, 42, 0.9);
    padding: 0.18rem 0.48rem;
    border-radius: 6px;
  }
  @media (prefers-reduced-motion: reduce) {
    .live-bar i {
      transition: none;
    }
  }
</style>

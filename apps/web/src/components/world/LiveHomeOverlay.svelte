<script lang="ts">
  import {
    BED_REST_POSES,
    COUCH_REST_POSES,
    COUCH_ROLEPLAY_POSES,
    SHOWER_REST_POSES,
    adjustHomeRestPosition,
    cancelHomeLive,
    cancelLiveInteraction,
    closetGarmentsOf,
    homeEraLabelsOf,
    homeLiveOf,
    homeSpeciesFitOf,
    isAdultHooksAllowed,
    liveInteractionOf,
    passTimeResting,
    performSinkCare,
    roomClutterOf,
    selfCareOf,
    setBedAlarm,
    setBedAttire,
    setCouchProp,
    setGroomingActivity,
    setHomeRestPose,
    setLieStyle,
    setSeatLegStyle,
    setSinkAttire,
    stepGroomingLive,
    stepLaundryLive,
    stepTidyLive,
    toggleBedBlanket,
    toggleWardrobeDoors,
    wearClosetItem,
    type BedAttireMode,
    type CouchPropKind,
    type GroomingActivity,
    type LaundryStage,
    type LieStyle,
    type RestPoseId,
    type SeatLegStyle,
    type SinkAttireMode,
    type SinkCareAction,
  } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { ui } from '../../lib/ui.svelte';
  import WorldStationCard from './WorldStationCard.svelte';
  import { atmosphereAudio } from '../../lib/world/atmosphere-audio';
  import { peekLiveSessionHooks } from './world-station-dispatch';
  import { readSavedDressState, safeWorldDressState, setSavedDressState, type WorldDressState } from './world-stage-state';

  const ALARM_HOURS = [5, 6, 7, 8, 9, 10] as const;
  const LAUNDRY_STAGES: readonly { id: LaundryStage; label: string }[] = [
    { id: 'hamper', label: 'Hamper' },
    { id: 'wash', label: 'Wash' },
    { id: 'fold', label: 'Fold' },
  ];

  let notice = $state('');
  let dockCollapsed = $state(false);
  let postureOpen = $state(false);
  let adjustOpen = $state(false);
  let lastAutoCollapse3d = false;
  let lastRestDomain = '';

  $effect(() => {
    const dom = view?.home.domain ?? '';
    if (dom !== lastRestDomain) {
      lastRestDomain = dom;
      postureOpen = false;
      adjustOpen = false;
    }
  });

  $effect(() => {
    session.version;
    const g = session.game;
    const in3dFpv = Boolean(g && liveInteractionOf(g.world, g.player.id)?.firstPerson && ui.worldViewMode === '3d');
    if (in3dFpv !== lastAutoCollapse3d) {
      lastAutoCollapse3d = in3dFpv;
      dockCollapsed = in3dFpv;
    }
  });

  const view = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const home = homeLiveOf(g.world, g.player.id);
    if (!home) return null;
    const live = liveInteractionOf(g.world, g.player.id);
    const labels = homeEraLabelsOf(g.world);
    const fit = homeSpeciesFitOf(g, g.player.id, home.domain);
    const closet = home.domain === 'wardrobe' ? closetGarmentsOf(g, g.player.id) : [];
    const clutter = home.domain === 'tidy' ? roomClutterOf(g.world, home.placeId, home.roomId) : 0;
    const hasHairHook = Boolean(live && peekLiveSessionHooks(live.id)?.onHairStation);
    const domainTitle =
      home.domain === 'bed'
        ? labels.bed
        : home.domain === 'grooming'
          ? home.groomingActivity === 'sink'
            ? labels.sink
            : home.groomingActivity === 'bath'
              ? labels.bath
              : home.groomingActivity === 'shower'
                ? labels.shower
                : home.groomingActivity === 'toilet'
                  ? 'Restroom'
                  : labels.mirror
          : home.domain === 'wardrobe'
            ? labels.wardrobe
            : home.domain === 'laundry'
              ? labels.laundry
              : home.domain === 'tidy'
                ? labels.tidy
                : labels.couch;
    const adultAllowed = isAdultHooksAllowed(g.player.age ?? 0);
    const activeDress = safeWorldDressState(readSavedDressState(g), g.player.age, adultAllowed);
    const sc = selfCareOf(g.world, g.player.id);
    const vl = g.player.flags.visualLook as Record<string, unknown> | undefined;
    let acneCount = 0;
    if (vl) {
      for (let i = 1; i <= 8; i++) {
        const raw = vl[`skinMark${i}`];
        if (typeof raw === 'string' && raw.startsWith('7.')) acneCount++;
      }
    }
    const selfCare = {
      oralDone: new Set(sc.oralDone ?? []),
      skinDone: new Set(sc.skinDone ?? []),
      oralCount: (sc.oralDone ?? []).length,
      skinCount: (sc.skinDone ?? []).length,
      acneCount,
      has: {
        soap: g.has(g.player.id, 'care.hand-soap'),
        toothbrush: g.has(g.player.id, 'care.toothbrush'),
        floss: g.has(g.player.id, 'care.dental-floss'),
        mouthwash: g.has(g.player.id, 'care.mouthwash'),
        cleanser: g.has(g.player.id, 'care.face-cleanser'),
        acneGel: g.has(g.player.id, 'care.acne-gel'),
        moisturizer: g.has(g.player.id, 'care.moisturizer'),
        washcloth: g.has(g.player.id, 'care.washcloth'),
      },
    };
    return { home, live, labels, fit, closet, clutter, hasHairHook, domainTitle, adultAllowed, activeDress, selfCare };
  });

  function doSinkCare(action: SinkCareAction) {
    session.mutate((g) => {
      const res = performSinkCare(g, g.player.id, action);
      notice = res.message;
    });
    atmosphereAudio.playFoley(action === 'mouthwash' || action === 'brush-teeth' ? 'complete' : 'splash');
  }

  function pickSinkAttire(attire: SinkAttireMode) {
    session.mutate((g) => {
      setSinkAttire(g, g.player.id, attire);
    });
    notice = attire === 'basewear' ? 'Changed to loungewear for sink wash.' : attire === 'uncensored' ? 'Undressed (18+).' : 'Staying clothed.';
  }

  function setDressMode(next: WorldDressState) {
    session.mutate((g) => {
      const safe = safeWorldDressState(next, g.player.age, isAdultHooksAllowed(g.player.age ?? 0));
      setSavedDressState(g, safe);
    });
    atmosphereAudio.playFoley('clink');
    notice = next === 'basewear' ? 'Changed to loungewear.' : next === 'uncensored' ? 'Undressed (18+).' : 'Wearing full outfit.';
  }

  function pickRestPose(pose: RestPoseId) {
    session.mutate((g) => {
      setHomeRestPose(g, g.player.id, pose);
    });
    notice = '';
  }

  function flipBlanket() {
    session.mutate((g) => {
      toggleBedBlanket(g, g.player.id);
    });
    atmosphereAudio.playFoley('complete');
  }

  function cycleBedAttire() {
    const order: readonly BedAttireMode[] = ['outfit', 'pajamas', 'underwear'];
    const cur = view?.home.bedAttire ?? 'outfit';
    const next = order[(order.indexOf(cur) + 1) % order.length]!;
    session.mutate((g) => {
      setBedAttire(g, g.player.id, next);
    });
    notice =
      next === 'pajamas' ? 'Cozy pajamas (+18% rest).' : next === 'underwear' ? 'Breathable underlayer (+12% rest).' : 'Wearing current outfit.';
  }

  function doPassRest(kind: 'rest-15m' | 'nap-1h' | 'sleep-alarm' | 'unwind-15m' | 'quick-wash') {
    session.mutate((g) => {
      const res = passTimeResting(g, g.player.id, kind);
      notice = res.message;
    });
    atmosphereAudio.playFoley(kind === 'sleep-alarm' ? 'alarm-chime' : kind === 'quick-wash' ? 'splash' : 'complete');
  }

  function nudge(patch: { seatSlot?: number; nudgeDx?: number; nudgeDz?: number; yawDeltaDeg?: number; reset?: boolean }) {
    session.mutate((g) => {
      adjustHomeRestPosition(g, g.player.id, patch);
    });
  }

  function cycleCouchProp() {
    const order: readonly CouchPropKind[] = ['none', ...(view?.home.availableProps ?? [])];
    const cur = view?.home.couchProp ?? 'none';
    const next = order[(order.indexOf(cur) + 1) % order.length]!;
    pickCouchProp(next);
  }

  function standUp() {
    postureOpen = false;
    adjustOpen = false;
    session.mutate((g) => {
      cancelHomeLive(g, g.player.id);
      cancelLiveInteraction(g, g.player.id);
    });
  }

  function pickAlarm(e: Event) {
    const hour = Number((e.currentTarget as HTMLSelectElement).value);
    session.mutate((g) => {
      setBedAlarm(g, g.player.id, hour);
    });
    atmosphereAudio.playFoley('alarm-chime');
    notice = `Alarm set for ${String(hour).padStart(2, '0')}:00.`;
  }

  function pickGroom(act: GroomingActivity) {
    session.mutate((g) => {
      setGroomingActivity(g, g.player.id, act);
    });
    atmosphereAudio.playFoley(act === 'shower' || act === 'bath' ? 'shower-water' : 'splash');
    notice = '';
  }

  function advanceGroom(finish = false) {
    session.mutate((g) => {
      const res = stepGroomingLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('splash');
  }

  function openHairCare() {
    const id = view?.live?.id;
    if (id) peekLiveSessionHooks(id)?.onHairStation?.();
  }

  function toggleDoors() {
    session.mutate((g) => {
      toggleWardrobeDoors(g, g.player.id);
    });
    atmosphereAudio.playFoley('door-creak');
  }

  function equipGarment(itemId: string, slot: string) {
    session.mutate((g) => {
      const res = wearClosetItem(g, g.player.id, itemId, slot);
      notice = res.message;
    });
    atmosphereAudio.playFoley('clink');
  }

  function advanceLaundry(finish = false) {
    session.mutate((g) => {
      const res = stepLaundryLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('splash');
  }

  function sweepRoom(finish = false) {
    session.mutate((g) => {
      const res = stepTidyLive(g, g.player.id, { finish });
      notice = res.message;
    });
    atmosphereAudio.playFoley('broom-sweep');
  }

  function pickCouchProp(prop: CouchPropKind) {
    session.mutate((g) => {
      setCouchProp(g, g.player.id, prop);
    });
    atmosphereAudio.playFoley(prop === 'mug' ? 'clink' : 'complete');
    notice = '';
  }

  function cycleSeatLegs() {
    const order: readonly SeatLegStyle[] = ['relaxed', 'crossed', 'tucked'];
    const cur: SeatLegStyle = view?.home.seatLegs ?? 'relaxed';
    const next = order[(order.indexOf(cur) + 1) % order.length]!;
    session.mutate((g) => {
      setSeatLegStyle(g, g.player.id, next);
    });
    notice = '';
  }

  function cycleLieStyle() {
    const cur: LieStyle = view?.home.lieStyle ?? 'supine-sprawl';
    const next: LieStyle = cur === 'supine-sprawl' ? 'curled-side' : 'supine-sprawl';
    session.mutate((g) => {
      setLieStyle(g, g.player.id, next);
    });
    notice = '';
  }

  function slideSeat(delta: number) {
    const cur = view?.home.seatSlot ?? 0;
    nudge({ seatSlot: (((cur + delta) % 3) + 3) % 3 });
  }
</script>

{#if view}
  {@const isStall =
    view.home.domain === 'grooming' &&
    (view.home.groomingActivity === 'shower' || view.home.groomingActivity === 'bath' || view.home.groomingActivity === 'toilet')}
  {@const isMinimalRest = view.home.domain === 'bed' || view.home.domain === 'couch' || isStall}
  {#if isMinimalRest}
    {@const seatKind =
      view.home.seatKind ?? (view.home.domain === 'bed' ? 'bed' : isStall ? (view.home.groomingActivity === 'bath' ? 'bath' : 'shower') : 'sofa')}
    {@const poses =
      view.home.domain === 'bed'
        ? BED_REST_POSES
        : view.home.groomingActivity === 'toilet'
          ? COUCH_REST_POSES.filter((p) => p.id !== 'lying-reclined' && p.id !== 'kneeling')
          : isStall
            ? SHOWER_REST_POSES.filter((p) => view.home.groomingActivity === 'bath' || p.id !== 'lying-reclined')
            : COUCH_REST_POSES.filter((p) => (seatKind !== 'chair' && seatKind !== 'stool' && seatKind !== 'armchair') || p.id !== 'lying-reclined')}
    {@const curPose =
      view.home.restPose ??
      (view.home.domain === 'bed'
        ? 'lying-reclined'
        : view.home.groomingActivity === 'toilet'
          ? 'seated'
          : isStall
            ? view.home.groomingActivity === 'bath'
              ? 'lying-reclined'
              : 'idle'
            : 'seated')}
    {@const slotLabels = view.home.domain === 'bed' ? ['Left Side', 'Right Side'] : ['Left', 'Center', 'Right']}
    {@const showSlots = seatKind === 'sofa' || seatKind === 'bench' || seatKind === 'bed'}
    {@const roleplayActive = view.home.domain === 'couch' && COUCH_ROLEPLAY_POSES.some((p) => p.id === curPose)}
    {@const activePoseLabel = poses.find((p) => p.id === curPose)?.label ?? COUCH_ROLEPLAY_POSES.find((p) => p.id === curPose)?.label ?? 'Posture'}
    <div class="rest-pill-wrap" role="region" aria-label={view.domainTitle} data-testid="rest-pill-bar">
      {#if postureOpen}
        <div class="rest-drawer" role="dialog" aria-label="Choose posture" data-testid="rest-posture-popover">
          <div class="rd-head">
            <strong>Posture</strong>
            <button type="button" class="rd-close" aria-label="Close posture menu" onclick={() => (postureOpen = false)}>×</button>
          </div>
          <div class="rd-row" role="group" aria-label="Posture">
            {#each poses as p (p.id)}
              <button
                type="button"
                class:active={curPose === p.id}
                data-testid="rest-pose-{p.id}"
                onclick={() => {
                  pickRestPose(p.id);
                  postureOpen = false;
                }}
              >
                {p.label}
              </button>
            {/each}
          </div>
          {#if view.home.domain === 'couch'}
            <div class="rd-label">Roleplay</div>
            <div class="rd-row">
              {#each COUCH_ROLEPLAY_POSES as rp (rp.id)}
                <button
                  type="button"
                  class:active={curPose === rp.id}
                  data-testid="rest-pose-{rp.id}"
                  onclick={() => {
                    pickRestPose(rp.id);
                    postureOpen = false;
                  }}
                >
                  {rp.label}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if adjustOpen}
        <div class="rest-drawer" role="dialog" aria-label="Customize resting position" data-testid="rest-adjust-popover">
          <div class="rd-head">
            <strong>Customize</strong>
            <button type="button" class="rd-close" aria-label="Close customize drawer" onclick={() => (adjustOpen = false)}>×</button>
          </div>

          {#if view.home.domain === 'bed'}
            <div class="rd-label">Sleep &amp; Comfort</div>
            <div class="rd-row">
              <button type="button" class:active={view.home.blanketOn} data-testid="bed-blanket-toggle" onclick={flipBlanket}>
                {view.home.blanketOn ? 'Blanket On' : 'Blanket'}
              </button>
              <button
                type="button"
                class:active={(view.home.bedAttire ?? 'outfit') !== 'outfit'}
                title="Switch bedtime attire (Pajamas +18% rest, Underlayer +12% rest)"
                data-testid="bed-attire-cycle"
                onclick={cycleBedAttire}
              >
                {(view.home.bedAttire ?? 'outfit') === 'pajamas'
                  ? 'Pajamas'
                  : (view.home.bedAttire ?? 'outfit') === 'underwear'
                    ? 'Underwear'
                    : 'Outfit'}
              </button>
              <button type="button" onclick={() => doPassRest('nap-1h')}>Nap 1h</button>
              <select class="rd-select" value={view.home.alarmHour ?? 7} onchange={pickAlarm} aria-label="Alarm hour">
                {#each ALARM_HOURS as hr}
                  <option value={hr}>Alarm {String(hr).padStart(2, '0')}:00</option>
                {/each}
              </select>
            </div>
          {:else if !isStall}
            <div class="rd-label">Style &amp; Props</div>
            <div class="rd-row">
              {#if curPose === 'seated' || curPose === 'lounging' || curPose === 'seated-lean'}
                <button
                  type="button"
                  class:active={(view.home.seatLegs ?? 'relaxed') !== 'relaxed'}
                  data-testid="seat-legs-cycle"
                  onclick={cycleSeatLegs}
                >
                  Legs: {(view.home.seatLegs ?? 'relaxed') === 'crossed'
                    ? 'Crossed'
                    : (view.home.seatLegs ?? 'relaxed') === 'tucked'
                      ? 'Tucked'
                      : 'Relaxed'}
                </button>
              {:else if curPose === 'lying-reclined'}
                <button
                  type="button"
                  class:active={(view.home.lieStyle ?? 'supine-sprawl') !== 'supine-sprawl'}
                  data-testid="lie-style-cycle"
                  onclick={cycleLieStyle}
                >
                  Style: {(view.home.lieStyle ?? 'supine-sprawl') === 'curled-side' ? 'Curled Side' : 'Supine Sprawl'}
                </button>
              {/if}
              {#if (view.home.availableProps?.length ?? 0) > 0}
                <button type="button" onclick={cycleCouchProp}>
                  Prop: {(view.home.couchProp ?? 'none') === 'none' ? 'None' : view.home.couchProp!.toUpperCase()}
                </button>
              {/if}
            </div>
            {#if view.home.domain === 'couch'}
              <div class="rd-label">Roleplay Poses</div>
              <div class="rd-row">
                {#each COUCH_ROLEPLAY_POSES as rp (rp.id)}
                  <button type="button" class:active={curPose === rp.id} data-testid="rest-pose-{rp.id}" onclick={() => pickRestPose(rp.id)}>
                    {rp.label}
                  </button>
                {/each}
              </div>
            {/if}
          {/if}

          {#if showSlots}
            <div class="rd-label">Seat Position</div>
            <div class="rd-row">
              <button type="button" title="Slide seat left (A)" data-testid="seat-slot-prev" onclick={() => slideSeat(-1)}>◀</button>
              {#each slotLabels as sLbl, idx (sLbl)}
                <button type="button" class:active={(view.home.seatSlot ?? 0) % slotLabels.length === idx} onclick={() => nudge({ seatSlot: idx })}>
                  {sLbl}
                </button>
              {/each}
              <button type="button" title="Slide seat right (D)" data-testid="seat-slot-next" onclick={() => slideSeat(1)}>▶</button>
            </div>
          {/if}

          <div class="rd-label">Fine Nudge</div>
          <div class="rd-row">
            <button type="button" title="Nudge left" onclick={() => nudge({ nudgeDx: -0.1 })}>←</button>
            <button type="button" title="Nudge right" onclick={() => nudge({ nudgeDx: 0.1 })}>→</button>
            <button type="button" title="Nudge forward" onclick={() => nudge({ nudgeDz: 0.1 })}>↑</button>
            <button type="button" title="Nudge back" onclick={() => nudge({ nudgeDz: -0.1 })}>↓</button>
            <button type="button" title="Rotate 45°" onclick={() => nudge({ yawDeltaDeg: 45 })}>↻ 45°</button>
            <button type="button" onclick={() => nudge({ reset: true })}>Reset</button>
          </div>
        </div>
      {/if}

      <div class="rest-pill-bar">
        <button
          type="button"
          class:active={postureOpen || roleplayActive}
          aria-expanded={postureOpen}
          data-testid="rest-posture-toggle"
          onclick={() => {
            postureOpen = !postureOpen;
            if (postureOpen) adjustOpen = false;
          }}
        >
          {activePoseLabel} ▾
        </button>

        {#if view.home.domain === 'bed'}
          <button type="button" data-testid="rest-primary-action" onclick={() => doPassRest('sleep-alarm')}>
            Sleep {String(view.home.alarmHour ?? 7).padStart(2, '0')}:00
          </button>
        {:else if isStall}
          {#if view.home.groomingActivity !== 'toilet'}
            <button type="button" data-testid="rest-primary-action" onclick={() => doPassRest('quick-wash')}>Quick Wash</button>
          {/if}
        {:else}
          <button type="button" data-testid="rest-primary-action" onclick={() => doPassRest('unwind-15m')}>Relax 15m</button>
        {/if}

        <button
          type="button"
          class:active={adjustOpen}
          aria-expanded={adjustOpen}
          data-testid="rest-adjust-toggle"
          onclick={() => {
            adjustOpen = !adjustOpen;
            if (adjustOpen) postureOpen = false;
          }}
        >
          Customize
        </button>

        <button type="button" class="primary rp-stand-btn" data-testid="rest-stand-up-btn" onclick={standUp}>
          {isStall ? 'Step Out' : 'Stand Up'}
        </button>
      </div>
      {#if notice}<span class="rp-notice" aria-live="polite">{notice}</span>{/if}
    </div>
  {:else}
    <WorldStationCard title={view.domainTitle} bind:collapsed={dockCollapsed} testId="live-home-overlay" onClose={standUp}>
      {#if view.fit.tradition !== 'standard' && !/standard home fit/i.test(view.fit.note)}
        <div class="hd-fit" title="Ergonomic furniture fit for your character">
          {view.fit.note}
        </div>
      {/if}

      {#if view.home.domain === 'bed'}
        <div class="wsc-section-label">Position / Animation</div>
        <div class="wsc-pills" role="group" aria-label="Bed position and animation">
          {#each BED_REST_POSES as p (p.id)}
            <button
              type="button"
              class="wsc-pill"
              class:active={(view.home.restPose ?? 'lying-reclined') === p.id}
              data-testid="rest-pose-{p.id}"
              onclick={() => pickRestPose(p.id)}
            >
              {p.label}
            </button>
          {/each}
        </div>
        <label class="hd-row">
          <span>{view.labels.alarm}</span>
          <select value={view.home.alarmHour ?? 7} onchange={pickAlarm} aria-label="Alarm hour">
            {#each ALARM_HOURS as hr}
              <option value={hr}>{String(hr).padStart(2, '0')}:00</option>
            {/each}
          </select>
        </label>
        <div class="wsc-tiles">
          <button type="button" class="wsc-tile primary span-2" onclick={() => doPassRest('sleep-alarm')}>
            <span class="wsc-tile-head">Sleep Until {String(view.home.alarmHour ?? 7).padStart(2, '0')}:00</span>
            <span class="wsc-tile-sub">Alarm-aware full rest</span>
          </button>
          <button type="button" class="wsc-tile" onclick={() => doPassRest('rest-15m')}>
            <span class="wsc-tile-head">Wind Down</span>
            <span class="wsc-tile-sub">15m</span>
          </button>
          <button type="button" class="wsc-tile" onclick={() => doPassRest('nap-1h')}>
            <span class="wsc-tile-head">Nap</span>
            <span class="wsc-tile-sub">1h</span>
          </button>
        </div>
        <div class="wsc-footer">
          <button type="button" class="wsc-pill" data-testid="rest-stand-up-btn" onclick={standUp}>Stand Up (Esc)</button>
        </div>
      {:else if view.home.domain === 'grooming'}
        <div class="wsc-pills" role="group" aria-label="Bathroom activity">
          <button type="button" class="wsc-pill" class:active={view.home.groomingActivity === 'sink'} onclick={() => pickGroom('sink')}>Sink</button>
          <button type="button" class="wsc-pill" class:active={view.home.groomingActivity === 'mirror'} onclick={() => pickGroom('mirror')}>
            Mirror
          </button>
          <button type="button" class="wsc-pill" class:active={view.home.groomingActivity === 'shower'} onclick={() => pickGroom('shower')}>
            Shower
          </button>
          <button type="button" class="wsc-pill" class:active={view.home.groomingActivity === 'bath'} onclick={() => pickGroom('bath')}>Bath</button>
          <button type="button" class="wsc-pill" class:active={view.home.groomingActivity === 'toilet'} onclick={() => pickGroom('toilet')}>
            Toilet
          </button>
        </div>
        {#if view.home.groomingActivity === 'sink'}
          <div class="hd-sink-dock" data-testid="bathroom-sink-dock">
            <div class="hd-sink-stats">
              <span>Oral: <strong>{view.selfCare.oralCount}/3</strong></span>
              <span>Skin: <strong>{view.selfCare.skinCount}/3</strong></span>
              {#if view.selfCare.acneCount > 0}
                <span class="hd-acne-pill">Acne: {view.selfCare.acneCount}</span>
              {/if}
            </div>
            <div class="wsc-section-label">Quick Wash</div>
            <div class="wsc-tiles">
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.has.soap}
                data-testid="sink-wash-hands"
                onclick={() => doSinkCare('wash-hands')}
              >
                <span class="wsc-tile-head">
                  Wash Hands{#if view.selfCare.has.soap}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">2m · Fresh &amp; clean</span>
              </button>
              <button type="button" class="wsc-tile" data-testid="sink-wash-face" onclick={() => doSinkCare('wash-face')}>
                <span class="wsc-tile-head">Wash Face</span>
                <span class="wsc-tile-sub">3m · Cool rinse</span>
              </button>
            </div>
            <div class="wsc-section-label">Dental Care</div>
            <div class="wsc-tiles">
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.oralDone.has('brush')}
                data-testid="sink-brush"
                onclick={() => doSinkCare('brush-teeth')}
              >
                <span class="wsc-tile-head">
                  Brush Teeth{#if view.selfCare.oralDone.has('brush')}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">3m</span>
              </button>
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.oralDone.has('floss')}
                data-testid="sink-floss"
                onclick={() => doSinkCare('floss')}
              >
                <span class="wsc-tile-head">
                  Floss{#if view.selfCare.oralDone.has('floss')}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">2m</span>
              </button>
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.oralDone.has('mouthwash')}
                data-testid="sink-mouthwash"
                onclick={() => doSinkCare('mouthwash')}
              >
                <span class="wsc-tile-head">
                  Mouthwash{#if view.selfCare.oralDone.has('mouthwash')}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">1m</span>
              </button>
              <button type="button" class="wsc-tile primary" data-testid="sink-full-oral" onclick={() => doSinkCare('full-oral')}>
                <span class="wsc-tile-head">Full Oral Care</span>
                <span class="wsc-tile-sub">5m · Brush, floss &amp; rinse</span>
              </button>
            </div>
            <div class="wsc-section-label">Skincare</div>
            <div class="wsc-tiles">
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.skinDone.has('cleanser')}
                data-testid="sink-cleanser"
                onclick={() => doSinkCare('cleanser')}
              >
                <span class="wsc-tile-head">
                  Cleanser{#if view.selfCare.has.cleanser}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">{view.selfCare.has.cleanser ? 'Owned' : 'Basic rinse'}</span>
              </button>
              <button
                type="button"
                class="wsc-tile"
                class:done={view.selfCare.skinDone.has('acne-spot')}
                data-testid="sink-acne-spot"
                onclick={() => doSinkCare('acne-spot')}
              >
                <span class="wsc-tile-head">
                  Acne Spot{#if view.selfCare.has.acneGel}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">{view.selfCare.acneCount > 0 ? `Fades ${view.selfCare.acneCount} mark(s)` : 'Clear skin'}</span>
              </button>
              <button
                type="button"
                class="wsc-tile span-2"
                class:done={view.selfCare.skinDone.has('moisturizer')}
                data-testid="sink-moisturizer"
                onclick={() => doSinkCare('moisturizer')}
              >
                <span class="wsc-tile-head">
                  Moisturizer{#if view.selfCare.has.moisturizer}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">{view.selfCare.has.moisturizer ? 'Hydrating balm' : 'Light care'}</span>
              </button>
            </div>
            <div class="wsc-section-label">Sink Wash (Rag / Washcloth)</div>
            <div class="wsc-tiles">
              <button type="button" class="wsc-tile primary span-2" data-testid="sink-rag-wash" onclick={() => doSinkCare('rag-wash')}>
                <span class="wsc-tile-head">
                  Rag Wash{#if view.selfCare.has.washcloth}<span class="wsc-tile-check">✓</span>{/if}
                </span>
                <span class="wsc-tile-sub">8m · Wash up at the basin</span>
              </button>
            </div>
            <div class="wsc-pills">
              <button
                type="button"
                class="wsc-pill"
                class:active={(view.home.sinkAttire ?? 'clothed') === 'clothed'}
                onclick={() => pickSinkAttire('clothed')}
              >
                Clothed
              </button>
              <button type="button" class="wsc-pill" class:active={view.home.sinkAttire === 'basewear'} onclick={() => pickSinkAttire('basewear')}>
                Loungewear
              </button>
              {#if view.adultAllowed}
                <button
                  type="button"
                  class="wsc-pill"
                  class:active={view.home.sinkAttire === 'uncensored'}
                  onclick={() => pickSinkAttire('uncensored')}
                >
                  Uncensored (18+)
                </button>
              {/if}
            </div>
            <div class="wsc-footer">
              {#if view.hasHairHook}
                <button type="button" class="wsc-pill" onclick={openHairCare}>Hair &amp; Razor</button>
              {/if}
              <button type="button" class="wsc-pill" data-testid="home-live-done-btn" onclick={standUp}>Done (Esc)</button>
            </div>
          </div>
        {:else}
          <div class="hd-meta">
            {#if view.home.groomingActivity === 'shower' || view.home.groomingActivity === 'bath'}
              Rising steam &amp; warm water
            {:else if view.home.groomingActivity === 'toilet'}
              Quick freshen up
            {:else}
              Face wash, brush &amp; mirror check
            {/if}
          </div>
          <div class="wsc-tiles">
            <button type="button" class="wsc-tile primary span-2" onclick={() => advanceGroom(false)}>
              <span class="wsc-tile-head">{view.home.step >= 1 ? 'Finish' : 'Next Step'}</span>
              <span class="wsc-tile-sub">Freshen up</span>
            </button>
          </div>
          <div class="wsc-footer">
            {#if view.hasHairHook}
              <button type="button" class="wsc-pill" onclick={openHairCare}>Hair &amp; Razor</button>
            {/if}
            <button type="button" class="wsc-pill" data-testid="home-live-done-btn" onclick={standUp}>Done (Esc)</button>
          </div>
        {/if}
      {:else if view.home.domain === 'wardrobe'}
        <div class="wsc-section-label">Quick Dress</div>
        <div class="wsc-pills" role="group" aria-label="Quick dress mode" data-testid="wardrobe-quick-dress">
          <button type="button" class="wsc-pill" class:active={view.activeDress === 'clothed'} onclick={() => setDressMode('clothed')}>Outfit</button>
          <button type="button" class="wsc-pill" class:active={view.activeDress === 'basewear'} onclick={() => setDressMode('basewear')}>
            Loungewear
          </button>
          {#if view.adultAllowed}
            <button type="button" class="wsc-pill" class:active={view.activeDress === 'uncensored'} onclick={() => setDressMode('uncensored')}>
              Uncensored (18+)
            </button>
          {/if}
        </div>
        <div class="wsc-tiles">
          <button type="button" class="wsc-tile primary" onclick={toggleDoors}>
            <span class="wsc-tile-head">{view.home.doorOpen !== false ? 'Close Doors' : 'Open Doors'}</span>
            <span class="wsc-tile-sub">{view.home.doorOpen !== false ? 'Tidy up closet' : 'Browse outfits'}</span>
          </button>
          <button type="button" class="wsc-tile" onclick={() => ui.open('storage', null, { id: 'closet' })}>
            <span class="wsc-tile-head">Closet Storage</span>
            <span class="wsc-tile-sub">Full wardrobe</span>
          </button>
        </div>
        {#if view.home.doorOpen !== false}
          <ul class="hd-closet" aria-label="Hanging garments">
            {#each view.closet as item}
              <li>
                <span class="hd-swatch" style="background:{item.colorHex};border-color:{item.accentHex}" aria-hidden="true"></span>
                <div class="hd-item-info">
                  <strong>{item.label}</strong>
                  <small>{item.slot}</small>
                </div>
                <button type="button" class:active={item.worn} onclick={() => equipGarment(item.id, item.slot)}>
                  {item.worn ? 'Wearing' : 'Wear'}
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="hd-meta">Doors closed — open the wardrobe to browse outfits.</p>
        {/if}
        <div class="wsc-footer">
          <button type="button" class="wsc-pill" data-testid="home-live-done-btn" onclick={standUp}>Done (Esc)</button>
        </div>
      {:else if view.home.domain === 'laundry'}
        <div class="wsc-pills" role="status" aria-label="Laundry stage">
          {#each LAUNDRY_STAGES as st}
            <span class="hd-stage" class:active={view.home.laundryStage === st.id}>{st.label}</span>
          {/each}
        </div>
        <div class="wsc-tiles">
          <button type="button" class="wsc-tile primary" onclick={() => advanceLaundry(false)}>
            <span class="wsc-tile-head">{view.home.laundryStage === 'fold' ? 'Finish Laundry' : 'Next Step'}</span>
            <span class="wsc-tile-sub">Continue cycle</span>
          </button>
          <button type="button" class="wsc-tile" onclick={() => advanceLaundry(true)}>
            <span class="wsc-tile-head">Quick Finish</span>
            <span class="wsc-tile-sub">Complete all</span>
          </button>
        </div>
        <div class="wsc-footer">
          <button type="button" class="wsc-pill" data-testid="home-live-done-btn" onclick={standUp}>Done (Esc)</button>
        </div>
      {:else if view.home.domain === 'tidy'}
        <div class="hd-row">
          <span>Room clutter</span>
          <strong>{view.clutter}%</strong>
        </div>
        <div class="hd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={view.clutter}>
          <i style="width:{view.clutter}%"></i>
        </div>
        <div class="wsc-tiles">
          <button type="button" class="wsc-tile primary" onclick={() => sweepRoom(false)}>
            <span class="wsc-tile-head">Sweep Floor</span>
            <span class="wsc-tile-sub">Tidy area</span>
          </button>
          <button type="button" class="wsc-tile" onclick={() => sweepRoom(true)}>
            <span class="wsc-tile-head">Tidy All</span>
            <span class="wsc-tile-sub">Spotless room</span>
          </button>
        </div>
        <div class="wsc-footer">
          <button type="button" class="wsc-pill" data-testid="home-live-done-btn" onclick={standUp}>Done (Esc)</button>
        </div>
      {:else if view.home.domain === 'couch'}
        <div class="wsc-section-label">Position / Animation</div>
        <div class="wsc-pills" role="group" aria-label="Sitting position and animation">
          {#each COUCH_REST_POSES as p (p.id)}
            <button
              type="button"
              class="wsc-pill"
              class:active={(view.home.restPose ?? 'seated') === p.id}
              data-testid="rest-pose-{p.id}"
              onclick={() => pickRestPose(p.id)}
            >
              {p.label}
            </button>
          {/each}
        </div>
        <div class="wsc-section-label">Optional Prop</div>
        <div class="wsc-pills" role="group" aria-label="Lounge prop">
          <button
            type="button"
            class="wsc-pill"
            class:active={(view.home.couchProp ?? 'none') === 'none'}
            data-testid="couch-prop-none"
            onclick={() => pickCouchProp('none')}
          >
            None
          </button>
          <button
            type="button"
            class="wsc-pill"
            class:active={view.home.couchProp === 'tv'}
            data-testid="couch-prop-tv"
            onclick={() => pickCouchProp('tv')}
          >
            {view.labels.tv}
          </button>
          <button
            type="button"
            class="wsc-pill"
            class:active={view.home.couchProp === 'mug'}
            data-testid="couch-prop-mug"
            onclick={() => pickCouchProp('mug')}
          >
            {view.labels.mug}
          </button>
          <button
            type="button"
            class="wsc-pill"
            class:active={view.home.couchProp === 'book'}
            data-testid="couch-prop-book"
            onclick={() => pickCouchProp('book')}
          >
            {view.labels.book}
          </button>
          <button
            type="button"
            class="wsc-pill"
            class:active={view.home.couchProp === 'phone'}
            data-testid="couch-prop-phone"
            onclick={() => pickCouchProp('phone')}
          >
            {view.labels.phone}
          </button>
        </div>
        <div class="wsc-tiles">
          <button type="button" class="wsc-tile primary span-2" onclick={() => doPassRest('unwind-15m')}>
            <span class="wsc-tile-head">Relax</span>
            <span class="wsc-tile-sub">15m</span>
          </button>
        </div>
        <div class="wsc-footer">
          <button type="button" class="wsc-pill" data-testid="rest-stand-up-btn" onclick={standUp}>Stand Up (Esc)</button>
        </div>
      {/if}

      {#if notice}
        <p class="hd-notice" aria-live="polite">{notice}</p>
      {/if}
    </WorldStationCard>
  {/if}
{/if}

<style>
  .rest-pill-wrap {
    position: fixed;
    left: 50%;
    bottom: 0.75rem;
    transform: translateX(-50%);
    z-index: 36;
    display: grid;
    justify-items: center;
    gap: 0.42rem;
    width: max-content;
    max-width: calc(100vw - 1.5rem);
    pointer-events: none;
  }
  .rest-pill-bar {
    pointer-events: auto;
    display: inline-flex;
    flex-wrap: nowrap;
    justify-content: center;
    align-items: center;
    gap: 0.18rem;
    padding: 0.24rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    box-shadow: var(--glass-pill-shadow);
  }
  .rest-pill-bar button {
    min-height: 36px;
    padding: 0.24rem 0.78rem;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--paper);
    font-size: 0.78rem;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease,
      color 0.14s ease;
  }
  .rest-pill-bar button:hover {
    background: var(--glass-bg-hover);
    border-color: var(--glass-border);
  }
  .rest-pill-bar button.active {
    background: var(--glass-bg-hover);
    border-color: var(--glass-border-accent);
    color: var(--sodium);
  }
  .rest-pill-bar button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  .rest-pill-bar button.primary:hover {
    background: color-mix(in srgb, var(--sodium) 90%, white);
    border-color: transparent;
  }
  .rest-drawer {
    pointer-events: auto;
    width: min(24rem, calc(100vw - 1.5rem));
    padding: 0.6rem 0.72rem 0.7rem;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
    display: grid;
    gap: 0.42rem;
  }
  .rd-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--glass-border);
    font-size: 0.82rem;
  }
  .rd-close {
    width: 28px;
    height: 28px;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 1rem;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }
  .rd-close:hover {
    background: var(--glass-bg-hover);
    color: var(--paper);
  }
  .rd-label {
    font-size: 0.67rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.055em;
    color: var(--muted);
  }
  .rd-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.26rem;
  }
  .rd-row button,
  .rd-select {
    min-height: 32px;
    padding: 0.2rem 0.56rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.055);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }
  .rd-select {
    border-radius: var(--r-sm);
    background: color-mix(in srgb, var(--sunken) 85%, transparent);
  }
  .rd-row button:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .rd-row button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .rp-notice {
    pointer-events: none;
    padding: 0.18rem 0.62rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    color: var(--paper);
    font-size: 0.7rem;
  }
  .hd-fit {
    font-size: 0.68rem;
    color: var(--muted);
    padding: 0.22rem 0.45rem;
    border-radius: 6px;
    background: rgb(255 255 255 / 0.06);
  }
  .hd-meta {
    margin: 0;
    font-size: 0.72rem;
    color: var(--muted);
  }
  .hd-stage,
  .hd-closet button,
  .hd-row select {
    border-radius: 7px;
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.07);
    color: var(--paper);
    font-size: 0.72rem;
    padding: 0.24rem 0.5rem;
  }
  .hd-closet button,
  .hd-row select {
    cursor: pointer;
  }
  .hd-stage.active,
  .hd-closet button.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 22%, transparent);
    color: var(--paper);
    font-weight: 700;
  }
  .hd-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.74rem;
  }
  .hd-bar {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
  }
  .hd-bar i {
    display: block;
    height: 100%;
    background: #f59e0b;
    transition: width 180ms ease;
  }
  .hd-closet {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.32rem;
    max-height: 13rem;
    overflow-y: auto;
  }
  .hd-closet li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 0.45rem;
    padding: 0.28rem 0.38rem;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.05);
  }
  .hd-swatch {
    width: 14px;
    height: 22px;
    border-radius: 4px;
    border: 2px solid transparent;
  }
  .hd-item-info {
    display: grid;
    line-height: 1.15;
    font-size: 0.72rem;
  }
  .hd-item-info small {
    font-size: 0.64rem;
    color: #94a3b8;
    text-transform: capitalize;
  }
  .hd-notice {
    margin: 0;
    font-size: 0.7rem;
    color: #fde68a;
  }
  .hd-sink-dock {
    display: grid;
    gap: 0.34rem;
  }
  .hd-sink-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    font-size: 0.7rem;
    color: #cbd5e1;
  }
  .hd-acne-pill {
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    background: rgba(251, 146, 60, 0.2);
    border: 1px solid rgba(251, 146, 60, 0.45);
    color: #fed7aa;
  }
  @media (max-width: 640px) {
    .rest-pill-wrap {
      left: 0.45rem;
      right: 0.45rem;
      bottom: 4.35rem;
      transform: none;
      width: auto;
      max-width: none;
      justify-items: stretch;
    }
    .rest-drawer {
      width: auto;
      max-height: 46dvh;
      overflow-y: auto;
    }
    .rest-pill-bar {
      width: 100%;
      justify-content: space-between;
      gap: 0.12rem;
      padding: 0.2rem;
    }
    .rest-pill-bar button {
      min-height: var(--hud-touch-mobile);
      padding: 0.2rem 0.46rem;
      font-size: 0.72rem;
    }
    .rd-row button,
    .rd-select,
    .rd-close {
      min-height: 36px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hd-bar i {
      transition: none;
    }
  }
</style>

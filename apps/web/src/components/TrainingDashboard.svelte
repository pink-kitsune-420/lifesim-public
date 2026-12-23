<script lang="ts">
  import {
    MEMBERSHIP_PLANS,
    attendTrainingClass,
    buyTrainingMembership,
    exerciseSafetyNotices,
    fitnessRoutineStateOf,
    placeVenueKind,
    runSparringSession,
    startInteractiveActivityWorkout,
    takeBeltExam,
    trainDiscipline,
    trainingReport,
    type MembershipTier,
  } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import RoutineBuilder from './RoutineBuilder.svelte';

  const initialVenue = () => {
    const g = session.game;
    if (!g) return null;
    return placeVenueKind(g.world.places[g.player.location], g.player.id);
  };
  let tab = $state<'workout' | 'routines' | 'dojo' | 'gear'>(initialVenue() === 'dojo' || initialVenue() === 'gym' ? 'dojo' : 'workout');
  let note = $state('');
  let showFullSchedule = $state(false);
  let showMoreStyles = $state(false);
  let showFitnessTracks = $state(false);
  let pinnedStyles = $state<string[]>(['boxing', 'muay-thai']);

  function togglePinStyle(id: string) {
    if (pinnedStyles.includes(id)) {
      if (pinnedStyles.length > 1) pinnedStyles = pinnedStyles.filter((x) => x !== id);
    } else {
      pinnedStyles = [...pinnedStyles, id];
    }
  }

  const fmtTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

  const data = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const rep = trainingReport(g, me.id);
    const place = g.world.places[me.location];
    const fitnessLv = Math.round(g.stat(me.id, 'skill.fitness'));
    const martialArts = rep.disciplines.filter((d) => d.def.kind === 'martial-art');
    const fitnessTracks = rep.disciplines.filter((d) => d.def.kind === 'fitness');
    const dojoName = Object.values(g.world.places).find((p) => p.kind === 'dojo' || p.tags.includes('dojo'))?.name ?? 'the Dojo';
    const gymName = Object.values(g.world.places).find((p) => p.kind === 'gym' || p.tags.includes('gym'))?.name ?? 'the Gym';
    const activeMembership = rep.memberships.find((m) => m.active);
    const readyExams = martialArts.filter((d) => d.readyForExam);
    const hasGuided = !!fitnessRoutineStateOf(g, me.id).activeSession;
    const safetyNotices = exerciseSafetyNotices(g, me.id);
    const classesSorted = [...rep.classesNow].sort(
      (a, b) => Number(b.canJoinNow) - Number(a.canJoinNow) || Number(b.isLive) - Number(a.isLive) || a.startMin - b.startMin,
    );
    const focusStyles = martialArts.filter((d) => pinnedStyles.includes(d.def.id) || d.xp > 0 || d.readyForExam);
    const otherStyles = martialArts.filter((d) => !focusStyles.some((f) => f.def.id === d.def.id));
    return {
      rep,
      place,
      fitnessLv,
      martialArts,
      focusStyles,
      otherStyles,
      fitnessTracks,
      dojoName,
      gymName,
      activeMembership,
      readyExams,
      hasGuided,
      safetyNotices,
      classesSorted,
    };
  });

  function doTrain(id: string) {
    session.mutate((g) => {
      const r = trainDiscipline(g, g.player.id, id);
      note = r.message;
    });
  }

  function doTrainInteractive(id: string, label: string) {
    let ok = false;
    session.mutate((g) => {
      const r = startInteractiveActivityWorkout(g, g.player.id, { kind: 'discipline', id, title: label });
      ok = r.ok;
      note = r.message;
    });
    if (ok) ui.openStage({ kind: 'workout', returnToPop: 'train' });
  }

  function doClass(id: string) {
    session.mutate((g) => {
      const r = attendTrainingClass(g, g.player.id, id);
      note = r.message;
    });
  }

  function doClassInteractive(id: string, label: string) {
    let ok = false;
    session.mutate((g) => {
      const r = startInteractiveActivityWorkout(g, g.player.id, { kind: 'class', id, title: label });
      ok = r.ok;
      note = r.message;
    });
    if (ok) ui.openStage({ kind: 'workout', returnToPop: 'train' });
  }

  function doSpar(id: string) {
    session.mutate((g) => {
      const r = runSparringSession(g, g.player.id, id);
      note = r.message;
    });
  }

  function doExam(id: string) {
    session.mutate((g) => {
      const r = takeBeltExam(g, g.player.id, id);
      note = r.message;
    });
  }

  function doMembership(tier: MembershipTier) {
    session.mutate((g) => {
      const r = buyTrainingMembership(g, g.player.id, tier);
      note = r.message;
    });
  }

  const venueShort = (v: string | null) => (v === 'dojo' ? 'Dojo' : v === 'gym' ? 'Gym' : v === 'home' ? 'Home' : v === 'park' ? 'Park' : 'Away');
</script>

<div class="train-dash">
  <!-- Slim single-line status bar (mobile-first, zero wasted vertical space) -->
  <div class="td-strip" aria-label="Training summary">
    <span class="strip-item"><strong>Lv.{data.fitnessLv}</strong> Fitness</span>
    <span class="strip-dot" aria-hidden="true">·</span>
    <span class="strip-item">{venueShort(data.rep.venue)}</span>
    <span class="strip-dot" aria-hidden="true">·</span>
    <span class="strip-item">
      {data.activeMembership ? `${data.activeMembership.label.split(' (')[0]} (${data.activeMembership.daysLeft}d)` : 'Drop-in'}
    </span>
    {#if data.rep.proteinBonusActive}
      <span class="strip-dot" aria-hidden="true">·</span>
      <span class="strip-item good-txt">+20% Protein XP</span>
    {/if}
    <button
      type="button"
      class="td-mode-pill"
      onclick={() => session.setActivityMode(session.activityMode === 'auto' ? 'interactive' : 'auto')}
      title="Switch default between interactive minigames (+bonus) and auto-complete (normal skill)"
    >
      {session.activityMode === 'auto' ? 'Mode: Auto' : 'Mode: Interactive'}
    </button>
    <button type="button" class="td-mode-pill" onclick={() => session.setDetailView(session.detailView === 'simple' ? 'detailed' : 'simple')}>
      {session.detailView === 'simple' ? 'View: Simple' : 'View: Full'}
    </button>
  </div>

  <!-- Single flat horizontal scrollable 4-tab bar (no nested tabs!) -->
  <div class="td-tabs" role="tablist" aria-label="Fitness and martial arts sections">
    <button type="button" role="tab" aria-selected={tab === 'workout'} onclick={() => (tab = 'workout')}>
      Workout{#if data.hasGuided}{' '}· Active{/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'routines'} onclick={() => (tab = 'routines')}> Routines </button>
    <button type="button" role="tab" aria-selected={tab === 'dojo'} onclick={() => (tab = 'dojo')}>
      Classes &amp; Dojo{#if data.readyExams.length}{' '}({data.readyExams.length}!){/if}
    </button>
    <button type="button" role="tab" aria-selected={tab === 'gear'} onclick={() => (tab = 'gear')}> Gear &amp; Passes </button>
  </div>

  {#if note}
    <p class="td-note" role="status">{note}</p>
  {/if}
  {#if data.safetyNotices.length}
    <div class="td-safety" aria-label="Pre-workout health notes">
      {#each data.safetyNotices as sn (sn.id)}
        <p class="td-safety-row {sn.tone}">{sn.text}</p>
      {/each}
    </div>
  {/if}

  {#if tab === 'workout'}
    <RoutineBuilder mode="quick" onStatus={(m) => (note = m)} />
  {:else if tab === 'routines'}
    <RoutineBuilder mode="routines" onStatus={(m) => (note = m)} />
  {:else if tab === 'dojo'}
    <section class="sub-sec">
      <div class="sub-head-row">
        <h3 class="sub-h">Happening Now &amp; Up Next ({data.gymName} &amp; {data.dojoName})</h3>
        {#if data.classesSorted.length > 3}
          <button type="button" class="link-btn" onclick={() => (showFullSchedule = !showFullSchedule)}>
            {showFullSchedule ? 'Show fewer' : `See full schedule (${data.classesSorted.length})`}
          </button>
        {/if}
      </div>
      <ul class="class-list" aria-label="Daily group classes">
        {#each showFullSchedule ? data.classesSorted : data.classesSorted.slice(0, 3) as cl (cl.id)}
          <li class="class-row" class:live={cl.isLive}>
            <div class="cr-info">
              <div class="cr-top">
                <strong>{cl.label}</strong>
                <span class="venue-tag">{cl.venue === 'dojo' ? 'Dojo' : 'Gym'}</span>
                {#if cl.isLive}
                  <span class="live-tag">Live</span>
                {/if}
              </div>
              <small>{fmtTime(cl.startMin)}–{fmtTime(cl.endMin)} · {cl.minutes}m · {cl.fee === 0 ? 'Free' : money(cl.fee, { compact: true })}</small>
            </div>
            <div class="cr-btns">
              {#if cl.canJoinNow}
                {#if session.activityMode === 'auto'}
                  <button type="button" class="td-btn primary" onclick={() => doClass(cl.id)}>Auto-Join</button>
                  <button type="button" class="td-btn" onclick={() => doClassInteractive(cl.id, cl.label)} title="Play interactive class (+bonus)">
                    Play
                  </button>
                {:else}
                  <button type="button" class="td-btn primary" onclick={() => doClassInteractive(cl.id, cl.label)}>Play Class</button>
                  <button type="button" class="td-btn" onclick={() => doClass(cl.id)} title="Auto-complete at your character's normal skill">
                    Auto
                  </button>
                {/if}
              {:else}
                <button type="button" class="td-btn" disabled>
                  {cl.isLive ? (cl.venue === 'dojo' ? 'At Dojo' : 'At Gym') : fmtTime(cl.startMin)}
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>

    <section class="sub-sec">
      <div class="sub-head-row">
        <h3 class="sub-h">Your Focus Styles</h3>
        {#if data.otherStyles.length > 0}
          <button type="button" class="link-btn" onclick={() => (showMoreStyles = !showMoreStyles)}>
            {showMoreStyles ? 'Hide extra styles' : `Explore more styles (${data.otherStyles.length})`}
          </button>
        {/if}
      </div>
      <ul class="disc-grid" aria-label="Focus martial arts styles">
        {#each data.focusStyles as d (d.def.id)}
          <li class="disc-card">
            <div class="dc-head">
              <div>
                <strong>{d.def.label}</strong>
                <span class="belt-pill" style="--belt: {d.rank.color}">{d.rank.label}</span>
              </div>
              <div class="dc-meta-row">
                <small class="dc-meta">{d.nextRank ? `${d.xp}/${d.nextRank.xpRequired}` : `${d.xp} XP`}</small>
                {#if d.xp === 0 && data.focusStyles.length > 1}
                  <button type="button" class="pin-btn" title="Unpin style" onclick={() => togglePinStyle(d.def.id)}>×</button>
                {/if}
              </div>
            </div>
            <div class="dc-prog">
              <meter min="0" max="100" value={d.progressPct} aria-label="{d.def.label} belt progress"></meter>
              <span>{d.rank.technique}</span>
            </div>
            <div class="dc-actions">
              {#if d.canTrainHere}
                {#if session.activityMode === 'auto'}
                  <button type="button" class="td-btn primary" onclick={() => doTrain(d.def.id)}>Auto-Train ({d.def.minutes}m)</button>
                  <button type="button" class="td-btn" onclick={() => doTrainInteractive(d.def.id, d.def.label)}>Play</button>
                {:else}
                  <button type="button" class="td-btn primary" onclick={() => doTrainInteractive(d.def.id, d.def.label)}>
                    Play Drills ({d.def.minutes}m)
                  </button>
                  <button type="button" class="td-btn" onclick={() => doTrain(d.def.id)} title="Auto-complete at normal skill">Auto</button>
                {/if}
              {/if}
              {#if data.rep.venue === 'dojo'}
                <button type="button" class="td-btn" onclick={() => doSpar(d.def.id)}>Light Sparring</button>
                {#if d.readyForExam}
                  <button type="button" class="td-btn primary" onclick={() => doExam(d.def.id)}>
                    {d.nextRank?.label} Exam
                  </button>
                {/if}
              {:else if d.readyForExam}
                <span class="mini-chip good">Exam ready at {data.dojoName}</span>
              {/if}
            </div>
          </li>
        {/each}
      </ul>

      {#if showMoreStyles && data.otherStyles.length > 0}
        <ul class="disc-grid extra-styles" aria-label="More martial arts styles">
          {#each data.otherStyles as d (d.def.id)}
            <li class="disc-card">
              <div class="dc-head">
                <div>
                  <strong>{d.def.label}</strong>
                  <span class="belt-pill" style="--belt: {d.rank.color}">{d.rank.label}</span>
                </div>
                <button type="button" class="link-btn" onclick={() => togglePinStyle(d.def.id)}>+ Focus</button>
              </div>
              <p class="dc-desc">{d.rank.technique}</p>
              <div class="dc-actions">
                {#if d.canTrainHere}
                  <button type="button" class="td-btn" onclick={() => doTrain(d.def.id)}>Try ({d.def.minutes}m)</button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <section class="sub-sec">
      <div class="sub-head-row">
        <h3 class="sub-h">General Fitness Ranks</h3>
        <button type="button" class="link-btn" onclick={() => (showFitnessTracks = !showFitnessTracks)}>
          {showFitnessTracks ? 'Hide tracks' : `View ranks (${data.fitnessTracks.length})`}
        </button>
      </div>
      {#if showFitnessTracks}
        <ul class="disc-grid" aria-label="Fitness disciplines">
          {#each data.fitnessTracks as d (d.def.id)}
            <li class="disc-card">
              <div class="dc-head">
                <div>
                  <strong>{d.def.label}</strong>
                  <span class="belt-pill" style="--belt: {d.rank.color}">{d.rank.label}</span>
                </div>
                <small class="dc-meta">{d.nextRank ? `${d.xp}/${d.nextRank.xpRequired}` : `${d.xp} XP`}</small>
              </div>
              <div class="dc-prog">
                <meter min="0" max="100" value={d.progressPct} aria-label="{d.def.label} progress"></meter>
                <span>{d.rank.technique}</span>
              </div>
              {#if d.canTrainHere}
                <div class="dc-actions">
                  <button type="button" class="td-btn primary" onclick={() => doTrain(d.def.id)}>Train ({d.def.minutes}m)</button>
                </div>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <section class="sub-sec">
      <h3 class="sub-h">Gym &amp; Dojo Memberships</h3>
      <div class="mem-grid">
        {#each MEMBERSHIP_PLANS as plan (plan.id)}
          {@const status = data.rep.memberships.find((m) => m.id === plan.id)}
          <div class="mem-card" class:active={status?.active}>
            <div>
              <strong>{plan.label}</strong>
              <p class="dc-desc">{plan.desc}</p>
            </div>
            <button type="button" class="td-btn" class:primary={!status?.active} onclick={() => doMembership(plan.id)}>
              {status?.active
                ? `Active (${status.daysLeft}d left) · Extend ${money(plan.price, { compact: true })}`
                : `Join · ${money(plan.price, { compact: true })}`}
            </button>
          </div>
        {/each}
      </div>
    </section>

    <RoutineBuilder mode="gear" onStatus={(m) => (note = m)} />
  {/if}
</div>

<style>
  .train-dash {
    display: grid;
    gap: 0.55rem;
  }
  .td-strip {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    align-items: center;
    gap: 0.35rem;
    padding: 0.32rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: 0.74rem;
    color: var(--muted);
  }
  .td-strip::-webkit-scrollbar {
    display: none;
  }
  .strip-item {
    flex: none;
    white-space: nowrap;
  }
  .strip-item strong {
    color: var(--paper);
  }
  .strip-dot {
    opacity: 0.45;
  }
  .good-txt {
    color: var(--good) !important;
    font-weight: 700;
  }
  .td-tabs {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    gap: 0.3rem;
    padding-bottom: 0.4rem;
    border-bottom: 1px solid var(--line);
  }
  .td-tabs::-webkit-scrollbar {
    display: none;
  }
  .td-tabs button {
    flex: none;
    white-space: nowrap;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.28rem 0.68rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .td-tabs button[aria-selected='true'] {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .td-note {
    margin: 0;
    padding: 0.38rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--sodium);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .td-safety {
    display: grid;
    gap: 0.25rem;
  }
  .td-safety-row {
    margin: 0;
    padding: 0.34rem 0.6rem;
    border-radius: var(--r-sm);
    font-size: 0.74rem;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .td-safety-row.warn {
    border-color: color-mix(in srgb, var(--warn) 60%, var(--line));
    color: var(--warn);
  }
  .td-safety-row.good {
    border-color: color-mix(in srgb, var(--good) 45%, var(--line));
    color: var(--good);
  }
  .sub-head-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .link-btn {
    border: 0;
    background: none;
    color: var(--sodium);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
    padding: 0.1rem 0.25rem;
  }
  .dc-meta-row {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .pin-btn {
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    border-radius: 999px;
    width: 18px;
    height: 18px;
    line-height: 1;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .extra-styles {
    margin-top: 0.25rem;
  }
  .disc-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.45rem;
  }
  .disc-card {
    padding: 0.5rem 0.62rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.3rem;
    align-content: start;
  }
  .dc-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.35rem;
  }
  .dc-head strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .dc-meta {
    font-size: 0.68rem;
    color: var(--muted);
    white-space: nowrap;
  }
  .belt-pill {
    display: inline-flex;
    align-items: center;
    margin-left: 0.3rem;
    padding: 0.05rem 0.4rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    border-left: 4px solid var(--belt, var(--sodium));
    font-size: 0.66rem;
    font-weight: 700;
    color: var(--paper);
  }
  .dc-desc {
    margin: 0;
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.32;
  }
  .dc-prog {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.68rem;
    color: var(--muted);
  }
  .dc-prog meter {
    width: 100%;
    height: 0.38rem;
  }
  .mini-chip {
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    font-size: 0.68rem;
    color: var(--muted);
    font-weight: 600;
  }
  .mini-chip.good {
    color: var(--good);
    border-color: var(--good);
  }
  .dc-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .td-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.26rem 0.58rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .td-btn:hover:not(:disabled) {
    border-color: var(--sodium);
  }
  .td-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .td-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
  }
  .class-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .class-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.44rem 0.6rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .class-row.live {
    border-left: 3px solid var(--good);
  }
  .cr-btns {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex: none;
  }
  .td-mode-pill {
    margin-left: auto;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.14rem 0.5rem;
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
  }
  .td-mode-pill:hover {
    border-color: var(--sodium);
  }
  .cr-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
    font-size: var(--t-xs);
  }
  .venue-tag,
  .live-tag {
    padding: 0.05rem 0.38rem;
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 700;
  }
  .venue-tag {
    background: var(--raised);
    color: var(--muted);
  }
  .live-tag {
    background: var(--good);
    color: #171b24;
  }
  .cr-info small {
    display: block;
    font-size: 0.7rem;
    color: var(--muted);
    margin-top: 0.08rem;
  }
  .sub-sec {
    display: grid;
    gap: 0.35rem;
  }
  .sub-h {
    margin: 0;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .mem-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr));
    gap: 0.4rem;
  }
  .mem-card {
    padding: 0.5rem 0.62rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.35rem;
    align-content: space-between;
  }
  .mem-card.active {
    border-left: 3px solid var(--good);
  }
  @media (max-width: 640px) {
    .td-strip {
      flex-wrap: wrap;
      overflow-x: visible;
    }
    .disc-grid,
    .mem-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (max-height: 460px) {
    .disc-grid,
    .mem-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>

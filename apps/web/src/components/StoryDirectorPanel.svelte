<script lang="ts">
  import {
    GENDER_IDENTITY_OPTIONS,
    PRONOUN_DISPLAY_PRESETS,
    STORY_GENRE_PRESETS,
    addCustomCalendarEvent,
    addCustomPlaceLive,
    addCustomStorylet,
    allCalendarEventsOf,
    attendCalendarEvent,
    buildAdaptiveLiveCutscene,
    customPlacesOf,
    customStoryletsOf,
    draftCalendarEventWithAiOrOffline,
    draftCustomPlaceWithAiOrOffline,
    draftStoryletWithAiOrOffline,
    exportFullWorldBundle,
    identityAnatomyOf,
    importFullWorldBundle,
    playCustomStoryletNow,
    removeCustomCalendarEvent,
    removeCustomStorylet,
    setIdentityAnatomy,
    setStoryDirectorConfig,
    storyDirectorConfigOf,
    todayCalendarEvents,
    upcomingCalendarEvents,
    updateNpcBioLive,
    visitCustomPlaceLive,
    type DraftedCalendarEvent,
    type DraftedCustomPlace,
    type DraftedStorylet,
    type GenderIdentityId,
    type StoryDirectorConfig,
    type StoryGenreId,
    type StoryPacingId,
  } from '@lifesim/bundled';
  import { WEEKDAYS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import CutscenePlayerModal from './CutscenePlayerModal.svelte';
  import MinigameCustomizer from './MinigameCustomizer.svelte';
  import DialoguePresetCustomizer from './DialoguePresetCustomizer.svelte';

  let note = $state('');
  let threadInput = $state('');
  let presetsOpen = $state(false);
  let cutscenePrompt = $state('');
  let liveCutscene = $state<ReturnType<typeof buildAdaptiveLiveCutscene> | null>(null);

  // AI Director Whisper (Custom Storylet) state
  let storyPrompt = $state('');
  let storyCastId = $state('');
  let storyAutoEligible = $state(false);
  let draftingStory = $state(false);
  let draftedStory = $state<DraftedStorylet | null>(null);

  // Calendar Event author state
  let calPrompt = $state('');
  let draftingCal = $state(false);
  let draftedCal = $state<DraftedCalendarEvent | null>(null);

  // AI Place / Room Designer state
  let placePrompt = $state('');
  let draftingPlace = $state(false);
  let draftedPlace = $state<DraftedCustomPlace | null>(null);

  // Live NPC Customizer state
  let editNpcId = $state('');
  let editNpcBio = $state('');

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    const npcs = Object.values(g.world.characters)
      .filter((c) => !c.isPlayer)
      .sort((a, b) => a.name.localeCompare(b.name));
    const activeNpcId = editNpcId && g.world.characters[editNpcId] ? editNpcId : (npcs[0]?.id ?? '');
    const activeNpc = activeNpcId ? g.world.characters[activeNpcId] : null;
    const activeNpcIdProf = activeNpc ? identityAnatomyOf(g, activeNpc.id) : null;
    return {
      cfg: storyDirectorConfigOf(g),
      storylets: customStoryletsOf(g),
      customPlaces: customPlacesOf(g),
      todayEvents: todayCalendarEvents(g),
      upcomingEvents: upcomingCalendarEvents(g, 7),
      allEvents: allCalendarEventsOf(g),
      npcs,
      activeNpc,
      activeNpcIdProf,
    };
  });

  function patchDirector(patch: Partial<StoryDirectorConfig>) {
    session.mutate((g) => {
      setStoryDirectorConfig(g, patch);
    });
  }

  function selectGenre(genre: StoryGenreId) {
    const preset = STORY_GENRE_PRESETS.find((p) => p.id === genre);
    session.mutate((g) => {
      setStoryDirectorConfig(g, {
        genre,
        ...(preset && !view.cfg.directorPrompt.trim() ? { directorPrompt: preset.defaultPrompt } : {}),
      });
    });
    note = `Story Director genre set to ${preset?.label ?? genre}.`;
  }

  function addThread() {
    const clean = threadInput.trim();
    if (!clean) return;
    patchDirector({ pinnedThreads: [...view.cfg.pinnedThreads, clean] });
    threadInput = '';
    note = 'Pinned new narrative thread for the AI Director.';
  }

  function removeThread(idx: number) {
    patchDirector({ pinnedThreads: view.cfg.pinnedThreads.filter((_, i) => i !== idx) });
  }

  async function draftStory() {
    const g = session.game;
    if (!g || !storyPrompt.trim() || draftingStory) return;
    draftingStory = true;
    note = '';
    try {
      draftedStory = await draftStoryletWithAiOrOffline(g, storyPrompt.trim(), {
        ...(storyCastId ? { castNpcId: storyCastId } : {}),
        autoEligible: storyAutoEligible,
      });
      note = draftedStory.note;
    } finally {
      draftingStory = false;
    }
  }

  function saveDraftedStory(playNow: boolean) {
    if (!draftedStory) return;
    const spec = $state.snapshot(draftedStory.spec);
    session.mutate((g) => {
      const saved = addCustomStorylet(g, spec);
      note = saved.message;
      if (saved.ok) {
        draftedStory = null;
        storyPrompt = '';
        if (playNow) {
          const played = playCustomStoryletNow(g, spec.id, spec.castNpcId);
          note = played.message;
          if (played.ok) ui.closePause();
        }
      }
    });
  }

  function launchSavedStory(id: string) {
    session.mutate((g) => {
      const res = playCustomStoryletNow(g, id);
      note = res.message;
      if (res.ok) ui.closePause();
    });
  }

  function deleteStory(id: string) {
    session.mutate((g) => {
      removeCustomStorylet(g, id);
      note = 'Removed custom storylet.';
    });
  }

  async function draftCal() {
    const g = session.game;
    if (!g || !calPrompt.trim() || draftingCal) return;
    draftingCal = true;
    try {
      draftedCal = await draftCalendarEventWithAiOrOffline(g, calPrompt.trim());
      note = draftedCal.note;
    } finally {
      draftingCal = false;
    }
  }

  function installCal() {
    if (!draftedCal) return;
    const spec = $state.snapshot(draftedCal.spec);
    session.mutate((g) => {
      const r = addCustomCalendarEvent(g, spec);
      note = r.message;
      if (r.ok) {
        draftedCal = null;
        calPrompt = '';
      }
    });
  }

  function attendToday(eventId: string) {
    session.mutate((g) => {
      const r = attendCalendarEvent(g, eventId);
      note = r.message;
      if (r.ok && r.linkedStoryletId) {
        playCustomStoryletNow(g, r.linkedStoryletId);
        ui.closePause();
      }
    });
  }

  function selectNpc(id: string) {
    editNpcId = id;
    const npc = session.game?.world.characters[id];
    editNpcBio = npc?.bio ?? '';
  }

  function saveNpcBio() {
    if (!view.activeNpc) return;
    const id = view.activeNpc.id;
    session.mutate((g) => {
      note = updateNpcBioLive(g, id, editNpcBio).message;
    });
  }

  async function draftPlace() {
    const g = session.game;
    if (!g || !placePrompt.trim() || draftingPlace) return;
    draftingPlace = true;
    note = '';
    try {
      draftedPlace = await draftCustomPlaceWithAiOrOffline(g, placePrompt.trim());
      note = draftedPlace.note;
    } finally {
      draftingPlace = false;
    }
  }

  function installPlace(visitNow: boolean) {
    if (!draftedPlace) return;
    const spec = $state.snapshot(draftedPlace.spec);
    session.mutate((g) => {
      const r = addCustomPlaceLive(g, spec);
      note = r.message;
      if (r.ok && r.spec) {
        if (visitNow) {
          visitCustomPlaceLive(g, r.spec.id);
          ui.closePause();
        }
        draftedPlace = null;
        placePrompt = '';
      }
    });
  }

  function visitPlace(placeId: string) {
    session.mutate((g) => {
      const r = visitCustomPlaceLive(g, placeId);
      note = r.message;
      if (r.ok) ui.closePause();
    });
  }

  function exportBundle() {
    const g = session.game;
    if (!g) return;
    const bundle = exportFullWorldBundle(g);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'custom-world.lifesim-world.json';
    a.click();
    URL.revokeObjectURL(url);
    note = 'Exported full custom world bundle (Director + Storylets + Calendar + Medical Rules + Lore).';
  }

  async function importBundle(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      session.mutate((g) => {
        note = importFullWorldBundle(g, raw).message;
      });
    } catch {
      note = 'Could not read that JSON file — expected a .lifesim-world.json bundle.';
    }
  }
</script>

<div class="sd-wrap scroll">
  {#if note}
    <p class="sd-note" role="status">{note}</p>
  {/if}

  <!-- 1. Story Director Tone, Pacing & Comfort -->
  <section class="sd-sec">
    <h3 class="sd-h">Story Director · Genre, Pacing &amp; Comfort</h3>
    <div class="sd-genres" role="group" aria-label="Story genre presets">
      {#each STORY_GENRE_PRESETS as p (p.id)}
        <button type="button" class="sd-chip-card" class:active={view.cfg.genre === p.id} onclick={() => selectGenre(p.id)}>
          <strong>{p.label}</strong>
          <small>{p.tagline}</small>
        </button>
      {/each}
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}

    <div class="sd-row">
      <label class="sd-field">
        <span>Event Pacing</span>
        <select value={view.cfg.pacing} onchange={(e) => patchDirector({ pacing: (e.currentTarget as HTMLSelectElement).value as StoryPacingId })}>
          <option value="manual-only">Manual Only (You trigger scenes)</option>
          <option value="quiet">Quiet &amp; Unhurried</option>
          <option value="balanced">Balanced Everyday</option>
          <option value="eventful">Eventful &amp; Lively</option>
        </select>
      </label>
      <label class="sd-check">
        <input
          type="checkbox"
          checked={view.cfg.calendarEventsEnabled}
          onchange={(e) => patchDirector({ calendarEventsEnabled: (e.currentTarget as HTMLInputElement).checked })}
        />
        <span>Living Town Calendar &amp; Holidays</span>
      </label>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}

    <label class="sd-field">
      <span>Custom AI Director Prompt (Tone, World Rules &amp; Vibe)</span>
      <textarea
        rows="2"
        maxlength="320"
        value={view.cfg.directorPrompt}
        placeholder="e.g. Cozy found-family stories, gentle humor, slow-burn coffee shop friendships…"
        onchange={(e) => patchDirector({ directorPrompt: (e.currentTarget as HTMLTextAreaElement).value })}></textarea>
    </label>

    <div class="sd-bounds">
      <label class="sd-check">
        <input
          type="checkbox"
          checked={view.cfg.boundaries.cozyStakesOnly}
          onchange={(e) => patchDirector({ boundaries: { ...view.cfg.boundaries, cozyStakesOnly: (e.currentTarget as HTMLInputElement).checked } })}
        />
        <span>Cozy stakes (uplifting focus)</span>
      </label>
      <label class="sd-check">
        <input
          type="checkbox"
          checked={view.cfg.boundaries.avoidRomance}
          onchange={(e) => patchDirector({ boundaries: { ...view.cfg.boundaries, avoidRomance: (e.currentTarget as HTMLInputElement).checked } })}
        />
        <span>Keep interactions platonic</span>
      </label>
      <label class="sd-check">
        <input
          type="checkbox"
          checked={view.cfg.boundaries.avoidJobLoss}
          onchange={(e) => patchDirector({ boundaries: { ...view.cfg.boundaries, avoidJobLoss: (e.currentTarget as HTMLInputElement).checked } })}
        />
        <span>Prevent surprise layoffs</span>
      </label>
      <label class="sd-check">
        <input
          type="checkbox"
          checked={view.cfg.boundaries.avoidSevereConflict}
          onchange={(e) =>
            patchDirector({ boundaries: { ...view.cfg.boundaries, avoidSevereConflict: (e.currentTarget as HTMLInputElement).checked } })}
        />
        <span>Avoid harsh conflicts</span>
      </label>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}

    <div class="sd-threads">
      <span class="sd-label">Pinned Narrative Threads ({view.cfg.pinnedThreads.length}/5)</span>
      <div class="sd-inline">
        <input
          type="text"
          class="sd-input"
          bind:value={threadInput}
          maxlength="80"
          placeholder="Pin a goal or arc (e.g. Open a cozy neighborhood bookshop)…"
          onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), addThread())}
        />
        <button type="button" class="sd-btn" disabled={!threadInput.trim() || view.cfg.pinnedThreads.length >= 5} onclick={addThread}> Pin </button>
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
      {#if view.cfg.pinnedThreads.length}
        <div class="sd-pills">
          {#each view.cfg.pinnedThreads as t, idx (t + idx)}
            <button type="button" class="sd-pill" onclick={() => removeThread(idx)}>{t} ×</button>
          {/each}
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
      {/if}
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}
  </section>

  <!-- 2. AI "Director Whisper" — Author & Play Custom Interactive Storylets -->
  <section class="sd-sec">
    <h3 class="sd-h">Director Whisper · Author &amp; Play Custom Storylets</h3>
    <p class="sd-desc">
      Describe any scene you want to play — uses your connected AI (or deterministic offline composer) to build a 2-step branching Storylet you can
      launch immediately or add to the world's event rotation.
    </p>
    <div class="sd-inline">
      <select class="sd-select" bind:value={storyCastId} aria-label="Optional cast resident">
        <option value="">Auto-detect / Solo</option>
        {#each view.npcs as n (n.id)}
          <option value={n.id}>{n.name}</option>
        {/each}
      </select>
      <input
        type="text"
        class="sd-input"
        bind:value={storyPrompt}
        placeholder="e.g. Have Mara invite me to a quiet rainy-day tea tasting…"
        aria-label="Scene prompt for Director Whisper"
      />
      <button type="button" class="sd-btn primary" disabled={draftingStory || !storyPrompt.trim()} onclick={() => void draftStory()}>
        {draftingStory ? 'Writing…' : 'Draft Scene'}
      </button>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}
    <label class="sd-check">
      <input type="checkbox" bind:checked={storyAutoEligible} />
      <span>Also allow this scene to appear organically in the world's life-event rotation</span>
    </label>

    {#if draftedStory}
      <div class="sd-preview">
        <div class="sd-prev-head">
          <strong>{draftedStory.spec.title}</strong>
          <span class="sd-badge">{draftedStory.source === 'ai' ? 'AI Director' : 'Offline Composer'} · {draftedStory.spec.steps.length} steps</span>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
        <p>{draftedStory.spec.steps[0]?.text}</p>
        <div class="sd-btn-row">
          <button type="button" class="sd-btn primary" onclick={() => saveDraftedStory(true)}>Save &amp; Play Scene Now</button>
          <button type="button" class="sd-btn" onclick={() => saveDraftedStory(false)}>Save to Library</button>
          <button type="button" class="sd-btn" onclick={() => (draftedStory = null)}>Discard</button>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
    {/if}

    {#if view.storylets.length}
      <ul class="sd-list">
        {#each view.storylets as s (s.id)}
          <li>
            <span>
              <strong>{s.title}</strong>
              <small>{s.summary}{s.autoEligible ? ' · Auto-rotation ON' : ''}</small>
            </span>
            <div class="sd-btn-row">
              <button type="button" class="sd-btn primary" onclick={() => launchSavedStory(s.id)}>Play Now</button>
              <button type="button" class="sd-rm" onclick={() => deleteStory(s.id)}>Remove</button>
            </div>
            {#if liveCutscene}
              <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <!-- 2b. AI Place & Room Designer -->
  <section class="sd-sec">
    <h3 class="sd-h">AI Place &amp; Room Designer</h3>
    <p class="sd-desc">
      Describe a new cafe, bookshop, rooftop garden, studio, or hangout — generates interior rooms &amp; atmosphere and adds it directly to town.
    </p>
    <div class="sd-inline">
      <input
        type="text"
        class="sd-input"
        bind:value={placePrompt}
        placeholder="e.g. A cozy late-night vinyl tea bar with rain-streaked windows…"
        aria-label="New custom place prompt"
      />
      <button type="button" class="sd-btn primary" disabled={draftingPlace || !placePrompt.trim()} onclick={() => void draftPlace()}>
        {draftingPlace ? 'Designing…' : 'Draft Place'}
      </button>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}

    {#if draftedPlace}
      <div class="sd-preview">
        <div class="sd-prev-head">
          <strong>{draftedPlace.spec.name}</strong>
          <span class="sd-badge">{draftedPlace.spec.kind} · {draftedPlace.spec.rooms?.length ?? 1} rooms</span>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
        <div class="sd-row">
          <label class="sd-field">
            <span>Name</span>
            <input type="text" bind:value={draftedPlace.spec.name} maxlength="48" />
          </label>
          <label class="sd-field">
            <span>Venue kind</span>
            <select bind:value={draftedPlace.spec.kind}>
              <option value="cafe">Cafe / Bakery</option>
              <option value="library">Bookshop / Library</option>
              <option value="park">Park / Garden</option>
              <option value="pub">Pub / Lounge</option>
              <option value="gym">Gym / Studio</option>
              <option value="shop">Shop / Gallery</option>
              <option value="clinic">Wellness / Clinic</option>
              <option value="office">Coworking / Office</option>
            </select>
          </label>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
        <p>{draftedPlace.spec.description}</p>
        {#if draftedPlace.spec.rooms?.length}
          <small class="sd-desc">Rooms: {draftedPlace.spec.rooms.join(' · ')}</small>
        {/if}
        <div class="sd-btn-row">
          <button type="button" class="sd-btn primary" onclick={() => installPlace(true)}>Add Place to World &amp; Visit</button>
          <button type="button" class="sd-btn" onclick={() => installPlace(false)}>Add to Town</button>
          <button type="button" class="sd-btn" onclick={() => (draftedPlace = null)}>Discard</button>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
    {/if}

    {#if view.customPlaces.length}
      <ul class="sd-list">
        {#each view.customPlaces as pl (pl.id)}
          <li>
            <span>
              <strong>{pl.name}</strong>
              <small>{pl.kind}{pl.rooms?.length ? ` · ${pl.rooms.join(', ')}` : ''}</small>
            </span>
            <button type="button" class="sd-btn primary" onclick={() => visitPlace(pl.id)}>Visit</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <!-- 3. Living Town Calendar & Custom Events -->
  <section class="sd-sec">
    <h3 class="sd-h">Town Calendar &amp; Local Events</h3>
    {#if view.todayEvents.length}
      <ul class="sd-list">
        {#each view.todayEvents as occ (occ.event.id)}
          <li>
            <span>
              <strong>Today: {occ.event.title}</strong>
              <small>{occ.venueName} · {occ.event.summary}{occ.event.sensoryFriendly ? ' · Sensory-friendly' : ''}</small>
            </span>
            <button type="button" class="sd-btn primary" disabled={occ.attendedToday} onclick={() => attendToday(occ.event.id)}>
              {occ.attendedToday ? 'Attended' : `Attend (${occ.event.durationMinutes}m)`}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="sd-desc">No scheduled town event today — check upcoming days below or add your own!</p>
    {/if}

    <div class="sd-inline">
      <input
        type="text"
        class="sd-input"
        bind:value={calPrompt}
        placeholder="Add recurring event (e.g. Tuesday Cozy Tea & Sketch Club)…"
        aria-label="New calendar event prompt"
      />
      <button type="button" class="sd-btn" disabled={draftingCal || !calPrompt.trim()} onclick={() => void draftCal()}>
        {draftingCal ? 'Drafting…' : 'Draft Event'}
      </button>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}

    {#if draftedCal}
      <div class="sd-preview">
        <div class="sd-prev-head">
          <strong>{draftedCal.spec.title}</strong>
          <span class="sd-badge">{WEEKDAYS[(draftedCal.spec.weekday ?? 0) % 7]} · {draftedCal.spec.venueTag}</span>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
        <p>{draftedCal.spec.summary}</p>
        <div class="sd-btn-row">
          <button type="button" class="sd-btn primary" onclick={installCal}>Add to Calendar</button>
          <button type="button" class="sd-btn" onclick={() => (draftedCal = null)}>Discard</button>
        </div>
        {#if liveCutscene}
          <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
        {/if}
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
    {/if}

    {#if view.allEvents.some((e) => e.custom)}
      <ul class="sd-list">
        {#each view.allEvents.filter((e) => e.custom) as ev (ev.id)}
          <li>
            <span><strong>{ev.title}</strong> <small>{ev.summary}</small></span>
            <button type="button" class="sd-rm" onclick={() => session.mutate((g) => removeCustomCalendarEvent(g, ev.id))}>Remove</button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <!-- 4. Live Resident Identity & Story Customizer -->
  {#if view.activeNpc && view.activeNpcIdProf}
    <section class="sd-sec">
      <h3 class="sd-h">Customize Any Resident Live</h3>
      <div class="sd-row">
        <label class="sd-field">
          <span>Resident</span>
          <select value={view.activeNpc.id} onchange={(e) => selectNpc((e.currentTarget as HTMLSelectElement).value)}>
            {#each view.npcs as n (n.id)}
              <option value={n.id}>{n.name}</option>
            {/each}
          </select>
        </label>
        <label class="sd-field">
          <span>Gender Identity</span>
          <select
            value={view.activeNpcIdProf.genderIdentity}
            onchange={(e) => {
              const id = view.activeNpc!.id;
              const val = (e.currentTarget as HTMLSelectElement).value as GenderIdentityId;
              session.mutate((g) => setIdentityAnatomy(g, id, { genderIdentity: val }, { syncCycle: false }));
              note = `Updated ${view.activeNpc!.name}'s identity.`;
            }}
          >
            {#each GENDER_IDENTITY_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </label>
        <label class="sd-field">
          <span>Pronoun Display</span>
          <input
            type="text"
            value={view.activeNpcIdProf.pronounDisplay}
            list="sd-npc-pronouns"
            onchange={(e) => {
              const id = view.activeNpc!.id;
              const val = (e.currentTarget as HTMLInputElement).value || 'they/them';
              session.mutate((g) => setIdentityAnatomy(g, id, { pronounDisplay: val }, { syncCycle: false }));
              note = `Updated ${view.activeNpc!.name}'s pronouns.`;
            }}
          />
          <datalist id="sd-npc-pronouns">
            {#each PRONOUN_DISPLAY_PRESETS as p (p)}
              <option value={p}></option>
            {/each}
          </datalist>
        </label>
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
      <div class="sd-inline">
        <input
          type="text"
          class="sd-input"
          value={editNpcBio || view.activeNpc.bio || ''}
          oninput={(e) => (editNpcBio = (e.currentTarget as HTMLInputElement).value)}
          placeholder="Customize their backstory or role in your world…"
        />
        <button type="button" class="sd-btn" onclick={saveNpcBio}>Save Bio</button>
      </div>
      {#if liveCutscene}
        <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
      {/if}
    </section>
  {/if}

  <!-- 4b. Modular Minigame Customizer & Studio -->
  <section class="sd-sec">
    <details>
      <summary class="sd-h" style="cursor:pointer;">Minigame Studio &amp; Per-Activity Customizer</summary>
      <MinigameCustomizer />
    </details>
  </section>

  <!-- 4c. Modular Dialogue Prompt Presets -->
  <section class="sd-sec">
    <details bind:open={presetsOpen}>
      <summary class="sd-h" style="cursor:pointer;">Dialogue Prompt Presets &amp; Reply Composer</summary>
      {#if presetsOpen}<DialoguePresetCustomizer />{/if}
    </details>
  </section>

  <!-- 4d. Direct Live Cutscene -->
  <section class="sd-sec">
    <h3 class="sd-h">Direct Live Cutscene (Tier 1–3)</h3>
    <p class="sd-desc">
      Stage an instant character-driven cutscene at your current location using your saved look and companion—playable offline or upgraded with
      Image/Video AI.
    </p>
    <div class="sd-btn-row">
      <input
        type="text"
        bind:value={cutscenePrompt}
        placeholder="Optional beat focus (e.g. rainy espresso break with Maya)…"
        style="flex: 1; min-width: 12rem;"
      />
      <button
        type="button"
        class="sd-btn primary"
        onclick={() => session.game && (liveCutscene = buildAdaptiveLiveCutscene(session.game, cutscenePrompt))}
      >
        🎬 Direct Live Cutscene
      </button>
    </div>
  </section>

  <!-- 5. Unified Full World Bundle Export / Import -->
  <section class="sd-sec">
    <h3 class="sd-h">Portable Full World Bundle (.lifesim-world.json)</h3>
    <p class="sd-desc">
      Share or back up your entire custom world setup — Director tone &amp; boundaries, custom Storylets, Calendar Events, Medical/Mental Rules &amp;
      Custom Conditions, and Lore Codex — in one portable JSON file.
    </p>
    <div class="sd-btn-row">
      <button type="button" class="sd-btn primary" onclick={exportBundle}>Export Full World Bundle</button>
      <label class="sd-btn sd-file">
        Import World Bundle…
        <input type="file" accept=".json,application/json" onchange={(e) => void importBundle(e)} />
      </label>
    </div>
    {#if liveCutscene}
      <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
    {/if}
  </section>
</div>
{#if liveCutscene}
  <CutscenePlayerModal initialPlan={liveCutscene} onClose={() => (liveCutscene = null)} />
{/if}

<style>
  .sd-wrap {
    flex: 1;
    min-height: 0;
    padding: 1rem 1.25rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 52rem;
  }
  .sd-note {
    margin: 0;
    padding: 0.5rem 0.7rem;
    border-radius: 8px;
    background: color-mix(in srgb, var(--sodium) 15%, var(--raised));
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .sd-sec {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.85rem;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .sd-h {
    margin: 0;
    font-size: var(--t-sm);
    font-weight: 800;
    color: var(--paper);
  }
  .sd-desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.45;
  }
  .sd-genres {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: 0.45rem;
  }
  .sd-chip-card {
    text-align: left;
    padding: 0.5rem 0.6rem;
    border-radius: 9px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }
  .sd-chip-card strong {
    font-size: var(--t-xs);
  }
  .sd-chip-card small {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .sd-chip-card.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, var(--sunken));
  }
  .sd-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.55rem;
    align-items: end;
  }
  .sd-field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .sd-field select,
  .sd-field input,
  .sd-field textarea,
  .sd-select,
  .sd-input {
    padding: 0.44rem 0.58rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
  }
  .sd-bounds {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.35rem 0.6rem;
  }
  .sd-check {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: var(--t-xs);
    color: var(--paper);
    cursor: pointer;
  }
  .sd-inline {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .sd-input {
    flex: 1 1 13rem;
    min-width: 0;
  }
  .sd-label {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .sd-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.25rem;
  }
  .sd-pill {
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--sodium) 45%, var(--line));
    background: color-mix(in srgb, var(--sodium) 14%, var(--sunken));
    color: var(--paper);
    font-size: 0.72rem;
    cursor: pointer;
  }
  .sd-preview {
    padding: 0.6rem 0.7rem;
    border-radius: 9px;
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    background: var(--sunken);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .sd-preview p {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--paper);
    line-height: 1.45;
  }
  .sd-prev-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .sd-badge {
    font-size: 0.68rem;
    padding: 0.12rem 0.42rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    color: var(--sodium);
  }
  .sd-btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .sd-btn {
    padding: 0.42rem 0.7rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .sd-btn.primary {
    background: var(--sodium);
    border-color: var(--sodium);
    color: var(--asphalt);
  }
  .sd-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .sd-file {
    position: relative;
    overflow: hidden;
  }
  .sd-file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }
  .sd-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .sd-list li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .sd-list li span {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    flex: 1 1 14rem;
  }
  .sd-list li strong {
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .sd-list li small {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .sd-rm {
    padding: 0.3rem 0.55rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    font-size: 0.72rem;
    cursor: pointer;
  }
</style>

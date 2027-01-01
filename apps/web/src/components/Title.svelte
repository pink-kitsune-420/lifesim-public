<script lang="ts">
  import { onDestroy, tick, type Component } from 'svelte';
  import { version } from '../../../../package.json';
  import { observer } from '../lib/observer.svelte';
  import PlayObserver from './PlayObserver.svelte';
  import { coverFor } from '../lib/hosted-art';
  import {
    activeEditionAddon,
    activeSetting,
    editionAddonsOf,
    eraStarterVisualLook,
    isEditionAddonEnabled,
    onEditionChange,
    packEraOf,
    setEditionAddonEnabled,
    settingScenarios,
    settingsIn,
    settingsByGenre,
  } from '@lifesim/bundled';
  import { fmtClock, type Pronouns, type SettingValue } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { skyAt } from '../lib/sky';
  import ModList from './ModList.svelte';
  import MultiplayerModal from './MultiplayerModal.svelte';
  import { hostedHere } from '../lib/world/multiplayer-client';
  import { hasWiki } from '../lib/wiki';
  const hosted = hostedHere();
  import PhoneAccess from './PhoneAccess.svelte';
  import ModelSetupWizard from './ModelSetupWizard.svelte';
  import WorldContentStudio from './WorldContentStudio.svelte';
  import UniverseBuilder from './UniverseBuilder.svelte';
  let CharacterWizardComp = $state<Component<Record<string, unknown>> | null>(null);
  let wizardLoadError = $state<string | null>(null);

  let name = $state('Alex');
  let pronouns = $state<Pronouns>('they');
  let age = $state(24);
  let showMods = $state(false);
  let showCreatorTools = $state(false);
  let showWorldStudio = $state(false);
  let showUniverse = $state(false);
  let showWizard = $state(false);
  $effect(() => {
    if (showWizard && !CharacterWizardComp) {
      wizardLoadError = null;
      import('./CharacterWizard.svelte')
        .then((m) => (CharacterWizardComp = m.default as unknown as Component<Record<string, unknown>>))
        .catch(() => (wizardLoadError = 'Could not load Character Wizard.'));
    }
  });
  let showQuickEdit = $state(false);
  let showModelSetup = $state(false);
  let pendingDeleteSlotId = $state<string | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();
  let editionTick = $state(0);
  let pendingAddonId = $state<string | null>(null);
  const offEdition = onEditionChange(() => editionTick++);
  onDestroy(() => offEdition());
  const isFileProtocol = typeof window !== 'undefined' && window.location?.protocol === 'file:';
  const activeAddon = $derived.by(() => {
    editionTick;
    return activeEditionAddon();
  });
  const installedAddons = $derived.by(() => {
    editionTick;
    return editionAddonsOf().map((addon) => ({
      addon,
      enabled: isEditionAddonEnabled(addon.id),
    }));
  });

  // The world picker (T-701): a setting (a mod tagged 'setting'), its scenarios, and the world options.
  const settings = $derived(settingsIn(session.allMods));
  const genres = $derived(settingsByGenre(session.allMods));
  const setting = $derived(activeSetting(session.allMods, session.enabled));
  const cover = $derived(coverFor(setting));
  const settingName = $derived(settings.find((m) => m.id === setting)?.name ?? 'lifesim');
  const pickSetting = (id: string) => session.pickSetting(id);
  /** With what this story starts with in place of the defaults. */
  const worldOptions = $derived.by(() =>
    session.preview.content.worldOptions.all().map((o) => ({ ...o, default: chosen?.options?.[o.id] ?? o.default })),
  );
  let optionValues = $state<Record<string, SettingValue>>({});
  const optionValue = (id: string, fallback: SettingValue) => optionValues[id] ?? fallback;

  // The character creator (T-702): registries the setting and core mods fill; no mod imports here.
  type Choice = { id: string; label: string; description?: string };
  type Look = { id: string; label: string; options: { value: string; label: string }[] };
  const backgrounds = $derived((session.preview.content.customRegistry<Choice>('backgrounds')?.all() ?? []) as Choice[]);
  let backgroundId = $state('');
  const background = $derived(backgrounds.find((b) => b.id === backgroundId) ?? backgrounds[0]);
  const traitDefs = $derived(session.preview.content.traits.all());
  let traits = $state<string[]>([]);
  const traitBlock = (id: string): string | undefined => {
    if (traits.includes(id)) return undefined;
    if (traits.length >= 3) return 'Three traits at most.';
    const def = traitDefs.find((t) => t.id === id);
    const clash = traits.find((t) => def?.opposes?.includes(t) || traitDefs.find((d) => d.id === t)?.opposes?.includes(id));
    return clash ? `Doesn't go with ${traitDefs.find((d) => d.id === clash)?.label ?? clash}.` : undefined;
  };
  /** Why some chips are greyed out, in words (disabled options show a reason). */
  const traitHint = $derived(
    traits.length >= 3
      ? 'Three traits at most. Tap one to drop it.'
      : traitDefs
          .filter((t) => traitBlock(t.id))
          .map((t) => `${t.label}: ${traitBlock(t.id)!.toLowerCase().replace(/\.$/, '')}`)
          .join(' · '),
  );
  const toggleTrait = (id: string) => (traits = traits.includes(id) ? traits.filter((t) => t !== id) : [...traits, id]);
  const looks = $derived((session.preview.content.customRegistry<Look>('appearance')?.all() ?? []) as Look[]);
  let appearance = $state<Record<string, string>>({});

  const scenarios = $derived(setting ? settingScenarios(session.preview.content, setting) : session.preview.content.scenarios.all());
  const altQuickStarts = $derived(scenarios.slice(1).filter((s) => !!s.quickStart));
  const totalModCount = $derived(session.allMods.length);
  let scenarioId = $state('');
  const chosen = $derived(scenarios.find((s) => s.id === scenarioId) ?? scenarios[0]);
  const blocking = $derived(session.preview.content.problems.filter((p) => p.severity === 'error'));
  const sky = skyAt(7 * 60 + 30, 'sunny');

  const cannotStart = $derived(blocking.length > 0 || (session.saveLocation === 'remote' && !!session.loadError));
  let nameInput: HTMLInputElement;
  function startDefaults(scenario = scenarios[0]) {
    if (!scenario || cannotStart) return;
    const owner = session.preview.content.scenarios.ownerOf(scenario.id);
    const starterLook = eraStarterVisualLook(owner, 'they', 1);
    session.newGame(scenario.id, {
      name: 'Alex',
      pronouns: 'they',
      age: 24,
      background: backgrounds[0]?.id,
      traits: [],
      appearance: looks.length ? Object.fromEntries(looks.map((l) => [l.id, l.options[0]?.value ?? ''])) : undefined,
      ...(Object.keys(starterLook).length ? { visualLook: starterLook } : {}),
    });
  }
  function start(e?: Event) {
    e?.preventDefault();
    if (!chosen || !name.trim()) return;
    const options = Object.fromEntries(Object.entries(optionValues).filter(([id]) => worldOptions.some((o) => o.id === id)));
    const look = Object.fromEntries(looks.map((l) => [l.id, appearance[l.id] ?? l.options[0]?.value ?? '']));
    const owner = session.preview.content.scenarios.ownerOf(chosen.id);
    const starterLook = eraStarterVisualLook(owner, pronouns, 2);
    session.newGame(
      chosen.id,
      {
        name: name.trim(),
        pronouns,
        age: Math.max(18, Math.min(90, Number(age) || 24)),
        background: background?.id,
        traits: traits.filter((t) => traitDefs.some((d) => d.id === t)),
        appearance: looks.length ? look : undefined,
        ...(Object.keys(starterLook).length ? { visualLook: starterLook } : {}),
      },
      undefined,
      options,
    );
  }
  function onTitleKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && pendingDeleteSlotId) {
      e.preventDefault();
      pendingDeleteSlotId = null;
    }
  }
</script>

<svelte:window onkeydown={onTitleKey} />

<main class="title" style:--sky-top={sky.top} style:--sky-horizon={sky.horizon}>
  <header class="dawn" class:illustrated={!!cover}>
    {#if cover}<img class="cover" src={cover} alt="" />{/if}
    <p class="edition">
      <span>LifeSim · v{version}</span>
      {#if activeAddon}
        <span class="edition-badge">{activeAddon.label}</span>
      {/if}
    </p>
    <h1>{settingName}</h1>
    {#if observer.enabled}<button type="button" data-observer-private onclick={() => observer.setEnabled(false)}>Stop playtest recording</button>{/if}
    <p>Meet your neighbors and choose how to spend the day.</p>
  </header>

  <div class="body">
    {#if session.saveLocation === 'remote' && session.loadError}
      <!-- A phone that isn't paired (or can't reach the PC) can't play: say what to do first. -->
      <section class="pairing" data-observer-private role="alert">
        <h2>Connect to your PC</h2>
        <p>{session.loadError}</p>
      </section>
    {/if}
    {#if hosted}
      <section class="continue">
        <button class="primary" onclick={() => ui.openMultiplayer()} data-testid="title-hosted-world">Enter {hosted.name}</button>
        <span class="or">the world this page comes from, or play on your own below</span>
      </section>
    {/if}
    {#if session.hasSave()}
      <section class="continue">
        <button class="primary" onclick={() => session.continue()}>{session.slots[0]?.resume ?? 'Continue your life'}</button>
        <span class="or">or pick a save, or start over below</span>
      </section>
    {/if}
    {#if installedAddons.length > 0}
      <section class="addon-dock" aria-label="Installed edition add-ons">
        {#each installedAddons as entry (entry.addon.id)}
          <div class="addon-card" class:enabled={entry.enabled}>
            <div class="addon-top">
              <div class="addon-meta">
                <strong>{entry.addon.label}</strong>
                <span class="addon-pill" class:on={entry.enabled}>
                  {entry.enabled ? `Active · ${entry.addon.ageGate ?? 18}+` : `Off · ${entry.addon.ageGate ?? 18}+ Opt-In`}
                </span>
              </div>
              <p class="addon-desc">{entry.addon.description}</p>
            </div>
            <div class="addon-actions">
              {#if entry.enabled}
                <button type="button" class="secondary" disabled={!scenarios[0] || cannotStart} onclick={() => (showWizard = true)}>
                  Customize Character &amp; Add-On
                </button>
                <button
                  type="button"
                  class="link"
                  onclick={() => {
                    setEditionAddonEnabled(entry.addon.id, false);
                    pendingAddonId = null;
                  }}
                >
                  Disable
                </button>
              {:else if pendingAddonId !== entry.addon.id}
                <button type="button" class="primary" onclick={() => (pendingAddonId = entry.addon.id)}>
                  Enable {entry.addon.label} ({entry.addon.ageGate ?? 18}+)…
                </button>
              {:else}
                <div class="addon-confirm">
                  <span>Confirm you are {entry.addon.ageGate ?? 18}+. Every character in the game is a fictional adult (18+).</span>
                  <div class="addon-confirm-btns">
                    <button
                      type="button"
                      class="primary"
                      onclick={() => {
                        setEditionAddonEnabled(entry.addon.id, true);
                        pendingAddonId = null;
                      }}
                    >
                      I confirm I am {entry.addon.ageGate ?? 18}+ — Enable
                    </button>
                    <button type="button" class="secondary" onclick={() => (pendingAddonId = null)}>Cancel</button>
                  </div>
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </section>
    {/if}

    <div class="quick">
      <p class="world-desc" aria-live="polite">{settings.find((m) => m.id === setting)?.description ?? ''}</p>
      <div class="actions">
        <button
          type="button"
          class="primary"
          data-testid="title-play-now"
          disabled={!scenarios[0] || cannotStart}
          onclick={() => startDefaults(scenarios[0])}
        >
          Play Now
        </button>
        <button
          type="button"
          class="secondary"
          data-testid="title-customize-character"
          aria-label="Customize Character (Character Wizard)"
          disabled={!scenarios[0] || cannotStart}
          onclick={() => (showWizard = true)}
        >
          Customize Character
        </button>
        <button type="button" class="secondary" data-testid="title-create-universe" onclick={() => (showUniverse = true)}>Create Universe</button>
      </div>
      {#if scenarios[0]}
        <p class="quick-note">
          Play Now begins at {scenarios[0].label}.{#if altQuickStarts.length}
            {#each altQuickStarts as alt (alt.id)}
              {' '}Or
              <button type="button" class="link inline-alt" disabled={cannotStart} onclick={() => startDefaults(alt)}>{alt.quickStart}</button>.
            {/each}
          {/if}
        </p>
      {/if}
    </div>
    <div class="utilities" role="group" aria-label="Saves and setup">
      <button type="button" class="link" onclick={() => (showModelSetup = true)}>AI &amp; Art Setup</button>
      <button type="button" class="link" onclick={() => ui.openMultiplayer()} data-testid="title-multiplayer-btn">Multiplayer</button>
      <button type="button" class="link" onclick={() => fileInput?.click()}>Load a save file</button>
      <input
        bind:this={fileInput}
        class="visually-hidden"
        type="file"
        tabindex="-1"
        aria-label="Save file"
        accept="application/json"
        onchange={(e) => {
          const f = (e.currentTarget as HTMLInputElement).files?.[0];
          if (f) session.importSave(f);
        }}
      />
    </div>
    {#if isFileProtocol}
      <p class="file-save-tip" role="note">
        Standalone HTML mode: use <strong>Load a save file</strong> or in-game <strong>Download save file</strong> to keep a portable JSON backup.
      </p>
    {/if}
    <div class="pack-picker">
      <h2>Choose a game pack</h2>
      <div class="genres" role="radiogroup" aria-label="Game pack">
        {#each genres as { genre, settings: worlds } (genre.id)}
          <section class="genre" style:--n={worlds.length} aria-labelledby="genre-{genre.id}">
            <h3 id="genre-{genre.id}">{genre.label} <small>{genre.about}</small></h3>
            <div class="world-strip">
              {#each worlds as m (m.id)}
                {@const era = packEraOf(m)}
                <label class="world-card" class:on={setting === m.id} title="{era.ageLabel} ({era.years}): {era.summary}">
                  <input type="radio" name="setting" value={m.id} checked={setting === m.id} onchange={() => pickSetting(m.id)} />
                  <div class="world-head">
                    <strong>{m.name}</strong>
                    <span class="era-badges">
                      <span class="era-badge">{era.ageLabel}</span>
                      {#if era.isAlternate && era.timelineBadge}
                        <span class="era-badge alt">{era.timelineBadge}</span>
                      {/if}
                    </span>
                  </div>
                  <small class="era-sub">{era.summary}</small>
                </label>
              {/each}
            </div>
          </section>
        {/each}
      </div>
    </div>
    <!-- On a phone, the same message is shown at the top under "Connect to your PC". -->
    {#if session.loadError && session.saveLocation !== 'remote'}
      <p class="problem" role="alert">{session.loadError}</p>
    {/if}
    {#if session.hasSave()}
      <section class="slots" aria-label="Saved games">
        <h2>Saved games</h2>
        <ul>
          {#each session.slots as slot (slot.id)}
            <li class:confirming={pendingDeleteSlotId === slot.id}>
              <button class="slot" onclick={() => session.open(slot.id)}>
                <strong>{slot.name}</strong>
                <span>Day {slot.day}, {fmtClock(slot.time)} · saved {new Date(slot.savedAt).toLocaleString()}</span>
              </button>
              {#if pendingDeleteSlotId === slot.id}
                <div class="delete-confirm" role="group" aria-label="Confirm delete {slot.name}" data-testid="confirm-delete-slot">
                  <span>Delete “{slot.name}”? This can't be undone.</span>
                  <div class="delete-confirm-btns">
                    <button
                      type="button"
                      class="confirm-danger"
                      onclick={() => {
                        session.deleteSlot(slot.id);
                        pendingDeleteSlotId = null;
                      }}
                    >
                      Confirm delete
                    </button>
                    <button type="button" class="secondary" onclick={() => (pendingDeleteSlotId = null)}>Cancel</button>
                  </div>
                </div>
              {:else}
                <button type="button" class="link danger" aria-label="Delete {slot.name}" onclick={() => (pendingDeleteSlotId = slot.id)}>
                  Delete
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if session.saveLocation === 'desktop'}
      <details class="phone-access">
        <summary>Play on your phone</summary>
        <PhoneAccess />
      </details>
    {/if}

    <details class="quick-edit-wrap" bind:open={showQuickEdit}>
      <summary>Quick customize without wizard</summary>
      <section class="customize-box" aria-label="Customize character and game">
        <form onsubmit={start}>
          <h2>Who are you?</h2>
          <div class="fields">
            <label>
              <span>Name</span>
              <input data-observe-text="Character name" bind:this={nameInput} bind:value={name} maxlength="40" required autocomplete="off" />
            </label>
            <label>
              <span>Pronouns</span>
              <select bind:value={pronouns}>
                <option value="she">she / her</option>
                <option value="he">he / him</option>
                <option value="they">they / them</option>
              </select>
            </label>
            <label class="age">
              <span>Age</span>
              <input type="number" bind:value={age} min="18" max="90" />
            </label>
          </div>

          <div class="actions actions-top">
            <button class="primary" type="submit" disabled={!chosen || cannotStart}> Start with custom settings </button>
            <span class="hint-inline">Or tailor looks, traits, background &amp; game options below first</span>
          </div>

          {#if looks.length}
            <div class="fields looks">
              {#each looks as l (l.id)}
                <label>
                  <span>{l.label}</span>
                  <select
                    value={appearance[l.id] ?? l.options[0]?.value}
                    onchange={(e) => (appearance[l.id] = (e.currentTarget as HTMLSelectElement).value)}
                  >
                    {#each l.options as o (o.value)}
                      <option value={o.value}>{o.label}</option>
                    {/each}
                  </select>
                </label>
              {/each}
            </div>
          {/if}

          {#if traitDefs.length}
            <h3 id="traits-label">Personality <small>(up to three)</small></h3>
            <div class="tags" role="group" aria-labelledby="traits-label">
              {#each traitDefs as t (t.id)}
                {@const why = traitBlock(t.id)}
                <button
                  type="button"
                  class="tag"
                  aria-pressed={traits.includes(t.id)}
                  disabled={!!why}
                  title={why ?? t.description}
                  onclick={() => toggleTrait(t.id)}
                >
                  {t.label}
                </button>
              {/each}
            </div>
            {#if traitHint}<p class="hint">{traitHint}</p>{/if}
          {/if}

          {#if backgrounds.length}
            <h2>Before you came here</h2>
            <div class="scenarios" role="radiogroup" aria-label="Background">
              {#each backgrounds as b (b.id)}
                <label class="scenario" class:on={background?.id === b.id}>
                  <input type="radio" name="background" value={b.id} checked={background?.id === b.id} onchange={() => (backgroundId = b.id)} />
                  <strong>{b.label}</strong>
                  <span>{b.description ?? ''}</span>
                </label>
              {/each}
            </div>
          {/if}

          <h2>Where does it start?</h2>
          {#if scenarios.length === 0}
            <p class="empty">No scenario is available with these mods. Turn on a setting mod such as Linden City below.</p>
          {:else}
            <div class="scenarios" role="radiogroup" aria-label="Scenario">
              {#each scenarios as s (s.id)}
                <label class="scenario" class:on={chosen?.id === s.id}>
                  <input type="radio" name="scenario" value={s.id} checked={chosen?.id === s.id} onchange={() => (scenarioId = s.id)} />
                  <strong>{s.label}</strong>
                  <span>{s.description}</span>
                </label>
              {/each}
            </div>
          {/if}

          {#if worldOptions.length}
            <h2>Game options</h2>
            <div class="options">
              {#each worldOptions as o (o.id)}
                {#if o.type === 'boolean'}
                  <label class="check">
                    <input
                      type="checkbox"
                      checked={optionValue(o.id, o.default) === true}
                      onchange={(e) => (optionValues[o.id] = (e.currentTarget as HTMLInputElement).checked)}
                    />
                    <span>
                      <strong>{o.label}</strong>{#if o.description}<small>{o.description}</small>{/if}
                    </span>
                  </label>
                {:else if o.type === 'select'}
                  <label>
                    <span>{o.label}</span>
                    <select
                      value={optionValue(o.id, o.default)}
                      onchange={(e) => (optionValues[o.id] = (e.currentTarget as HTMLSelectElement).value)}
                    >
                      {#each o.options ?? [] as opt (opt.value)}
                        <option value={opt.value}>{opt.label}</option>
                      {/each}
                    </select>
                    {#if o.description}<small>{o.description}</small>{/if}
                  </label>
                {:else if o.type === 'number'}
                  <label>
                    <span>{o.label}</span>
                    <input
                      type="number"
                      min={o.min}
                      max={o.max}
                      value={optionValue(o.id, o.default)}
                      onchange={(e) => (optionValues[o.id] = Number((e.currentTarget as HTMLInputElement).value))}
                    />
                    {#if o.description}<small>{o.description}</small>{/if}
                  </label>
                {/if}
              {/each}
            </div>
          {/if}

          {#if blocking.length}
            <p class="problem">Fix the mod list first: {blocking[0]!.message}</p>
          {/if}
        </form>
      </section>
    </details>
    <details class="creator-tools" data-testid="title-creator-tools" bind:open={showCreatorTools}>
      <summary>Creator Tools</summary>
      <div class="creator-tools-body">
        <div class="creator-tools-links" role="group" aria-label="Creator tools">
          <button type="button" class="secondary" data-testid="title-creator-hub" onclick={() => (window.location.hash = 'creator-studio')}>
            Creator Hub
          </button>
          <button type="button" class="secondary" onclick={() => (window.location.hash = 'animation-lab')}>Animation Lab</button>
          <button type="button" class="secondary" onclick={() => (window.location.hash = 'scene-studio')}>Scene Studio</button>
          <button type="button" class="secondary" data-testid="title-world-studio" onclick={() => (showWorldStudio = true)}>
            World &amp; Content Studio
          </button>
          <button
            type="button"
            class="secondary"
            onclick={() => (showMods = !showMods)}
            aria-expanded={showMods}
            aria-controls="title-mods"
            title={totalModCount > session.preview.content.mods.length
              ? `${session.preview.content.mods.length} of ${totalModCount} installed mods are active for this game pack (mutually exclusive setting/optional mods stay unloaded).`
              : `${session.preview.content.mods.length} mods loaded`}
          >
            {showMods ? 'Hide mods' : `Mods (${session.preview.content.mods.length} of ${totalModCount} loaded)`}
          </button>
        </div>
        {#if totalModCount > session.preview.content.mods.length}
          <p class="creator-tools-note">
            {session.preview.content.mods.length} of {totalModCount} installed mods are active for {settingName} (one setting loads at a time).
          </p>
        {/if}
        {#if showMods}
          <section class="mods" id="title-mods">
            <ModList />
          </section>
        {/if}
        <PlayObserver />
      </div>
    </details>
  </div>
  <footer class="content-notice" aria-label="Content notice">
    All characters in LifeSim are fictional adults aged 18 or older, in every edition. None are based on real people; any resemblance is coincidental.
    {#if hasWiki}<a href="./wiki/index.html">Read the wiki</a>{/if}
  </footer>
  {#if showWizard && scenarios.length}
    {#if CharacterWizardComp}
      <CharacterWizardComp
        content={session.preview.content}
        {setting}
        {scenarios}
        initial={{
          name,
          pronouns,
          age,
          background: background?.id,
          traits,
          appearance,
        }}
        initialScenario={chosen?.id}
        initialOptions={optionValues}
        onClose={() => (showWizard = false)}
        onStart={(scId: string, playerSpec: Parameters<typeof session.newGame>[1], opts: Record<string, SettingValue>) => {
          showWizard = false;
          session.newGame(scId, playerSpec, undefined, opts);
        }}
      />
    {:else if wizardLoadError}
      <p role="alert">{wizardLoadError}</p>
    {:else}
      <p role="status">Loading Character Wizard…</p>
    {/if}
  {/if}
  {#if showModelSetup}
    <ModelSetupWizard onClose={() => (showModelSetup = false)} />
  {/if}
  {#if ui.multiplayerOpen}
    <MultiplayerModal onclose={() => ui.closeMultiplayer()} />
  {/if}
</main>

{#if showWorldStudio}
  <WorldContentStudio initialTab="packs" onClose={() => (showWorldStudio = false)} />
{/if}
{#if showUniverse}
  <UniverseBuilder onClose={() => (showUniverse = false)} />
{/if}

<style>
  .title {
    min-height: 100vh;
  }
  .utilities {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    padding: 0.25rem 0 0.75rem;
    border-bottom: 1px solid var(--line);
    margin-bottom: 0.9rem;
  }
  .utilities button {
    min-height: 2.75rem;
  }
  .quick {
    margin-block: 0 0.65rem;
  }
  .quick .actions {
    margin-top: 0.55rem;
    gap: 0.65rem 1rem;
  }
  .pack-picker {
    margin-block: 0.9rem 1.25rem;
  }
  .pack-picker h2 {
    margin-top: 0;
  }
  .quick-edit-wrap {
    margin-top: 1.4rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    padding: 0.65rem 0.9rem;
  }
  .quick-edit-wrap summary {
    cursor: pointer;
    font-weight: 700;
    font-size: var(--t-sm);
    color: var(--muted);
    list-style: none;
  }
  .quick-edit-wrap summary::-webkit-details-marker {
    display: none;
  }
  .quick-edit-wrap summary::before {
    content: '▸ ';
  }
  .quick-edit-wrap[open] summary {
    color: var(--paper);
    margin-bottom: 0.85rem;
    padding-bottom: 0.65rem;
    border-bottom: 1px solid var(--line);
  }
  .quick-edit-wrap[open] summary::before {
    content: '▾ ';
    color: var(--sodium);
  }
  .genres {
    display: flex;
    flex-wrap: wrap;
    gap: 0.9rem 1.1rem;
    margin: 0.6rem 0 0.75rem;
  }
  .world-desc {
    margin: 0 0 0.55rem;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  /* As wide as the worlds in it. */
  .genre {
    flex: var(--n) 1 calc(var(--n) * 15rem);
    min-width: min(15rem, 100%);
    display: flex;
    flex-direction: column;
  }
  .genre h3 {
    margin: 0 0 0.4rem;
    font-size: var(--t-sm);
    color: var(--sodium);
  }
  .genre h3 small {
    margin-inline-start: 0.35rem;
    font-weight: 400;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .world-strip {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
    gap: 0.6rem;
  }
  .world-card {
    display: block;
    position: relative;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    padding: 0.6rem 0.9rem;
    cursor: pointer;
  }
  .world-card.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .world-card input {
    position: absolute;
    opacity: 0;
  }
  .world-card strong {
    display: block;
    font-size: var(--t-md);
  }
  .world-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.45rem;
  }
  .era-badges {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .era-badge {
    font-size: 0.68rem;
    font-weight: 700;
    line-height: 1.1;
    padding: 0.16rem 0.4rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    white-space: nowrap;
  }
  .era-badge.alt {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 22%, transparent);
    color: var(--paper);
  }
  .era-sub {
    display: block;
    margin-top: 0.22rem;
    font-size: 0.72rem;
    line-height: 1.25;
    color: var(--muted);
  }
  .world-card.on .era-sub {
    color: #d6dbe4;
  }
  .secondary {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.65rem 1rem;
    font-weight: 600;
  }
  .secondary:hover:enabled {
    border-color: var(--sodium);
  }
  .content-notice {
    max-width: 42rem;
    margin: 1.5rem auto 1rem;
    padding: 0 1rem;
    text-align: center;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .content-notice a {
    display: block;
    width: fit-content;
    margin: 0.6rem auto 0;
    padding: 0.4rem 0.6rem;
    color: var(--accent);
    font-size: var(--t-sm);
  }
  .quick-note {
    margin: 0.55rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .inline-alt {
    font-size: var(--t-xs);
    min-height: 1.75rem;
    color: var(--sodium);
  }
  .creator-tools {
    margin-top: 1.15rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    padding: 0.65rem 0.9rem;
  }
  .creator-tools summary {
    cursor: pointer;
    font-weight: 700;
    font-size: var(--t-sm);
    color: var(--muted);
    list-style: none;
  }
  .creator-tools summary::-webkit-details-marker {
    display: none;
  }
  .creator-tools summary::before {
    content: '▸ ';
  }
  .creator-tools[open] summary {
    color: var(--paper);
    margin-bottom: 0.75rem;
    padding-bottom: 0.55rem;
    border-bottom: 1px solid var(--line);
  }
  .creator-tools[open] summary::before {
    content: '▾ ';
    color: var(--sodium);
  }
  .creator-tools-body {
    display: grid;
    gap: 0.65rem;
  }
  .creator-tools-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .creator-tools-links button {
    min-height: 2.5rem;
  }
  .creator-tools-note {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .slots li.confirming {
    flex-wrap: wrap;
    align-items: stretch;
  }
  .delete-confirm {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.8rem;
    padding: 0.55rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--bad);
    background: color-mix(in srgb, var(--bad) 12%, var(--sunken));
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .delete-confirm-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  .confirm-danger {
    min-height: 2.25rem;
    padding: 0.35rem 0.8rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--bad);
    background: var(--bad);
    color: #fff;
    font-weight: 700;
    cursor: pointer;
  }
  .customize-box {
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 1rem 1.15rem;
    background: var(--sunken);
    margin-top: 1.25rem;
  }
  .dawn button {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    min-height: 2.75rem;
    padding: 0.35rem 0.7rem;
  }
  .dawn {
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
    color: #1d2230;
    padding: 2.5rem 1.5rem 1.75rem;
  }
  .dawn.illustrated {
    position: relative;
    isolation: isolate;
    background: #202824;
    color: white;
  }
  .cover {
    position: absolute;
    inset: 0;
    z-index: -2;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 55%;
  }
  .illustrated::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: linear-gradient(0deg, rgb(0 0 0 / 75%), rgb(0 0 0 / 18%));
  }
  .dawn h1,
  .dawn p {
    max-width: 46rem;
    margin-inline: auto;
  }
  .dawn h1 {
    font-family: var(--story);
    font-weight: 600;
    font-size: clamp(2.5rem, 7vw, 4.5rem);
    letter-spacing: -0.02em;
  }
  .dawn p {
    font-size: var(--t-lg);
    margin-top: 0.5rem;
  }
  .dawn .edition {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    margin-block: 0 0.25rem;
    font-size: var(--t-sm);
    font-weight: 700;
  }
  .edition-badge {
    padding: 0.12rem 0.55rem;
    border-radius: var(--r-pill, 999px);
    background: var(--sodium-dim);
    border: 1px solid var(--sodium);
    color: var(--sodium);
    font-size: 0.72rem;
    letter-spacing: 0.03em;
  }
  .addon-dock {
    display: grid;
    gap: 0.75rem;
    margin-bottom: 1.45rem;
  }
  .addon-card {
    display: grid;
    gap: 0.7rem;
    padding: 0.9rem 1rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .addon-card.enabled {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium-dim) 45%, var(--sunken));
  }
  .addon-top {
    display: grid;
    gap: 0.3rem;
  }
  .addon-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .addon-pill {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.12rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    color: var(--muted);
    background: var(--raised);
  }
  .addon-pill.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  .addon-desc {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.42;
  }
  .addon-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
  }
  .addon-actions button {
    min-height: 2.5rem;
  }
  .addon-confirm {
    display: grid;
    gap: 0.5rem;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .addon-confirm-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .secondary {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.95rem;
    font-weight: 600;
    cursor: pointer;
  }
  .file-save-tip {
    margin: -0.65rem 0 1.15rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
    font-size: var(--t-xs);
    line-height: 1.45;
  }
  .body {
    max-width: 46rem;
    margin: 0 auto;
    padding: 2rem 1.5rem 4rem;
  }
  .continue {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin-bottom: 2.5rem;
  }
  .or {
    color: var(--muted);
  }
  .slots {
    margin-bottom: 2.5rem;
  }
  .slots ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .slots li {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
  .slot {
    flex: 1;
    min-width: 0;
    text-align: left;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.6rem 0.9rem;
  }
  .slot:hover {
    border-color: var(--sodium);
  }
  .slot strong {
    display: block;
  }
  .slot span {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .danger:hover {
    color: var(--bad);
  }
  h2 {
    font-size: var(--t-lg);
    margin: 2rem 0 0.75rem;
  }
  h2:first-child {
    margin-top: 0;
  }
  .fields {
    display: grid;
    grid-template-columns: 2fr 1.4fr 0.8fr;
    gap: 0.75rem;
  }
  label span {
    display: block;
    font-size: var(--t-sm);
    color: var(--muted);
    margin-bottom: 0.25rem;
  }
  input:not([type='radio']),
  select {
    width: 100%;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.7rem;
  }
  .scenarios {
    display: grid;
    gap: 0.5rem;
  }
  .scenario {
    display: block;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.9rem 1rem;
    cursor: pointer;
  }
  .scenario.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .scenario input {
    position: absolute;
    opacity: 0;
  }
  .scenario:has(input:focus-visible) {
    outline: 2px solid var(--sodium);
    outline-offset: 2px;
  }
  .scenario strong {
    display: block;
    font-size: var(--t-md);
  }
  .scenario span {
    color: var(--muted);
    font-size: var(--t-sm);
    margin: 0;
  }
  /* On the amber tint of the chosen world, muted grey is too faint (T-1802). */
  .scenario.on span {
    color: #c9ced8;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-bottom: 0.75rem;
  }
  .tag {
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 0.25rem 0.78rem;
    min-height: 36px;
    font-size: var(--t-sm);
    white-space: nowrap;
    flex: none;
    background: none;
    color: var(--muted);
  }
  .hint {
    color: var(--muted);
    font-size: var(--t-sm);
    margin: 0.4rem 0 0;
  }
  .tag:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  h3 {
    font-size: var(--t-md);
    margin: 1.25rem 0 0.5rem;
  }
  h3 small {
    color: var(--muted);
    font-weight: 400;
  }
  .looks {
    grid-template-columns: 1fr 1fr;
    margin-top: 0.75rem;
  }
  .tag[aria-pressed='true'] {
    border-color: var(--sodium);
    color: inherit;
    background: var(--sodium-dim);
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.75rem 1rem;
  }
  .options small {
    display: block;
    color: var(--muted);
    font-size: var(--t-xs, 0.78rem);
    margin-top: 0.25rem;
  }
  .check {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
  }
  .check input {
    width: auto;
    flex: none;
    margin-top: 0.2rem;
    accent-color: var(--sodium);
  }
  @media (max-width: 860px) {
    .check input {
      width: 1.5rem;
      height: 1.5rem;
      margin-top: 0;
    }
  }
  .check strong {
    font-weight: 600;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.25rem;
    margin-top: 2rem;
  }
  .actions-top {
    margin-top: 1rem;
    gap: 0.75rem;
  }
  .hint-inline {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .primary {
    background: var(--sodium);
    color: #24190a;
    border: 0;
    border-radius: var(--r-sm);
    padding: 0.7rem 1.2rem;
    font-weight: 700;
  }
  .primary:disabled {
    opacity: 0.5;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--muted);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .link:hover {
    color: var(--paper);
  }
  .problem {
    color: var(--bad);
  }
  .empty {
    color: var(--muted);
  }
  .mods {
    margin-block: 1.25rem;
  }
  @media (max-width: 600px) {
    .dawn {
      padding-block: 1.25rem 1rem;
    }
    .body {
      padding-top: 1rem;
    }
    .world-strip {
      grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
      gap: 0.45rem;
    }
    .genres {
      gap: 0.6rem;
      margin: 0.4rem 0 0.65rem;
    }
    .genre {
      min-width: calc(50% - 0.3rem);
      flex-basis: calc(var(--n) * 8.5rem);
    }
    .genre h3 small {
      display: none;
    }
    .world-card {
      padding: 0.55rem 0.65rem;
    }
    .continue {
      flex-direction: column;
      align-items: stretch;
      gap: 0.4rem;
    }
    .continue button {
      overflow-wrap: anywhere;
    }
    .fields {
      grid-template-columns: 1fr 1fr;
    }
    .fields label:first-child {
      grid-column: 1 / -1;
    }
    .looks {
      grid-template-columns: 1fr;
    }
  }
  .pairing {
    border: 1px solid var(--sodium);
    background: var(--sodium-dim);
    border-radius: var(--r-md);
    padding: 1rem 1.25rem;
    margin-bottom: 1.5rem;
  }
  .pairing p {
    margin: 0.4rem 0 0;
  }
  .phone-access {
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.75rem 1rem;
    margin-bottom: 1.5rem;
  }
  .phone-access summary {
    cursor: pointer;
    font-weight: 700;
  }
  .phone-access[open] summary {
    margin-bottom: 0.75rem;
  }
</style>

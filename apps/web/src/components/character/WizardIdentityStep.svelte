<script lang="ts">
  import {
    GENDER_IDENTITY_OPTIONS,
    PLAYER_VOICE_STYLES,
    PRONOUN_DISPLAY_PRESETS,
    VOICE_PITCH_OPTIONS,
    type GenderIdentityId,
    type VoicePitchTrait,
  } from '@lifesim/bundled';
  import type { CharacterPresetDef, Pronouns, ScenarioDef } from '@lifesim/engine';

  let {
    presets,
    scenarios,
    selectedScenario,
    name = $bindable(),
    pronouns,
    age = $bindable(),
    genderIdentity = $bindable(),
    pronounDisplay = $bindable(),
    explicitDisplay = $bindable(),
    customGenderLabel = $bindable(),
    voiceStyle = $bindable(),
    voicePitch = $bindable(),
    voiceNote = $bindable(),
    bio = $bindable(),
    quirks = $bindable(),
    quirkInput = $bindable(),
    scenarioId = $bindable(),
    onApplyPreset,
    onChangePronouns,
    onAddQuirk,
  }: {
    presets: readonly CharacterPresetDef[];
    scenarios: readonly ScenarioDef[];
    selectedScenario?: ScenarioDef;
    name: string;
    pronouns: Pronouns;
    age: number;
    genderIdentity: GenderIdentityId;
    pronounDisplay: string;
    explicitDisplay: boolean;
    customGenderLabel: string;
    voiceStyle: string;
    voicePitch: VoicePitchTrait;
    voiceNote: string;
    bio: string;
    quirks: string[];
    quirkInput: string;
    scenarioId: string;
    onApplyPreset: (preset: CharacterPresetDef) => void;
    onChangePronouns: (next: Pronouns) => void;
    onAddQuirk: () => void;
  } = $props();
</script>

{#if presets.length}
  <section class="block">
    <h3>Starter archetypes</h3>
    <div class="preset-grid">
      {#each presets as p (p.id)}
        <button type="button" class="preset-card" onclick={() => onApplyPreset(p)}>
          <strong>{p.label}</strong>
          <small>{p.tagline}</small>
        </button>
      {/each}
    </div>
  </section>
{/if}

<section class="block">
  <h3>Identity</h3>
  <div class="row-identity">
    <label>
      <span>Name</span>
      <input type="text" bind:value={name} maxlength="40" required autocomplete="off" />
    </label>
    <label>
      <span>Pronouns</span>
      <select value={pronouns} onchange={(e) => onChangePronouns(e.currentTarget.value as Pronouns)}>
        <option value="she">she / her</option>
        <option value="he">he / him</option>
        <option value="they">they / them</option>
      </select>
    </label>
    <label>
      <span>Age</span>
      <input type="number" bind:value={age} min="18" max="90" />
    </label>
  </div>
  <div class="row-identity">
    <label>
      <span>Gender identity</span>
      <select bind:value={genderIdentity}>
        {#each GENDER_IDENTITY_OPTIONS as opt (opt.id)}
          <option value={opt.id}>{opt.label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Pronoun display</span>
      <input
        type="text"
        bind:value={pronounDisplay}
        oninput={(e) => (explicitDisplay = !!e.currentTarget.value.trim())}
        maxlength="28"
        list="wiz-pronoun-presets"
        placeholder="e.g. she/they, xe/xem"
      />
      <datalist id="wiz-pronoun-presets">
        {#each PRONOUN_DISPLAY_PRESETS as p (p)}
          <option value={p}></option>
        {/each}
      </datalist>
    </label>
    {#if genderIdentity === 'custom'}
      <label>
        <span>Custom identity</span>
        <input type="text" bind:value={customGenderLabel} maxlength="36" placeholder="Self-described…" />
      </label>
    {/if}
  </div>
  <div class="row-identity">
    <label>
      <span>Speaking voice <small>(shapes reply suggestions &amp; AI rewrite)</small></span>
      <select bind:value={voiceStyle}>
        {#each PLAYER_VOICE_STYLES as opt (opt.id)}
          <option value={opt.id}>{opt.label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Voice pitch</span>
      <select bind:value={voicePitch}>
        {#each VOICE_PITCH_OPTIONS as opt (opt.id)}
          <option value={opt.id}>{opt.label}</option>
        {/each}
      </select>
    </label>
    <label>
      <span>Voice nuance <small>(optional)</small></span>
      <input type="text" bind:value={voiceNote} maxlength="160" placeholder="e.g. dry humor, coffee puns, polite when nervous" />
    </label>
  </div>
  <label class="full">
    <span>Short bio <small>(shown in Me and shared with AI dialogue)</small></span>
    <textarea rows="3" bind:value={bio} maxlength="360" placeholder="Where did you come from, and what are you hoping to build here?"></textarea>
  </label>
  <div class="quirk-editor">
    <span>Personal quirks <small>(up to 6)</small></span>
    <div class="quirk-row">
      <input
        type="text"
        bind:value={quirkInput}
        maxlength="28"
        placeholder="Add a quirk (e.g. night owl, tea snob)…"
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onAddQuirk();
          }
        }}
      />
      <button type="button" class="ghost" disabled={!quirkInput.trim() || quirks.length >= 6} onclick={onAddQuirk}>Add</button>
    </div>
    {#if quirks.length}
      <div class="chips">
        {#each quirks as q (q)}
          <button type="button" class="chip on" onclick={() => (quirks = quirks.filter((x) => x !== q))}>{q} ×</button>
        {/each}
      </div>
    {/if}
  </div>
</section>

{#if scenarios.length > 1}
  <section class="block">
    <h3>Starting moment</h3>
    <div class="card-grid">
      {#each scenarios as sc (sc.id)}
        <button type="button" class="choice-card" class:selected={selectedScenario?.id === sc.id} onclick={() => (scenarioId = sc.id)}>
          <strong>{sc.label}</strong>
          <small>{sc.description}</small>
        </button>
      {/each}
    </div>
  </section>
{/if}

<style>
  .block {
    display: grid;
    gap: 0.6rem;
  }
  .block h3 {
    margin: 0;
    font-size: var(--t-sm);
  }
  .preset-grid,
  .card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.5rem;
  }
  .preset-card,
  .choice-card {
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    display: grid;
    gap: 0.15rem;
    cursor: pointer;
  }
  .choice-card.selected {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 14%, var(--sunken));
  }
  .preset-card small,
  .choice-card small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .row-identity {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.55rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  label.full {
    width: 100%;
  }
  input,
  select,
  textarea {
    min-width: 0;
    padding: 0.4rem 0.55rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--asphalt);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .quirk-editor {
    display: grid;
    gap: 0.4rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .quirk-row {
    display: flex;
    gap: 0.45rem;
  }
  .quirk-row input {
    flex: 1;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .chip {
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .chip.on {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .ghost {
    padding: 0.35rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
  }
  @media (max-width: 640px) {
    .row-identity,
    .preset-grid,
    .card-grid {
      grid-template-columns: 1fr;
    }
  }
  @media (pointer: coarse) {
    button,
    input,
    select {
      min-height: var(--touch-min, 44px);
    }
  }
</style>

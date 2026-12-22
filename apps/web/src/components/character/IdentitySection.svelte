<script lang="ts">
  import StudioControl from '../StudioControl.svelte';

  let {
    pronouns = undefined,
    onPronounsChange = undefined,
    age = undefined,
    onAgeChange = undefined,
    appearanceNote = undefined,
    onAppearanceNoteChange = undefined,
    beforeIdentityChange = undefined,
  }: {
    pronouns?: string;
    onPronounsChange?: (next: string) => void;
    age?: number;
    onAgeChange?: (next: number) => void;
    appearanceNote?: string;
    onAppearanceNoteChange?: (next: string) => void;
    /** Runs before a pronoun change, so a shared look becomes this character's own first. */
    beforeIdentityChange?: () => void;
  } = $props();
</script>

<div class="char-tab-stack">
  {#if (pronouns !== undefined && onPronounsChange) || (age !== undefined && onAgeChange)}
    <div class="two-col">
      {#if pronouns !== undefined && onPronounsChange}
        <label>
          <span>Pronouns</span>
          <input
            type="text"
            aria-label="Character pronouns"
            maxlength="40"
            value={pronouns}
            onchange={(e) => {
              beforeIdentityChange?.();
              onPronounsChange(e.currentTarget.value.trim());
            }}
          />
        </label>
      {/if}
      {#if age !== undefined && onAgeChange}
        <label>
          <span>Adult age <output>{age}</output></span>
          <input type="range" aria-label="Adult age" min="18" max="85" value={age} oninput={(e) => onAgeChange(e.currentTarget.valueAsNumber)} />
        </label>
      {/if}
    </div>
  {:else}
    <p class="empty-hint">Name, pronouns and age are set in this screen's identity step.</p>
  {/if}

  <div class="slider-grid">
    <StudioControl id="lifesim.look.genderPresentation" label="Gender presentation" />
    <StudioControl id="lifesim.look.backdrop" label="Portrait backdrop" />
  </div>

  {#if appearanceNote !== undefined && onAppearanceNoteChange}
    <label class="full">
      <span>Appearance note <small>(optional detail for AI scenes &amp; dialogue)</small></span>
      <input
        type="text"
        value={appearanceNote}
        maxlength="180"
        placeholder="e.g. paint smudges on knuckles, silver hoop earrings…"
        oninput={(e) => onAppearanceNoteChange(e.currentTarget.value)}
      />
    </label>
  {/if}
</div>

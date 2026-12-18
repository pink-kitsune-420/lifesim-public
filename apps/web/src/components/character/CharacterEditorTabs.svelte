<script lang="ts">
  import type {
    AnatomyModExtension,
    BodyFrameTrait,
    CharacterVisualSpec,
    FacialHairTrait,
    MakeupConfig,
    MeasurementUnit,
    RigPalette,
    markSlots,
  } from '@lifesim/bundled';
  import type { Fields } from '../../lib/body-shape';
  import type { OralAnimationInput } from '../../lib/rig3d';
  import BodyShapeControls from '../BodyShapeControls.svelte';
  import type SkinMarks from '../SkinMarks.svelte';
  import SpeciesBodyPlanTab from './SpeciesBodyPlanTab.svelte';
  import ProportionsMaterialsTab from './ProportionsMaterialsTab.svelte';
  import FaceHairTab from './FaceHairTab.svelte';
  import OutfitTab from './OutfitTab.svelte';
  import AnatomyAddonsTab from './AnatomyAddonsTab.svelte';

  export type CharacterEditorTabId = 'species' | 'proportions' | 'face' | 'outfit' | 'anatomy';

  interface EditionAddonEntry {
    addon: { id: string; label: string; description: string; ageGate?: number };
    enabled: boolean;
  }

  let {
    look,
    palette,
    extensions,
    customAnatomy,
    onCustomAnatomyChange = undefined,
    bodyFrame,
    activeTab = $bindable<CharacterEditorTabId>('species'),
    measureUnit = $bindable<MeasurementUnit>('metric'),
    showFineProportions = $bindable(false),
    oralState = undefined,
    onOralStateChange = undefined,
    makeupConfig = undefined,
    onMakeupChange = undefined,
    bodyHairPreset = $bindable<string | undefined>(),
    bodyHairEnabled = $bindable<boolean | undefined>(),
    onSyncFacialHair = undefined,
    topChoices = undefined,
    dressState = undefined,
    onDressStateChange = undefined,
    adultAddonEnabled = false,
    appearanceNote = undefined,
    onAppearanceNoteChange = undefined,
    installedAddons = [],
    onAddonToggled = undefined,
    pronouns = undefined,
    onPronounsChange = undefined,
    age = undefined,
    onAgeChange = undefined,
    onIndependentLook = undefined,
    modAttachmentsCount = 0,
    modAnimationsCount = 0,
    onOpenLibrary = undefined,
    onFocusCamera = undefined,
    onAfterLookChange = undefined,
    markTool = $bindable<SkinMarks | undefined>(),
    marking = $bindable(false),
    biologyProfile = undefined,
    markElapsedDays = undefined,
    artStyleSlot = undefined,
    endocrineSlot = undefined,
    outfitExtraSlot = undefined,
    showSwatches = true,
  }: {
    look: Partial<CharacterVisualSpec>;
    palette: RigPalette;
    extensions: AnatomyModExtension[];
    customAnatomy: Fields;
    onCustomAnatomyChange?: (next: Fields) => void;
    bodyFrame: BodyFrameTrait | 'neutral';
    activeTab?: CharacterEditorTabId;
    measureUnit?: MeasurementUnit;
    showFineProportions?: boolean;
    oralState?: OralAnimationInput;
    onOralStateChange?: (next: OralAnimationInput) => void;
    makeupConfig?: MakeupConfig;
    onMakeupChange?: (next: MakeupConfig) => void;
    bodyHairPreset?: string;
    bodyHairEnabled?: boolean;
    onSyncFacialHair?: (val: FacialHairTrait | string) => void;
    topChoices?: readonly { id: string; label: string }[];
    dressState?: 'clothed' | 'basewear' | 'uncensored';
    onDressStateChange?: (next: 'clothed' | 'basewear' | 'uncensored') => void;
    adultAddonEnabled?: boolean;
    appearanceNote?: string;
    onAppearanceNoteChange?: (next: string) => void;
    installedAddons?: readonly EditionAddonEntry[];
    onAddonToggled?: (id: string, enabled: boolean) => void;
    pronouns?: string;
    onPronounsChange?: (next: string) => void;
    age?: number;
    onAgeChange?: (next: number) => void;
    onIndependentLook?: () => void;
    modAttachmentsCount?: number;
    modAnimationsCount?: number;
    onOpenLibrary?: () => void;
    onFocusCamera?: (mode: 'face' | 'full') => void;
    onAfterLookChange?: () => void;
    markTool?: SkinMarks;
    marking?: boolean;
    biologyProfile?: unknown;
    markElapsedDays?: (slot: (typeof markSlots)[number]) => number;
    artStyleSlot?: import('svelte').Snippet;
    endocrineSlot?: import('svelte').Snippet;
    outfitExtraSlot?: import('svelte').Snippet;
    showSwatches?: boolean;
  } = $props();

  const tabs: readonly { id: CharacterEditorTabId; label: string }[] = [
    { id: 'species', label: 'Species & Body Plan' },
    { id: 'proportions', label: 'Proportions & Materials' },
    { id: 'face', label: 'Face & Hair' },
    { id: 'outfit', label: 'Outfit' },
    { id: 'anatomy', label: 'Anatomy & Add-ons' },
  ];

  function navigateTab(event: KeyboardEvent, index: number) {
    const target = event.currentTarget as HTMLButtonElement;
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    activeTab = tabs[next]!.id;
    target.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  }
</script>

<div class="char-editor-root">
  <BodyShapeControls {look} {palette} {extensions} values={customAnatomy} />

  <div class="char-tablist" role="tablist" aria-label="Character editor sections">
    {#each tabs as tab, index (tab.id)}
      <button
        type="button"
        role="tab"
        id={'char-tab-' + tab.id}
        aria-selected={activeTab === tab.id}
        tabindex={activeTab === tab.id ? 0 : -1}
        onkeydown={(event) => navigateTab(event, index)}
        aria-controls="char-editor-panel"
        class="char-tab-btn"
        onclick={() => (activeTab = tab.id)}
      >
        {tab.label}
      </button>
    {/each}
  </div>

  <div
    id="char-editor-panel"
    class="char-tab-panel"
    role="tabpanel"
    tabindex="-1"
    data-section="guided"
    aria-labelledby={'char-tab-' + activeTab}
  >
    {#if activeTab === 'species'}
      <SpeciesBodyPlanTab {look} {onFocusCamera} {onAfterLookChange} {artStyleSlot} />
    {:else if activeTab === 'proportions'}
      <ProportionsMaterialsTab
        {look}
        {palette}
        {extensions}
        {customAnatomy}
        {bodyFrame}
        bind:measureUnit
        bind:showFineProportions
        {pronouns}
        {onPronounsChange}
        {biologyProfile}
        {markElapsedDays}
        bind:markTool
        bind:marking
        {onAfterLookChange}
      />
    {:else if activeTab === 'face'}
      <FaceHairTab
        {look}
        {oralState}
        {onOralStateChange}
        {makeupConfig}
        {onMakeupChange}
        bind:bodyHairPreset
        bind:bodyHairEnabled
        {onSyncFacialHair}
        {onFocusCamera}
        {onAfterLookChange}
        {showSwatches}
      />
    {:else if activeTab === 'outfit'}
      <OutfitTab
        {look}
        {topChoices}
        {dressState}
        {onDressStateChange}
        {adultAddonEnabled}
        {appearanceNote}
        {onAppearanceNoteChange}
        extraSlot={outfitExtraSlot}
        {onAfterLookChange}
      />
    {:else}
      <AnatomyAddonsTab
        {endocrineSlot}
        {extensions}
        {customAnatomy}
        {onCustomAnatomyChange}
        {palette}
        {measureUnit}
        {installedAddons}
        {onAddonToggled}
        {pronouns}
        {onPronounsChange}
        {age}
        {onAgeChange}
        {onIndependentLook}
        {modAttachmentsCount}
        {modAnimationsCount}
        {onOpenLibrary}
      />
    {/if}
  </div>
</div>

<style>
  .char-editor-root {
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .char-tablist {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0.28rem;
    border: 1px solid var(--line);
    border-radius: 0.6rem;
    background: var(--sunken);
  }
  .char-tab-btn {
    flex: 1 1 auto;
    padding: 0.38rem 0.62rem;
    font-size: 0.78rem;
    font-weight: 600;
    border: 1px solid transparent;
    border-radius: 0.45rem;
    background: transparent;
    color: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .char-tab-btn[aria-selected='true'] {
    background: var(--raised);
    border-color: var(--accent, var(--sodium));
    color: var(--accent, var(--sodium));
  }
  .char-tab-panel {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }
  .char-editor-root :global(.char-tab-stack) {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }
  .char-editor-root :global(.group-block h4),
  .char-editor-root :global(.block-head-row h4) {
    margin: 0 0 0.35rem;
    font-size: 0.84rem;
  }
  .char-editor-root :global(.block-head-row) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .char-editor-root :global(.unit-toggle) {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    overflow: hidden;
  }
  .char-editor-root :global(.unit-toggle button) {
    padding: 0.22rem 0.55rem;
    font-size: 0.75rem;
    border: 0;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .char-editor-root :global(.unit-toggle button.on) {
    background: var(--accent, var(--sodium));
    color: #0b101d;
    font-weight: 650;
  }
  .char-editor-root :global(.chip-strip) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .char-editor-root :global(.chip-btn) {
    padding: 0.32rem 0.62rem;
    font-size: 0.76rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
    color: inherit;
    cursor: pointer;
  }
  .char-editor-root :global(.chip-btn[aria-pressed='true']),
  .char-editor-root :global(.chip-btn.active) {
    border-color: var(--accent, var(--sodium));
    box-shadow: inset 0 0 0 1px var(--accent, var(--sodium));
  }
  .char-editor-root :global(.two-col) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr));
    gap: 0.55rem 0.7rem;
    min-width: 0;
  }
  .char-editor-root :global(.two-col label),
  .char-editor-root :global(label.full) {
    display: grid;
    gap: 0.25rem;
    font-size: 0.8rem;
    min-width: 0;
  }
  .char-editor-root :global(label select),
  .char-editor-root :global(label input[type='text']) {
    min-width: 0;
    width: 100%;
  }
  .char-editor-root :global(.slider-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: 0.5rem 0.75rem;
    min-width: 0;
  }
  .char-editor-root :global(.fine-toggle) {
    padding: 0.34rem 0.68rem;
    font-size: 0.78rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
    color: inherit;
    cursor: pointer;
  }
  .char-editor-root :global(.char-adv) {
    border: 1px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.55rem 0.75rem;
    background: var(--sunken);
    min-width: 0;
  }
  .char-editor-root :global(.char-adv summary) {
    cursor: pointer;
    font-weight: 650;
    font-size: 0.82rem;
  }
  .char-editor-root :global(.char-adv .adv-body) {
    margin-top: 0.6rem;
  }
  .char-editor-root :global(.swatch-groups) {
    display: grid;
    gap: 0.55rem;
  }
  .char-editor-root :global(.swatch-group > span) {
    display: block;
    font-size: 0.78rem;
    margin-bottom: 0.28rem;
  }
  .char-editor-root :global(.swatches) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .char-editor-root :global(.swatch-dot) {
    width: 1.45rem;
    height: 1.45rem;
    border-radius: 999px;
    border: 2px solid var(--line);
    background: var(--swatch, #888);
    cursor: pointer;
    padding: 0;
  }
  .char-editor-root :global(.swatch-dot.on) {
    border-color: var(--accent, var(--sodium));
    box-shadow: 0 0 0 2px var(--raised);
  }
  .char-editor-root :global(.inline-check-row) {
    display: flex !important;
    align-items: center;
    gap: 0.4rem;
    padding-top: 1rem;
  }
  .char-editor-root :global(.hint-row) {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .char-editor-root :global(.mini-reset) {
    padding: 0.14rem 0.45rem;
    font-size: 0.72rem;
    border: 1px solid var(--line);
    border-radius: 0.35rem;
    background: var(--raised);
    color: inherit;
    cursor: pointer;
  }
  .char-editor-root :global(.panel-box) {
    border: 1px solid var(--line);
    border-radius: 0.6rem;
    padding: 0.65rem 0.75rem;
    background: var(--sunken);
    display: grid;
    gap: 0.45rem;
  }
  .char-editor-root :global(.empty-hint) {
    font-size: 0.82rem;
    color: var(--muted);
    margin: 0;
  }
</style>

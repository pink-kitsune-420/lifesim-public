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
  import StudioInspector from '../StudioInspector.svelte';
  import StudioTimeline from '../StudioTimeline.svelte';
  import { useStudio } from '../../lib/studio/session.svelte';
  import { sectionLabel, tabForSection } from '../../lib/studio/sections';
  import { preserveDefaults } from '../../lib/body-shape';
  import { untrack } from 'svelte';
  import type SkinMarks from '../SkinMarks.svelte';
  import SpeciesBodyPlanTab from './SpeciesBodyPlanTab.svelte';
  import BodySection from './BodySection.svelte';
  import SkinSection from './SkinSection.svelte';
  import FaceSection from './FaceSection.svelte';
  import HairSection from './HairSection.svelte';
  import MouthSection from './MouthSection.svelte';
  import OutfitTab from './OutfitTab.svelte';
  import HealthSection from './HealthSection.svelte';
  import IdentitySection from './IdentitySection.svelte';
  import AnatomyAddonsTab from './AnatomyAddonsTab.svelte';

  import type { CharacterEditorTabId } from '../../lib/studio/sections';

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
    endocrineSlot?: import('svelte').Snippet;
    outfitExtraSlot?: import('svelte').Snippet;
    showSwatches?: boolean;
  } = $props();

  // The rail is the one navigation: each section has its own page, and picking a section shows exactly that page.
  const studio = useStudio();
  const view = studio.view;
  // Only a new pick switches the page: a host that opens on a given page (a wizard step) keeps it.
  let lastCategory = untrack(() => view.category);
  $effect(() => {
    const category = view.category;
    if (category === lastCategory) return;
    lastCategory = category;
    const tab = tabForSection(category);
    if (tab) activeTab = tab;
  });
  // The rail always names the page on screen: when a host changes the page (a wizard step), the rail follows.
  $effect(() => {
    const tab = activeTab;
    untrack(() => {
      if (!view.category || tabForSection(view.category) === tab) return;
      view.category = lastCategory = sectionLabel(tab);
    });
  });
  const pageLabel = $derived(sectionLabel(activeTab));
  function beforeIdentityChange() {
    onCustomAnatomyChange?.(preserveDefaults(extensions, customAnatomy, palette));
    onIndependentLook?.();
  }
  // The full list and the curated page never show at once, so no control appears twice.
  let settingsOpen = $state(false);
  let shape = $state<BodyShapeControls>();
  // Search and filters open the full list. Picking a section does not: its page already holds those controls.
  $effect(() => {
    // A pick on the model (sculpt) shows that exact property in the list.
    if (view.search || view.mode !== 'Basic' || view.target) settingsOpen = true;
  });
</script>

<div class="char-editor-root">
  <BodyShapeControls bind:this={shape} {look} {palette} {extensions} values={customAnatomy} />

  {#if !settingsOpen}
    <section
      id="char-editor-panel"
      class="char-tab-panel"
      tabindex="-1"
      data-section="guided"
      data-section-block={activeTab}
      aria-labelledby="char-page-title"
      hidden={!!view.search}
    >
      <h3 id="char-page-title" class="char-page-title" tabindex="-1" data-section-heading>{pageLabel}</h3>
      {#if activeTab === 'species'}
        <SpeciesBodyPlanTab {look} {onFocusCamera} {onAfterLookChange} />
      {:else if activeTab === 'body'}
        <BodySection
          {look}
          {palette}
          {extensions}
          {customAnatomy}
          {bodyFrame}
          bind:measureUnit
          bind:showFineProportions
          {pronouns}
          {onPronounsChange}
          {onAfterLookChange}
        />
      {:else if activeTab === 'skin'}
        <SkinSection {look} {biologyProfile} {markElapsedDays} bind:markTool bind:marking {onAfterLookChange} {showSwatches} />
      {:else if activeTab === 'face'}
        <FaceSection {look} {makeupConfig} {onMakeupChange} {onFocusCamera} {onAfterLookChange} {showSwatches} />
      {:else if activeTab === 'hair'}
        <HairSection {look} bind:bodyHairPreset bind:bodyHairEnabled {onSyncFacialHair} {onAfterLookChange} {showSwatches} />
      {:else if activeTab === 'mouth'}
        <MouthSection {look} {oralState} {onOralStateChange} {onAfterLookChange} onOpenMotion={onOpenLibrary} />
      {:else if activeTab === 'outfit'}
        <OutfitTab
          {look}
          {topChoices}
          {dressState}
          {onDressStateChange}
          {adultAddonEnabled}
          {customAnatomy}
          extraSlot={outfitExtraSlot}
          {onAfterLookChange}
        />
      {:else if activeTab === 'health'}
        <HealthSection {look} {onAfterLookChange} />
      {:else if activeTab === 'identity'}
        <IdentitySection {pronouns} {onPronounsChange} {age} {onAgeChange} {appearanceNote} {onAppearanceNoteChange} {beforeIdentityChange} />
      {:else}
        <AnatomyAddonsTab
          {endocrineSlot}
          {extensions}
          {customAnatomy}
          {palette}
          {measureUnit}
          {installedAddons}
          {onAddonToggled}
          {modAttachmentsCount}
          {modAnimationsCount}
          {onOpenLibrary}
        />
      {/if}
    </section>
  {/if}

  <details class="adv-inspector" bind:open={settingsOpen}>
    <summary>{view.search ? 'Search results' : view.category ? 'All ' + view.category + ' settings' : 'All settings, presets & saved looks'}</summary>
    {#if settingsOpen}
      <div class="adv-inspector-body">
        <StudioInspector />
        <StudioTimeline {extensions} onselect={() => shape?.forgetStage()} />
      </div>
    {/if}
  </details>
</div>

<style>
  .char-editor-root {
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .char-tab-panel:not([hidden]) {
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
  .char-page-title {
    margin: 0 0 0.4rem;
    font-size: 0.95rem;
    scroll-margin-top: 0.5rem;
  }
  .char-page-title:focus-visible {
    outline: 2px solid var(--accent, var(--sodium));
    outline-offset: 2px;
  }
  .adv-inspector {
    padding: 0.45rem 0.6rem;
    border-radius: 9px;
    border: 1px solid #8394af55;
    background: #0d121d45;
  }
  .adv-inspector > summary {
    cursor: pointer;
    font-weight: 650;
    font-size: 0.82rem;
  }
  .adv-inspector-body {
    display: grid;
    gap: 0.6rem;
    margin-top: 0.6rem;
  }
</style>

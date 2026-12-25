<script lang="ts">
  import {
    CHARACTER_SPECIES_OPTIONS,
    SPECIES_COAT_TYPES,
    SPECIES_PICKER_OPTIONS,
    SPECIES_PIGMENTS,
    SPECIES_VARIANTS,
    speciesCapabilitiesFor,
    speciesColorsByDefault,
    speciesPickerId,
    type CharacterVisualSpec,
    type SpeciesCoatType,
  } from '@lifesim/bundled';
  import { resolveBodyPlanDescriptor } from '../../lib/rig3d/body-plan';
  import { HUMAN_MOUTH_BELOW, mouthTreatmentForHead } from '../../lib/rig3d/muzzle-fit';
  import { useStudio } from '../../lib/studio/session.svelte';
  import BodyPlanControls from '../BodyPlanControls.svelte';
  import DeclarativeControlPanel, { type FieldOverride } from '../DeclarativeControlPanel.svelte';
  import IndividualFeatures from '../IndividualFeatures.svelte';
  import StudioControlField from '../StudioControlField.svelte';
  import {
    ANIMAL_LEVELS,
    ANIMAL_LINEAGES,
    animalLevelOf,
    animalLevelPatch,
    chooseAnimal,
    levelUnavailable,
    lineageOfSpecies,
    type AnimalFeatureLevel,
  } from '../../lib/species/animal-features';

  let {
    look,
    onFocusCamera = undefined,
    onAfterLookChange = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    onFocusCamera?: (mode: 'face' | 'full') => void;
    onAfterLookChange?: () => void;
  } = $props();

  const studio = useStudio();

  const SPECIES_RESET = {
    lowerBody: 'auto',
    headMorph: 'auto',
    armPairs: 'auto',
    wingPairs: 'auto',
    wingMount: 'auto',
    surfaceMedium: 'auto',
    legStance: 'auto',
    coatHex: '',
    markingHex: '',
    markingPattern: 'auto' as const,
  } as const;

  function coatPreset(speciesId: keyof typeof SPECIES_COAT_TYPES, coatTypeId: string) {
    const t = SPECIES_COAT_TYPES[speciesId]?.find((c) => c.id === coatTypeId);
    if (!t) return { coatColor: 'species-palette' as const, coatHex: '', markingHex: '', markingPattern: 'auto' as const };
    return {
      coatColor: 'species-palette' as const,
      coatHex: t.base,
      markingHex: t.accent,
      markingPattern: (t.pattern ?? 'auto') as CharacterVisualSpec['markingPattern'],
    };
  }

  const SPECIES_PRESETS = [
    {
      label: 'Human',
      spec: { ...SPECIES_RESET, speciesModel: 'human' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const },
    },
    {
      label: 'Kemonomimi',
      spec: { ...SPECIES_RESET, speciesModel: 'kemonomimi' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const },
    },
    {
      label: 'Anthro Wolf',
      spec: {
        ...SPECIES_RESET,
        speciesModel: 'anthro-canine' as const,
        ...coatPreset('anthro-canine', 'timber'),
        tailStyle: 'canine-bushy' as const,
      },
    },
    {
      label: 'Anthro Cat',
      spec: {
        ...SPECIES_RESET,
        speciesModel: 'anthro-feline' as const,
        ...coatPreset('anthro-feline', 'ginger'),
        tailStyle: 'feline-slender' as const,
      },
    },
    {
      label: 'Anthro Horse',
      spec: {
        ...SPECIES_RESET,
        speciesModel: 'anthro-equine' as const,
        ...coatPreset('anthro-equine', 'chestnut'),
        tailStyle: 'equine-flowing' as const,
      },
    },
    {
      label: 'Anthro Dragon',
      spec: { ...SPECIES_RESET, speciesModel: 'dragonkin' as const, ...coatPreset('dragonkin', 'emerald'), tailStyle: 'draconic-ridged' as const },
    },
    {
      label: 'Anthro Bunny',
      spec: {
        ...SPECIES_RESET,
        speciesModel: 'anthro-lagomorph' as const,
        ...coatPreset('anthro-lagomorph', 'white'),
        tailStyle: 'lagomorph-fluffy' as const,
      },
    },
    {
      label: 'Synthetic Android',
      spec: { ...SPECIES_RESET, speciesModel: 'synthetic-android' as const, coatColor: 'match-skin' as const, tailStyle: 'none' as const },
    },
    {
      label: 'Centaur',
      spec: { ...SPECIES_RESET, speciesModel: 'centaur' as const, coatColor: undefined, tailStyle: 'equine-flowing' as const },
    },
    {
      label: 'Lamia / Naga',
      spec: { ...SPECIES_RESET, speciesModel: 'lamia-naga' as const, ...coatPreset('lamia-naga', 'jade'), tailStyle: 'serpentine-trunk' as const },
    },
    {
      label: 'Merfolk',
      spec: { ...SPECIES_RESET, speciesModel: 'merfolk' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const },
    },
    {
      label: 'Arachne',
      spec: { ...SPECIES_RESET, speciesModel: 'arachne-insectoid' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const },
    },
    {
      label: 'Slime',
      spec: { ...SPECIES_RESET, speciesModel: 'slime-gelatinous' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const },
    },
    {
      label: 'Skeleton',
      spec: { ...SPECIES_RESET, speciesModel: 'skeleton' as const, coatColor: 'match-skin' as const, tailStyle: 'none' as const },
    },
  ];

  let speciesQuery = $state('');
  const roster = SPECIES_PICKER_OPTIONS.map((item) => ({
    ...item,
    plan: resolveBodyPlanDescriptor({ speciesModel: item.id as CharacterVisualSpec['speciesModel'] }),
  }));
  const matches = $derived(
    roster.filter(({ id, label, plan }) => {
      const words = [
        id,
        label,
        plan.lowerBody,
        plan.headMorph,
        plan.surfaceMedium,
        plan.tailChain,
        plan.wingPairs ? 'wings' : '',
        plan.armPairs > 1 ? 'multiple arms' : '',
        speciesCapabilitiesFor(id).hasFinsSearchTag ? 'fins' : '',
        plan.tailChain !== 'none' ? 'tail' : '',
      ]
        .join(' ')
        .toLowerCase()
        .replaceAll('-', ' ');
      return speciesQuery
        .trim()
        .toLowerCase()
        .split(/[\s-]+/)
        .every((word) => words.includes(word));
    }),
  );
  const pickedId = $derived(speciesPickerId(look.speciesModel ?? 'human'));
  const variant = $derived(SPECIES_VARIANTS[pickedId]);
  const native = $derived(roster.find((item) => item.id === pickedId)?.plan);
  const overrides = $derived(
    Object.keys(SPECIES_RESET).filter((k) => {
      const value = look[k as keyof CharacterVisualSpec];
      return value !== undefined && value !== 'auto';
    }),
  );
  // A species from the list shows its own colours, as the anthro presets do; human-toned species keep the skin tone.
  // Custom colours belong to the species they were picked for, so a new species starts from its own palette.
  function pickSpecies(id: string) {
    const coat = look.coatColor;
    const patch: Partial<CharacterVisualSpec> = {
      speciesModel: id as CharacterVisualSpec['speciesModel'],
      coatHex: '',
      markingHex: '',
      markingPattern: 'auto',
    };
    if (speciesColorsByDefault(id)) {
      if (!coat || coat === 'match-skin' || coat === 'species-palette') patch.coatColor = 'species-palette';
    } else if (coat === 'species-palette') patch.coatColor = 'match-skin';
    patchLook('Change species model', patch);
    speciesQuery = '';
  }

  // Species colours: a coat type, or your own coat and marking colours and pattern, over the species palette.
  const lookCaps = $derived(speciesCapabilitiesFor(look));
  const pigment = $derived(SPECIES_PIGMENTS[(look.speciesModel ?? 'human') as keyof typeof SPECIES_PIGMENTS]);
  const coatTypes = $derived<SpeciesCoatType[]>(SPECIES_COAT_TYPES[(look.speciesModel ?? 'human') as keyof typeof SPECIES_COAT_TYPES] ?? []);
  const speciesCoat = $derived(look.coatColor === 'species-palette' || look.coatColor === 'species-markings');
  const customCoat = $derived(!!look.coatHex || !!look.markingHex || (!!look.markingPattern && look.markingPattern !== 'auto'));
  const typeOn = (t: SpeciesCoatType) =>
    look.coatHex?.toLowerCase() === t.base &&
    look.markingHex?.toLowerCase() === t.accent &&
    (look.markingPattern ?? 'auto') === (t.pattern ?? 'auto');
  function pickCoatType(t: SpeciesCoatType) {
    patchLook('Coat type: ' + t.label, {
      coatColor: look.coatColor === 'species-markings' ? 'species-markings' : 'species-palette',
      coatHex: t.base,
      markingHex: t.accent,
      markingPattern: t.pattern ?? 'auto',
    });
  }

  // Human / animal features / anthro: one animal, shown at one of three levels.
  const lineage = $derived(lineageOfSpecies(look.speciesModel));
  const animalLevel = $derived(lineage ? animalLevelOf(look, lineage) : null);
  const blockedLevels = $derived(lineage ? ANIMAL_LEVELS.map((l) => levelUnavailable(lineage, l.id)).filter((r): r is string => !!r) : []);
  const hasSnout = $derived(mouthTreatmentForHead(resolveBodyPlanDescriptor(look as never).headMorph) === 'snout');
  const snoutPct = $derived(Number(look.snoutPct ?? 100));
  function pickAnimal(id: string) {
    const next = ANIMAL_LINEAGES.find((l) => l.id === id);
    if (!next) {
      patchLook('Animal: none', SPECIES_PRESETS[0]!.spec);
      return;
    }
    patchLook('Animal: ' + next.label, chooseAnimal(next, animalLevel ?? 'features', look));
  }
  function pickLevel(level: AnimalFeatureLevel) {
    if (!lineage) return;
    patchLook(ANIMAL_LEVELS.find((l) => l.id === level)!.label + ' look', animalLevelPatch(lineage, level, look));
  }

  function patchLook(label: string, patch: Partial<CharacterVisualSpec>) {
    onAfterLookChange?.();
    studio.choose(label, patch);
  }

  const coatOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.coatHex': {
      label: 'Coat color',
      value: look.coatHex || pigment?.base || '#808080',
      colorFallback: pigment?.base ?? '#808080',
      onChange: (v) => patchLook('Change coat color', { coatHex: String(v) }),
    },
    'lifesim.look.markingHex': {
      label: 'Marking color',
      value: look.markingHex || pigment?.accent || '#808080',
      colorFallback: pigment?.accent ?? '#808080',
      onChange: (v) => patchLook('Change marking color', { markingHex: String(v) }),
    },
    'lifesim.look.markingPattern': {
      label: 'Marking pattern',
      value: look.markingPattern ?? 'auto',
      options: CHARACTER_SPECIES_OPTIONS.markingPattern,
      onChange: (v) => patchLook('Change marking pattern', { markingPattern: String(v) as CharacterVisualSpec['markingPattern'] }),
    },
  });

  const speciesTraitOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.legStance': {
      label: 'Leg Stance',
      value: look.legStance ?? 'auto',
      options: CHARACTER_SPECIES_OPTIONS.legStance,
      onChange: (v) => patchLook('Change leg stance', { legStance: String(v) as CharacterVisualSpec['legStance'] }),
    },
    'lifesim.look.tailStyle': {
      label: 'Tail Style',
      value: look.tailStyle ?? 'auto',
      options: CHARACTER_SPECIES_OPTIONS.tailStyle,
      onChange: (v) => patchLook('Change tail style', { tailStyle: String(v) as CharacterVisualSpec['tailStyle'] }),
    },
    'lifesim.look.boneWardrobe': {
      label: 'Skeletal body',
      value: look.boneWardrobe ?? 'outfit',
      options: CHARACTER_SPECIES_OPTIONS.boneWardrobe,
      onChange: (v) => patchLook('Change Skeletal body', { boneWardrobe: String(v) as CharacterVisualSpec['boneWardrobe'] }),
    },
    'lifesim.look.spectralArm': {
      label: 'Spectral forearm',
      value: look.spectralArm ?? 'attached',
      options: CHARACTER_SPECIES_OPTIONS.spectralArm,
      onChange: (v) => patchLook('Change Spectral forearm', { spectralArm: String(v) as CharacterVisualSpec['spectralArm'] }),
    },
    'lifesim.look.ghostTouch': {
      label: 'Ghost touch in Pair',
      value: look.ghostTouch ?? 'phase',
      options: CHARACTER_SPECIES_OPTIONS.ghostTouch,
      onChange: (v) => patchLook('Change ghost touch', { ghostTouch: String(v) as CharacterVisualSpec['ghostTouch'] }),
    },
  });
</script>

<div class="char-tab-stack">
  <div class="group-block">
    <label class="species-search">
      <span>Find a species</span>
      <input type="search" placeholder={'Search ' + roster.length + ' species, wings, fins…'} bind:value={speciesQuery} />
    </label>
    {#if speciesQuery.trim()}
      <p class="hint-row" role="status">{matches.length} matches · Keeps your custom choices</p>
      <div class="chip-strip species-matches" role="group" aria-label="Matching species">
        {#each matches as item (item.id)}
          <button type="button" class="chip-btn" aria-pressed={pickedId === item.id} onclick={() => pickSpecies(item.id)}>
            {item.label} · {item.plan.lowerBody}
          </button>
        {/each}
        <button type="button" class="mini-reset" onclick={() => (speciesQuery = '')}>Clear species search</button>
      </div>
    {:else}
      <h4>Quick species presets</h4>
      <p class="hint-row">Presets replace body plan, coat and tail choices. Use the model list to keep them.</p>
      <div class="chip-strip" role="group" aria-label="Species model presets">
        {#each SPECIES_PRESETS as sp (sp.label)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={(look.speciesModel ?? 'human') === sp.spec.speciesModel}
            onclick={() => patchLook('Species preset: ' + sp.label, sp.spec)}
          >
            {sp.label}
          </button>
        {/each}
      </div>
    {/if}
    {#if native}
      <div class="species-readout" aria-live="polite">
        <strong>Species defaults</strong>
        <span>{native.lowerBody} · {native.armPairs * 2} arms · {native.wingPairs * 2} wings · {native.surfaceMedium}</span>
        {#if overrides.length}<small>Custom choices · {overrides.map((k) => k.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')}</small>{/if}
        {#if onFocusCamera}
          <div class="chip-strip">
            <button type="button" class="chip-btn" onclick={() => onFocusCamera?.('full')}>View whole body</button>
            <button type="button" class="chip-btn" onclick={() => onFocusCamera?.('face')}>View face</button>
          </div>
        {/if}
      </div>
    {/if}
  </div>

  <div class="group-block animal-look">
    <h4>Animal look</h4>
    <label>
      <span>Animal</span>
      <select aria-label="Animal" value={lineage?.id ?? ''} onchange={(e) => pickAnimal(e.currentTarget.value)}>
        <option value="">None</option>
        {#each ANIMAL_LINEAGES as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
      </select>
    </label>
    {#if lineage}
      <div class="chip-strip" role="group" aria-label="How animal">
        {#each ANIMAL_LEVELS as level (level.id)}
          <button
            type="button"
            class="chip-btn"
            aria-pressed={animalLevel === level.id}
            disabled={!!levelUnavailable(lineage, level.id)}
            title={levelUnavailable(lineage, level.id) ?? undefined}
            onclick={() => pickLevel(level.id)}
          >
            {level.label}
          </button>
        {/each}
      </div>
      {#if hasSnout}
        <label>
          <span>Snout · {snoutPct < HUMAN_MOUTH_BELOW * 100 ? 'human nose and mouth' : snoutPct + '%'}</span>
          <input
            type="range"
            aria-label="Snout"
            min="0"
            max="120"
            step="5"
            value={snoutPct}
            onchange={(e) => patchLook('Change snout', { snoutPct: e.currentTarget.value })}
          />
        </label>
      {/if}
      {#if animalLevel === null}<small class="hint-row">Custom mix · pick a level to reset the head, tail, stance and coat.</small>{/if}
      {#each blockedLevels as reason (reason)}<small class="hint-row">{reason}</small>{/each}
    {:else}
      <small class="hint-row">Pick an animal to add its ears and tail, or go fully anthro.</small>
    {/if}
  </div>

  <div class="two-col">
    <label>
      <span>Species / Model Type</span>
      <select aria-label="Species / Model Type" value={pickedId} onchange={(e) => pickSpecies(e.currentTarget.value)}>
        {#each SPECIES_PICKER_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    {#if variant}
      <label>
        <span>{variant.label}</span>
        <select
          aria-label={variant.label}
          value={look.speciesModel}
          onchange={(e) =>
            patchLook('Change ' + variant.label.toLowerCase(), { speciesModel: e.currentTarget.value as CharacterVisualSpec['speciesModel'] })}
        >
          {#each variant.options as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
    <StudioControlField
      id="lifesim.look.coatColor"
      variant="compact"
      label="Coat / Fur / Scale Color"
      extraOption={lookCaps.humanUpperSkinSplit ? { id: '', label: 'Automatic · horse coat' } : undefined}
      options={CHARACTER_SPECIES_OPTIONS.coatColor}
      valueOverride={look.coatColor ?? (lookCaps.humanUpperSkinSplit ? '' : 'match-skin')}
      onChangeOverride={(v) => patchLook('Change coat color', { coatColor: (String(v) || undefined) as CharacterVisualSpec['coatColor'] })}
    >
      {#snippet footerSlot()}
        {#if lookCaps.humanUpperSkinSplit && !look.coatColor}
          <small class="hint-row">The horse body uses its own coat. Skin tone controls the upper body.</small>
        {:else if pigment && !speciesCoat && look.speciesModel && look.speciesModel !== 'human'}
          <small class="hint-row">
            Choose Species colors to pick a coat type or your own colors.
            <button type="button" class="mini-reset" onclick={() => patchLook('Use species colors', { coatColor: 'species-palette' })}>
              Species colors
            </button>
          </small>
        {:else if look.coatColor && look.coatColor !== 'match-skin'}
          <small class="hint-row">
            Coat color overrides skin tone.
            <button type="button" class="mini-reset" onclick={() => patchLook('Match coat to skin', { coatColor: 'match-skin' })}>
              Match skin
            </button>
          </small>
        {/if}
      {/snippet}
    </StudioControlField>
    {#if speciesCoat && pigment}
      <div class="species-colors" role="group" aria-label="Species colors">
        {#if coatTypes.length}
          <span class="species-colors-title">Coat type</span>
          <div class="chip-strip" role="group" aria-label="Coat type">
            {#each coatTypes as t (t.id)}
              <button type="button" class="chip-btn" aria-pressed={typeOn(t)} onclick={() => pickCoatType(t)}>
                <span class="swatch" style:background={t.base} style:border-color={t.accent}></span>{t.label}
              </button>
            {/each}
          </div>
        {/if}
        <div class="color-row">
          <DeclarativeControlPanel
            ids={['lifesim.look.coatHex', 'lifesim.look.markingHex', 'lifesim.look.markingPattern']}
            variant="compact"
            columns="two-col"
            overrides={coatOverrides}
          />
        </div>
        {#if customCoat}
          <button
            type="button"
            class="mini-reset"
            onclick={() => patchLook('Reset species colors', { coatHex: '', markingHex: '', markingPattern: 'auto' })}
          >
            Reset to species colors
          </button>
        {/if}
      </div>
    {/if}
    <div class="trait-grid">
      <DeclarativeControlPanel
        ids={['lifesim.look.legStance', 'lifesim.look.tailStyle', 'lifesim.look.boneWardrobe', 'lifesim.look.spectralArm', 'lifesim.look.ghostTouch']}
        variant="compact"
        columns="two-col"
        overrides={speciesTraitOverrides}
        showRendererHints={true}
      />
    </div>
  </div>

  <BodyPlanControls {look} change={(patch) => patchLook('Edit body plan', patch)} />
  <IndividualFeatures section="mobility" focus={onFocusCamera} {look} change={(patch) => patchLook('Edit individual features', patch)} />

  <details class="char-adv">
    <summary>Motion style</summary>
    <div class="adv-body">
      <StudioControlField
        id="lifesim.look.motionStyle"
        variant="compact"
        label="Motion style"
        options={CHARACTER_SPECIES_OPTIONS.motionStyle}
        valueOverride={look.motionStyle ?? 'authored'}
        onChangeOverride={(v) => patchLook('Change motion style', { motionStyle: String(v) as CharacterVisualSpec['motionStyle'] })}
      />
    </div>
  </details>
</div>

<style>
  .species-search,
  .species-readout {
    display: grid;
    gap: 0.35rem;
    font-size: 0.84rem;
    margin-block: 0.55rem;
  }
  .species-search input {
    min-width: 0;
    width: 100%;
    padding: 0.55rem;
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }
  .animal-look label {
    display: grid;
    gap: 0.35rem;
    font-size: 0.84rem;
    margin-block: 0.35rem;
  }
  .species-matches {
    max-height: 14rem;
    overflow: auto;
  }
  .species-readout {
    border-left: 2px solid var(--sodium);
    padding-left: 0.65rem;
    overflow-wrap: anywhere;
  }
  .species-colors {
    grid-column: 1 / -1;
    display: grid;
    gap: 0.45rem;
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }
  .species-colors-title {
    font-size: 0.84rem;
  }
  .species-colors .color-row {
    min-width: 0;
  }
  .species-colors .color-row :global(.two-col) {
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
  }
  .trait-grid {
    grid-column: 1 / -1;
    min-width: 0;
  }
  .species-colors :global(input[type='color']) {
    width: 100%;
    min-height: 2.2rem;
    padding: 0.1rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.4rem;
  }
  .species-colors :global(input[type='color']:disabled) {
    opacity: 0.45;
  }
  .swatch {
    display: inline-block;
    width: 0.85rem;
    height: 0.85rem;
    margin-right: 0.35rem;
    vertical-align: -0.1rem;
    border-radius: 50%;
    border: 2px solid;
  }
</style>

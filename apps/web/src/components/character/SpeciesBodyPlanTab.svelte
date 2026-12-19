<script lang="ts">
  import { CHARACTER_SPECIES_OPTIONS, SPECIES_PICKER_OPTIONS, SPECIES_VARIANTS, speciesPickerId, type CharacterVisualSpec } from '@lifesim/bundled';
  import { resolveBodyPlanDescriptor } from '../../lib/rig3d/body-plan';
  import { useStudio } from '../../lib/studio/session.svelte';
  import BodyPlanControls from '../BodyPlanControls.svelte';
  import IndividualFeatures from '../IndividualFeatures.svelte';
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
  } as const;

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
      spec: { ...SPECIES_RESET, speciesModel: 'anthro-canine' as const, coatColor: 'silver-wolf' as const, tailStyle: 'canine-bushy' as const },
    },
    {
      label: 'Anthro Cat',
      spec: { ...SPECIES_RESET, speciesModel: 'anthro-feline' as const, coatColor: 'golden-tabby' as const, tailStyle: 'feline-slender' as const },
    },
    {
      label: 'Anthro Horse',
      spec: { ...SPECIES_RESET, speciesModel: 'anthro-equine' as const, coatColor: 'chestnut-bay' as const, tailStyle: 'equine-flowing' as const },
    },
    {
      label: 'Anthro Dragon',
      spec: { ...SPECIES_RESET, speciesModel: 'dragonkin' as const, coatColor: 'emerald-scale' as const, tailStyle: 'draconic-ridged' as const },
    },
    {
      label: 'Anthro Bunny',
      spec: { ...SPECIES_RESET, speciesModel: 'anthro-lagomorph' as const, coatColor: 'snow-white' as const, tailStyle: 'lagomorph-fluffy' as const },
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
      spec: { ...SPECIES_RESET, speciesModel: 'lamia-naga' as const, coatColor: 'emerald-scale' as const, tailStyle: 'serpentine-trunk' as const },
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
  const roster = SPECIES_PICKER_OPTIONS.map(item => ({
    ...item,
    plan: resolveBodyPlanDescriptor({ speciesModel: item.id as CharacterVisualSpec['speciesModel'] }),
  }));
  const matches = $derived(roster.filter(({ id, label, plan }) => {
    const words = [id, label, plan.lowerBody, plan.headMorph, plan.surfaceMedium, plan.tailChain,
      plan.wingPairs ? 'wings' : '', plan.armPairs > 1 ? 'multiple arms' : '',
      ['merfolk', 'anthro-shark'].includes(id) ? 'fins' : '', plan.tailChain !== 'none' ? 'tail' : ''].join(' ').toLowerCase().replaceAll('-', ' ');
    return speciesQuery.trim().toLowerCase().split(/[\s-]+/).every(word => words.includes(word));
  }));
  const pickedId = $derived(speciesPickerId(look.speciesModel ?? 'human'));
  const variant = $derived(SPECIES_VARIANTS[pickedId]);
  const native = $derived(roster.find(item => item.id === pickedId)?.plan);
  const overrides = $derived(Object.keys(SPECIES_RESET).filter(k => {
    const value = look[k as keyof CharacterVisualSpec];
    return value !== undefined && value !== 'auto';
  }));
  function pickSpecies(id: string) {
    patchLook('Change species model', { speciesModel: id as CharacterVisualSpec['speciesModel'] });
    speciesQuery = '';
  }

  // Human / animal features / anthro: one animal, shown at one of three levels.
  const lineage = $derived(lineageOfSpecies(look.speciesModel));
  const animalLevel = $derived(lineage ? animalLevelOf(look, lineage) : null);
  const blockedLevels = $derived(
    lineage ? ANIMAL_LEVELS.map((l) => levelUnavailable(lineage, l.id)).filter((r): r is string => !!r) : [],
  );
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
          <button type="button" class="chip-btn" aria-pressed={pickedId === item.id}
            onclick={() => pickSpecies(item.id)}>{item.label} · {item.plan.lowerBody}</button>
        {/each}
        <button type="button" class="mini-reset" onclick={() => speciesQuery = ''}>Clear species search</button>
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
        {#if overrides.length}<small>Custom choices · {overrides.map(k => k.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')}</small>{/if}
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
            onclick={() => pickLevel(level.id)}>{level.label}</button
          >
        {/each}
      </div>
      {#if animalLevel === null}<small class="hint-row">Custom mix · pick a level to reset the head, tail, stance and coat.</small>{/if}
      {#each blockedLevels as reason (reason)}<small class="hint-row">{reason}</small>{/each}
    {:else}
      <small class="hint-row">Pick an animal to add its ears and tail, or go fully anthro.</small>
    {/if}
  </div>

  <div class="two-col">
    <label>
      <span>Species / Model Type</span>
      <select
        aria-label="Species / Model Type"
        value={pickedId}
        onchange={(e) => pickSpecies(e.currentTarget.value)}
      >
        {#each SPECIES_PICKER_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    {#if variant}
      <label>
        <span>{variant.label}</span>
        <select
          aria-label={variant.label}
          value={look.speciesModel}
          onchange={(e) => patchLook('Change ' + variant.label.toLowerCase(), { speciesModel: e.currentTarget.value as CharacterVisualSpec['speciesModel'] })}
        >
          {#each variant.options as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
    <label>
      <span>Coat / Fur / Scale Color</span>
      <select
        aria-label="Coat / Fur / Scale Color"
        value={look.coatColor ?? (look.speciesModel === 'centaur' ? '' : 'match-skin')}
        onchange={(e) => patchLook('Change coat color', { coatColor: (e.currentTarget.value || undefined) as CharacterVisualSpec['coatColor'] })}
      >
        {#if look.speciesModel === 'centaur'}<option value="">Automatic · horse coat</option>{/if}
        {#each CHARACTER_SPECIES_OPTIONS.coatColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
      {#if look.speciesModel === 'centaur' && !look.coatColor}
        <small class="hint-row">The horse body uses its own coat. Skin tone controls the upper body.</small>
      {:else if look.coatColor && look.coatColor !== 'match-skin'}
        <small class="hint-row">
          Coat color overrides skin tone.
          <button type="button" class="mini-reset" onclick={() => patchLook('Match coat to skin', { coatColor: 'match-skin' })}>
            Match skin
          </button>
        </small>
      {/if}
    </label>
    <label>
      <span>Leg Stance</span>
      <select
        aria-label="Leg Stance"
        value={look.legStance ?? 'auto'}
        onchange={(e) => patchLook('Change leg stance', { legStance: e.currentTarget.value as CharacterVisualSpec['legStance'] })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.legStance as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Tail Style</span>
      <select
        aria-label="Tail Style"
        value={look.tailStyle ?? 'auto'}
        onchange={(e) => patchLook('Change tail style', { tailStyle: e.currentTarget.value as CharacterVisualSpec['tailStyle'] })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.tailStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    {#if look.speciesModel === 'skeleton'}
      <label>
        <span>Skeletal body</span>
        <select
          aria-label="Skeletal body"
          value={look.boneWardrobe ?? 'outfit'}
          onchange={(e) => patchLook('Change Skeletal body', { boneWardrobe: e.currentTarget.value as CharacterVisualSpec['boneWardrobe'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.boneWardrobe as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
      <label>
        <span>Spectral forearm</span>
        <select
          aria-label="Spectral forearm"
          value={look.spectralArm ?? 'attached'}
          onchange={(e) => patchLook('Change Spectral forearm', { spectralArm: e.currentTarget.value as CharacterVisualSpec['spectralArm'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.spectralArm as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
    {#if look.speciesModel === 'ghost'}
      <label>
        <span>Ghost touch in Pair</span>
        <select
          aria-label="Ghost touch in Pair"
          value={look.ghostTouch ?? 'phase'}
          onchange={(e) => patchLook('Change ghost touch', { ghostTouch: e.currentTarget.value as CharacterVisualSpec['ghostTouch'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.ghostTouch as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    {/if}
  </div>

  <BodyPlanControls {look} change={(patch) => patchLook('Edit body plan', patch)} />
  <IndividualFeatures section="mobility" focus={onFocusCamera} {look} change={(patch) => patchLook('Edit individual features', patch)} />

  <details class="char-adv">
    <summary>Motion style</summary>
    <div class="two-col adv-body">
      <label>
        <span>Motion style</span>
        <select
          aria-label="Motion style"
          value={look.motionStyle ?? 'authored'}
          onchange={(e) => patchLook('Change motion style', { motionStyle: e.currentTarget.value as CharacterVisualSpec['motionStyle'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.motionStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
    </div>
  </details>
</div>

<style>
  .species-search, .species-readout { display: grid; gap: .35rem; font-size: .84rem; margin-block: .55rem; }
  .species-search input { min-width: 0; width: 100%; padding: .55rem; background: var(--sunken); color: var(--paper); border: 1px solid var(--line); border-radius: .5rem; }
  .animal-look label { display: grid; gap: .35rem; font-size: .84rem; margin-block: .35rem; }
  .species-matches { max-height: 14rem; overflow: auto; }
  .species-readout { border-left: 2px solid var(--sodium); padding-left: .65rem; overflow-wrap: anywhere; }
</style>

<script lang="ts">
  import {
    BODY_FRAME_OPTIONS,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_SPECIES_OPTIONS,
    type BodyFrameTrait,
    type CharacterVisualSpec,
    type MeasurementUnit,
    type RigPalette,
    type AnatomyModExtension,
    type markSlots,
  } from '@lifesim/bundled';
  import { BODY_PROPORTION_SLIDERS, formatSliderMeasure, saveMeasureUnit } from '../../lib/units';
  import { frameFor, preserveDefaults, type Fields } from '../../lib/body-shape';
  import { useStudio } from '../../lib/studio/session.svelte';
  import StudioControl from '../StudioControl.svelte';
  import BodyMaterialControls from '../BodyMaterialControls.svelte';
  import SkinMarks from '../SkinMarks.svelte';

  let {
    look,
    palette,
    extensions,
    customAnatomy,
    bodyFrame,
    measureUnit = $bindable<MeasurementUnit>('metric'),
    showFineProportions = $bindable(false),
    pronouns = undefined,
    onPronounsChange = undefined,
    biologyProfile = undefined,
    markElapsedDays = undefined,
    markTool = $bindable<SkinMarks | undefined>(),
    marking = $bindable(false),
    onAfterLookChange = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    palette: RigPalette;
    extensions: AnatomyModExtension[];
    customAnatomy: Fields;
    bodyFrame: BodyFrameTrait | 'neutral';
    measureUnit?: MeasurementUnit;
    showFineProportions?: boolean;
    pronouns?: string;
    onPronounsChange?: (next: string) => void;
    biologyProfile?: unknown;
    markElapsedDays?: (slot: (typeof markSlots)[number]) => number;
    markTool?: SkinMarks;
    marking?: boolean;
    onAfterLookChange?: () => void;
  } = $props();

  const studio = useStudio();
  const shownBodySliders = $derived(
    showFineProportions ? BODY_PROPORTION_SLIDERS : BODY_PROPORTION_SLIDERS.filter((s) => s.tier === 'core'),
  );

  const CHAR_BODY_PRESETS = [
    {
      label: 'Balanced Default',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'balanced', heightPct: '100', buildPct: '100', chestPct: '100', shoulderPct: '100',
        waistPct: '100', hipPct: '100', legLenPct: '100', armPct: '100', thighPct: '100', headPct: '100',
        faceArchetype: 'modern-anime' as const, faceShape: 'oval' as const, eyeShape: 'almond' as const,
        eyeSizePct: '100', jawWidthPct: '100', chinLengthPct: '100', browShape: 'soft-arch' as const,
        noseStyle: 'delicate' as const, lipFullness: 'medium' as const, bodyFatPct: '22', muscleTonePct: '32', facialHair: 'none',
      },
    },
    {
      label: 'Femme Curvy',
      frame: 'feminine' as const,
      pronouns: 'she/her',
      spec: {
        chestStyle: 'developed', heightPct: '96', buildPct: '108', chestPct: '126', shoulderPct: '90',
        waistPct: '82', hipPct: '126', legLenPct: '102', armPct: '94', thighPct: '118', headPct: '98',
        faceArchetype: 'classic-90s' as const, faceShape: 'heart' as const, eyeShape: 'wide' as const,
        eyeSizePct: '112', jawWidthPct: '88', chinLengthPct: '94', browShape: 'high-arch' as const,
        noseStyle: 'button' as const, lipFullness: 'full' as const, bodyFatPct: '30', muscleTonePct: '32', facialHair: 'none',
      },
    },
    {
      label: 'Masc Athletic',
      frame: 'masculine' as const,
      pronouns: 'he/him',
      spec: {
        chestStyle: 'flat', heightPct: '109', buildPct: '112', chestPct: '106', shoulderPct: '122',
        waistPct: '88', hipPct: '92', legLenPct: '105', armPct: '118', thighPct: '110', headPct: '96',
        faceArchetype: 'sharp-cool' as const, faceShape: 'square' as const, eyeShape: 'narrow' as const,
        eyeSizePct: '90', jawWidthPct: '114', chinLengthPct: '106', browShape: 'thick' as const,
        noseStyle: 'aquiline' as const, lipFullness: 'thin' as const, bodyFatPct: '15', muscleTonePct: '82', facialHair: 'stubble',
      },
    },
    {
      label: 'Petite',
      frame: 'feminine' as const,
      pronouns: 'she/her',
      spec: {
        chestStyle: 'balanced', heightPct: '86', buildPct: '84', chestPct: '90', shoulderPct: '88',
        waistPct: '86', hipPct: '94', legLenPct: '94', armPct: '88', thighPct: '90', headPct: '106',
        faceArchetype: 'soft-moe' as const, faceShape: 'round' as const, eyeShape: 'wide' as const,
        eyeSizePct: '116', jawWidthPct: '86', chinLengthPct: '88', browShape: 'soft-arch' as const,
        noseStyle: 'button' as const, lipFullness: 'heart' as const, bodyFatPct: '19', muscleTonePct: '34', facialHair: 'none',
      },
    },
    {
      label: 'Tall Plus',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'developed', heightPct: '114', buildPct: '126', chestPct: '120', shoulderPct: '114',
        waistPct: '118', hipPct: '124', legLenPct: '106', armPct: '118', thighPct: '122', headPct: '95',
        faceArchetype: 'modern-anime' as const, faceShape: 'long' as const, eyeShape: 'downturned' as const,
        eyeSizePct: '96', jawWidthPct: '110', chinLengthPct: '108', browShape: 'straight' as const,
        noseStyle: 'broad' as const, lipFullness: 'full' as const, bodyFatPct: '46', muscleTonePct: '38', facialHair: 'none',
      },
    },
  ];
</script>

<div class="char-tab-stack">
  <div class="block-head-row">
    <h4>Build &amp; chest presets</h4>
    <div class="unit-toggle" role="group" aria-label="Measurement units">
      <button type="button" class:on={measureUnit === 'metric'} onclick={() => (measureUnit = saveMeasureUnit('metric'))}>cm</button>
      <button type="button" class:on={measureUnit === 'imperial'} onclick={() => (measureUnit = saveMeasureUnit('imperial'))}>ft/in</button>
    </div>
  </div>

  <div class="chip-strip" role="group" aria-label="Body build presets">
    {#each CHARACTER_BODY_OPTIONS.bodyPreset as p (p.id)}
      <button
        type="button"
        class="chip-btn"
        aria-pressed={(look.bodyPreset ?? 'average') === p.id}
        onclick={() => {
          onAfterLookChange?.();
          studio.bodyPreset(p.id);
        }}
      >
        {p.label}
      </button>
    {/each}
  </div>

  <div class="two-col">
    <label>
      <span>Body frame</span>
      <select
        aria-label="Body frame"
        value={bodyFrame}
        onchange={(e) => {
          onAfterLookChange?.();
          const frame = e.currentTarget.value as BodyFrameTrait;
          studio.choose('Change frame', { frameBlendPct: frameFor(frame) }, { bodyFrame: frame });
        }}
      >
        {#each BODY_FRAME_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Chest profile</span>
      <select
        aria-label="Chest profile"
        value={look.chestStyle ?? 'balanced'}
        onchange={(e) => {
          onAfterLookChange?.();
          studio.chestProfile(e.currentTarget.value);
        }}
      >
        <option value="flat">Flat / Pectoral</option>
        <option value="balanced">Balanced</option>
        <option value="subtle">Subtle</option>
        <option value="developed">Developed / Full</option>
        <option value="bound">Compressed</option>
        <option value="post-top">Post top-surgery</option>
      </select>
    </label>
  </div>

  <div class="chip-strip" role="group" aria-label="Chest profile stages">
    {#each CHARACTER_BODY_OPTIONS.chestStyle as cs (cs.id)}
      <button
        type="button"
        class="chip-btn"
        aria-pressed={(look.chestStyle ?? 'flat') === cs.id}
        onclick={() => {
          onAfterLookChange?.();
          studio.chestProfile(cs.id);
        }}
      >
        {cs.label}
      </button>
    {/each}
  </div>

  <div class="slider-grid">
    {#each shownBodySliders as sl (sl.key)}
      <StudioControl id={'lifesim.look.' + sl.key} label={sl.label} measurement={formatSliderMeasure(look, sl, measureUnit)} />
    {/each}
  </div>

  <div>
    <button
      type="button"
      class="fine-toggle"
      aria-expanded={showFineProportions}
      onclick={() => (showFineProportions = !showFineProportions)}
    >
      {showFineProportions ? 'Hide fine proportions ▴' : 'Fine-tune all 11 proportions (+6) ▾'}
    </button>
  </div>

  <details class="char-adv">
    <summary>Full character style presets</summary>
    <div class="chip-strip adv-body" role="group" aria-label="Character body presets">
      {#each CHAR_BODY_PRESETS as cp (cp.label)}
        <button
          type="button"
          class="chip-btn"
          onclick={() => {
            onAfterLookChange?.();
            const mappedFrame = cp.frame === 'neutral' ? 'androgynous' : cp.frame;
            if (onPronounsChange && pronouns !== undefined) onPronounsChange(cp.pronouns);
            studio.choose(
              'Apply ' + cp.label,
              {
                ...cp.spec,
                frameBlendPct: frameFor(cp.frame),
                chestContourPct: undefined,
                pectoralPct: undefined,
                ribWidthPct: undefined,
                ribDepthPct: undefined,
                abdominalPct: undefined,
                bellySoftnessPct: undefined,
              },
              { bodyFrame: mappedFrame },
              preserveDefaults(extensions, customAnatomy, palette),
            );
          }}
        >
          {cp.label}
        </button>
      {/each}
    </div>
  </details>

  <details class="char-adv" open={marking}>
    <summary>Skin materials, organs &amp; marks</summary>
    <div class="char-tab-stack adv-body">
      <BodyMaterialControls {look} change={(patch) => studio.choose('Change body materials', patch)} />
      <label>
        <span>Cheek tattoo</span>
        <select
          aria-label="Cheek tattoo"
          value={look.tattooStyle ?? 'none'}
          onchange={(e) => studio.choose('Change cheek tattoo', { tattooStyle: e.currentTarget.value as CharacterVisualSpec['tattooStyle'] })}
        >
          {#each CHARACTER_SPECIES_OPTIONS.tattooStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
      <SkinMarks
        bind:this={markTool}
        bind:armed={marking}
        {look}
        {biologyProfile}
        elapsedDays={markElapsedDays}
        change={(patch) => studio.choose('Edit skin mark', patch)}
      />
    </div>
  </details>
</div>

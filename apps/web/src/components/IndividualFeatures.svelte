<script lang="ts">
  import { characterOptions, speciesCapabilitiesFor, type CharacterOptions, type CharacterVisualSpec } from '@lifesim/bundled';
  import { resolveLowerBodyPlan } from '../lib/rig3d/body-plan';
  import { hasHand, supportsLegEquipment } from '../lib/rig3d/mobility';
  import StudioControlField from './StudioControlField.svelte';
  let {
    look,
    change,
    focus,
    section = 'all',
  }: {
    look: Partial<CharacterVisualSpec>;
    change: (patch: CharacterOptions) => void;
    focus?: (mode: 'face' | 'full') => void;
    section?: 'all' | 'eyes' | 'mobility';
  } = $props();
  type Choice = keyof typeof characterOptions;
  const eyes = [
    ['Left', 'leftOptic', 'leftIrisShape', 'leftIrisTint'],
    ['Right', 'rightOptic', 'rightIrisShape', 'rightIrisTint'],
  ] as const;
  const base = (key: Choice) => characterOptions[key][0]!.id;
  const value = (key: Choice) => look[key] ?? base(key);
  const layout = $derived(value('eyeLayout'));
  const aid = $derived(value('mobilityAid'));
  const legs = $derived(supportsLegEquipment(resolveLowerBodyPlan(look)));
  const cane = $derived(aid === 'white-cane' || aid === 'walking-stick');
  const side = $derived(look.aidSide === 'left' ? 'left' : 'right');
  const other = $derived(side === 'left' ? 'right' : 'left');
  const unavailable = $derived(cane && !hasHand(look, side));
  const legChoice = $derived(value('leftLowerLeg') !== 'none' || value('rightLowerLeg') !== 'none');
  const fit = $derived.by(() => {
    if (!legs && (aid === 'wheelchair' || legChoice)) {
      const items = aid === 'wheelchair' ? (legChoice ? 'Wheelchair and lower leg settings' : 'Wheelchair') : 'Lower leg settings';
      return items + ' saved. Switch to a biped or digitigrade body to use them.';
    }
    if (unavailable) return 'The ' + side + ' hand cannot hold this aid. Your choice is saved.';
    if (aid === 'crutches' && (!hasHand(look, 'left') || !hasHand(look, 'right')))
      return hasHand(look, 'left') || hasHand(look, 'right')
        ? 'Only the available hand will carry a crutch.'
        : 'Crutches need a hand with a grip. Your choice is saved.';
    return '';
  });
  function copyEye(i: 0 | 1) {
    const [, design, shape, tint] = eyes[i];
    const [, d, s, t] = eyes[i === 0 ? 1 : 0];
    change({ [d]: value(design), [s]: value(shape), [t]: look[tint] ?? '' });
  }
</script>

{#snippet choice(key: Choice, label: string)}
  <StudioControlField
    id={`lifesim.look.${key}`}
    variant="compact"
    {label}
    options={characterOptions[key]}
    valueOverride={value(key)}
    onChangeOverride={(v) => change({ [key]: String(v) })}
    showRendererHint={key === 'mobilityAid' || key === 'leftLowerLeg' || key === 'rightLowerLeg'}
  />
{/snippet}

{#if section === 'all' || section === 'eyes'}
  <details>
    <summary>Eyes and optics <span>{characterOptions.eyeLayout.find((o) => o.id === layout)?.label}</span></summary>
    {#if focus}<button type="button" onclick={() => focus?.('face')}>Frame eyes</button>{/if}
    {@render choice('eyeLayout', 'Eye arrangement')}
    {#if speciesCapabilitiesFor(look).skeletal}<small>The skull uses glowing sockets. Eye settings stay saved for other faces.</small>
    {:else if layout === 'central' || layout === 'third'}<small>The central eye follows the left eye. Hair and headwear may cover it.</small>{/if}
    <div class="pair">
      {#each eyes as [label, design, shape, tint], i}
        <div class="side">
          {@render choice(design, label + ' eye design')}
          {@render choice(shape, label + ' iris shape')}
          <div class="tint">
            <StudioControlField
              id={`lifesim.look.${tint}`}
              variant="compact"
              label={label + ' iris tint'}
              valueOverride={look[tint] || '#497887'}
              colorFallback="#497887"
              onChangeOverride={(v) => change({ [tint]: String(v) })}
            />
            <button
              type="button"
              disabled={!look[tint]}
              title={!look[tint] ? 'Already using base eye color.' : undefined}
              aria-label={'Restore ' + label.toLowerCase() + ' iris tint'}
              onclick={() => change({ [tint]: '' })}
            >
              {look[tint] ? 'Use base' : 'Inherited'}
            </button>
          </div>
          <button type="button" onclick={() => copyEye(i === 0 ? 0 : 1)}>{i ? 'Copy right eye to left' : 'Copy left eye to right'}</button>
        </div>
      {/each}
    </div>
    <button
      type="button"
      onclick={() =>
        change({
          eyeLayout: 'paired',
          leftOptic: 'inherit',
          rightOptic: 'inherit',
          leftIrisShape: 'auto',
          rightIrisShape: 'auto',
          leftIrisTint: '',
          rightIrisTint: '',
        })}
    >
      Reset eyes
    </button>
  </details>
{/if}
{#if section === 'all' || section === 'mobility'}
  <details>
    <summary>Mobility and limb care <span>{characterOptions.mobilityAid.find((o) => o.id === aid)?.label}</span></summary>
    {#if focus}<button type="button" onclick={() => focus?.('full')}>Show full body</button>{/if}
    <div class="pair">
      {@render choice('mobilityAid', 'Mobility aid')}
      {#if cane}{@render choice('aidSide', 'Cane hand')}{/if}
    </div>
    <div aria-live="polite">
      {#if fit}<div data-fit>
          {fit}
          {#if unavailable && hasHand(look, other)}<button type="button" onclick={() => change({ aidSide: other })}>Use {other} hand</button>{/if}
        </div>{/if}
    </div>
    <div class="pair">
      {@render choice('leftForearm', 'Left forearm')}
      {@render choice('rightForearm', 'Right forearm')}
      {@render choice('leftLowerLeg', 'Left lower leg')}
      {@render choice('rightLowerLeg', 'Right lower leg')}
    </div>
    <small>Residual limbs end below the elbow or knee. Choose Unchanged to restore the limb. Canes and crutches follow free hands.</small>
    <div class="actions">
      <button
        type="button"
        onclick={() =>
          change({
            leftForearm: value('rightForearm'),
            rightForearm: value('leftForearm'),
            leftLowerLeg: value('rightLowerLeg'),
            rightLowerLeg: value('leftLowerLeg'),
          })}
      >
        Switch limb settings
      </button>
      <button
        type="button"
        onclick={() =>
          change({ mobilityAid: 'none', aidSide: 'right', leftForearm: 'none', rightForearm: 'none', leftLowerLeg: 'none', rightLowerLeg: 'none' })}
      >
        Reset mobility
      </button>
    </div>
  </details>
{/if}

<style>
  details {
    grid-column: 1/-1;
    min-width: 0;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 0.65rem;
    padding: 0.65rem 0.75rem;
    font-size: 0.83rem;
  }
  summary {
    cursor: pointer;
    font-weight: 650;
    line-height: 1.6;
  }
  summary span {
    color: var(--sodium);
    font-weight: 500;
    margin-inline-start: 0.4rem;
    font-size: 0.76rem;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, max(9rem, 50% - 0.35rem)), 1fr));
    gap: 0.3rem 0.7rem;
    margin-top: 0.35rem;
  }
  .side {
    min-width: 0;
    display: grid;
    gap: 0.35rem;
  }
  .actions,
  .tint {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    align-items: end;
  }
  .tint :global(.compact-field) {
    flex: 0 0 3.2rem;
  }
  .tint :global(input[type='color']) {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.36rem;
    width: 3rem;
    height: 2.15rem;
    padding: 0.14rem;
    cursor: pointer;
  }
  button {
    cursor: pointer;
    min-height: 2.15rem;
    font: inherit;
    font-size: 0.78rem;
    color: inherit;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.46rem;
    margin-top: 0.55rem;
    padding: 0.34rem 0.5rem;
  }
  button:disabled {
    cursor: default;
    color: var(--muted);
  }
  button:enabled:hover,
  summary:hover {
    color: var(--sodium);
  }
  :is(button, summary):focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: 2px;
  }
  small,
  [data-fit] {
    display: block;
    line-height: 1.45;
    margin-top: 0.62rem;
    color: var(--muted);
    font-size: 0.78rem;
  }
  [data-fit] {
    color: inherit;
    padding: 0.5rem 0.65rem;
    background: var(--sunken);
    border-inline-start: 3px solid var(--sodium);
    border-radius: 0.25rem;
  }
  [data-fit] button {
    display: block;
    color: var(--sodium);
  }
</style>

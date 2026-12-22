<script lang="ts">
  import { CHARACTER_ADAPTIVE_RIG_OPTIONS as options, speciesCapabilitiesFor, type CharacterVisualSpec } from '@lifesim/bundled';
  import { resolveBodyPlanDescriptor } from '../lib/rig3d/body-plan';
  import DeclarativeControlPanel, { type FieldOverride } from './DeclarativeControlPanel.svelte';

  let { look, change }: { look: Partial<CharacterVisualSpec>; change: (patch: Partial<CharacterVisualSpec>) => void } = $props();
  const fields = [
    ['lowerBody', 'Lower body shape'],
    ['headMorph', 'Head structure'],
    ['armPairs', 'Arm count'],
    ['wingPairs', 'Wing count'],
    ['wingMount', 'Wing attachment'],
  ] as const;
  type Key = (typeof fields)[number][0];
  const ids = fields.map(([k]) => `lifesim.look.${k}`);
  const plan = $derived(
    resolveBodyPlanDescriptor({
      speciesModel: look.speciesModel,
      lowerBody: look.lowerBody,
      legStance: look.legStance,
      armPairs: look.armPairs,
      wingPairs: look.wingPairs,
      wingMount: look.wingMount,
      headMorph: look.headMorph,
    }),
  );
  const overridesCount = $derived(
    fields.filter(([key]) => (look[key] ?? 'auto') !== 'auto').length + Number(!!look.legStance && look.legStance !== 'auto'),
  );
  const restore = { lowerBody: 'auto', legStance: undefined, armPairs: 'auto', wingMount: 'auto', wingPairs: 'auto', headMorph: 'auto' };
  const label = (key: Key) => options[key].find((m) => m.id === String(plan[key]))?.label ?? String(plan[key]);
  function edit(key: Key, value: string) {
    // An old stance has precedence over a leg shape in legacy saves.
    // Release that override in the same undo step when choosing new legs.
    change(key === 'lowerBody' ? { lowerBody: value, legStance: undefined } : { [key]: value });
  }
  const fieldOverrides = $derived<Record<string, FieldOverride>>(
    Object.fromEntries(
      fields.map(([key, title]) => {
        const value = String(look[key] ?? 'auto');
        return [
          `lifesim.look.${key}`,
          {
            label: title,
            value,
            options: options[key].map((item) => ({ id: item.id, label: item.id === 'auto' ? 'Auto' : item.label })),
            statusNote: `${value === 'auto' ? 'Auto' : 'In use'} · ${label(key)}`,
            onChange: (next) => edit(key, String(next)),
          } satisfies FieldOverride,
        ];
      }),
    ),
  );
</script>

<details class="plan">
  <summary>
    Body plan <span>{overridesCount ? overridesCount + (overridesCount === 1 ? ' override' : ' overrides') : 'Species defaults'}</span>
  </summary>
  <p>Mix features across species. Auto follows the selected species. Appearance changes leave organ and repair choices in place.</p>
  <div class="features">
    <DeclarativeControlPanel {ids} variant="compact" columns="stack" overrides={fieldOverrides} showRendererHints={true} />
  </div>
  <div aria-live="polite">
    {#if look.legStance && look.legStance !== 'auto'}<p>Leg stance is set separately. Choosing a lower body resets that stance.</p>{/if}
    {#if plan.lowerBody === 'aquatic-fin'}<p>The fin replaces the default tail. Select a Tail Style to add a second tail.</p>{/if}
    {#if !plan.armPairs}<p>The armless setting is saved. The preview still includes the primary arms.</p>
    {:else if plan.armPairs > 1}<p>Try Multi-Arm Gesture in the animation library. The primary pair handles objects and equipment.</p>{/if}
    {#if !plan.wingPairs && look.wingMount && look.wingMount !== 'auto' && look.wingMount !== 'none'}<p>
        Wing attachment saved. Choose a wing pair to see it.
      </p>
    {:else if plan.wingPairs && look.wingMount === 'none'}<p>Wings use the back by default. Set Wing count to None to remove them.</p>{/if}
    {#if speciesCapabilitiesFor(look).skeletal && plan.headMorph !== 'skeleton'}<p>The skull stays visible beneath added head features.</p>{/if}
  </div>
  <button
    type="button"
    disabled={!overridesCount}
    title={!overridesCount ? 'All body plan controls are already at species defaults.' : undefined}
    onclick={() => change(restore)}
  >
    Reset body plan
  </button>
</details>

<style>
  .plan {
    container-type: inline-size;
    border: 1px solid #526181;
    border-radius: 0.65rem;
    padding: 0.65rem 0.78rem;
    margin-block: 0.55rem;
    min-width: 0;
    background: rgba(19, 28, 52, 0.38);
    color: #eef3ff;
  }
  summary {
    cursor: pointer;
    font-weight: 650;
    line-height: 1.6;
  }
  summary span {
    font-size: 0.75rem;
    margin-inline-start: 0.5rem;
    color: #b2d9fa;
  }
  .features :global(.dcp-stack) {
    display: grid;
    gap: 0.68rem;
  }
  @container (min-width: 26rem) {
    .features :global(.dcp-stack) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .features :global(label) {
    display: grid;
    min-width: 0;
    gap: 0.2rem;
    font-size: 0.83rem;
    font-weight: 600;
  }
  .features :global(select),
  button {
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    color: inherit;
    background: #1d2943;
    border: 1px solid #536887;
    border-radius: 0.42rem;
    min-height: 2.35rem;
    padding: 0.38rem;
    font: inherit;
  }
  .features :global(small),
  p {
    font-size: 0.77rem;
    line-height: 1.44;
    color: #c6d3ee;
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  button {
    font-size: 0.82rem;
    margin-top: 0.65rem;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.58;
    cursor: auto;
  }
  button:hover:enabled {
    background: #324973;
  }
  :focus-visible {
    outline: 2px solid #9cd4ff;
    outline-offset: 2px;
  }
</style>

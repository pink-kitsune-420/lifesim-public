<script lang="ts">
  import { artStyleSettingOf, bodyTypesOf, faceTypesOf, MATCH_ART_STYLE, worldArtStyleSetting } from '@lifesim/bundled';
  import { chooseFigure, currentArtStyle, currentContent } from '../lib/art-style.svelte';
  import { loadDisplay } from '../lib/display';
  import { session } from '../lib/session.svelte';

  // Body type and face type: the two parts of a look that don't belong to the art style. Mods and packs add to both lists.
  let { hints = false }: { hints?: boolean } = $props();

  const parts = $derived.by(() => {
    const art = currentArtStyle();
    const content = currentContent();
    const game = session.game;
    const own = game ? worldArtStyleSetting(game) : loadDisplay().artStyle;
    const pack = game ? content.scenarios.get(game.world.scenario)?.look : undefined;
    const inForce = artStyleSettingOf(game);
    return (['bodyType', 'faceType'] as const).map((key) => {
      const types: readonly { id: string; label: string; description: string }[] = key === 'bodyType' ? bodyTypesOf(content) : faceTypesOf(content);
      const named = (id?: string) => types.find((t) => t.id === id);
      const chosen = own?.[key];
      const theirs = named(pack?.[key]);
      return {
        key,
        label: key === 'bodyType' ? 'Body type' : 'Face type',
        types,
        theirs,
        value: chosen && (chosen === MATCH_ART_STYLE || named(chosen)) ? chosen : theirs ? '' : (named(inForce[key])?.id ?? MATCH_ART_STYLE),
        says: named(key === 'bodyType' ? art.render.body?.id : art.render.face?.id)?.description ?? 'Comes with the art style.',
      };
    });
  });
</script>

{#each parts as part (part.key)}
  <label class="figure">
    <span>{part.label}</span>
    <select
      aria-label={part.label}
      data-testid={`figure-${part.key}`}
      value={part.value}
      onchange={(e) => chooseFigure(part.key, e.currentTarget.value || null)}
    >
      {#if part.theirs}<option value="">Game pack: {part.theirs.label}</option>{/if}
      <option value={MATCH_ART_STYLE}>Match the art style</option>
      {#each part.types as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
    </select>
    {#if hints}<small>{part.says}</small>{/if}
  </label>
{/each}

<style>
  .figure {
    display: grid;
    grid-template-columns: minmax(5.5rem, auto) minmax(0, 1fr);
    gap: 0.15rem 0.5rem;
    align-items: center;
  }
  .figure span,
  small {
    color: var(--ink-dim);
    font-size: 0.85rem;
  }
  small {
    grid-column: 2;
    font-size: 0.78rem;
  }
  select {
    min-width: 0;
    max-width: 100%;
  }
</style>

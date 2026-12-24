<script lang="ts">
  import { onDestroy, type ComponentProps } from 'svelte';
  import { playerAct, type ActItem } from '../lib/world/player-act';
  import { ui } from '../lib/ui.svelte';
  import PoseRigCanvas from './PoseRigCanvas.svelte';

  // The figure of a hands-on activity: the player's own body in the world when there is one, a drawing otherwise.
  let { items = [], ...figure }: ComponentProps<typeof PoseRigCanvas> & { items?: readonly ActItem[] } = $props();

  let shown = false;
  $effect.pre(() => {
    if (ui.stageInWorld) {
      shown = true;
      playerAct.show({ pose: figure.pose, prop: figure.prop ?? 'none', value: figure.propValue ?? 0, active: !!figure.propActive, items });
    } else if (shown) {
      shown = false;
      playerAct.end();
    }
  });
  onDestroy(() => {
    if (shown) playerAct.end();
  });
</script>

{#if !ui.stageInWorld}
  <PoseRigCanvas {...figure} />
{/if}

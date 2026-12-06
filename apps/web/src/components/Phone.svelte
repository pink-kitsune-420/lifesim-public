<script lang="ts">
  import { SLOTS } from '@lifesim/engine';
  import SlotPanel from './SlotPanel.svelte';
  import { session } from '../lib/session.svelte';

  // The phone tab: whatever mods put in the phone slot (messages, calls, a feed). No mod code here (mods own their UI).
  const panels = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.phone, { viewer: g.world.playerId });
  });
</script>

<div class="phone scroll">
  {#each panels as p (p.id)}
    <section>
      <SlotPanel panel={p} heading="h2" />
    </section>
  {/each}
</div>

<style>
  .phone {
    flex: 1;
    min-height: 0;
    padding: 1.25rem 1.5rem 2rem;
    max-width: 44rem;
  }
  section {
    margin-bottom: 1.5rem;
  }
</style>

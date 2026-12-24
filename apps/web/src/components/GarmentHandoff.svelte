<script lang="ts">
  import { tick } from 'svelte';
  import GarmentViewer from './GarmentViewer.svelte';
  import { characterRigPaletteOf, type PieceLook } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { createHandoffScene, handoffClock } from '../lib/rig3d/garment-handoff';
  let {
    piece,
    recipient,
    onfinish,
    oncancel,
  }: { piece: { serial: number; item: string; label: string; look?: PieceLook }; recipient: string; onfinish: () => void; oncancel: () => void } =
    $props();

  let viewer: GarmentViewer;
  let accept = $state<HTMLButtonElement>();
  let message = $state('Preparing handoff…');
  let waiting = $state(false);
  const clock = handoffClock();
  const name = $derived(session.game!.char(recipient).name);
  function confirm() {
    if (!waiting) return;
    waiting = false;
    clock.confirm();
    message = 'Taking the garment…';
    viewer.resume();
  }
  function create(canvas: HTMLCanvasElement) {
    const game = session.game!;
    const scene = createHandoffScene(
      canvas,
      [
        characterRigPaletteOf(game, game.player.id, 'casual', { dressState: 'clothed', garb: false }),
        characterRigPaletteOf(game, recipient, 'casual', { dressState: 'clothed', garb: false }),
      ],
      piece,
      currentArtStyle().render,
    );
    message = 'Offering the garment…';
    return {
      redraw: scene.redraw,
      dispose() {
        clock.cancel();
        scene.dispose();
      },
      advance(dt: number) {
        const state = scene.step(clock.advance(dt), dt);
        if (clock.phase === 'waiting') {
          if (!Number.isFinite(state.gap) || state.gap > 0.39) throw Error('Out of reach');
          message = 'Give this copy to ' + name + '? This gift is permanent.';
          waiting = true;
          void tick().then(() => accept?.focus());
          return false;
        }
        if (clock.phase === 'done') {
          onfinish();
          return false;
        }
        return true;
      },
    };
  }
</script>

<GarmentViewer
  bind:this={viewer}
  caption={'Gift to ' + name}
  title={piece.label + ' #' + piece.serial}
  description="Two characters passing a folded garment"
  {message}
  {create}
  {oncancel}
  cancelLabel="Keep garment"
>
  {#snippet actions()}
    {#if waiting}<button class="give" type="button" bind:this={accept} onclick={confirm}>Finish gift</button>{/if}
  {/snippet}
</GarmentViewer>

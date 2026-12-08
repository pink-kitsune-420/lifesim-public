<script lang="ts">
  import { onMount } from 'svelte';
  import type { PanelBlock } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  let { frame }: { frame: Extract<PanelBlock, { type: 'frame' }> } = $props();
  let paused = $state(false),
    sound = $state(false),
    ready = $state(false);
  let audioNode = $state<HTMLAudioElement>(),
    videoNode = $state<HTMLVideoElement>();
  onMount(() => {
    paused = document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    sound = localStorage.getItem('lifesim.sceneSound') === 'on';
    ready = true;
  });
  function toggleSound() {
    sound = !sound;
    localStorage.setItem('lifesim.sceneSound', sound ? 'on' : 'off');
  }
  let timedFrame = '';
  let remaining = 0;
  $effect(() => {
    if (timedFrame !== frame.id) {
      timedFrame = frame.id;
      remaining = frame.seconds * 1000;
    }
    const key = frame.advance;
    if (!ready || !key || paused) return;
    const started = performance.now();
    const timer = setTimeout(() => void session.perform(key), remaining);
    return () => {
      clearTimeout(timer);
      remaining = Math.max(0, remaining - (performance.now() - started));
    };
  });
  $effect(() => {
    for (const media of [audioNode, videoNode]) {
      if (!media) continue;
      if (!ready || paused || (media === audioNode && !sound)) media.pause();
      else void media.play().catch(() => {});
    }
  });
</script>

{#if !session.hidePictures && (frame.image || frame.video)}
  <div class="frame-art">
    {#if frame.image}<img class="kb-pan" src={frame.image} alt="" />{/if}
    {#if frame.video}<video bind:this={videoNode} src={frame.video} muted={!sound} playsinline controls>
        <track
          kind="captions"
          srclang="en"
          label="Caption"
          src={'data:text/vtt;charset=utf-8,' + encodeURIComponent('WEBVTT\n\n00:00:00.000 --> 00:02:00.000\n' + frame.caption)}
        />
      </video>{/if}
    {#each frame.hotspots as spot}
      <button
        class="spot"
        style:left={spot.x + '%'}
        style:top={spot.y + '%'}
        aria-label={spot.label + ' (on picture)'}
        onclick={() => session.perform(spot.key)}
      >
        ⌕
      </button>
    {/each}
  </div>
{/if}
<p aria-live="polite">{frame.caption}</p>
{#if frame.audio && sound}<audio bind:this={audioNode} src={frame.audio} controls aria-label="Scene audio"></audio>{/if}
<div class="controls">
  {#if frame.advance || frame.audio || frame.video}<button onclick={() => (paused = !paused)}>
      {paused ? 'Resume presentation' : 'Pause presentation'}
    </button>{/if}
  {#if frame.audio || frame.video}<button aria-pressed={sound} onclick={toggleSound}>Sound {sound ? 'on' : 'off'}</button>{/if}
  {#if frame.image || frame.video}<button onclick={() => session.setPicturesHidden(!session.hidePictures)}>
      {session.hidePictures ? 'Show pictures' : 'Hide pictures'}
    </button>{/if}
</div>

<style>
  .frame-art {
    position: relative;
    width: 100%;
    max-width: 32rem;
    margin: auto;
    overflow: hidden;
    border-radius: var(--r-md, 0.5rem);
  }
  .kb-pan {
    animation: scene-kb-pan 12s ease-in-out infinite alternate;
  }
  @keyframes scene-kb-pan {
    from {
      transform: scale(1) translateY(0);
    }
    to {
      transform: scale(1.05) translateY(-1.2%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .kb-pan {
      animation: none;
    }
  }
  img,
  video {
    display: block;
    width: 100%;
    max-height: 44vh;
    object-fit: contain;
  }
  .spot {
    position: absolute;
    transform: translate(-50%, -50%);
    min-width: 2.75rem;
    min-height: 2.75rem;
    border-radius: 50%;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-bottom: 0.8rem;
  }
  audio {
    max-width: 100%;
  }
</style>

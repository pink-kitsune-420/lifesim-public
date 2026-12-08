<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    activeImageSource,
    characterRigPaletteOf,
    renderCutsceneMedia,
    videoSourceFromConfig,
    type CutsceneBeat,
    type CutscenePlan,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import PoseRigCanvas from './PoseRigCanvas.svelte';

  let { initialPlan, onClose }: { initialPlan: CutscenePlan; onClose: () => void } = $props();

  let plan = $state<CutscenePlan>(untrack(() => initialPlan));
  let beatIndex = $state(0);
  let paused = $state(false);
  let rendering = $state<'' | 'storyboard' | 'video'>('');
  let statusMsg = $state('');

  const g = $derived(session.game!);
  const beat = $derived<CutsceneBeat | undefined>(plan.beats[beatIndex] ?? plan.beats[0]);
  const playerPalette = $derived({
    ...characterRigPaletteOf(g, g.player.id, 'casual'),
    ...(beat?.expression ? { expression: beat.expression } : {}),
  });
  const companionPalette = $derived(
    plan.companionId
      ? {
          ...characterRigPaletteOf(g, plan.companionId, 'social'),
          ...(beat?.companionExpression ? { expression: beat.companionExpression } : {}),
        }
      : null,
  );
  const hasImageAi = $derived(!!activeImageSource(g));
  const hasVideoAi = $derived(!!videoSourceFromConfig());

  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    if (timer) clearTimeout(timer);
    if (paused || !beat || plan.beats.length <= 1) return;
    timer = setTimeout(() => {
      if (beatIndex < plan.beats.length - 1) beatIndex += 1;
      else paused = true;
    }, beat.durationMs || 4200);
    return () => {
      if (timer) clearTimeout(timer);
    };
  });
  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });

  function prevBeat() {
    paused = true;
    beatIndex = Math.max(0, beatIndex - 1);
  }
  function nextBeat() {
    paused = true;
    beatIndex = Math.min(plan.beats.length - 1, beatIndex + 1);
  }

  async function generateTier2Storyboard() {
    const imgSrc = activeImageSource(g);
    if (!imgSrc) {
      statusMsg = 'Connect an Image AI server in Model Setup to render Tier 2 AI storyboards.';
      return;
    }
    rendering = 'storyboard';
    statusMsg = 'Generating character-consistent storyboard frames…';
    try {
      const updated = await renderCutsceneMedia(plan, {
        imageSource: imgSrc,
        onBeatUpdate: (idx, b, tier) => {
          const next = [...plan.beats];
          next[idx] = b;
          plan = { ...plan, tier, beats: next };
        },
      });
      plan = updated;
      statusMsg = 'Tier 2 AI storyboard ready!';
    } catch (err) {
      statusMsg = err instanceof Error ? err.message : 'Storyboard generation failed.';
    } finally {
      rendering = '';
    }
  }

  async function generateTier3Video() {
    const vidSrc = videoSourceFromConfig();
    if (!vidSrc) {
      statusMsg = 'Configure ComfyUI (Wan 2.1 / LTX / AnimateDiff) or Video API in Model Setup first.';
      return;
    }
    rendering = 'video';
    statusMsg = 'Rendering AI video clip (I2V when storyboard art exists)…';
    try {
      const updated = await renderCutsceneMedia(plan, {
        videoSource: vidSrc,
        onBeatUpdate: (idx, b, tier) => {
          const next = [...plan.beats];
          next[idx] = b;
          plan = { ...plan, tier, beats: next };
          beatIndex = idx;
        },
      });
      plan = updated;
      statusMsg = 'Tier 3 AI video clip rendered!';
    } catch (err) {
      statusMsg = err instanceof Error ? err.message : 'Video rendering failed.';
    } finally {
      rendering = '';
    }
  }
</script>

<div class="cs-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="cs-modal" role="dialog" aria-modal="true" aria-label="Cutscene Player">
    <header class="cs-head">
      <div>
        <div class="cs-kicker">
          <span class="cs-tier">Tier {plan.tier} Cutscene</span>
          <span>{plan.locationName}</span>
        </div>
        <h2>{plan.title}</h2>
        <p class="cs-sub">{plan.subtitle}</p>
      </div>
      <button type="button" class="cs-close" onclick={onClose}>Close</button>
    </header>

    {#if beat}
      <div class="cs-stage">
        {#if beat.videoUrl}
          <video class="cs-video" src={beat.videoUrl} autoplay loop playsinline controls>
            <track
              kind="captions"
              srclang="en"
              label="Subtitle"
              src={'data:text/vtt;charset=utf-8,' + encodeURIComponent(`WEBVTT\n\n00:00:00.000 --> 00:02:00.000\n${beat.caption}`)}
            />
          </video>
        {:else if beat.imageUrl}
          <img class={`cs-art cam-${beat.camera}`} src={beat.imageUrl} alt={beat.caption} />
        {:else}
          <div class={`cs-rig-layer cam-${beat.camera}`}>
            <PoseRigCanvas
              pose={BUILTIN_POSES[beat.pose]}
              palette={playerPalette}
              companionPose={beat.companionPose && companionPalette ? BUILTIN_POSES[beat.companionPose] : null}
              {companionPalette}
              playerLabel={g.player.name}
              companionLabel={plan.companionName ?? ''}
              stationBackdrop={plan.backdropUrl ?? null}
              prop="none"
              theater={true}
              accent="#f5b942"
            />
          </div>
        {/if}
        <div class="cs-captions">
          <strong>{beat.caption}</strong>
          <p>{beat.narratorLine}</p>
        </div>
      </div>

      <footer class="cs-foot">
        <div class="cs-nav">
          <button type="button" class="cs-btn" disabled={beatIndex === 0} onclick={prevBeat}>← Prev</button>
          <button type="button" class="cs-btn" onclick={() => (paused = !paused)}>{paused ? 'Play ▶' : 'Pause ❚❚'}</button>
          <button type="button" class="cs-btn" disabled={beatIndex >= plan.beats.length - 1} onclick={nextBeat}>Next →</button>
          <span class="cs-counter">Beat {beatIndex + 1} / {plan.beats.length}</span>
        </div>
        <div class="cs-ai-actions">
          <button
            type="button"
            class="cs-btn accent"
            disabled={!!rendering}
            title={hasImageAi ? 'Generate multi-frame AI storyboard using your character look & OpenPose' : 'Connect Image AI in Model Setup'}
            onclick={() => void generateTier2Storyboard()}
          >
            {rendering === 'storyboard' ? 'Rendering frames…' : 'AI Storyboard'}
          </button>
          <button
            type="button"
            class="cs-btn"
            disabled={!!rendering}
            title={hasVideoAi ? 'Render AI video clip via ComfyUI / Video API' : 'Configure Video AI in Model Setup'}
            onclick={() => void generateTier3Video()}
          >
            {rendering === 'video' ? 'Rendering clip…' : 'AI Video Clip'}
          </button>
        </div>
      </footer>
      <p class="cs-status" role="status">
        {statusMsg ||
          (hasImageAi || hasVideoAi
            ? 'Ready — upgrade this live cutscene with AI frames or video anytime.'
            : 'Offline Tier 1 2D Rig + Ken-Burns active (connect Image/Video AI in Model Setup for Tier 2/3 renders).')}
      </p>
    {/if}
  </div>
</div>

<style>
  .cs-backdrop {
    position: fixed;
    inset: 0;
    background: rgb(6 9 16 / 0.88);
    display: grid;
    place-items: center;
    padding: 1rem;
    z-index: 90;
  }
  .cs-modal {
    width: min(58rem, 96vw);
    max-height: 94dvh;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: 0 28px 72px #000c;
    display: grid;
    gap: 0.75rem;
    padding: 1rem 1.2rem;
    overflow-y: auto;
  }
  .cs-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
  }
  .cs-kicker {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    font-size: 0.72rem;
    color: var(--muted);
  }
  .cs-tier {
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--sodium-dim);
    color: var(--sodium);
    font-weight: 700;
  }
  .cs-head h2 {
    margin: 0.2rem 0 0;
    font-size: var(--t-lg);
  }
  .cs-sub {
    margin: 0.1rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .cs-stage {
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: var(--r-md);
    overflow: hidden;
    border: 1px solid var(--line);
    background: #090e1a;
    display: grid;
    place-items: center;
  }
  .cs-art,
  .cs-video,
  .cs-rig-layer {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .cs-rig-layer {
    display: grid;
    place-items: center;
  }
  .cam-pan-left {
    animation: cs-pan-left 8s ease-in-out infinite alternate;
  }
  .cam-pan-right {
    animation: cs-pan-right 8s ease-in-out infinite alternate;
  }
  .cam-zoom-in {
    animation: cs-zoom-in 8s ease-in-out infinite alternate;
  }
  .cam-wide {
    animation: cs-wide 8s ease-in-out infinite alternate;
  }
  @keyframes cs-pan-left {
    from {
      transform: scale(1.04) translateX(1.5%);
    }
    to {
      transform: scale(1.06) translateX(-1.5%);
    }
  }
  @keyframes cs-pan-right {
    from {
      transform: scale(1.04) translateX(-1.5%);
    }
    to {
      transform: scale(1.06) translateX(1.5%);
    }
  }
  @keyframes cs-zoom-in {
    from {
      transform: scale(1);
    }
    to {
      transform: scale(1.07);
    }
  }
  @keyframes cs-wide {
    from {
      transform: scale(1.04);
    }
    to {
      transform: scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cam-pan-left,
    .cam-pan-right,
    .cam-zoom-in,
    .cam-wide {
      animation: none;
    }
  }
  .cs-captions {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    padding: 1.5rem 1rem 0.75rem;
    background: linear-gradient(transparent, rgb(5 8 15 / 0.9) 38%);
    color: #f8fafc;
  }
  .cs-captions strong {
    display: block;
    font-size: var(--t-sm);
    color: var(--sodium);
  }
  .cs-captions p {
    margin: 0.2rem 0 0;
    font-size: var(--t-sm);
    line-height: 1.4;
  }
  @media (max-width: 640px) {
    .cs-stage {
      aspect-ratio: auto;
      display: grid;
      grid-template-rows: minmax(11rem, auto) auto;
    }
    .cs-captions {
      position: static;
      background: var(--sunken);
      border-top: 1px solid var(--line);
      padding: 0.65rem 0.8rem;
    }
  }
  .cs-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
  }
  .cs-nav,
  .cs-ai-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .cs-counter {
    font-size: var(--t-xs);
    color: var(--muted);
    margin-left: 0.25rem;
  }
  .cs-btn,
  .cs-close {
    min-height: 2.25rem;
    padding: 0.3rem 0.75rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .cs-btn.accent {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  .cs-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .cs-status {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
</style>

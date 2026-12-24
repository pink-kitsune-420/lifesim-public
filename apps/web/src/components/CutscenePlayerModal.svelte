<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    activeEditionAddon,
    activeImageSource,
    buildActivityRoutineCutscene,
    characterRigPaletteOf,
    hydrateCutsceneFromCache,
    isAdultHooksAllowed,
    renderCutsceneMedia,
    renderOpenPosePng,
    videoSourceFromConfig,
    type CutsceneAiSourceMode,
    type CutsceneBeat,
    type CutscenePlan,
    type CutsceneVibeChoice,
    type RigContext,
  } from '@lifesim/bundled';
  import {
    loadCutscenePrefs,
    saveCutscenePrefs,
    shouldAutoRenderCutsceneAi,
    type CutsceneMotionMode,
    type CutsceneVisualMode,
  } from '../lib/cutscene-pregen';
  import { session } from '../lib/session.svelte';
  import type { RigPropKind } from '../lib/world/player-act';
  import PoseRigCanvas from './PoseRigCanvas.svelte';

  let { initialPlan, onClose, onSwitchInstant }: { initialPlan: CutscenePlan; onClose: () => void; onSwitchInstant?: () => void } = $props();

  const initPrefs = loadCutscenePrefs();
  let plan = $state<CutscenePlan>(untrack(() => initialPlan));
  let beatIndex = $state(0);
  let paused = $state(false);
  let rendering = $state<'' | 'storyboard' | 'video'>('');
  let statusMsg = $state('');
  let chosenVibeId = $state<string | null>(null);
  let visualMode = $state<CutsceneVisualMode>(initPrefs.visualMode);
  let motion = $state<CutsceneMotionMode>(initPrefs.motion);
  let aiSourceMode = $state<CutsceneAiSourceMode>(initPrefs.aiSourceMode);
  let autoRenderAi = $state(initPrefs.autoRenderAi !== 'off');
  let renderCtl: AbortController | null = null;

  const g = $derived(session.game!);
  const beat = $derived<CutsceneBeat | undefined>(plan.beats[beatIndex] ?? plan.beats[0]);
  const playerPalette = $derived({
    ...characterRigPaletteOf(g, g.player.id, (plan.outfitContext as RigContext) ?? 'casual', {
      ...(plan.dressState ? { dressState: plan.dressState } : {}),
    }),
    ...(beat?.expression ? { expression: beat.expression } : {}),
  });
  const canToggleDress = $derived.by(() => {
    if (plan.canToggleUncensored) return true;
    const addon = activeEditionAddon(g.player.age);
    return (
      plan.sceneProp === 'shower-booth' && isAdultHooksAllowed(g.player.age) && !!addon?.extraWearModes?.some((m) => m.dressState === 'uncensored')
    );
  });

  function setVisualMode(next: CutsceneVisualMode) {
    visualMode = next;
    saveCutscenePrefs({ visualMode: next });
  }

  function toggleMotion() {
    const next: CutsceneMotionMode = motion === 'steady' ? 'gentle' : 'steady';
    motion = next;
    saveCutscenePrefs({ motion: next });
  }

  async function setAiSource(next: CutsceneAiSourceMode) {
    aiSourceMode = next;
    saveCutscenePrefs({ aiSourceMode: next });
    plan = await hydrateCutsceneFromCache(plan, next);
  }

  function toggleAutoRender(checked: boolean) {
    autoRenderAi = checked;
    saveCutscenePrefs({ autoRenderAi: checked ? 'on' : 'off' });
    if (checked && hasImageAi && !rendering) {
      void runStoryboard('background');
    }
  }

  async function toggleDressState() {
    if (!canToggleDress || rendering) return;
    const nextDress = plan.dressState === 'uncensored' ? 'basewear' : 'uncensored';
    renderCtl?.abort();
    const rebuilt = buildActivityRoutineCutscene(
      g,
      {
        id: plan.activityId ?? plan.id,
        title: plan.title,
        category: 'Self-care',
        sceneProp: plan.sceneProp,
        outfitContext: plan.outfitContext,
        posePair: [plan.beats[0]?.pose ?? 'stand-idle', plan.beats[1]?.pose ?? 'stand-idle'],
      },
      { dressState: nextDress },
    );
    plan = await hydrateCutsceneFromCache({ ...rebuilt, id: plan.id, vibeChoices: plan.vibeChoices }, aiSourceMode);
  }

  function beatSourceBadge(b: CutsceneBeat | undefined): string {
    if (visualMode === 'skeleton-ref') return 'OpenPose 18-Point Reference';
    if (visualMode === 'ai-auto' || rendering === 'storyboard') {
      if (b?.videoUrl) return 'Tier 3 AI Video';
      if (b?.renderSource === 'cached-character') return 'Cached Character AI';
      if (b?.renderSource === 'cached-base') return 'Cached Base-Model';
      if (b?.renderSource === 'character-model') return 'Character AI (Pose-Guided)';
      if (b?.renderSource === 'base-model') return 'Base-Model AI';
      if (b?.renderSource === 'base-model-fallback') return 'Base-Model Backup';
    }
    return 'Instant Steady 2D Rig';
  }

  function pickVibe(choice: CutsceneVibeChoice) {
    if (chosenVibeId) return;
    chosenVibeId = choice.id;
    statusMsg = choice.narration;
    const deltas: Record<string, number> = {};
    const totalFun = (choice.funDelta ?? 0) + (choice.moodDelta ?? 0);
    if (totalFun > 0) deltas['need.fun'] = totalFun;
    if (choice.energyDelta && choice.energyDelta > 0) deltas['need.energy'] = choice.energyDelta;
    if (Object.keys(deltas).length > 0) {
      session.mutate((game) => {
        game.addStats(game.player.id, deltas);
      });
    }
  }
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
  onMount(() => {
    void (async () => {
      const hydrated = await hydrateCutsceneFromCache(plan, aiSourceMode);
      plan = hydrated;
      const missingFrames = hydrated.beats.some((b) => !b.imageUrl);
      if (missingFrames && shouldAutoRenderCutsceneAi({ ...initPrefs, autoRenderAi: autoRenderAi ? 'on' : 'off' }, hasImageAi)) {
        void runStoryboard('background');
      }
    })();
  });

  onDestroy(() => {
    if (timer) clearTimeout(timer);
    renderCtl?.abort();
  });

  function prevBeat() {
    paused = true;
    beatIndex = Math.max(0, beatIndex - 1);
  }
  function nextBeat() {
    paused = true;
    beatIndex = Math.min(plan.beats.length - 1, beatIndex + 1);
  }
  function jumpToBeat(idx: number) {
    paused = true;
    beatIndex = Math.max(0, Math.min(plan.beats.length - 1, idx));
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prevBeat();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      nextBeat();
      return;
    }
    if (e.key === ' ' || e.code === 'Space') {
      const tag = (document.activeElement?.tagName ?? '').toUpperCase();
      if (!['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(tag)) {
        e.preventDefault();
        paused = !paused;
      }
    }
  }

  async function runStoryboard(trigger: 'manual' | 'background' = 'manual') {
    const imgSrc = activeImageSource(g);
    if (!imgSrc) {
      if (trigger === 'manual') statusMsg = 'Connect an Image AI server in Model Setup to render Tier 2 AI storyboards.';
      return;
    }
    renderCtl?.abort();
    renderCtl = new AbortController();
    rendering = 'storyboard';
    if (trigger === 'manual') visualMode = 'ai-auto';
    statusMsg =
      aiSourceMode === 'base-model'
        ? 'Generating Base-Model backup frames…'
        : 'Generating character-consistent storyboard frames (OpenPose → Base-Model fallback)…';
    try {
      const updated = await renderCutsceneMedia(plan, {
        imageSource: imgSrc,
        sourceMode: aiSourceMode,
        allowBaseFallback: true,
        signal: renderCtl.signal,
        onBeatUpdate: (idx, b, tier) => {
          const next = [...plan.beats];
          next[idx] = b;
          plan = { ...plan, tier, beats: next };
        },
      });
      if (!renderCtl.signal.aborted) {
        plan = updated;
        statusMsg = 'AI storyboard cached and ready.';
      }
    } catch (err) {
      if (!renderCtl.signal.aborted && trigger === 'manual') {
        statusMsg = err instanceof Error ? err.message : 'Storyboard generation failed.';
      }
    } finally {
      rendering = '';
    }
  }

  async function generateTier2Storyboard() {
    await runStoryboard('manual');
  }

  async function downloadOpenPoseRef() {
    if (!beat) return;
    const dataUrl = await renderOpenPosePng(BUILTIN_POSES[beat.pose], 512, 512);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `lifesim-pose-${beat.pose}.png`;
    a.click();
    statusMsg = `Downloaded OpenPose 512×512 PNG (${beat.pose}).`;
  }

  async function copyBeatPrompt() {
    if (!beat) return;
    const neg = plan.uncensored ? 'minor, child, teen, underage, juvenile, text, watermark, blurry' : 'text, watermark, blurry, nudity, nsfw';
    const text = `Prompt: ${aiSourceMode === 'base-model' ? beat.basePrompt || beat.prompt : beat.prompt}\nNegative: ${neg}`;
    try {
      await navigator.clipboard?.writeText(text);
      statusMsg = 'Copied AI scene prompt + negative guard to clipboard.';
    } catch {
      statusMsg = text.slice(0, 140);
    }
  }

  async function generateTier3Video() {
    const vidSrc = videoSourceFromConfig();
    if (!vidSrc) {
      statusMsg = 'Configure ComfyUI (Wan 2.1 / LTX / AnimateDiff) or Video API in Model Setup first.';
      return;
    }
    renderCtl?.abort();
    renderCtl = new AbortController();
    rendering = 'video';
    visualMode = 'ai-auto';
    statusMsg = 'Rendering AI video clip (I2V when storyboard art exists)…';
    try {
      const updated = await renderCutsceneMedia(plan, {
        videoSource: vidSrc,
        signal: renderCtl.signal,
        onBeatUpdate: (idx, b, tier) => {
          const next = [...plan.beats];
          next[idx] = b;
          plan = { ...plan, tier, beats: next };
          beatIndex = idx;
        },
      });
      if (!renderCtl.signal.aborted) {
        plan = updated;
        statusMsg = 'Tier 3 AI video clip rendered!';
      }
    } catch (err) {
      if (!renderCtl.signal.aborted) {
        statusMsg = err instanceof Error ? err.message : 'Video rendering failed.';
      }
    } finally {
      rendering = '';
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="cs-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="cs-modal" role="dialog" aria-modal="true" aria-label="Cutscene Player">
    <header class="cs-head">
      <div>
        <div class="cs-kicker">
          <span class="cs-tier">{plan.vignette ? 'Routine Cutscene' : `Tier ${plan.tier} Cutscene`}</span>
          <span>{plan.locationName}</span>
          <span class="cs-source-pill">{beatSourceBadge(beat)}</span>
        </div>
        <h2>{plan.title}</h2>
        <p class="cs-sub">{plan.subtitle}</p>
      </div>
      <button type="button" class="cs-close" aria-label={plan.vignette ? 'Done' : 'Close'} onclick={onClose}>
        {plan.vignette ? 'Done' : 'Close'}
      </button>
    </header>

    <div class="cs-toolbar" role="toolbar" aria-label="Cutscene visual controls">
      <div class="cs-seg" role="group" aria-label="Cutscene display mode">
        <button type="button" class:on={visualMode === 'rig-2d'} onclick={() => setVisualMode('rig-2d')}>2D Rig</button>
        <button type="button" class:on={visualMode === 'skeleton-ref'} onclick={() => setVisualMode('skeleton-ref')}>2D Skeleton</button>
        <button type="button" class:on={visualMode === 'ai-auto'} onclick={() => setVisualMode('ai-auto')}>AI Cutscene</button>
      </div>
      <button type="button" class="cs-pill-btn" onclick={toggleMotion} title="Switch between rock-steady framing and subtle drift on AI images">
        Motion: {motion === 'steady' ? 'Steady' : 'Gentle'}
      </button>
      {#if canToggleDress}
        <button type="button" class="cs-pill-btn" disabled={!!rendering} onclick={() => void toggleDressState()}>
          {plan.dressState === 'uncensored' ? 'Show Basewear' : 'Show Figure (18+)'}
        </button>
      {/if}
    </div>

    {#if beat}
      <div class="cs-stage">
        {#if visualMode === 'ai-auto' && beat.videoUrl}
          <video class="cs-video" src={beat.videoUrl} autoplay loop playsinline controls>
            <track
              kind="captions"
              srclang="en"
              label="Subtitle"
              src={'data:text/vtt;charset=utf-8,' + encodeURIComponent(`WEBVTT\n\n00:00:00.000 --> 00:02:00.000\n${beat.caption}`)}
            />
          </video>
        {:else if visualMode === 'ai-auto' && beat.imageUrl}
          <img class="cs-art" class:cam-gentle={motion === 'gentle'} src={beat.imageUrl} alt={beat.caption} />
        {:else}
          {#key `${beatIndex}:${visualMode}:${plan.dressState}`}
            <div class="cs-rig-layer" class:cs-mood-backdrop={!plan.backdropUrl}>
              <PoseRigCanvas
                pose={BUILTIN_POSES[beat.pose]}
                palette={playerPalette}
                companionPose={beat.companionPose && companionPalette ? BUILTIN_POSES[beat.companionPose] : null}
                {companionPalette}
                playerLabel={g.player.name}
                companionLabel={plan.companionName ?? ''}
                stationBackdrop={plan.backdropUrl ?? null}
                prop={(plan.sceneProp as RigPropKind) ?? 'none'}
                showSkeleton={visualMode === 'skeleton-ref'}
                usePuppet2D={visualMode === 'rig-2d'}
                actorAge={g.player.age}
                companionAge={companionPalette?.age}
                choreographyGraphId={(beat as { choreographyGraphId?: string }).choreographyGraphId ??
                  (plan as { choreographyGraphId?: string }).choreographyGraphId ??
                  null}
                theater={true}
                accent="#f5b942"
              />
              {#if plan.sceneProp === 'shower-booth'}
                <div class="cs-steam-veil" aria-hidden="true"></div>
              {/if}
            </div>
          {/key}
        {/if}
        {#key beatIndex}
          <div class="cs-captions">
            <strong>{beat.caption}</strong>
            <p>{beat.narratorLine}</p>
          </div>
        {/key}
      </div>

      {#if plan.beats.length > 1}
        <div class="cs-beats" role="group" aria-label="Cutscene beats">
          {#each plan.beats as b, idx (b.id ?? idx)}
            <button
              type="button"
              class="cs-beat-step"
              class:done={idx < beatIndex}
              class:active={idx === beatIndex}
              aria-label={`Beat ${idx + 1}: ${b.caption}`}
              aria-current={idx === beatIndex ? 'step' : undefined}
              onclick={() => jumpToBeat(idx)}
            ></button>
          {/each}
        </div>
      {/if}

      {#if plan.vibeChoices?.length}
        <div class="cs-vibe-row" role="group" aria-label="Routine vibe choices">
          <span class="cs-vibe-lbl">Vibe:</span>
          {#each plan.vibeChoices as choice (choice.id)}
            <button
              type="button"
              class="cs-vibe-chip"
              class:picked={chosenVibeId === choice.id}
              disabled={!!chosenVibeId && chosenVibeId !== choice.id}
              onclick={() => pickVibe(choice)}
            >
              <span>{choice.label}</span>
              <small>{choice.effectHint}</small>
            </button>
          {/each}
        </div>
      {/if}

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
          {#if onSwitchInstant}
            <button type="button" class="cs-btn" title="Run instantly without opening this cutscene" onclick={onSwitchInstant}>
              Use Instant next time
            </button>
          {/if}
        </div>
      </footer>
      <details class="cs-ref-panel">
        <summary>AI Reference, Source &amp; Cache</summary>
        <div class="cs-ref-body">
          <label class="cs-ref-field">
            <span>AI Cutscene Source</span>
            <select value={aiSourceMode} onchange={(e) => void setAiSource(e.currentTarget.value as CutsceneAiSourceMode)}>
              <option value="character-model">Character Model (Pose-Guided + Fallback)</option>
              <option value="base-model">Base Model (Backup Pack)</option>
            </select>
          </label>
          <label class="cs-ref-check">
            <input type="checkbox" checked={autoRenderAi} onchange={(e) => toggleAutoRender(e.currentTarget.checked)} />
            <span>Auto-render AI frames when server is connected</span>
          </label>
          <div class="cs-ref-btns">
            <button type="button" class="cs-btn" onclick={() => void downloadOpenPoseRef()}>Download OpenPose PNG</button>
            <button type="button" class="cs-btn" onclick={() => void copyBeatPrompt()}>Copy Prompt</button>
          </div>
        </div>
      </details>

      <p class="cs-status" role="status">
        {statusMsg ||
          (hasImageAi || hasVideoAi
            ? 'Steady 2D Rig ready — cached AI frames & Base-Model backups load automatically.'
            : 'Steady Offline 2D Rig & 18-point OpenPose reference active (connect Image/Video AI in Model Setup for AI renders).')}
      </p>
    {/if}
  </div>
</div>

<style>
  .cs-backdrop {
    position: fixed;
    inset: 0;
    background: var(--modal-backdrop, rgb(6 9 16 / 0.88));
    display: grid;
    place-items: center;
    padding: 1rem;
    z-index: var(--z-cutscene);
  }
  .cs-modal {
    width: min(56rem, 96vw);
    max-height: 94dvh;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--modal-shadow, 0 28px 72px #000c);
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding: 0.95rem 1.15rem;
    overflow-y: auto;
  }
  .cs-modal > * {
    flex: none;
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
  .cs-source-pill {
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-weight: 600;
  }
  .cs-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  .cs-seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    overflow: hidden;
    background: var(--sunken);
  }
  .cs-seg button {
    min-height: 2.2rem;
    padding: 0.25rem 0.65rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .cs-seg button.on {
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  .cs-pill-btn {
    min-height: 2.2rem;
    padding: 0.25rem 0.65rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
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
    width: 100%;
    height: min(46dvh, 22rem);
    min-height: 14rem;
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
    animation: cs-beat-fade 180ms ease-out;
  }
  .cs-mood-backdrop {
    background: radial-gradient(circle at 50% 34%, rgb(240 164 58 / 0.16), rgb(15 23 42 / 0.92) 70%);
  }
  .cam-gentle {
    animation: cs-gentle-drift 9s ease-out 1 forwards;
  }
  @keyframes cs-beat-fade {
    from {
      opacity: 0.6;
    }
    to {
      opacity: 1;
    }
  }
  @keyframes cs-gentle-drift {
    from {
      transform: scale(1);
    }
    to {
      transform: scale(1.03);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cam-gentle,
    .cs-rig-layer,
    .cs-captions {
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
    animation: cs-caption-fade 220ms ease-out;
  }
  @keyframes cs-caption-fade {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .cs-beats {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 0.35rem;
  }
  .cs-beat-step {
    height: 0.42rem;
    min-height: 0.42rem;
    padding: 0;
    border: 0;
    border-radius: var(--r-pill, 999px);
    background: var(--line);
    cursor: pointer;
    transition: background-color 140ms ease;
  }
  .cs-beat-step.done {
    background: color-mix(in srgb, var(--sodium) 55%, var(--line));
  }
  .cs-beat-step.active {
    background: var(--sodium);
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
      height: auto;
      min-height: 0;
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
    min-height: 2.4rem;
    padding: 0.35rem 0.8rem;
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
  .cs-ref-panel {
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--sunken);
    padding: 0.45rem 0.7rem;
    font-size: var(--t-xs);
  }
  .cs-ref-panel summary {
    cursor: pointer;
    font-weight: 600;
    color: var(--muted);
  }
  .cs-ref-body {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.65rem;
    margin-top: 0.55rem;
  }
  .cs-ref-field {
    display: grid;
    gap: 0.2rem;
    color: var(--muted);
  }
  .cs-ref-field select {
    min-height: 2.2rem;
    padding: 0.25rem 0.5rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
  }
  .cs-ref-check {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--paper);
    cursor: pointer;
  }
  .cs-ref-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .cs-steam-veil {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      radial-gradient(circle at 28% 36%, rgb(226 232 240 / 0.16), transparent 46%),
      radial-gradient(circle at 72% 48%, rgb(241 245 249 / 0.14), transparent 52%), linear-gradient(to top, rgb(203 213 225 / 0.18), transparent 45%);
    animation: cs-steam 4.5s ease-in-out infinite alternate;
  }
  @keyframes cs-steam {
    from {
      opacity: 0.65;
      transform: translateY(2px);
    }
    to {
      opacity: 0.95;
      transform: translateY(-4px);
    }
  }
  .cs-vibe-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .cs-vibe-lbl {
    font-size: var(--t-xs);
    color: var(--muted);
    font-weight: 700;
    margin-right: 0.15rem;
  }
  .cs-vibe-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 2.15rem;
    padding: 0.22rem 0.65rem;
    border-radius: var(--r-pill, 999px);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 600;
    cursor: pointer;
  }
  .cs-vibe-chip small {
    color: var(--sodium);
    font-size: 0.7rem;
    font-weight: 700;
  }
  .cs-vibe-chip:hover:enabled {
    border-color: var(--sodium);
  }
  .cs-vibe-chip.picked {
    border-color: var(--good);
    background: color-mix(in srgb, var(--good) 16%, var(--raised));
  }
  .cs-vibe-chip:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>

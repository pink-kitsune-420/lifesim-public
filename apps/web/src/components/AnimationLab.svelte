<script lang="ts">
  import { BUILTIN_POSES, rigPaletteFromVisualSpec } from '@lifesim/bundled';
  import type { OralAnimationInput } from '../lib/rig3d';
  import OralAnimationControls from './OralAnimationControls.svelte';
  import StudioStage3D from './StudioStage3D.svelte';

  const palette = rigPaletteFromVisualSpec({ expression: 'calm' }, { actorId: 'animation-lab', expression: 'calm' });
  const pose = BUILTIN_POSES['squat-stand'];
  let oralState = $state<OralAnimationInput>({ mode: 'auto' });
</script>

<main class="animation-lab">
  <header>
    <div>
      <a
        href="./"
        onclick={(event) => {
          event.preventDefault();
          window.location.hash = '';
        }}
      >
        ← Back to LifeSim
      </a>
      <h1>Animation Lab</h1>
      <p>Inspect live mouth, jaw, lip, tongue, throat, straw, and popsicle poses without starting a game.</p>
    </div>
    <span class="live-badge">Live 3D</span>
  </header>

  <div class="lab-layout">
    <section class="preview" aria-label="Animation preview">
      <StudioStage3D {palette} {pose} cameraMode="mouth" {oralState} initialYawDeg={0} initialZoom={1.05} />
      <p>Drag to orbit, scroll to zoom, or use the view buttons. The initial view is a front-facing mouth close-up.</p>
    </section>

    <section class="controls" aria-label="Animation controls">
      <h2>Test animations</h2>
      <p>Choose a pose, then adjust its sliders. Manual tongue or lip adjustments release the popsicle.</p>
      <OralAnimationControls {oralState} onOralStateChange={(next) => (oralState = next)} />
    </section>
  </div>
</main>

<style>
  .animation-lab {
    width: min(1180px, 100%);
    min-height: 100dvh;
    margin: 0 auto;
    padding: clamp(1rem, 3vw, 2rem);
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.25rem;
  }
  h1,
  h2,
  p {
    margin-top: 0;
  }
  h1 {
    margin: 0.4rem 0;
    font-size: clamp(1.7rem, 4vw, 2.4rem);
  }
  h2 {
    margin-bottom: 0.5rem;
    font-size: var(--t-lg);
  }
  p {
    color: var(--muted);
    line-height: 1.5;
  }
  a {
    color: var(--sodium);
  }
  .live-badge {
    flex: none;
    padding: 0.3rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    color: var(--sodium);
    font-size: var(--t-sm);
  }
  .lab-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(19rem, 0.85fr);
    gap: 1rem;
    align-items: start;
  }
  .preview,
  .controls {
    padding: 1rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
  }
  .preview > p {
    margin: 0.75rem 0 0;
    font-size: var(--t-sm);
  }
  .preview :global(.rig3d-viewport) {
    height: min(66dvh, 40rem);
  }
  .controls > p {
    font-size: var(--t-sm);
  }
  @media (max-width: 820px) {
    .lab-layout {
      grid-template-columns: 1fr;
    }
    .preview :global(.rig3d-viewport) {
      height: min(52dvh, 30rem);
    }
  }
</style>

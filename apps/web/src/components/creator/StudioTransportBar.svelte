<script lang="ts">
  let {
    playing = $bindable(false),
    loop = $bindable(true),
    frame = $bindable(0),
    frames = 120,
    fps = $bindable(30),
    cadence = $bindable<'auto' | 'smooth' | 'on-2s' | 'on-3s'>('auto'),
    easing = $bindable<'smooth' | 'linear' | 'cut'>('smooth'),
    compact = false,
    onStep,
  }: {
    playing?: boolean;
    loop?: boolean;
    frame?: number;
    frames?: number;
    fps?: number;
    cadence?: 'auto' | 'smooth' | 'on-2s' | 'on-3s';
    easing?: 'smooth' | 'linear' | 'cut';
    compact?: boolean;
    onStep?: (delta: number) => void;
  } = $props();

  const maxFrame = $derived(Math.max(1, frames - 1));
  const sec = $derived((frame / Math.max(1, fps)).toFixed(2));
  const totalSec = $derived((frames / Math.max(1, fps)).toFixed(2));

  function step(delta: number) {
    playing = false;
    frame = Math.max(0, Math.min(maxFrame, frame + delta));
    onStep?.(delta);
  }
</script>

<div class="stb" class:compact data-testid="studio-transport-bar" role="group" aria-label="Playback and timeline controls">
  <div class="stb-btns">
    <button type="button" class="stb-btn" aria-label="Previous frame" onclick={() => step(-1)}>‹</button>
    <button
      type="button"
      class="stb-btn primary"
      data-testid="transport-play-btn"
      aria-label={playing ? 'Pause' : 'Play'}
      onclick={() => {
        if (!playing && frame >= maxFrame) frame = 0;
        playing = !playing;
      }}
    >
      {playing ? 'Pause' : 'Play'}
    </button>
    <button type="button" class="stb-btn" aria-label="Next frame" onclick={() => step(1)}>›</button>
    <label class="stb-check"><input type="checkbox" bind:checked={loop} />Loop</label>
  </div>

  <div class="stb-scrub">
    <input type="range" min="0" max={maxFrame} step="1" aria-label="Timeline playhead" bind:value={frame} oninput={() => (playing = false)} />
    <span class="stb-time">{Math.round(frame) + 1}/{frames} · {sec}s/{totalSec}s</span>
  </div>

  {#if !compact}
    <div class="stb-meta">
      <label>
        FPS
        <select aria-label="Frame rate" bind:value={fps}>
          <option value={12}>12</option>
          <option value={24}>24</option>
          <option value={30}>30</option>
          <option value={60}>60</option>
        </select>
      </label>
      <label>
        Cadence
        <select aria-label="Motion cadence" bind:value={cadence}>
          <option value="auto">Auto</option>
          <option value="smooth">Smooth</option>
          <option value="on-2s">On 2s</option>
          <option value="on-3s">On 3s</option>
        </select>
      </label>
      <label>
        Easing
        <select aria-label="Keyframe easing" bind:value={easing}>
          <option value="smooth">Smooth</option>
          <option value="linear">Linear</option>
          <option value="cut">Cut</option>
        </select>
      </label>
    </div>
  {/if}
</div>

<style>
  .stb {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 10px;
    background: #141821;
    border: 1px solid #2b3446;
    border-radius: 10px;
    color: #f4f1ea;
    min-width: 0;
    box-sizing: border-box;
  }
  .stb-btns {
    display: flex;
    align-items: center;
    gap: 5px;
  }
  .stb-btn {
    background: #1f2635;
    color: #f4f1ea;
    border: 1px solid #354159;
    border-radius: 7px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    min-height: 32px;
  }
  .stb-btn.primary {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
    min-width: 58px;
  }
  .stb-check {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: #cbd5e1;
    cursor: pointer;
  }
  .stb-scrub {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 200px;
    min-width: 0;
  }
  .stb-scrub input[type='range'] {
    flex: 1 1 auto;
    min-width: 80px;
    accent-color: #ffb64d;
  }
  .stb-time {
    font:
      600 11px/1 ui-monospace,
      monospace;
    color: #b7c3d8;
    white-space: nowrap;
  }
  .stb-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .stb-meta label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #9aa8bf;
  }
  .stb-meta select {
    background: #1d2330;
    color: #f4f1ea;
    border: 1px solid #334057;
    border-radius: 6px;
    padding: 4px 6px;
    font-size: 11px;
  }
</style>

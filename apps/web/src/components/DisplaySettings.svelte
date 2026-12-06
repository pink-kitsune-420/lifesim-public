<script lang="ts">
  import { session } from '../lib/session.svelte';
  import { applyDisplay, loadDisplay, saveDisplay, type Display } from '../lib/display';

  // T-1802: text size, contrast and motion, for every game in this browser; a change shows at once.
  let d = $state<Display>(loadDisplay());
  function set<K extends keyof Display>(k: K, v: Display[K]) {
    d = { ...d, [k]: v };
    saveDisplay(d);
    applyDisplay(d);
  }
</script>

<div class="display">
  <label>
    <span>Artwork</span><select
      value={session.hidePictures ? 'hidden' : 'show'}
      onchange={(e) => session.setPicturesHidden(e.currentTarget.value === 'hidden')}
    >
      <option value="show">Show available pictures</option><option value="hidden">Hide pictures</option>
    </select>
  </label>
  <label>
    <span>Text size</span>
    <select value={d.text} onchange={(e) => set('text', e.currentTarget.value as Display['text'])}>
      <option value="normal">Normal</option>
      <option value="large">Large</option>
      <option value="larger">Larger</option>
    </select>
  </label>
  <label>
    <span>Contrast</span>
    <select value={d.contrast} onchange={(e) => set('contrast', e.currentTarget.value as Display['contrast'])}>
      <option value="normal">Normal</option>
      <option value="high">High</option>
    </select>
  </label>
  <label>
    <span>Motion</span>
    <select value={d.motion} onchange={(e) => set('motion', e.currentTarget.value as Display['motion'])}>
      <option value="system">As the device says</option>
      <option value="reduce">Reduced: no sliding or fading</option>
    </select>
  </label>
</div>

<style>
  .display {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.25rem;
    margin: 0.5rem 0 0.75rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  select {
    min-height: 2.25rem;
    padding: 0 0.5rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
  }
</style>

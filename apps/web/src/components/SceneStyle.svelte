<script lang="ts">
  import { styleLibrary, styleModules, moduleFrom, readStylePack, techniques, fromSetting, type StylePack } from '@lifesim/images';
  import { artStyleSettingOf } from '@lifesim/bundled';
  import SceneModel from './SceneModel.svelte';
  import { session } from '../lib/session.svelte';
  import { download } from '../lib/scene2d/export';
  let {
    actor = false,
    vector = true,
    pack = $bindable(),
    split = $bindable(),
    done,
    revert,
  }: { actor?: boolean; vector?: boolean; pack: StylePack; split: number; done: () => void; revert: () => void } = $props();
  let file: HTMLInputElement;
  let note = $state('');
  const library = styleLibrary();
  const groups = Object.keys(styleModules) as (keyof typeof styleModules)[];
  let r = $derived(pack.render),
    fx = $derived(pack.finish);
  function saveStyle() {
    try {
      const clean = readStylePack(pack);
      download(new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' }), 'lifesim.style.json');
      note = 'Saved the style without artwork or scene data.';
    } catch (e) {
      note = (e as Error).message;
    }
  }
  async function loadStyle() {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      if (chosen.size > 32000) throw Error('Style files must be under 32 KB.');
      pack = readStylePack(JSON.parse(await chosen.text()));
      note = 'Loaded ' + pack.label + '. Check the AI prompts before generating.';
    } catch {
      note = 'Could not load this style. Choose a valid LifeSim style JSON file under 32 KB.';
    }
  }
  function source(group: keyof typeof styleModules) {
    return library.find((s) => styleModules[group].every((k) => s.render[k] === r[k]))?.label ?? '';
  }
</script>

<div class="workshop">
  <div class="pair"><button onclick={revert}>Revert</button><button class="done" onclick={done}>Done</button></div>
  <label>Compare with opening frame<input type="range" min="0" max="100" aria-label="Before and after" bind:value={split} /></label>
  {#if vector}<details class="design">
      <summary>Character proportions</summary>
      <small>
        {actor ? 'Only this character’s illustrated modes change.' : 'Applies to illustrated actors that follow the scene.'} Select Portrait above the stage
        for a closer look.
      </small>
      <SceneModel bind:value={pack.shape} fine />
    </details>{/if}
  <label>
    Style name<input
      maxlength="60"
      value={pack.label}
      onchange={(e) => (e.currentTarget.value = pack.label = e.currentTarget.value.trim() || 'My style')}
    />
  </label>
  <input type="file" hidden bind:this={file} accept=".json" aria-label="Style file" onchange={loadStyle} />
  <div class="pair"><button onclick={() => file.click()}>Load style</button><button onclick={saveStyle}>Save style</button></div>
  {#if note}<small role="status">{note}</small>{/if}
  <label>
    Finish<select aria-label="Finish" bind:value={fx.technique}>
      {#each techniques as t}<option value={t}>{t}</option>{/each}
    </select>
  </label>
  {#if fx.technique === 'pixel'}
    <label>
      Finish pixel size<select
        aria-label="Finish pixel size"
        value={fx.pixelSize}
        onchange={(e) => (fx.pixelSize = Number(e.currentTarget.value) as typeof fx.pixelSize)}
      >
        <option value={1}>Native · 1 px</option>
        <option value={2}>Fine · 2 px</option>
        <option value={3}>Classic · 3 px</option>
        <option value={4}>Chunky · 4 px</option>
      </select>
    </label>
  {/if}
  {#if fx.technique !== 'original'}
    <label>Strength · {Math.round(fx.strength * 100)}%<input type="range" min="0" max="1" step=".01" bind:value={fx.strength} /></label>
    {#if !actor}<label class="check"><input type="checkbox" bind:checked={fx.includeBackdrop} />Include backdrop</label>{/if}
  {/if}
  <div class="colors">
    <label>Ink<input type="color" bind:value={r.lineColor} /></label>
    <label>Rim<input type="color" bind:value={r.rimColor} /></label>
    <label>Paper<input type="color" bind:value={fx.paper} /></label>
  </div>
  <h3>Mix from other styles</h3>
  {#each groups as group}
    <label class="mix">
      {group}<select
        aria-label={group + ' source'}
        value={source(group)}
        onchange={(e) => {
          const s = library.find((s) => s.label === e.currentTarget.value);
          if (s) moduleFrom(pack, group, s);
        }}
      >
        <option disabled value="">Custom</option>
        {#each library as s}<option value={s.label}>{s.label}</option>{/each}
      </select>
    </label>
  {/each}
  <small>Each source copies only that group. Face and hair detail is most visible on illustrated actors.</small>
  <details>
    <summary>Fine adjustments</summary>
    <label class="check"><input type="checkbox" bind:checked={r.cel} />Cel shading</label>
    {#each [['line', 'Line weight', 0, 2], ['shading', 'Shadow', 0, 1], ['rimLight', 'Rim light', 0, 1], ['eyeScale', 'Eye size', 0.8, 1.5], ['hairSheen', 'Hair sheen', 0, 1], ['blush', 'Blush', 0, 1], ['saturation', 'Saturation', 0.7, 1.25], ['warmth', 'Warmth', -0.3, 0.3], ['texture', 'Texture', 0, 1]] as const as [key, label, min, max]}
      <label>{label} · {r[key].toFixed(2)}<input type="range" aria-label={label} {min} {max} step=".01" bind:value={r[key]} /></label>
    {/each}
  </details>
  <details>
    <summary>AI art prompts</summary>
    <small>These words accompany new image requests. Check imported styles before sending.</small>
    {#each ['positive', 'negative'] as const as k}
      <label>
        {k === 'positive' ? 'Visual direction' : 'Avoid when supported'}<textarea
          rows="5"
          maxlength="400"
          value={pack.ai[k]}
          onchange={(e) => (e.currentTarget.value = pack.ai[k] = e.currentTarget.value.trim() || pack.ai[k])}></textarea>
      </label>
    {/each}
  </details>
  <button onclick={() => (pack = fromSetting(artStyleSettingOf(session.game)))}>Use LifeSim settings</button>
</div>

<style>
  .workshop button,
  .workshop summary {
    background: #273543;
    border: 1px solid #405263;
    font-size: 13px;
    color: #dfeaf4;
    padding: 7px;
  }
  .workshop button.done {
    background: #92e5ce;
    color: #102e2c;
  }
  .workshop button,
  .workshop summary {
    width: 100%;
  }
  .workshop .pair,
  .workshop small,
  .workshop summary {
    margin-bottom: 12px;
  }
  .workshop .mix {
    grid-template-columns: 55px minmax(0, 1fr);
    align-items: center;
    margin-bottom: 7px;
  }
  .workshop .mix select {
    font-size: 13px;
    padding: 6px;
  }
  .workshop details {
    margin: 4px 0;
  }
  textarea {
    background: #101820;
    color: white;
    max-width: 100%;
    border-radius: 6px;
    padding: 7px;
    font: inherit;
    border: 1px solid #405263;
  }
</style>

<script lang="ts">
  import {
    CHARACTER_ART_STYLE_OPTIONS,
    artStylePresets,
    artStyleSettingOf,
    characterDesignsOf,
    characterPortraitSvg,
    characterStyleOf,
    chibiPresetsOf,
    resolveArtStyle,
    setCharacterStyle,
    setWorldCastStyle,
    worldCastStyleOf,
    type ArtStyleId,
    type ArtStyleRender,
    type ArtStyleSetting,
    type CharacterVisualSpec,
  } from '@lifesim/bundled';
  import FigurePicker from './FigurePicker.svelte';
  import CharacterDesigner from './CharacterDesigner.svelte';
  import { chooseArtStyle, currentArtStyle, lifeHasOwnArtStyle } from '../lib/art-style.svelte';
  import { session } from '../lib/session.svelte';
  import { listRenderStyles, renderStyleIdFromArtSetting, renderStyleToArtSetting } from '../lib/rig3d/render-styles';

  import { fromSetting, packSetting, readStylePack, styleLibrary } from '@lifesim/images';
  const studioLooks = styleLibrary().filter((s) => s.finish.technique !== 'original');
  let styleMessage = $state('');
  async function importLook(el: HTMLInputElement) {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    try {
      if (file.size > 32000) throw Error();
      const pack = readStylePack(JSON.parse(await file.text()));
      chooseArtStyle(packSetting(pack));
      styleMessage = 'Applied ' + pack.label + '.';
    } catch {
      styleMessage = 'Choose a valid LifeSim style file under 32 KB.';
    }
  }
  function saveLook() {
    const pack = fromSetting(setting);
    const url = URL.createObjectURL(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lifesim.style.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // One picker for Settings and the Character Wizard: five presets plus a custom style built on one of them.
  let {
    compact = false,
    sample = undefined,
  }: {
    compact?: boolean;
    /** Look shown in the live sample (the wizard passes the character being made). */
    sample?: Partial<CharacterVisualSpec>;
  } = $props();

  const presets = artStylePresets();
  const unifiedStyles = $derived(listRenderStyles());
  const active = $derived(currentArtStyle());
  const setting = $derived.by(() => {
    void session.version;
    void active;
    return artStyleSettingOf(session.game);
  });
  const selectedId = $derived(setting.id === 'custom' ? 'custom' : renderStyleIdFromArtSetting(setting));
  const ownStyle = $derived(lifeHasOwnArtStyle());
  const castStyle = $derived.by(() => {
    void session.version;
    return worldCastStyleOf(session.game);
  });
  const chibiCustomPresets = $derived(
    session.game ? chibiPresetsOf(session.game.content).filter((p) => p.id !== 'rounded' && p.id !== 'compact') : [],
  );
  const designCustomPresets = $derived(session.game ? characterDesignsOf(session.game.content) : []);
  const stylePeople = $derived.by(() => {
    void session.version;
    const g = session.game;
    if (!g) return [];
    const me = g.player.id;
    if (session.shared) return [{ id: me, name: `${g.player.name} (you)` }];
    const known = Object.values(g.world.characters)
      .filter((c) => c.id === me || g.rel(me, c.id).flags.knowsName)
      .map((c) => ({ id: c.id, name: c.id === me ? `${c.name} (you)` : c.name }));
    return known;
  });
  let selectedStyleWho = $state<string>('');
  const activeStyleWho = $derived(
    selectedStyleWho && stylePeople.some((p) => p.id === selectedStyleWho) ? selectedStyleWho : (stylePeople[0]?.id ?? ''),
  );
  const activeCharStyle = $derived.by(() => {
    void session.version;
    return session.game && activeStyleWho ? characterStyleOf(session.game, activeStyleWho) : null;
  });
  function updateWorldCast(val: string) {
    if (!session.game) return;
    session.mutate((g) => setWorldCastStyle(g, val));
  }
  function updateCharStyle(patch: { figure?: string; artStyle?: string }) {
    if (!session.game || !activeStyleWho) return;
    const cur = characterStyleOf(session.game, activeStyleWho) ?? {};
    const next: { figure?: string; artStyle?: string } = { ...cur };
    if ('figure' in patch) {
      if (patch.figure) next.figure = patch.figure;
      else delete next.figure;
    }
    if ('artStyle' in patch) {
      if (patch.artStyle) next.artStyle = patch.artStyle;
      else delete next.artStyle;
    }
    session.mutate((g) => setCharacterStyle(g, activeStyleWho, next.figure || next.artStyle ? next : null));
  }
  const preview = $derived(
    characterPortraitSvg(sample ?? { hairStyle: 'wavy', hairColor: 'chestnut', expression: 'warm' }, 'style-sample', undefined, active),
  );

  type Knob = { key: keyof ArtStyleRender; label: string; min: number; max: number; step: number };
  const knobs: Knob[] = [
    { key: 'eyeScale', label: 'Eye size', min: 0.8, max: 1.5, step: 0.02 },
    { key: 'shading', label: 'Shading', min: 0, max: 1, step: 0.05 },
    { key: 'line', label: 'Line weight', min: 0, max: 2, step: 0.05 },
    { key: 'rimLight', label: 'Rim light', min: 0, max: 1, step: 0.05 },
    { key: 'hairSheen', label: 'Hair sheen', min: 0, max: 1, step: 0.05 },
    { key: 'blush', label: 'Blush warmth', min: 0, max: 1, step: 0.05 },
    { key: 'texture', label: 'Paper grain', min: 0, max: 1, step: 0.05 },
    { key: 'warmth', label: 'Warmth', min: -0.3, max: 0.3, step: 0.02 },
    { key: 'saturation', label: 'Saturation', min: 0.7, max: 1.25, step: 0.01 },
  ];

  function pick(id: string) {
    const studio = studioLooks.find((s) => s.label === id);
    if (studio) {
      chooseArtStyle(packSetting(studio));
      return;
    }
    if (id === 'custom') {
      const base = setting.id === 'custom' ? (setting.custom?.base ?? 'semi-realistic-anime') : (setting.id as Exclude<ArtStyleId, 'custom'>);
      chooseArtStyle({ id: 'custom', custom: { base, render: { ...resolveArtStyle(base).render } } });
    } else if (unifiedStyles.some((s) => s.id === id)) {
      chooseArtStyle(renderStyleToArtSetting(id));
    } else {
      chooseArtStyle({ id: id as ArtStyleId });
    }
  }

  function tweak(key: keyof ArtStyleRender, value: number | boolean | string) {
    const base = setting.id === 'custom' ? (setting.custom?.base ?? 'semi-realistic-anime') : (setting.id as Exclude<ArtStyleId, 'custom'>);
    const cur: ArtStyleSetting = setting.id === 'custom' ? setting : { id: 'custom', custom: { base, render: { ...resolveArtStyle(base).render } } };
    chooseArtStyle({ id: 'custom', custom: { ...cur.custom, base, render: { ...(cur.custom?.render ?? {}), [key]: value } } });
  }

  function rebase(base: string) {
    const b = base as Exclude<ArtStyleId, 'custom'>;
    chooseArtStyle({ id: 'custom', custom: { base: b, render: { ...resolveArtStyle(b).render } } });
  }
</script>

<div class="art-style" class:compact data-testid="art-style-picker">
  <img class="sample" src={preview} alt={`Sample portrait in the ${active.label} style`} width="64" height="64" />
  <div class="body">
    <div class="row-head">
      <label class="row">
        <span>Art style</span>
        <select value={selectedId} onchange={(e) => pick(e.currentTarget.value)} data-testid="art-style-select">
          {#each unifiedStyles as rs (rs.id)}
            <option value={rs.id}>{rs.label}</option>
          {/each}
          <optgroup label="Studio styles">
            {#each studioLooks as s}<option value={s.label}>{s.label}</option>{/each}
          </optgroup>
          <option value="custom">{setting.id === 'custom' ? active.label : 'Custom…'}</option>
        </select>
      </label>
      <button
        type="button"
        class="customize-btn"
        class:on={setting.id === 'custom'}
        onclick={() => (setting.id === 'custom' ? pick(setting.custom?.base ?? 'semi-realistic-anime') : pick('custom'))}
      >
        {setting.id === 'custom' ? 'Reset preset' : 'Customize'}
      </button>
    </div>
    {#if !compact}
      <p class="hint">
        {active.description}
        {#if session.game}
          {ownStyle ? 'Saved with this life.' : 'Applies to every life on this device.'}
        {/if}
      </p>
      <FigurePicker hints />
      {#if session.game}
        <label class="row cast-row">
          <span>Universe cast style</span>
          <select value={castStyle} onchange={(e) => updateWorldCast(e.currentTarget.value)} data-testid="cast-style-select">
            <option value="match-art">Follow art style (default)</option>
            <option value="regular">Regular proportions</option>
            <option value="chibi-rounded">Chibi · Rounded</option>
            <option value="chibi-compact">Chibi · Compact</option>
            {#each chibiCustomPresets as cp (cp.id)}
              <option value={cp.id}>{cp.label}</option>
            {/each}
            {#each designCustomPresets as dp (dp.id)}
              <option value={dp.id}>{dp.label} (design)</option>
            {/each}
          </select>
        </label>
        <details class="interdim-box" data-testid="character-style-details">
          <summary>Character style (interdimensional)</summary>
          <p class="hint">Give any character their own figure style and art/shading look — they keep it across worlds and visits.</p>
          <div class="knobs">
            {#if stylePeople.length > 1}
              <label class="knob">
                <span>Character</span>
                <select value={activeStyleWho} onchange={(e) => (selectedStyleWho = e.currentTarget.value)} data-testid="char-style-who">
                  {#each stylePeople as person (person.id)}
                    <option value={person.id}>{person.name}</option>
                  {/each}
                </select>
              </label>
            {/if}
            <label class="knob">
              <span>Figure style</span>
              <select
                value={activeCharStyle?.figure ?? ''}
                onchange={(e) => updateCharStyle({ figure: e.currentTarget.value })}
                data-testid="char-style-figure"
              >
                <option value="">Follow universe</option>
                <option value="regular">Regular proportions</option>
                <option value="chibi-rounded">Chibi · Rounded</option>
                <option value="chibi-compact">Chibi · Compact</option>
                {#each chibiCustomPresets as cp (cp.id)}
                  <option value={cp.id}>{cp.label}</option>
                {/each}
                {#each designCustomPresets as dp (dp.id)}
                  <option value={dp.id}>{dp.label} (design)</option>
                {/each}
              </select>
            </label>
            <label class="knob">
              <span>Art &amp; shading style</span>
              <select
                value={activeCharStyle?.artStyle ?? ''}
                onchange={(e) => updateCharStyle({ artStyle: e.currentTarget.value })}
                data-testid="char-style-art"
              >
                <option value="">Follow universe</option>
                {#each CHARACTER_ART_STYLE_OPTIONS as opt (opt.id)}
                  <option value={opt.id}>{opt.label}</option>
                {/each}
              </select>
            </label>
            <button
              type="button"
              class="customize-btn"
              disabled={!activeCharStyle}
              onclick={() => session.game && activeStyleWho && session.mutate((g) => setCharacterStyle(g, activeStyleWho, null))}
            >
              Reset character
            </button>
          </div>
        </details>
      {/if}
      <CharacterDesigner />
      <p class="hint">Body and face types are for everyone in the world. Each person's own height, build and features still count.</p>
      <details>
        <summary>Share style with Scene Studio</summary>
        <p class="hint">Import the character settings and AI prompts. The final image effect stays in Scene Studio.</p>
        <input type="file" accept=".json" aria-label="Import LifeSim style" onchange={(e) => void importLook(e.currentTarget)} />
        <button type="button" class="customize-btn" onclick={saveLook}>Save style</button>
        {#if styleMessage}<p role="status" class="hint">{styleMessage}</p>{/if}
      </details>
    {/if}
    {#if setting.id === 'custom'}
      <div class="knobs">
        <label class="row">
          <span>Based on</span>
          <select value={setting.custom?.base ?? 'semi-realistic-anime'} onchange={(e) => rebase(e.currentTarget.value)}>
            {#each presets as p (p.id)}
              <option value={p.id}>{p.label}</option>
            {/each}
          </select>
        </label>
        {#each knobs as k (k.key)}
          <label class="knob">
            <span>{k.label}</span>
            <input
              type="range"
              min={k.min}
              max={k.max}
              step={k.step}
              value={Number(active.render[k.key])}
              oninput={(e) => tweak(k.key, Number(e.currentTarget.value))}
            />
          </label>
        {/each}
        <label class="knob">
          <span>Nose style</span>
          <select value={active.render.nose} onchange={(e) => tweak('nose', e.currentTarget.value)}>
            <option value="dot">Anime dot</option>
            <option value="shaded">Soft shaded</option>
            <option value="bridge">Sculpted bridge</option>
          </select>
        </label>
        <label class="knob check">
          <input type="checkbox" checked={active.render.cel} onchange={(e) => tweak('cel', e.currentTarget.checked)} />
          <span>Hard cel shadows</span>
        </label>
        <label class="knob check">
          <input type="checkbox" checked={active.render.catchlights === 2} onchange={(e) => tweak('catchlights', e.currentTarget.checked ? 2 : 1)} />
          <span>Dual anime catchlights</span>
        </label>
      </div>
    {/if}
  </div>
</div>

<style>
  details input {
    display: block;
    max-width: 100%;
    margin: 8px 0;
  }
  summary {
    cursor: pointer;
    font-size: 0.83rem;
  }
  .art-style {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
    min-width: 0;
    max-width: 100%;
  }
  .sample {
    flex: none;
    width: 64px;
    height: 64px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--stage-bg);
  }
  .compact .sample {
    width: 48px;
    height: 48px;
  }
  .body {
    display: grid;
    gap: 0.4rem;
    min-width: 0;
    flex: 1;
  }
  .row-head {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .row-head .row {
    flex: 1 1 160px;
  }
  .customize-btn {
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--panel-2, rgba(255, 255, 255, 0.06));
    color: var(--ink);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .customize-btn.on {
    border-color: var(--accent, #f5b942);
    color: var(--accent, #f5b942);
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr);
    gap: 0.5rem;
    align-items: center;
  }
  .row span,
  .knob span {
    color: var(--ink-dim);
    font-size: 0.85rem;
  }
  select,
  input[type='range'] {
    max-width: 100%;
    min-width: 0;
  }
  .hint {
    margin: 0;
    color: var(--ink-dim);
    font-size: 0.8rem;
    line-height: 1.35;
  }
  .knobs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
    gap: 0.35rem 0.75rem;
  }
  .knobs > .row {
    grid-column: 1 / -1;
  }
  .knob {
    display: grid;
    gap: 0.15rem;
  }
  .knob.check {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  .cast-row {
    margin-top: 0.15rem;
  }
  .interdim-box {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0.4rem 0.6rem;
    background: var(--panel-2, rgba(255, 255, 255, 0.04));
  }
  .interdim-box > summary {
    font-weight: 600;
  }
  .interdim-box .hint {
    margin: 0.3rem 0 0.45rem;
  }
</style>

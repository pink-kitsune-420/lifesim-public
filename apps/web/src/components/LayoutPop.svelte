<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { SLOTS, type LayoutPreset } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import { workspace as ws } from '../lib/workspace.svelte';
  import { ui } from '../lib/ui.svelte';
  import Pop from './Pop.svelte';

  const mods = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.workspace, { viewer: g.player.id });
  });
  const defaultOpenMods = $derived(new Set(mods.filter((m) => m.defaultOpen).map((m) => m.id)));
  const titles = $derived(
    new Map([
      ['life.scene', 'Scene'],
      ['life.stats', 'Needs'],
      ['life.people', 'People here'],
      ['life.map', 'Map'],
      ...mods.map((p) => [p.id, p.title ?? p.id] as [string, string]),
    ]),
  );
  const ids = $derived([...titles.keys()]);
  const panels = $derived(ws.list(ids, defaultOpenMods));
  const opened = $derived(panels.filter((p) => p.open));
  const presets = $derived.by(() => {
    session.version;
    return (
      session
        .game!.content.customRegistry<LayoutPreset>('layout-presets')
        ?.all()
        .filter((p) => p.version === 1 && Array.isArray(p.panels)) ?? []
    );
  });

  let name = $state('');
  let selected = $state('life.scene');
  let preset = $state('');
  let arranging = $state(false);
  const current = $derived(panels.find((p) => p.id === selected) ?? panels[0]!);

  const presetDescription = $derived(
    preset === 'default'
      ? 'Scene on the left with compact Needs, People, and Map on the right.'
      : preset === 'reading'
        ? 'Focus on the Scene and People. Needs and Map stay tucked away.'
        : preset === 'stats'
          ? 'Needs comes first, followed by Scene, People, and Map.'
          : '',
  );

  $effect.pre(() => {
    const mode = ws.mode;
    const targetId = ui.pop?.id;
    untrack(() => {
      ws.beginEdit(mode);
      name = '';
      preset = '';
      selected = targetId && titles.has(targetId) ? targetId : 'life.scene';
      arranging = !!document.activeElement?.closest('.window');
    });
  });
  onDestroy(() => ws.cancelEdit());

  function adjust(key: 'x' | 'y' | 'width' | 'height', d: number) {
    ws.update(current.id, { [key]: current[key] + d });
  }
</script>

<Pop title="Layout" wide>
  <div class="editor panel-controls">
    <div class="switcher" role="group" aria-label="Layout tools">
      <button aria-pressed={!arranging} onclick={() => (arranging = false)}>Choose a preset</button>
      <button aria-pressed={arranging} onclick={() => (arranging = true)}>Arrange panels</button>
    </div>
    {#if !arranging}
      <label>
        Preset
        <select
          value={preset}
          onchange={(e) => {
            const v = e.currentTarget.value;
            preset = v;
            if (v === 'reading') ws.reading();
            else if (v === 'default') ws.restore();
            else if (v === 'stats') ws.statsFirst();
            else if (v.startsWith('user:')) {
              ws.data.count = ws.data.counts[v.slice(5)];
              ws.apply(ws.data.saved[v.slice(5)], ws.data.placements[v.slice(5)]);
            } else {
              const p = presets.find((p) => p.id === v);
              if (p) ws.apply(p.panels, p.activities);
            }
          }}
        >
          <option disabled value="">Choose a layout</option>
          <option value="default">Default</option>
          <option value="reading">Reading</option>
          <option value="stats">Needs focused</option>
          {#each presets as p}<option value={p.id}>{p.label}</option>{/each}
          {#each Object.keys(ws.data.saved) as n}<option value={'user:' + n}>{n}</option>{/each}
        </select>
      </label>
      {#if preset}<p class="description">{presetDescription || 'Visible panels: ' + opened.map((p) => titles.get(p.id)).join(', ')}</p>{/if}
      <label>
        Action bar shortcuts
        <select value={String(ws.data.count ?? 'auto')} onchange={(e) => ws.setShortcutCount(e.currentTarget.value)}>
          <option value="auto">Automatic ({ui.autoShortcutCount})</option>
          <option value="0">All actions only</option>
          {#each [1, 2, 3, 4, 5, 6] as count}<option value={String(count)}>{count}</option>{/each}
        </select>
      </label>
      <label>
        Shared activities
        <select value={ws.data.preference ?? 'preset'} onchange={(e) => ws.setActivities(e.currentTarget.value)}>
          <option value="preset">Automatic ({ws.data.suggestion ?? 'dock'})</option>
          <option value="dock">Action bar</option>
          <option value="scene">Scene</option>
        </select>
      </label>
      {#if !ui.narrow}
        <label>
          Desktop rail mode
          <select value={ws.railMode} onchange={(e) => ws.setRailMode(e.currentTarget.value)}>
            <option value="adaptive">Adaptive (Tabbed on laptop, 3-Column on wide)</option>
            <option value="tabbed">Tabbed right deck (Map | People)</option>
            <option value="stacked">Stacked right column</option>
            <option value="wide">Wide 3-column workspace</option>
          </select>
        </label>
      {/if}
    {:else}
      <div>
        <label>
          Panel
          <select bind:value={selected}>
            {#each panels as p}<option value={p.id}>{titles.get(p.id)}</option>{/each}
          </select>
        </label>
      </div>
      <div class="tools">
        {#if current.id !== 'life.scene'}
          <button onclick={() => ws.update(current.id, { open: !current.open })}>
            {current.open ? 'Collapse' : 'Reopen'}
            {titles.get(current.id)}
          </button>
        {/if}
        <button disabled={panels[0]?.id === current.id} onclick={() => ws.move(current.id, -1, ids)}>Earlier</button>
        <button disabled={panels.at(-1)?.id === current.id} onclick={() => ws.move(current.id, 1, ids)}>Later</button>
        {#if !ui.narrow}
          <button onclick={() => ws.update(current.id, { floating: !current.floating, open: true })}>
            {current.floating ? 'Dock' : 'Float'}
            {titles.get(current.id)}
          </button>
        {/if}
      </div>
      {#if !ui.narrow && current.floating}
        <details>
          <summary>Position and size</summary>
          <div class="tools">
            {#each [['Left', 'x', -5], ['Right', 'x', 5], ['Up', 'y', -5], ['Down', 'y', 5], ['Wider', 'width', 5], ['Narrower', 'width', -5], ['Taller', 'height', 5], ['Shorter', 'height', -5]] as a}
              <button onclick={() => adjust(a[1] as 'x' | 'y' | 'width' | 'height', Number(a[2]))}>{a[0]}</button>
            {/each}
          </div>
        </details>
      {/if}
      {#if !ui.narrow}<div><button onclick={() => ws.pack(ids)}>Pack windows</button></div>{/if}
    {/if}
    <p class="description" aria-live="polite">Visible order · {opened.map((p) => titles.get(p.id)).join(' → ') || 'All panels closed'}</p>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        ws.save(name);
        name = '';
      }}
    >
      <label>Personal layout name <input bind:value={name} maxlength="60" /></label>
      <button disabled={!name.trim()}>Save layout</button>
    </form>
    <div class="decisions">
      <button
        class="restore"
        onclick={() => {
          ws.restore();
          preset = 'default';
        }}
      >
        Restore defaults
      </button>
      <span>{ui.narrow ? 'Phone' : 'Desktop'} preview</span>
      <button
        onclick={() => {
          ws.cancelEdit();
          ui.close();
        }}
      >
        Cancel
      </button>
      <button
        class="primary"
        onclick={() => {
          ws.commitEdit();
          ui.close();
        }}
      >
        Apply
      </button>
    </div>
  </div>
</Pop>

<style>
  .description {
    margin: 0;
  }
  .description,
  .decisions span {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .switcher {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .switcher button[aria-pressed='true'] {
    color: var(--sodium);
    border-color: var(--sodium);
  }
  .decisions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
    flex-wrap: wrap;
    position: sticky;
    bottom: 0;
    padding: 0.5rem 0;
    background: var(--raised);
    border-top: 1px solid var(--line);
  }
  .decisions span {
    margin-right: auto;
  }
  .decisions button.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .editor {
    display: grid;
    gap: 0.9rem;
  }
  .editor label {
    display: grid;
    gap: 0.25rem;
    font-weight: 600;
  }
  .editor form {
    border-top: 1px solid var(--line);
    padding-top: 0.75rem;
    align-items: end;
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .editor form label {
    flex: 1;
    min-width: 8rem;
  }
  .editor input {
    width: 100%;
    min-width: 0;
  }
  .editor .restore {
    background: none;
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .editor :is(input, select) {
    max-width: 100%;
    padding: 0.4rem 0.6rem;
    min-height: 2.5rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    color: var(--paper);
  }
  @media (max-width: 460px) {
    .decisions span {
      display: none;
    }
    .decisions .restore {
      margin-right: auto;
    }
  }
  summary {
    cursor: pointer;
    padding-block: 0.5rem;
  }
</style>

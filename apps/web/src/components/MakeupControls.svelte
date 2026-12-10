<script lang="ts">
  import type { MakeupConfig, MakeupPresetId } from '@lifesim/bundled';

  let {
    makeup = { style: 'natural' },
    onChange,
  }: {
    makeup?: MakeupConfig;
    onChange: (next: MakeupConfig) => void;
  } = $props();

  const presets: { id: MakeupPresetId; label: string; defaults: Partial<MakeupConfig> }[] = [
    {
      id: 'none',
      label: 'Bare / None',
      defaults: {
        lipColor: '#b56368',
        lipIntensity: 0.12,
        lipGloss: 0.15,
        eyeshadowColor: '#c48f82',
        eyeshadowIntensity: 0,
        eyelinerStyle: 'none',
        blushColor: '#d97f82',
        blushIntensity: 0.08,
        highlighterIntensity: 0,
      },
    },
    {
      id: 'natural',
      label: 'Natural',
      defaults: {
        lipColor: '#b3555d',
        lipIntensity: 0.48,
        lipGloss: 0.35,
        eyeshadowColor: '#b97e75',
        eyeshadowIntensity: 0.18,
        eyelinerStyle: 'tightline',
        blushColor: '#da777e',
        blushIntensity: 0.24,
        highlighterIntensity: 0.15,
      },
    },
    {
      id: 'soft-glam',
      label: 'Soft Glam',
      defaults: {
        lipColor: '#9e3548',
        lipIntensity: 0.78,
        lipGloss: 0.62,
        eyeshadowColor: '#8d505c',
        eyeshadowIntensity: 0.48,
        eyelinerStyle: 'winged',
        blushColor: '#d66a78',
        blushIntensity: 0.42,
        highlighterIntensity: 0.45,
      },
    },
    {
      id: 'bold-liner',
      label: 'Bold Liner',
      defaults: {
        lipColor: '#a83244',
        lipIntensity: 0.72,
        lipGloss: 0.45,
        eyeshadowColor: '#5e4252',
        eyeshadowIntensity: 0.52,
        eyelinerStyle: 'dramatic',
        blushColor: '#d46874',
        blushIntensity: 0.38,
        highlighterIntensity: 0.48,
      },
    },
    {
      id: 'berry-glam',
      label: 'Berry Glam',
      defaults: {
        lipColor: '#7d2241',
        lipIntensity: 0.88,
        lipGloss: 0.72,
        eyeshadowColor: '#7a3a58',
        eyeshadowIntensity: 0.58,
        eyelinerStyle: 'winged',
        blushColor: '#b9536e',
        blushIntensity: 0.44,
        highlighterIntensity: 0.52,
      },
    },
    {
      id: 'peach-glow',
      label: 'Peach Glow',
      defaults: {
        lipColor: '#cc6458',
        lipIntensity: 0.68,
        lipGloss: 0.76,
        eyeshadowColor: '#c97a63',
        eyeshadowIntensity: 0.42,
        eyelinerStyle: 'tightline',
        blushColor: '#df7c68',
        blushIntensity: 0.46,
        highlighterIntensity: 0.68,
      },
    },
    {
      id: 'editorial',
      label: 'Editorial',
      defaults: {
        lipColor: '#631c2e',
        lipIntensity: 0.92,
        lipGloss: 0.82,
        eyeshadowColor: '#4a3b5e',
        eyeshadowIntensity: 0.72,
        eyelinerStyle: 'dramatic',
        blushColor: '#c2586c',
        blushIntensity: 0.5,
        highlighterIntensity: 0.78,
      },
    },
  ];

  const lipSwatches = ['#c67978', '#b34c58', '#9e263d', '#7d2241', '#cc6458', '#5c212c'];
  const shadowSwatches = ['#b97e75', '#8d505c', '#5e4252', '#4a3b5e', '#c97a63', '#354b5e'];
  const blushSwatches = ['#e28c92', '#d66a78', '#df7c68', '#b9536e', '#c96862'];

  const activeStyle = $derived(makeup.style ?? 'natural');
</script>

<div class="makeup-controls" aria-label="Makeup controls">
  <div class="preset-row" role="group" aria-label="Makeup preset">
    {#each presets as p (p.id)}
      <button type="button" aria-pressed={activeStyle === p.id} onclick={() => onChange({ style: p.id, ...p.defaults })}>
        {p.label}
      </button>
    {/each}
  </div>

  <div class="mk-grid">
    <div class="mk-group">
      <div class="mk-head">
        <span>Lipstick</span>
        <div class="swatches">
          {#each lipSwatches as col (col)}
            <button
              type="button"
              class="swatch"
              aria-label={`Lipstick color ${col}`}
              style={`background:${col}`}
              aria-pressed={(makeup.lipColor ?? '').toLowerCase() === col}
              onclick={() => onChange({ ...makeup, lipColor: col })}
            ></button>
          {/each}
          <input
            type="color"
            aria-label="Custom lipstick color"
            value={makeup.lipColor ?? '#b3555d'}
            oninput={(e) => onChange({ ...makeup, lipColor: e.currentTarget.value })}
          />
        </div>
      </div>
      <label>
        <span>Lip pigment <output>{Math.round((makeup.lipIntensity ?? 0.48) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Lip pigment"
          min="0"
          max="100"
          value={Math.round((makeup.lipIntensity ?? 0.48) * 100)}
          oninput={(e) => onChange({ ...makeup, lipIntensity: e.currentTarget.valueAsNumber / 100 })}
        />
      </label>
      <label>
        <span>Lip gloss <output>{Math.round((makeup.lipGloss ?? 0.35) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Lip gloss"
          min="0"
          max="100"
          value={Math.round((makeup.lipGloss ?? 0.35) * 100)}
          oninput={(e) => onChange({ ...makeup, lipGloss: e.currentTarget.valueAsNumber / 100 })}
        />
      </label>
    </div>

    <div class="mk-group">
      <div class="mk-head">
        <span>Eyeshadow &amp; Liner</span>
        <div class="swatches">
          {#each shadowSwatches as col (col)}
            <button
              type="button"
              class="swatch"
              aria-label={`Eyeshadow color ${col}`}
              style={`background:${col}`}
              aria-pressed={(makeup.eyeshadowColor ?? '').toLowerCase() === col}
              onclick={() => onChange({ ...makeup, eyeshadowColor: col })}
            ></button>
          {/each}
          <input
            type="color"
            aria-label="Custom eyeshadow color"
            value={makeup.eyeshadowColor ?? '#8d505c'}
            oninput={(e) => onChange({ ...makeup, eyeshadowColor: e.currentTarget.value })}
          />
        </div>
      </div>
      <label>
        <span>Eyeshadow <output>{Math.round((makeup.eyeshadowIntensity ?? 0.18) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Eyeshadow intensity"
          min="0"
          max="100"
          value={Math.round((makeup.eyeshadowIntensity ?? 0.18) * 100)}
          oninput={(e) => onChange({ ...makeup, eyeshadowIntensity: e.currentTarget.valueAsNumber / 100 })}
        />
      </label>
      <label>
        <span>Eyeliner style</span>
        <select
          aria-label="Eyeliner style"
          value={makeup.eyelinerStyle ?? 'tightline'}
          onchange={(e) => onChange({ ...makeup, eyelinerStyle: e.currentTarget.value as MakeupConfig['eyelinerStyle'] })}
        >
          <option value="none">None</option>
          <option value="tightline">Tightline</option>
          <option value="winged">Winged</option>
          <option value="dramatic">Dramatic Wing</option>
        </select>
      </label>
    </div>

    <div class="mk-group">
      <div class="mk-head">
        <span>Blush &amp; Glow</span>
        <div class="swatches">
          {#each blushSwatches as col (col)}
            <button
              type="button"
              class="swatch"
              aria-label={`Blush color ${col}`}
              style={`background:${col}`}
              aria-pressed={(makeup.blushColor ?? '').toLowerCase() === col}
              onclick={() => onChange({ ...makeup, blushColor: col })}
            ></button>
          {/each}
          <input
            type="color"
            aria-label="Custom blush color"
            value={makeup.blushColor ?? '#da777e'}
            oninput={(e) => onChange({ ...makeup, blushColor: e.currentTarget.value })}
          />
        </div>
      </div>
      <label>
        <span>Blush <output>{Math.round((makeup.blushIntensity ?? 0.24) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Blush intensity"
          min="0"
          max="100"
          value={Math.round((makeup.blushIntensity ?? 0.24) * 100)}
          oninput={(e) => onChange({ ...makeup, blushIntensity: e.currentTarget.valueAsNumber / 100 })}
        />
      </label>
      <label>
        <span>Highlighter <output>{Math.round((makeup.highlighterIntensity ?? 0.15) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Highlighter intensity"
          min="0"
          max="100"
          value={Math.round((makeup.highlighterIntensity ?? 0.15) * 100)}
          oninput={(e) => onChange({ ...makeup, highlighterIntensity: e.currentTarget.valueAsNumber / 100 })}
        />
      </label>
    </div>
  </div>
</div>

<style>
  .makeup-controls,
  .mk-grid {
    display: grid;
    gap: 0.65rem;
  }
  .preset-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .preset-row button {
    flex: none;
    padding: 0.32rem 0.65rem;
    font-size: 0.78rem;
    cursor: pointer;
    border-radius: 0.45rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: inherit;
  }
  .preset-row button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .mk-group {
    display: grid;
    gap: 0.45rem;
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--sunken);
  }
  .mk-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;
    font-size: 0.8rem;
  }
  .swatches {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }
  .swatch {
    width: 1.15rem;
    height: 1.15rem;
    padding: 0;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.35);
    cursor: pointer;
  }
  .swatch[aria-pressed='true'] {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  input[type='color'] {
    width: 1.4rem;
    height: 1.2rem;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: 0.78rem;
  }
  label > span {
    display: flex;
    justify-content: space-between;
  }
  output {
    color: var(--muted);
  }
</style>

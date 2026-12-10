<script lang="ts">
  import type { OralAnimationInput, OralAnimationMode } from '../lib/rig3d';

  let {
    oralState = {},
    onOralStateChange,
  }: {
    oralState?: OralAnimationInput;
    onOralStateChange: (next: OralAnimationInput) => void;
  } = $props();

  const oralModes: { id: OralAnimationMode; label: string }[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'rest', label: 'Rest' },
    { id: 'speaking', label: 'Speaking' },
    { id: 'yawn', label: 'Yawn' },
    { id: 'wide-open', label: 'Wide Open' },
  ];

  function setPopsicleMode(mode: 'lick' | 'suck') {
    if (oralState.popsicleMode === mode) {
      onOralStateChange({
        ...oralState,
        mode: 'auto',
        jawOpen: -1,
        lipOpen: -1,
        lipPurse: 0,
        strawDiameterMm: 0,
        popsicleMode: 'none',
        tongueOut: -1,
        tongueLift: 0,
      });
      return;
    }
    onOralStateChange({
      ...oralState,
      mode: 'rest',
      jawOpen: mode === 'lick' ? 0.48 : 0.28,
      lipOpen: mode === 'lick' ? 0.32 : 0,
      lipPurse: mode === 'lick' ? 0.2 : 0.9,
      strawDiameterMm: 0,
      popsicleMode: mode,
      tongueOut: mode === 'lick' ? -1 : 0.1,
      tongueLift: 0,
    });
  }
</script>

<div class="oral-controls">
  <div class="oral-modes" role="group" aria-label="Oral animation mode">
    {#each oralModes as mode (mode.id)}
      <button
        type="button"
        aria-pressed={(oralState.mode ?? 'auto') === mode.id}
        onclick={() => onOralStateChange({ ...oralState, mode: mode.id, popsicleMode: 'none' })}
      >
        {mode.label}
      </button>
    {/each}
    <button
      type="button"
      onclick={() => onOralStateChange({ ...oralState, popsicleMode: 'none', swallowTrigger: (oralState.swallowTrigger ?? 0) + 1 })}
    >
      Swallow
    </button>
  </div>

  <div class="features">
    <label>
      <span>Jaw open <output>{(oralState.jawOpen ?? -1) >= 0 ? Math.round(oralState.jawOpen! * 100) + '%' : 'Auto'}</output></span>
      <input
        type="range"
        aria-label="Jaw open"
        min="-5"
        max="100"
        value={(oralState.jawOpen ?? -1) >= 0 ? Math.round(oralState.jawOpen! * 100) : -5}
        oninput={(e) => {
          const value = e.currentTarget.valueAsNumber;
          onOralStateChange({ ...oralState, jawOpen: value < 0 ? -1 : value / 100 });
        }}
      />
    </label>
    <label>
      <span>Lip opening <output>{(oralState.lipOpen ?? -1) < 0 ? 'Auto' : Math.round(oralState.lipOpen! * 100) + '%'}</output></span>
      <input
        type="range"
        aria-label="Lip opening"
        min="-1"
        max="100"
        value={Math.max(-1, Math.round((oralState.lipOpen ?? -1) * 100))}
        oninput={(e) =>
          onOralStateChange({
            ...oralState,
            lipOpen: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100,
            strawDiameterMm: 0,
            popsicleMode: 'none',
          })}
      />
    </label>
    <label>
      <span>Lip purse <output>{Math.round((oralState.lipPurse ?? 0) * 100)}%</output></span>
      <input
        type="range"
        aria-label="Lip purse"
        min="0"
        max="100"
        value={Math.round((oralState.lipPurse ?? 0) * 100)}
        oninput={(e) => onOralStateChange({ ...oralState, lipPurse: e.currentTarget.valueAsNumber / 100 })}
      />
    </label>

    <div class="oral-modes" role="group" aria-label="Lip contact">
      <button type="button" onclick={() => onOralStateChange({ ...oralState, lipOpen: 0, strawDiameterMm: 0, popsicleMode: 'none' })}>
        Snap lips closed
      </button>
      <button
        type="button"
        aria-pressed={(oralState.strawDiameterMm ?? 0) > 0}
        onclick={() => onOralStateChange({ ...oralState, lipOpen: 0, strawDiameterMm: oralState.strawDiameterMm ? 0 : 6, popsicleMode: 'none' })}
      >
        Seal around straw
      </button>
      <button
        type="button"
        onclick={() => onOralStateChange({ ...oralState, lipOpen: -1, lipPurse: 0, strawDiameterMm: 0, popsicleMode: 'none', tongueOut: -1 })}
      >
        Release lips
      </button>
    </div>

    {#if oralState.strawDiameterMm}
      <label>
        <span>Straw diameter <output>{oralState.strawDiameterMm} mm</output></span>
        <input
          type="range"
          aria-label="Straw diameter"
          min="4"
          max="12"
          value={oralState.strawDiameterMm}
          oninput={(e) => onOralStateChange({ ...oralState, strawDiameterMm: e.currentTarget.valueAsNumber })}
        />
      </label>
    {/if}

    <div class="oral-modes" role="group" aria-label="Popsicle interaction">
      <button type="button" aria-pressed={oralState.popsicleMode === 'lick'} onclick={() => setPopsicleMode('lick')}>Lick popsicle</button>
      <button type="button" aria-pressed={oralState.popsicleMode === 'suck'} onclick={() => setPopsicleMode('suck')}>Suck popsicle</button>
    </div>

    <label>
      <span>
        Throat expansion
        <output>{(oralState.throatExpansion ?? -1) >= 0 ? Math.round(oralState.throatExpansion! * 100) + '%' : 'Auto'}</output>
      </span>
      <input
        type="range"
        aria-label="Throat expansion"
        min="-5"
        max="100"
        value={(oralState.throatExpansion ?? -1) >= 0 ? Math.round(oralState.throatExpansion! * 100) : -5}
        oninput={(e) => {
          const value = e.currentTarget.valueAsNumber;
          onOralStateChange({ ...oralState, throatExpansion: value < 0 ? -1 : value / 100 });
        }}
      />
    </label>
    <label>
      <span>Tongue extend <output>{Math.max(0, Math.round((oralState.tongueOut ?? 0) * 100))}%</output></span>
      <input
        type="range"
        aria-label="Tongue extend"
        min="0"
        max="100"
        value={Math.max(0, Math.round((oralState.tongueOut ?? 0) * 100))}
        oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueOut: e.currentTarget.valueAsNumber / 100 })}
      />
    </label>
    <label>
      <span>Tongue curl <output>{Math.round((oralState.tongueLift ?? 0) * 100)}%</output></span>
      <input
        type="range"
        aria-label="Tongue curl"
        min="-100"
        max="100"
        value={Math.round((oralState.tongueLift ?? 0) * 100)}
        oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueLift: e.currentTarget.valueAsNumber / 100 })}
      />
    </label>
  </div>
</div>

<style>
  .oral-controls,
  .features {
    display: grid;
    gap: 0.65rem;
  }
  .oral-modes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .oral-modes button {
    flex: none;
    padding: 0.38rem 0.7rem;
    font-size: 0.8rem;
    cursor: pointer;
  }
  .features label {
    display: grid;
    gap: 0.25rem;
  }
  .features label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
  }
  output {
    color: var(--muted);
  }
</style>

<script lang="ts">
  import { untrack } from 'svelte';
  import { ORAL_ANIMATION_ACTIONS, ORAL_ANIMATION_MODES, type AnimationCatalogEntry } from '../lib/rig3d';
  import type { LickStyleId, OralActionId, OralAnimationInput, OralMotionDriver } from '../lib/rig3d';

  let {
    oralState = {},
    onOralStateChange,
    addonOralEntries = [],
    activeIds = [],
    onSelectAddon,
    showExtendedOral = false,
    mouthOwnerNotice = '',
    oralFluid,
    spitOnce,
    paused = false,
  }: {
    oralState?: OralAnimationInput;
    onOralStateChange: (next: OralAnimationInput) => void;
    addonOralEntries?: readonly AnimationCatalogEntry[];
    activeIds?: readonly string[];
    onSelectAddon?: (entry: AnimationCatalogEntry) => void;
    showExtendedOral?: boolean;
    mouthOwnerNotice?: string;
    oralFluid?: import('../lib/rig3d/saliva').SalivaReading;
    spitOnce?: () => void;
    paused?: boolean;
  } = $props();

  const lickStyles: { id: LickStyleId; label: string }[] = [
    { id: 'upward-sweep', label: 'Upward Sweep' },
    { id: 'tip-flicks', label: 'Tip Flicks' },
    { id: 'side-swirl', label: 'Side Swirl' },
    { id: 'lip-lick', label: 'Lip Lick' },
  ];

  const motionDrivers: { id: OralMotionDriver; label: string }[] = [
    { id: 'both', label: 'Both' },
    { id: 'head', label: 'Head Moves' },
    { id: 'hand', label: 'Hand Moves' },
  ];

  const DEFAULT_SPEECH = 'Hello! Look how naturally my lips, tongue, and eyes move while speaking.';
  let speechDraft = $state(untrack(() => oralState.speechText ?? DEFAULT_SPEECH));
  let lastSyncedSpeech = untrack(() => oralState.speechText);
  $effect(() => {
    const incoming = oralState.speechText;
    if (incoming !== lastSyncedSpeech) {
      lastSyncedSpeech = incoming;
      speechDraft = incoming ?? DEFAULT_SPEECH;
    }
  });

  function setPopsicleMode(mode: 'lick' | 'suck') {
    if (oralState.popsicleMode === mode) {
      onOralStateChange({
        ...oralState,
        mode: 'auto',
        action: 'auto',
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
      action: 'auto',
      jawOpen: mode === 'lick' ? -1 : 0.28,
      lipOpen: mode === 'lick' ? -1 : 0,
      lipPurse: mode === 'lick' ? 0.2 : 0.9,
      strawDiameterMm: 0,
      popsicleMode: mode,
      tongueOut: mode === 'lick' ? -1 : 0.1,
      tongueLift: 0,
    });
  }

  function triggerAction(actionId: OralActionId) {
    if (actionId === 'insert-cylinder') {
      onOralStateChange({
        ...oralState,
        mode: 'rest',
        action: 'insert-cylinder',
        popsicleMode: 'none',
        strawDiameterMm: 0,
        prop: {
          kind: 'cylinder',
          diameterMm: oralState.prop?.diameterMm ?? 16,
          aspectRatio: oralState.prop?.aspectRatio ?? 1,
          lengthMm: oralState.prop?.lengthMm ?? 110,
          insertionDepthMm: oralState.prop?.insertionDepthMm ?? 18,
          pitchDeg: oralState.prop?.pitchDeg ?? 0,
          yawDeg: oralState.prop?.yawDeg ?? 0,
          animateMotion: true,
          handHeld: oralState.prop?.handHeld ?? true,
        },
      });
      return;
    }
    onOralStateChange({
      ...oralState,
      mode: actionId === 'speaking' || actionId === 'yawn' || actionId === 'wide-open' || actionId === 'rest' ? actionId : 'rest',
      action: actionId,
      popsicleMode: 'none',
    });
  }

  const activeAction = $derived(oralState.action ?? oralState.mode ?? 'auto');
</script>

<div class="oral-controls">
  {#if mouthOwnerNotice}
    <div class="owner-notice" role="status">{mouthOwnerNotice}</div>
  {/if}
  <div class="oral-modes" role="group" aria-label="Oral animation mode">
    {#each ORAL_ANIMATION_MODES as mode (mode.id)}
      <button
        type="button"
        aria-pressed={(oralState.mode ?? 'auto') === mode.id && activeAction === (oralState.mode ?? 'auto')}
        onclick={() => onOralStateChange({ ...oralState, mode: mode.id, action: mode.id, popsicleMode: 'none' })}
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

  {#if spitOnce}
    <div class="oral-modes" role="group" aria-label="Oral fluid">
      <button type="button" disabled={!oralFluid || !!oralFluid.reason} onclick={spitOnce}>Spit</button>
      {#if oralFluid?.capacityMl}
        <label>{oralFluid.kind === 'synthetic' ? 'Synthetic saliva' : 'Saliva'}
          <meter aria-label="Saliva reserve" value={oralFluid.volumeMl} min="0" max={oralFluid.capacityMl}></meter>
          <output>{oralFluid.volumeMl.toFixed(2)} / {oralFluid.capacityMl.toFixed(2)} mL</output>
        </label>
      {/if}
      {#if !oralFluid || oralFluid.reason}
        <span>{!oralFluid ? 'Requires a live 3D mouth.' : paused && oralFluid.phase !== 'ready' ? 'Press Play to continue.' : oralFluid.reason}</span>
      {/if}
    </div>
  {/if}
  <div class="oral-modes" role="group" aria-label="Oral action cycles">
    {#each ORAL_ANIMATION_ACTIONS as act (act.id)}
      <button type="button" aria-pressed={activeAction === act.id} onclick={() => triggerAction(act.id)}>
        {act.label}
      </button>
    {/each}
  </div>

  {#if addonOralEntries.length > 0 && onSelectAddon}
    <div class="oral-modes" role="group" aria-label="Add-on oral cycles">
      {#each addonOralEntries as entry (entry.id)}
        <button type="button" aria-pressed={activeIds.includes(entry.id)} onclick={() => onSelectAddon(entry)}>
          {entry.label}
        </button>
      {/each}
    </div>
  {/if}

  {#if activeAction === 'lick' || oralState.popsicleMode === 'lick'}
    <div class="oral-modes" role="group" aria-label="Lick style">
      {#each lickStyles as ls (ls.id)}
        <button
          type="button"
          aria-pressed={(oralState.lickStyle ?? 'upward-sweep') === ls.id}
          onclick={() => onOralStateChange({ ...oralState, lickStyle: ls.id })}
        >
          {ls.label}
        </button>
      {/each}
    </div>
  {/if}

  <div class="oral-modes" role="group" aria-label="Oral motion driver">
    {#each motionDrivers as md (md.id)}
      <button
        type="button"
        aria-pressed={(oralState.motionDriver ?? 'both') === md.id}
        onclick={() => onOralStateChange({ ...oralState, motionDriver: md.id })}
      >
        {md.label}
      </button>
    {/each}
  </div>

  <div class="speech-row">
    <input type="text" aria-label="Speech viseme phrase" placeholder="Type phrase for lip-sync..." bind:value={speechDraft} />
    <button
      type="button"
      onclick={() =>
        onOralStateChange({
          ...oralState,
          mode: 'speaking',
          action: 'speaking',
          popsicleMode: 'none',
          speechText: speechDraft,
        })}
    >
      Speak
    </button>
  </div>

  <div class="oral-modes" role="group" aria-label="Popsicle interaction">
    <button type="button" aria-pressed={oralState.popsicleMode === 'lick'} onclick={() => setPopsicleMode('lick')}>Lick popsicle</button>
    <button type="button" aria-pressed={oralState.popsicleMode === 'suck'} onclick={() => setPopsicleMode('suck')}>Suck popsicle</button>
  </div>

  <details class="advanced-controls">
    <summary>Manual mouth, tongue &amp; contact overrides</summary>
    <div class="features">
      <div class="two-col">
        <label>
          <span>Action speed <output>{(oralState.actionSpeed ?? 1).toFixed(2)}×</output></span>
          <input
            type="range"
            aria-label="Action speed"
            min="25"
            max="250"
            value={Math.round((oralState.actionSpeed ?? 1) * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, actionSpeed: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
        <label>
          <span>Action intensity <output>{Math.round((oralState.actionIntensity ?? 0.85) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Action intensity"
            min="10"
            max="100"
            value={Math.round((oralState.actionIntensity ?? 0.85) * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, actionIntensity: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
        <div class="override-ctrl">
          <div class="override-head">
            <span>Lip gloss <output>{(oralState.wetness ?? -1) < 0 ? 'Auto' : Math.round(oralState.wetness! * 100) + '%'}</output></span>
            <label class="inline-check">
              <input
                type="checkbox"
                checked={(oralState.wetness ?? -1) < 0}
                onchange={(e) => onOralStateChange({ ...oralState, wetness: e.currentTarget.checked ? -1 : 0.45 })}
              />
              <span>Auto</span>
            </label>
          </div>
          {#if (oralState.wetness ?? -1) >= 0}
            <input
              type="range"
              aria-label="Lip gloss"
              min="0"
              max="100"
              value={Math.round(oralState.wetness! * 100)}
              oninput={(e) => onOralStateChange({ ...oralState, wetness: e.currentTarget.valueAsNumber / 100 })}
            />
          {/if}
        </div>
      </div>

      <div class="oral-modes">
        <label class="inline-check">
          <input
            type="checkbox"
            aria-label="Natural rhythm"
            checked={!!oralState.naturalRhythm}
            onchange={(e) => onOralStateChange({ ...oralState, naturalRhythm: e.currentTarget.checked })}
          />
          <span>Natural rhythm &amp; build-up</span>
        </label>
        {#if showExtendedOral || addonOralEntries.length > 0}
          <label class="inline-check">
            <input
              type="checkbox"
              aria-label="Wet contact bridge"
              checked={!!oralState.salivaBridge}
              onchange={(e) => onOralStateChange({ ...oralState, salivaBridge: e.currentTarget.checked })}
            />
            <span>Wet contact bridge</span>
          </label>
        {/if}
      </div>

      <div class="override-ctrl">
        <div class="override-head">
          <span>Jaw open <output>{(oralState.jawOpen ?? -1) >= 0 ? Math.round(oralState.jawOpen! * 100) + '%' : 'Auto'}</output></span>
          <label class="inline-check">
            <input
              type="checkbox"
              aria-label="Automatic jaw opening"
              checked={(oralState.jawOpen ?? -1) < 0}
              onchange={(e) => onOralStateChange({ ...oralState, jawOpen: e.currentTarget.checked ? -1 : 0.35 })}
            />
            <span>Auto</span>
          </label>
        </div>
        {#if (oralState.jawOpen ?? -1) >= 0}
          <input
            type="range"
            aria-label="Jaw open"
            min="0"
            max="100"
            value={Math.round(oralState.jawOpen! * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, jawOpen: e.currentTarget.valueAsNumber / 100 })}
          />
        {/if}
      </div>
      <div class="override-ctrl">
        <div class="override-head">
          <span>Lip opening <output>{(oralState.lipOpen ?? -1) < 0 ? 'Auto' : Math.round(oralState.lipOpen! * 100) + '%'}</output></span>
          <label class="inline-check">
            <input
              type="checkbox"
              aria-label="Automatic lip opening"
              checked={(oralState.lipOpen ?? -1) < 0}
              onchange={(e) => onOralStateChange({ ...oralState, lipOpen: e.currentTarget.checked ? -1 : 0.3 })}
            />
            <span>Auto</span>
          </label>
        </div>
        {#if (oralState.lipOpen ?? -1) >= 0}
          <input
            type="range"
            aria-label="Lip opening"
            min="0"
            max="100"
            value={Math.round(oralState.lipOpen! * 100)}
            oninput={(e) =>
              onOralStateChange({
                ...oralState,
                lipOpen: e.currentTarget.valueAsNumber / 100,
                strawDiameterMm: 0,
                popsicleMode: 'none',
              })}
          />
        {/if}
      </div>
      <div class="two-col">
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
        <label>
          <span>Lip roll / evert <output>{Math.round((oralState.lipRoll ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Lip roll"
            min="-100"
            max="100"
            value={Math.round((oralState.lipRoll ?? 0) * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, lipRoll: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
      </div>

      <label>
        <span>Cheek suction / puff <output>{Math.round((oralState.cheekPuff ?? 0) * 100)}%</output></span>
        <input
          type="range"
          aria-label="Cheek suction and puff"
          min="-100"
          max="100"
          value={Math.round((oralState.cheekPuff ?? 0) * 100)}
          oninput={(e) => onOralStateChange({ ...oralState, cheekPuff: e.currentTarget.valueAsNumber / 100 })}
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
          onclick={() =>
            onOralStateChange({
              ...oralState,
              mode: 'auto',
              action: 'auto',
              jawOpen: -1,
              lipOpen: -1,
              lipPurse: 0,
              lipRoll: 0,
              cheekPuff: 0,
              strawDiameterMm: 0,
              popsicleMode: 'none',
              tongueOut: -1,
              prop: { ...oralState.prop, kind: 'none' },
            })}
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

      {#if showExtendedOral || addonOralEntries.length > 0}
        <div class="override-ctrl">
          <div class="override-head">
            <span>
              Throat expansion
              <output>{(oralState.throatExpansion ?? -1) >= 0 ? Math.round(oralState.throatExpansion! * 100) + '%' : 'Auto'}</output>
            </span>
            <label class="inline-check">
              <input
                type="checkbox"
                checked={(oralState.throatExpansion ?? -1) < 0}
                onchange={(e) => onOralStateChange({ ...oralState, throatExpansion: e.currentTarget.checked ? -1 : 0.4 })}
              />
              <span>Auto</span>
            </label>
          </div>
          {#if (oralState.throatExpansion ?? -1) >= 0}
            <input
              type="range"
              aria-label="Throat expansion"
              min="0"
              max="100"
              value={Math.round(oralState.throatExpansion! * 100)}
              oninput={(e) => onOralStateChange({ ...oralState, throatExpansion: e.currentTarget.valueAsNumber / 100 })}
            />
          {/if}
        </div>
      {/if}

      <div class="two-col">
        <label>
          <span>
            Tongue extend
            <output>{(oralState.tongueOut ?? -1) < 0 ? 'Auto' : `${Math.round((oralState.tongueOut ?? 0) * 100)}%`}</output>
            {#if (oralState.tongueOut ?? -1) >= 0}
              <button
                type="button"
                class="mini-reset"
                onclick={() => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueOut: -1 })}
              >
                Auto
              </button>
            {/if}
          </span>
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
        <label>
          <span>Tongue sweep <output>{Math.round((oralState.tongueLateral ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Tongue sweep"
            min="-100"
            max="100"
            value={Math.round((oralState.tongueLateral ?? 0) * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueLateral: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
        <label>
          <span>Tongue groove <output>{Math.round((oralState.tongueGroove ?? 0) * 100)}%</output></span>
          <input
            type="range"
            aria-label="Tongue groove"
            min="0"
            max="100"
            value={Math.round((oralState.tongueGroove ?? 0) * 100)}
            oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueGroove: e.currentTarget.valueAsNumber / 100 })}
          />
        </label>
      </div>
    </div>
  </details>
</div>

<style>
  .oral-controls,
  .features {
    display: grid;
    gap: 0.65rem;
  }
  .advanced-controls {
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--sunken);
  }
  .advanced-controls summary {
    cursor: pointer;
    font-size: 0.8rem;
    font-weight: 650;
  }
  .advanced-controls[open] summary {
    margin-bottom: 0.65rem;
  }
  .oral-modes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .oral-modes button {
    flex: none;
    padding: 0.36rem 0.68rem;
    font-size: 0.78rem;
    cursor: pointer;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
    color: inherit;
  }
  .oral-modes button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .speech-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.4rem;
  }
  .speech-row input {
    min-width: 0;
  }
  .inline-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .two-col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: 0.55rem 0.75rem;
  }
  .features label {
    display: grid;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .features label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .override-ctrl {
    display: grid;
    gap: 0.25rem;
    font-size: 0.8rem;
  }
  .override-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .owner-notice {
    padding: 0.4rem 0.6rem;
    border-radius: 0.45rem;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, var(--sunken));
    font-size: 0.78rem;
  }
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>

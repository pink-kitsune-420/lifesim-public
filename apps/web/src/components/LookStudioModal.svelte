<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    BODY_PRESET_VALUES,
    BUILTIN_POSES,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    activeEditionAddon,
    anatomyExtensionsOf,
    identityAnatomyOf,
    isAdultHooksAllowed,
    onEditionChange,
    rigPaletteFromVisualSpec,
    resolveModularHair,
    setIdentityAnatomy,
    setPlayerVisualLook,
    visualSpecFromCharacter,
    type BodyFrameTrait,
    type CharacterVisualSpec,
    type ChestTrait,
    type FacialHairTrait,
    type MakeupConfig,
    type MeasurementUnit,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { BODY_PROPORTION_SLIDERS, formatSliderMeasure, loadMeasureUnit, saveMeasureUnit } from '../lib/units';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import HeadFaceControls from './HeadFaceControls.svelte';
  import type { OralAnimationInput } from '../lib/rig3d';
  import StudioStage3D from './StudioStage3D.svelte';

  let { onClose }: { onClose: () => void } = $props();

  let stageExpanded = $state(false);

  const snapshot = untrack(() => {
    const g = session.game!;
    const spec = visualSpecFromCharacter(g.player);
    const idProf = identityAnatomyOf(g, g.player.id);
    return {
      name: g.player.name,
      spec,
      bodyFrame: idProf.bodyFrame,
      chestTrait: idProf.chestTrait,
      facialHair: idProf.facialHair,
      age: g.player.age,
      customAnatomy: idProf.customAnatomy,
      note: typeof g.player.flags.appearanceNote === 'string' ? g.player.flags.appearanceNote : '',
    };
  });

  let visualLook = $state<CharacterVisualSpec>({ ...snapshot.spec });
  let bodyFrame = $state<BodyFrameTrait>(snapshot.bodyFrame);
  let chestTrait = $state<ChestTrait>(snapshot.chestTrait);
  let facialHair = $state<FacialHairTrait>(snapshot.facialHair);
  let customAnatomy = $state<Record<string, string | boolean | number>>({ ...(snapshot.customAnatomy ?? {}) });
  let appearanceNote = $state<string>(snapshot.note);
  let measureUnit = $state<MeasurementUnit>(loadMeasureUnit());
  let showFineProportions = $state(false);
  const shownBodySliders = $derived(showFineProportions ? BODY_PROPORTION_SLIDERS : BODY_PROPORTION_SLIDERS.filter((s) => s.tier === 'core'));
  let previewView = $state<'full' | 'upper' | 'lower' | 'portrait' | 'face'>('full');
  let oralState = $state<OralAnimationInput>({ mode: 'auto' });
  let makeupConfig = $state<MakeupConfig | undefined>(undefined);
  let previewPose = $state<'squat-stand' | 'flow-inhale' | 'combat-guard'>('squat-stand');
  let previewWear = $state<string>('casual');
  let addonTick = $state(0);
  const offEdition = onEditionChange(() => addonTick++);
  onDestroy(() => offEdition());
  const activeAddon = $derived.by(() => {
    addonTick;
    return activeEditionAddon(session.game?.player.age);
  });
  const anatomyExts = $derived.by(() => {
    addonTick;
    return anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(session.game?.player.age) });
  });
  const extraModes = $derived(activeAddon?.extraWearModes ?? []);

  const liveRigPalette = $derived.by(() => {
    const extra = extraModes.find((m) => m.id === previewWear);
    return rigPaletteFromVisualSpec(visualLook, {
      bodyFrame,
      chestTrait,
      facialHair,
      age: snapshot.age,
      customAnatomy,
      context: previewWear === 'athletic' ? 'workout' : 'casual',
      dressState: extra ? extra.dressState : previewWear === 'basewear' ? 'basewear' : 'clothed',
      displayName: snapshot.name,
    });
  });

  function setPreset(presetId: string) {
    const p = BODY_PRESET_VALUES[presetId];
    if (!p) return;
    visualLook = { ...visualLook, bodyPreset: presetId, ...p };
    bodyFrame =
      presetId === 'curvy' || presetId === 'petite' ? 'feminine' : presetId === 'broad' || presetId === 'athletic' ? 'masculine' : 'androgynous';
  }

  function setChest(style: string) {
    const clean = style === 'developed' || style === 'subtle' || style === 'bound' || style === 'post-top' ? style : 'flat';
    visualLook = { ...visualLook, chestStyle: clean };
    chestTrait =
      clean === 'developed'
        ? 'developed'
        : clean === 'subtle'
          ? 'subtle'
          : clean === 'bound'
            ? 'bound-compressed'
            : clean === 'post-top'
              ? 'post-top-surgery'
              : 'flat';
  }

  function randomizeLook() {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
    const preset = pick(CHARACTER_BODY_OPTIONS.bodyPreset);
    const chest = pick(CHARACTER_BODY_OPTIONS.chestStyle);
    setPreset(preset.id);
    setChest(chest.id);
    const hairStyle = pick(CHARACTER_VISUAL_OPTIONS.hairStyle).id;
    visualLook = {
      ...visualLook,
      skin: pick(CHARACTER_VISUAL_OPTIONS.skin).id,
      hairStyle,
      ...resolveModularHair({ hairStyle }),
      hairColor: pick(CHARACTER_VISUAL_OPTIONS.hairColor).id,
      outfitColor: pick(CHARACTER_VISUAL_OPTIONS.outfitColor).id,
      topStyle: pick(CHARACTER_BODY_OPTIONS.topStyle).id,
      bottomStyle: pick(CHARACTER_BODY_OPTIONS.bottomStyle).id,
      bottomColor: pick(CHARACTER_BODY_OPTIONS.bottomColor).id,
      shoeStyle: pick(CHARACTER_BODY_OPTIONS.shoeStyle).id,
      shoeColor: pick(CHARACTER_BODY_OPTIONS.shoeColor).id,
    };
  }

  function resetLook() {
    visualLook = { ...snapshot.spec };
    bodyFrame = snapshot.bodyFrame;
    chestTrait = snapshot.chestTrait;
    facialHair = snapshot.facialHair;
    customAnatomy = { ...(snapshot.customAnatomy ?? {}) };
    appearanceNote = snapshot.note;
  }

  function save() {
    session.mutate((g) => {
      const cleanNote = appearanceNote.trim().slice(0, 180);
      setPlayerVisualLook(g, { ...visualLook }, { appearanceNote: cleanNote });
      setIdentityAnatomy(g, g.player.id, { bodyFrame, chestTrait, facialHair, customAnatomy: { ...customAnatomy } });
    });
    onClose();
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') onClose();
  }}
/>

<div class="look-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="look-modal" role="dialog" aria-modal="true" aria-label="Body & Outfit Studio">
    <header class="look-head">
      <div>
        <h2>Body &amp; Outfit Studio</h2>
        <p class="sub">Changes update your 2D rig across minigames, portraits, and AI cutscenes.</p>
      </div>
      <button type="button" class="close-btn" onclick={onClose}>Close</button>
    </header>

    <div class="look-shell">
      <aside class="look-stage" class:stage-expanded={stageExpanded}>
        <div class="look-mobile-bar">
          <span class="look-mobile-title">{snapshot.name} · 3D Preview</span>
          <button type="button" class="seg-btn look-expand-btn" aria-expanded={stageExpanded} onclick={() => (stageExpanded = !stageExpanded)}>
            {stageExpanded ? 'Compact ▴' : 'Expand ▾'}
          </button>
        </div>
        <StudioStage3D
          palette={liveRigPalette}
          pose={BUILTIN_POSES[previewPose]}
          cameraMode={previewView === 'face'
            ? 'face'
            : previewView === 'portrait'
              ? 'bust'
              : previewView === 'upper'
                ? 'upper'
                : previewView === 'lower'
                  ? 'lower'
                  : 'full'}
          playerLabel={snapshot.name}
          visualSpec={visualLook}
          {oralState}
          {makeupConfig}
        />
        <div class="seg-row" role="group" aria-label="Studio camera">
          <button type="button" class="seg-btn" class:on={previewView === 'full'} onclick={() => (previewView = 'full')}>Full Body</button>
          <button type="button" class="seg-btn" class:on={previewView === 'upper'} onclick={() => (previewView = 'upper')}>Upper</button>
          <button type="button" class="seg-btn" class:on={previewView === 'lower'} onclick={() => (previewView = 'lower')}>Lower</button>
          <button type="button" class="seg-btn" class:on={previewView === 'portrait'} onclick={() => (previewView = 'portrait')}>Portrait</button>
          <button type="button" class="seg-btn" class:on={previewView === 'face'} onclick={() => (previewView = 'face')}>Face</button>
        </div>
        <div class="seg-row" role="group" aria-label="Studio pose">
          <button type="button" class="seg-btn" class:on={previewPose === 'squat-stand'} onclick={() => (previewPose = 'squat-stand')}>Stand</button>
          <button type="button" class="seg-btn" class:on={previewPose === 'flow-inhale'} onclick={() => (previewPose = 'flow-inhale')}>Open</button>
          <button type="button" class="seg-btn" class:on={previewPose === 'combat-guard'} onclick={() => (previewPose = 'combat-guard')}>
            Active
          </button>
        </div>
        <div class="seg-row" role="group" aria-label="Studio wear">
          <button type="button" class="seg-btn" class:on={previewWear === 'casual'} onclick={() => (previewWear = 'casual')}>Outfit</button>
          <button type="button" class="seg-btn" class:on={previewWear === 'athletic'} onclick={() => (previewWear = 'athletic')}>Athletic</button>
          <button type="button" class="seg-btn" class:on={previewWear === 'basewear'} onclick={() => (previewWear = 'basewear')}>Basewear</button>
          {#each extraModes as wm (wm.id)}
            <button type="button" class="seg-btn" class:on={previewWear === wm.id} onclick={() => (previewWear = wm.id)}>{wm.label}</button>
          {/each}
        </div>
        <div class="seg-row">
          <button type="button" class="seg-btn" onclick={randomizeLook}>Randomize</button>
          <button type="button" class="seg-btn" onclick={resetLook}>Reset</button>
        </div>
      </aside>

      <div class="look-controls">
        <section class="block">
          <div class="block-head-row">
            <h3>Body &amp; Proportions</h3>
            <div class="unit-toggle" role="group" aria-label="Measurement units">
              <button type="button" class:on={measureUnit === 'metric'} onclick={() => (measureUnit = saveMeasureUnit('metric'))}>cm</button>
              <button type="button" class:on={measureUnit === 'imperial'} onclick={() => (measureUnit = saveMeasureUnit('imperial'))}>ft/in</button>
            </div>
          </div>
          <div class="chips">
            {#each CHARACTER_BODY_OPTIONS.bodyPreset as p (p.id)}
              <button type="button" class="chip" class:on={(visualLook.bodyPreset ?? 'average') === p.id} onclick={() => setPreset(p.id)}>
                {p.label}
              </button>
            {/each}
          </div>
          <div class="slider-grid">
            {#each shownBodySliders as sl (sl.key)}
              <label class="slider-field">
                <span>{sl.label} <b>{formatSliderMeasure(visualLook, sl, measureUnit)}</b></span>
                <input
                  type="range"
                  min={sl.min}
                  max={sl.max}
                  value={Number(visualLook[sl.key] ?? 100)}
                  oninput={(e) => (visualLook = { ...visualLook, [sl.key]: String(e.currentTarget.value) })}
                />
              </label>
            {/each}
          </div>
          <div>
            <button
              type="button"
              class="fine-toggle"
              aria-expanded={showFineProportions}
              onclick={() => (showFineProportions = !showFineProportions)}
            >
              {showFineProportions ? 'Hide fine proportions ▴' : 'Fine-tune all 11 proportions (+6) ▾'}
            </button>
          </div>
          <div class="chips">
            {#each CHARACTER_BODY_OPTIONS.chestStyle as cs (cs.id)}
              <button type="button" class="chip" class:on={(visualLook.chestStyle ?? 'flat') === cs.id} onclick={() => setChest(cs.id)}>
                {cs.label}
              </button>
            {/each}
          </div>
        </section>

        <section class="block">
          <HeadFaceControls
            look={visualLook}
            {oralState}
            {makeupConfig}
            onMakeupChange={(next) => (makeupConfig = next)}
            onOralStateChange={(next) => {
              oralState = next;
              previewView = 'face';
            }}
            onChange={(look) => {
              visualLook = look;
              if (previewView !== 'face') previewView = 'portrait';
            }}
          />
        </section>
        <section class="block">
          <h3>Hair, skin &amp; accessories</h3>
          <div class="row-grid">
            <label>
              <span>Skin tone</span>
              <select value={visualLook.skin} onchange={(e) => (visualLook = { ...visualLook, skin: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.skin as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Hair style</span>
              <select
                value={visualLook.hairStyle}
                onchange={(e) =>
                  (visualLook = { ...visualLook, hairStyle: e.currentTarget.value, ...resolveModularHair({ hairStyle: e.currentTarget.value }) })}
              >
                {#each CHARACTER_VISUAL_OPTIONS.hairStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Hair color</span>
              <select value={visualLook.hairColor} onchange={(e) => (visualLook = { ...visualLook, hairColor: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.hairColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Facial hair</span>
              <select
                value={visualLook.facialHair}
                onchange={(e) => {
                  const v = e.currentTarget.value;
                  facialHair = v === 'none' ? 'none' : v === 'full-beard' ? 'full' : 'light';
                  visualLook = { ...visualLook, facialHair: v };
                }}
              >
                {#each CHARACTER_VISUAL_OPTIONS.facialHair as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Glasses</span>
              <select value={visualLook.glasses} onchange={(e) => (visualLook = { ...visualLook, glasses: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.glasses as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Earrings</span>
              <select value={visualLook.earrings} onchange={(e) => (visualLook = { ...visualLook, earrings: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.earrings as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
          </div>
        </section>

        <section class="block">
          <h3>Outfit</h3>
          <div class="row-grid">
            <label>
              <span>Top style</span>
              <select value={visualLook.topStyle ?? 'tee'} onchange={(e) => (visualLook = { ...visualLook, topStyle: e.currentTarget.value })}>
                {#each CHARACTER_BODY_OPTIONS.topStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Top color</span>
              <select value={visualLook.outfitColor} onchange={(e) => (visualLook = { ...visualLook, outfitColor: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.outfitColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Bottom style</span>
              <select
                value={visualLook.bottomStyle ?? 'jeans'}
                onchange={(e) => (visualLook = { ...visualLook, bottomStyle: e.currentTarget.value })}
              >
                {#each CHARACTER_BODY_OPTIONS.bottomStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Bottom color</span>
              <select
                value={visualLook.bottomColor ?? 'denim'}
                onchange={(e) => (visualLook = { ...visualLook, bottomColor: e.currentTarget.value })}
              >
                {#each CHARACTER_BODY_OPTIONS.bottomColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Shoes</span>
              <select value={visualLook.shoeStyle ?? 'sneakers'} onchange={(e) => (visualLook = { ...visualLook, shoeStyle: e.currentTarget.value })}>
                {#each CHARACTER_BODY_OPTIONS.shoeStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label>
              <span>Shoe color</span>
              <select value={visualLook.shoeColor ?? 'white'} onchange={(e) => (visualLook = { ...visualLook, shoeColor: e.currentTarget.value })}>
                {#each CHARACTER_BODY_OPTIONS.shoeColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
          </div>
          <label class="full">
            <span>Appearance note</span>
            <input type="text" bind:value={appearanceNote} maxlength="180" placeholder="Optional detail for AI scenes & cutscenes…" />
          </label>
        </section>

        {#if anatomyExts.length > 0}
          <section class="block" aria-label="Installed body and roleplay extensions">
            <h3>Installed Body &amp; Roleplay Extensions</h3>
            <AnatomyExtensionsPanel extensions={anatomyExts} values={customAnatomy} unit={measureUnit} onChange={(next) => (customAnatomy = next)} />
          </section>
        {/if}
      </div>
    </div>

    <footer class="look-foot">
      <button type="button" class="close-btn" onclick={onClose}>Cancel</button>
      <button type="button" class="primary" onclick={save}>Save Look</button>
    </footer>
  </div>
</div>

<style>
  .look-backdrop {
    position: fixed;
    inset: 0;
    background: var(--modal-backdrop, #0c1018d9);
    display: grid;
    place-items: center;
    padding: 1rem;
    z-index: 80;
  }
  .look-modal {
    width: min(64rem, 96vw);
    max-height: 92dvh;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--modal-shadow, 0 24px 64px #000a);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .look-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    padding: 0.9rem 1.2rem;
    border-bottom: 1px solid var(--line);
  }
  .look-head h2 {
    margin: 0;
    font-size: var(--t-lg);
  }
  .sub {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .look-shell {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(16.5rem, 20rem) minmax(0, 1fr);
    overflow: hidden;
  }
  .look-stage {
    padding: 0.85rem;
    background: var(--sunken);
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
    overflow-y: auto;
  }
  .look-mobile-bar {
    display: none;
  }
  .look-controls {
    padding: 0.9rem 1.1rem;
    display: grid;
    gap: 1rem;
    overflow-y: auto;
    min-width: 0;
    align-content: start;
  }
  .block {
    display: grid;
    gap: 0.5rem;
  }
  .block-head-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .unit-toggle {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    overflow: hidden;
    background: var(--sunken);
  }
  .unit-toggle button {
    min-height: 1.9rem;
    padding: 0.15rem 0.55rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .unit-toggle button.on {
    background: var(--sodium-dim);
    color: var(--sodium);
  }
  h3 {
    margin: 0;
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .seg-row,
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .seg-btn,
  .chip {
    min-height: 2.35rem;
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .seg-btn {
    flex: 1;
    border-radius: var(--r-sm);
  }
  .seg-btn.on,
  .chip.on {
    border-color: var(--sodium);
    background: var(--sodium-dim);
  }
  .slider-grid,
  .row-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: 0.55rem;
  }
  label {
    display: grid;
    gap: 0.22rem;
    min-width: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .slider-field {
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .slider-field > span {
    display: flex;
    justify-content: space-between;
  }
  .slider-field b {
    color: var(--sodium);
  }
  .slider-field input[type='range'] {
    width: 100%;
    accent-color: var(--sodium);
  }
  label select,
  label input[type='text'] {
    width: 100%;
    min-width: 0;
    min-height: 2.3rem;
    padding: 0.35rem 0.55rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .look-foot {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0.8rem 1.2rem;
    border-top: 1px solid var(--line);
    background: var(--sunken);
  }
  .close-btn,
  .primary {
    min-height: 2.4rem;
    padding: 0.4rem 0.95rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  .close-btn {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .primary {
    background: var(--sodium);
    color: #1c2029;
    border: 1px solid var(--sodium);
  }
  .fine-toggle {
    min-height: 2rem;
    padding: 0.24rem 0.68rem;
    border-radius: 999px;
    border: 1px dashed var(--line);
    background: var(--sunken);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .fine-toggle:hover,
  .fine-toggle[aria-expanded='true'] {
    border-style: solid;
    border-color: var(--sodium);
    color: var(--sodium);
  }
  @media (max-width: 780px) {
    .look-backdrop {
      padding: 0;
    }
    .look-modal {
      width: 100vw;
      max-height: 100dvh;
      height: 100dvh;
      border-radius: 0;
      border-inline: 0;
    }
    .look-head {
      padding: 0.65rem 0.9rem;
    }
    .look-shell {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      overflow: hidden;
    }
    .look-stage {
      border-right: none;
      border-bottom: 1px solid var(--line);
      padding: 0.45rem 0.65rem;
      gap: 0.3rem;
      max-height: 41dvh;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .look-stage.stage-expanded {
      max-height: 58dvh;
    }
    .look-stage > :global(*) {
      flex-shrink: 0;
    }
    .look-mobile-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .look-mobile-title {
      font-size: var(--t-xs);
      font-weight: 700;
      color: var(--paper);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .look-expand-btn {
      flex: 0 0 auto !important;
      padding: 0.2rem 0.65rem;
    }
    .look-stage :global(.rig3d-viewport) {
      height: 10.75rem;
    }
    .look-stage.stage-expanded :global(.rig3d-viewport) {
      height: 16.5rem;
    }
    .look-stage .seg-row {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.28rem;
      padding-bottom: 1px;
    }
    .look-stage .seg-row::-webkit-scrollbar {
      display: none;
    }
    .look-stage .seg-btn {
      flex: 0 0 auto;
      min-height: 2.15rem;
      padding-inline: 0.62rem;
    }
    .look-controls {
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: 0.75rem 0.9rem calc(1.25rem + env(safe-area-inset-bottom, 0px));
    }
    .look-foot {
      padding: 0.65rem 0.9rem calc(0.65rem + env(safe-area-inset-bottom, 0px));
    }
    .chip,
    .close-btn,
    .primary {
      min-height: 2.55rem;
    }
  }
</style>

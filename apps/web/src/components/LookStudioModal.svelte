<script lang="ts">
  import PieceLooks from './PieceLooks.svelte';
  import { type PieceLookPlan, applyPieceLook } from '@lifesim/bundled';
  import StudioWorkspace from './StudioWorkspace.svelte';
  import { onDestroy, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    BODY_HAIR_PRESET_OPTIONS,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    activeEditionAddon,
    anatomyExtensionsOf,
    bodyHairOf,
    defaultBodyHairProfile,
    identityAnatomyOf,
    isAdultHooksAllowed,
    onEditionChange,
    rigPaletteFromVisualSpec,
    resolveModularHair,
    setBodyHairEnabled,
    setBodyHairPreset,
    setIdentityAnatomy,
    setPlayerVisualLook,
    garmentPieces,
    outerwearPath,
    planStudioGarment,
    applyStudioGarment,
    type BodyHairPreset,
    type BodyHairProfile,
    type StudioGarmentPlan,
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
  import { createStudio } from '../lib/studio/session.svelte';
  import { timed } from '../lib/studio/profile';
  import { onOuterwearChange, onAnatomyChange } from '@lifesim/bundled';
  import StudioControl from './StudioControl.svelte';

  import BodyShapeControls from './BodyShapeControls.svelte';

  import NailFinishControls from './NailFinishControls.svelte';
  import HeadFaceControls from './HeadFaceControls.svelte';
  import type { OralAnimationInput } from '../lib/rig3d';
  import IndividualFeatures from './IndividualFeatures.svelte';
  import BodyPlanControls from "./BodyPlanControls.svelte";
  import SkinMarks from './SkinMarks.svelte';
  import { markSlots, skinMarkStart } from '@lifesim/bundled';
  let markTool = $state<SkinMarks>();
  let marking = $state(false);
  import StudioStage3D from './StudioStage3D.svelte';

  let { onClose }: { onClose: () => void } = $props();

  let stageExpanded = $state(false);

  const snapshot = untrack(() => {
    const g = session.game!;
    const spec = visualSpecFromCharacter(g.player);
    const idProf = identityAnatomyOf(g, g.player.id);
    return {
      name: g.player.name,
      biologyProfile: g.player.flags.biologyProfile,
      time: g.world.time,
      starts: (g.player.flags.skinMarkStarts ?? {}) as Record<string, number>,
      spec,
      bodyFrame: idProf.bodyFrame,
      chestTrait: idProf.chestTrait,
      pronouns: idProf.pronounDisplay,
      facialHair: idProf.facialHair,
      age: g.player.age,
      customAnatomy: idProf.customAnatomy,
      bodyHair: bodyHairOf(g, g.player.id),
      note: typeof g.player.flags.appearanceNote === 'string' ? g.player.flags.appearanceNote : '',
    };
  });

  let visualLook = $state<CharacterVisualSpec>({ ...snapshot.spec });
  let bodyFrame = $state<BodyFrameTrait>(snapshot.bodyFrame);
  let chestTrait = $state<ChestTrait>(snapshot.chestTrait);
  let facialHair = $state<FacialHairTrait>(snapshot.facialHair);
  let bodyHairPreset = $state<BodyHairPreset>(snapshot.bodyHair.preset);
  let bodyHairEnabled = $state<boolean>(snapshot.bodyHair.enabled);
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
  const topChoices = $derived.by(() => {
    void addonTick;
    return CHARACTER_BODY_OPTIONS.topStyle;
  });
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

  let comparing = $state(false);
  function markStarted(k: (typeof markSlots)[number]) {
    return skinMarkStart(snapshot.spec[k], visualLook[k], snapshot.starts[k], snapshot.time);
  }
  function paletteFor(original: boolean) {
    const extra = extraModes.find((m) => m.id === previewWear);
    return timed('palette', () =>
      rigPaletteFromVisualSpec(original ? snapshot.spec : visualLook, {
        bodyFrame: original ? snapshot.bodyFrame : bodyFrame,
        chestTrait: original ? snapshot.chestTrait : chestTrait,
        facialHair: original ? snapshot.facialHair : facialHair,
        bodyHair: original ? snapshot.bodyHair : defaultBodyHairProfile({ bodyFrame, facialHair, bodyHairPreset, bodyHairEnabled }),
        age: snapshot.age,
        biologyProfile: snapshot.biologyProfile,
        markTime: snapshot.time,
        markStarts: Object.fromEntries(markSlots.map(k => [k, original ? snapshot.starts[k] : markStarted(k)])),
        pronouns: snapshot.pronouns,
        customAnatomy: original ? snapshot.customAnatomy : customAnatomy,
        context: previewWear === 'athletic' ? 'workout' : 'casual',
        dressState: extra ? extra.dressState : previewWear === 'basewear' ? 'basewear' : 'clothed',
        displayName: snapshot.name,
      }),
    );
  }
  const liveRigPalette = $derived(paletteFor(false));
  const originalRigPalette = $derived(paletteFor(true));

  function randomizeLook() {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
    const preset = pick(CHARACTER_BODY_OPTIONS.bodyPreset);
    const chest = pick(CHARACTER_BODY_OPTIONS.chestStyle);

    const hairStyle = pick(CHARACTER_VISUAL_OPTIONS.hairStyle).id;
    studio.bodyPreset(preset.id, chest.id, {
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
    });
  }

  function resetLook() {
    visualLook = { ...snapshot.spec };
    bodyFrame = snapshot.bodyFrame;
    chestTrait = snapshot.chestTrait;
    facialHair = snapshot.facialHair;
    bodyHairPreset = snapshot.bodyHair.preset;
    bodyHairEnabled = snapshot.bodyHair.enabled;
    customAnatomy = { ...(snapshot.customAnatomy ?? {}) };
    appearanceNote = snapshot.note;
  }

  let pending = $state.raw<PieceLookPlan>();
  let linked = $state.raw<StudioGarmentPlan>();
  let linkError = $state('');
  const proposal = $derived.by(() => {
    void session.version;
    void addonTick;
    const path = outerwearPath(visualLook.topStyle);
    if (session.game && path && !studio.track.preview)
      return planStudioGarment(session.game, path.item, visualLook.topLayer !== 'removed', studio.view.floorStyle === path.style);
  });
  $effect(() => {
    if (linked && linked !== proposal) linked = undefined;
  });
  function save() {
    linkError = '';
    let saved = false;
    studio.track.finish();
    session.mutate((g) => {
      if (pending) {
        if (linked) {
          linkError = 'Choose one wardrobe operation.';
          return;
        }
        linkError = applyPieceLook(g, pending) ?? '';
        if (linkError) {
          pending = undefined;
          return;
        }
      }
      if (linked) {
        if (linked !== proposal) {
          linkError = 'Review the wardrobe change again.';
          return;
        }
        linkError = applyStudioGarment(g, linked) ?? '';
        if (linkError) {
          linked = undefined;
          return;
        }
      }
      const cleanNote = appearanceNote.trim().slice(0, 180);
      setPlayerVisualLook(g, { ...visualLook }, { appearanceNote: cleanNote });
      setIdentityAnatomy(g, g.player.id, { bodyFrame, chestTrait, facialHair, customAnatomy: { ...customAnatomy } });
      if (bodyHairPreset !== snapshot.bodyHair.preset) setBodyHairPreset(g, g.player.id, bodyHairPreset);
      if (bodyHairEnabled !== snapshot.bodyHair.enabled) setBodyHairEnabled(g, g.player.id, bodyHairEnabled);
      saved = true;
    });
    if (saved) onClose();
  }

  const studio = createStudio(
    () => ({ look: visualLook, fields: customAnatomy, traits: { bodyFrame, chestTrait, facialHair } }),
    () => liveRigPalette,
    () => anatomyExts,
    (next, ids) => {
      if (ids.some((k) => k.startsWith('lifesim.look.'))) visualLook = next.look as typeof visualLook;
      if (ids.some((k) => k.includes(':'))) customAnatomy = next.fields;
      if (ids.includes('lifesim.trait.bodyFrame')) bodyFrame = next.traits.bodyFrame as typeof bodyFrame;
      if (ids.includes('lifesim.trait.chestTrait')) chestTrait = next.traits.chestTrait as typeof chestTrait;
      if (ids.includes('lifesim.trait.facialHair')) facialHair = next.traits.facialHair as typeof facialHair;
    },
  );
  untrack(() => {
    const path = outerwearPath(snapshot.spec.topStyle),
      g = session.game;
    if (
      g &&
      path &&
      snapshot.spec.topLayer === 'removed' &&
      g.player.homeId === g.player.location &&
      garmentPieces(g).filter((p) => p.item === path.item && p.here && !p.support).length === 1
    )
      studio.view.floorStyle = path.style;
  });
  onDestroy(onOuterwearChange(() => addonTick++));
  onDestroy(onAnatomyChange(() => addonTick++));
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) onClose();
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

    <StudioWorkspace page="look" editing openEditor={() => {}}>
      {#snippet viewport()}
        <aside class="look-stage" class:stage-expanded={stageExpanded}>
          <div class="look-mobile-bar">
            <span class="look-mobile-title">{snapshot.name} · 3D Preview</span>
            <button type="button" class="seg-btn look-expand-btn" aria-expanded={stageExpanded} onclick={() => (stageExpanded = !stageExpanded)}>
              {stageExpanded ? 'Compact ▴' : 'Expand ▾'}
            </button>
          </div>
          <div class="seg-row look-actions">
            <button type="button" class="seg-btn" class:on={comparing} aria-pressed={comparing} onclick={() => (comparing = !comparing)}>
              {comparing ? 'Show edits' : 'Compare original'}
            </button>
            <button type="button" class="seg-btn" onclick={randomizeLook}>Randomize</button>
            <button type="button" class="seg-btn" onclick={resetLook}>Reset</button>
          </div>
          <StudioStage3D
            allowSculpt={!comparing}
            onSkinPoint={marking && !comparing && markTool ? (point) => markTool?.place(point) : undefined}
            palette={comparing ? originalRigPalette : liveRigPalette}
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
            visualSpec={comparing ? snapshot.spec : visualLook}
            {oralState}
            makeupConfig={comparing ? undefined : makeupConfig}
          />
          <div class="seg-row" role="group" aria-label="Studio camera">
            <button type="button" class="seg-btn" class:on={previewView === 'full'} onclick={() => (previewView = 'full')}>Full Body</button>
            <button type="button" class="seg-btn" class:on={previewView === 'upper'} onclick={() => (previewView = 'upper')}>Upper</button>
            <button type="button" class="seg-btn" class:on={previewView === 'lower'} onclick={() => (previewView = 'lower')}>Lower</button>
            <button type="button" class="seg-btn" class:on={previewView === 'portrait'} onclick={() => (previewView = 'portrait')}>Portrait</button>
            <button type="button" class="seg-btn" class:on={previewView === 'face'} onclick={() => (previewView = 'face')}>Face</button>
          </div>
          <div class="seg-row" role="group" aria-label="Studio pose">
            <button type="button" class="seg-btn" class:on={previewPose === 'squat-stand'} onclick={() => (previewPose = 'squat-stand')}>
              Stand
            </button>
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
        </aside>
      {/snippet}
      <div class="look-controls" data-studio-scroll>
        <BodyShapeControls look={visualLook} palette={liveRigPalette} extensions={anatomyExts} values={customAnatomy} />
        <section tabindex="-1" data-section="guided" class="block">
          <div class="block-head-row">
            <h3>Body &amp; Proportions</h3>
            <div class="unit-toggle" role="group" aria-label="Measurement units">
              <button type="button" class:on={measureUnit === 'metric'} onclick={() => (measureUnit = saveMeasureUnit('metric'))}>cm</button>
              <button type="button" class:on={measureUnit === 'imperial'} onclick={() => (measureUnit = saveMeasureUnit('imperial'))}>ft/in</button>
            </div>
          </div>
          <div class="chips">
            {#each CHARACTER_BODY_OPTIONS.bodyPreset as p (p.id)}
              <button type="button" class="chip" class:on={(visualLook.bodyPreset ?? 'average') === p.id} onclick={() => studio.bodyPreset(p.id)}>
                {p.label}
              </button>
            {/each}
          </div>
          <div class="slider-grid">
            {#each shownBodySliders as sl (sl.key)}
              <StudioControl id={'lifesim.look.' + sl.key} label={sl.label} measurement={formatSliderMeasure(visualLook, sl, measureUnit)} />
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
              <button type="button" class="chip" class:on={(visualLook.chestStyle ?? 'flat') === cs.id} onclick={() => studio.chestProfile(cs.id)}>
                {cs.label}
              </button>
            {/each}
          </div>
        </section>

        <section class="block">
          <BodyPlanControls look={visualLook} change={patch=>studio.choose("Edit body plan",patch)} />
          <IndividualFeatures look={visualLook} change={patch=>studio.choose('Edit individual features',patch)} />
          <SkinMarks bind:this={markTool} bind:armed={marking} look={visualLook} biologyProfile={snapshot.biologyProfile} elapsedDays={k => Math.max(0, snapshot.time - markStarted(k)) / 1440} change={patch => studio.choose('Edit skin mark', patch)} />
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
              <span>Body hair</span>
              <select bind:value={bodyHairPreset}>
                {#each BODY_HAIR_PRESET_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
            <label style="display:flex;align-items:center;gap:0.35rem;flex-direction:row;">
              <input type="checkbox" checked={!bodyHairEnabled} onchange={(e) => (bodyHairEnabled = !e.currentTarget.checked)} />
              <span>No Body Hair Growth</span>
            </label>
            <label>
              <span>Earrings</span>
              <select value={visualLook.earrings} onchange={(e) => (visualLook = { ...visualLook, earrings: e.currentTarget.value })}>
                {#each CHARACTER_VISUAL_OPTIONS.earrings as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
              </select>
            </label>
          </div>
          <NailFinishControls
            look={visualLook}
            change={(field, value) => {
              visualLook = { ...visualLook, [field]: value };
            }}
          />
        </section>

        <section class="block">
          <h3>Outfit</h3>
          <div class="row-grid">
            <label>
              <span>Top style</span>
              <select value={visualLook.topStyle ?? 'tee'} onchange={(e) => (visualLook = { ...visualLook, topStyle: e.currentTarget.value })}>
                {#each topChoices as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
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
            <AnatomyExtensionsPanel extensions={anatomyExts} values={customAnatomy} unit={measureUnit} />
          </section>
        {/if}
      </div>
    </StudioWorkspace>

    <footer class="look-foot">
      <PieceLooks bind:pending disabled={!!linked} />
      {#if proposal && !pending}
        <label class="inventory">
          <input
            type="checkbox"
            checked={!!linked}
            disabled={!!proposal.reason}
            onchange={(e) => {
              linked = e.currentTarget.checked ? proposal : undefined;
              linkError = '';
            }}
          />
          Also {proposal.destination} · {proposal.label}
          {#if proposal.minutes}({proposal.minutes} min){/if}
          {#if proposal.reason}
            · {proposal.reason}{/if}
        </label>
      {/if}
      {#if linkError}<span role="alert">{linkError}</span>{/if}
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
    padding: 0.45rem;
    z-index: 80;
  }
  .look-modal {
    width: min(100rem, 98vw);
    height: 96dvh;
    max-height: calc(100dvh - 1rem);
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
  .inventory {
    margin-right: auto;
    align-self: center;
    font-size: var(--t-sm);
  }
  .look-foot {
    display: flex;
    flex-wrap: wrap;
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
  @media (max-width: 960px) {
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
  .look-controls {
    background: var(--raised);
    border-radius: var(--r-md);
    min-height: 0;
    overflow: auto;
    gap: 0.65rem;
    padding: 0.25rem 0.75rem 0.75rem;
    grid-template-columns: minmax(0, 1fr);
  }
  .look-stage {
    height: 100%;
  }
  @media (min-width: 961px) {
    .look-stage :global(.rig3d-viewport) {
      height: clamp(16rem, 46dvh, 36rem);
    }
  }
  @media (max-width: 960px) {
    .look-head .sub {
      display: none;
    }
    .look-head h2 {
      font-size: 1rem;
    }
    .look-stage {
      max-height: 36dvh;
    }
    .look-controls {
      padding: 0.2rem 0.42rem 0.6rem;
    }
  }
  .look-stage .seg-row {
    flex-shrink: 0;
  }
  .look-stage :global(.rig3d-viewport) {
    container-type: size;
  }
  @container (height < 280px) {
    .look-stage :global(.rig3d-hud-hint) {
      display: none;
    }
    .look-stage :global(.rig3d-pan) {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.14rem;
      top: 58%;
    }
    .look-stage :global(.pan-row) {
      display: contents;
    }
    .look-stage :global(.pan-btn) {
      min-height: 1.85rem;
      width: 1.85rem;
    }
  }
  @media (max-height: 720px) {
    .look-head {
      padding: 0.35rem 0.64rem;
    }
    .look-head .sub {
      display: none;
    }
    .look-foot {
      padding: 0.32rem 0.64rem;
    }
  }
  @media (max-width: 960px) {
    .look-head {
      padding: 0.35rem 0.6rem;
    }
    .look-stage.stage-expanded {
      max-height: 52dvh;
    }
    .look-stage .look-actions {
      order: 1;
    }
  }
  @media (min-width: 680px) and (max-width: 960px) and (max-height: 600px) {
    .look-stage,
    .look-stage.stage-expanded {
      max-height: none;
    }
  }
</style>

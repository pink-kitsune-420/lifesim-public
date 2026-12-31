<script lang="ts">
  import PieceLooks from './PieceLooks.svelte';
  import { type PieceLookPlan, applyPieceLook } from '@lifesim/bundled';
  import StudioWorkspace from './StudioWorkspace.svelte';
  import { onDestroy, untrack } from 'svelte';
  import {
    BUILTIN_POSES,
    CHARACTER_ART_STYLE_OPTIONS,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    activeEditionAddon,
    anatomyExtensionsOf,
    bodyHairOf,
    characterDesignsOf,
    characterStatureOf,
    characterStyleOf,
    chibiPresetsOf,
    defaultBodyHairProfile,
    identityAnatomyOf,
    isAdultHooksAllowed,
    onEditionChange,
    rigPaletteFromVisualSpec,
    resolveModularHair,
    scaleTraditionsOf,
    setBodyHairEnabled,
    setBodyHairPreset,
    setCharacterStature,
    setCharacterStyle,
    setIdentityAnatomy,
    setPlayerVisualLook,
    snapshotCharacterCard,
    garmentPieces,
    outerwearPath,
    planStudioGarment,
    applyStudioGarment,
    type BodyHairPreset,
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
  import { loadMeasureUnit } from '../lib/units';
  import { passports } from '../lib/passports.svelte';
  import { downloadJson } from '../lib/studio/download';
  import { createStudio } from '../lib/studio/session.svelte';
  import { timed } from '../lib/studio/profile';
  import { onOuterwearChange, onAnatomyChange } from '@lifesim/bundled';
  import type { OralAnimationInput } from '../lib/rig3d';
  import type SkinMarks from './SkinMarks.svelte';
  import CharacterEditorTabs from './character/CharacterEditorTabs.svelte';
  import type { CharacterEditorTabId } from '../lib/studio/sections';
  import { markSlots, skinMarkStart } from '@lifesim/bundled';
  let markTool = $state<SkinMarks>();
  let marking = $state(false);
  import StudioStage3D from './StudioStage3D.svelte';
  import { EDITOR_FRAMINGS } from '../lib/studio/framing';
  import { exportSceneToBlenderZip, exportSceneToGlb, triggerBlobDownload } from '../lib/export/scene-exporter';

  let { onClose, who = undefined }: { onClose: () => void; who?: string } = $props();

  let stageExpanded = $state(false);
  let studioStageRef = $state<{ getExportRoot: () => import('three').Object3D | null } | null>(null);
  let exportBusy = $state(false);

  const snapshot = untrack(() => {
    const g = session.game!;
    const targetId = !session.shared && who && Object.hasOwn(g.world.characters, who) ? who : g.player.id;
    const ch = g.world.characters[targetId] ?? g.player;
    const spec = visualSpecFromCharacter(ch);
    const idProf = identityAnatomyOf(g, targetId);
    const stature = characterStatureOf(g, targetId);
    const style = characterStyleOf(g, targetId);
    return {
      targetId,
      isPlayer: targetId === g.player.id,
      name: ch.name,
      biologyProfile: ch.flags.biologyProfile,
      time: g.world.time,
      starts: (ch.flags.skinMarkStarts ?? {}) as Record<string, number>,
      spec,
      bodyFrame: idProf.bodyFrame,
      chestTrait: idProf.chestTrait,
      pronouns: idProf.pronounDisplay,
      facialHair: idProf.facialHair,
      age: ch.age,
      customAnatomy: idProf.customAnatomy,
      bodyHair: bodyHairOf(g, targetId),
      note: typeof ch.flags.appearanceNote === 'string' ? ch.flags.appearanceNote : '',
      scaleTradition: stature.scaleTradition ?? '',
      heightScale: stature.heightScale ?? 1,
      charStyleFigure: style?.figure ?? '',
      charStyleArt: style?.artStyle ?? '',
    };
  });

  let scaleTradition = $state<string>(snapshot.scaleTradition);
  let heightScale = $state<number>(snapshot.heightScale);
  let charStyleFigure = $state<string>(snapshot.charStyleFigure);
  let charStyleArt = $state<string>(snapshot.charStyleArt);
  let passportNotice = $state('');
  const studioChibiPresets = $derived(
    session.game ? chibiPresetsOf(session.game.content).filter((p) => p.id !== 'rounded' && p.id !== 'compact') : [],
  );
  const studioDesignPresets = $derived(session.game ? characterDesignsOf(session.game.content) : []);
  const studioTraditions = $derived(session.game ? scaleTraditionsOf(session.game.content) : []);
  function saveStudioPassport() {
    const g = session.game;
    if (!g) return;
    const card = snapshotCharacterCard(g, snapshot.targetId, { includeWriting: true });
    card.player.visualLook = { ...visualLook, ...(makeupConfig?.style ? { makeupStyle: makeupConfig.style } : {}) };
    card.player.scaleTradition = scaleTradition || undefined;
    card.player.heightScale = Math.abs(heightScale - 1) >= 0.005 ? heightScale : undefined;
    card.player.characterStyle =
      charStyleFigure || charStyleArt
        ? { ...(charStyleFigure ? { figure: charStyleFigure } : {}), ...(charStyleArt ? { artStyle: charStyleArt } : {}) }
        : undefined;
    const res = passports.save(card);
    passportNotice = res.note ?? `Saved “${res.entry.card.player.name}” to OC Passports!`;
  }
  function loadStudioPassport(id: string) {
    const found = passports.entries.find((e) => e.id === id);
    if (!found) return;
    const p = found.card.player;
    if (p.visualLook) visualLook = { ...visualLook, ...(p.visualLook as Partial<CharacterVisualSpec>) };
    scaleTradition = p.scaleTradition ?? '';
    heightScale = typeof p.heightScale === 'number' ? p.heightScale : 1;
    charStyleFigure = p.characterStyle?.figure ?? '';
    charStyleArt = p.characterStyle?.artStyle ?? '';
    if (p.appearanceNote !== undefined) appearanceNote = p.appearanceNote;
    passportNotice = `Loaded “${p.name}” into preview — click Save Look to apply.`;
  }
  function downloadStudioPassport() {
    const g = session.game;
    if (!g) return;
    const card = snapshotCharacterCard(g, snapshot.targetId, { includeWriting: true, includePortrait: true });
    downloadJson(`${snapshot.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'character'}-passport.json`, JSON.stringify(card, null, 2));
  }
  async function exportStudioCharacter(format: 'glb' | 'blender-zip') {
    if (exportBusy) return;
    const g = session.game;
    const root = studioStageRef?.getExportRoot() ?? null;
    if (!g || !root) {
      passportNotice = '3D preview is not ready yet — wait a moment and try again.';
      return;
    }
    exportBusy = true;
    try {
      const card = snapshotCharacterCard(g, snapshot.targetId, { includeWriting: true, includePortrait: false }) as unknown as Record<
        string,
        unknown
      >;
      const opts = {
        name: snapshot.name || 'character',
        rigMode: 'rigged' as const,
        poseMode: 'current-pose' as const,
        includePassports: true,
        useToonShading: true,
        worldName: g.world.scenario ?? 'LifeSim World',
      };
      const inputs = {
        characters: [{ id: snapshot.targetId, name: snapshot.name || 'character', root, isPlayer: snapshot.isPlayer, passport: card }],
      };
      const res = format === 'blender-zip' ? await exportSceneToBlenderZip(inputs, opts) : await exportSceneToGlb(inputs, opts);
      triggerBlobDownload(res.blob, res.filename);
      passportNotice = `Exported ${res.filename} (${res.manifest.stats.triangleCount.toLocaleString()} tris · ${res.manifest.stats.boneCount} bones).`;
    } catch (err) {
      passportNotice = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      exportBusy = false;
    }
  }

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
  let lookCharTab = $state<CharacterEditorTabId>('body');
  let previewView = $state<'full' | 'upper' | 'lower' | 'portrait' | 'face'>('full');
  const lookCameras = { full: 'full', upper: 'upper', lower: 'lower', portrait: 'bust', face: 'face' } as const;
  let oralState = $state<OralAnimationInput>({ mode: 'auto' });
  let makeupConfig = $state<MakeupConfig | undefined>(snapshot.spec.makeupStyle ? { style: snapshot.spec.makeupStyle } : undefined);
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
    return activeEditionAddon(snapshot.age);
  });
  const anatomyExts = $derived.by(() => {
    addonTick;
    return anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(snapshot.age) });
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
        markStarts: Object.fromEntries(markSlots.map((k) => [k, original ? snapshot.starts[k] : markStarted(k)])),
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
    scaleTradition = snapshot.scaleTradition;
    heightScale = snapshot.heightScale;
    charStyleFigure = snapshot.charStyleFigure;
    charStyleArt = snapshot.charStyleArt;
    makeupConfig = snapshot.spec.makeupStyle ? { style: snapshot.spec.makeupStyle } : undefined;
  }

  let pending = $state.raw<PieceLookPlan>();
  let linked = $state.raw<StudioGarmentPlan>();
  let linkError = $state('');
  const proposal = $derived.by(() => {
    void session.version;
    void addonTick;
    if (!snapshot.isPlayer) return undefined;
    const path = outerwearPath(visualLook.topStyle);
    if (session.game && path && !studio.track.preview)
      return planStudioGarment(session.game, path.item, visualLook.topLayer !== 'removed', studio.view.floorStyle === path.style);
  });
  $effect(() => {
    if (linked && linked !== proposal) linked = undefined;
  });
  let confirmDiscard = $state(false);
  const isDirty = $derived.by(() => {
    if (pending || linked) return true;
    if (bodyFrame !== snapshot.bodyFrame || chestTrait !== snapshot.chestTrait || facialHair !== snapshot.facialHair) return true;
    if (bodyHairPreset !== snapshot.bodyHair.preset || bodyHairEnabled !== snapshot.bodyHair.enabled) return true;
    if (scaleTradition !== snapshot.scaleTradition || Math.abs(heightScale - snapshot.heightScale) >= 0.005) return true;
    if (charStyleFigure !== snapshot.charStyleFigure || charStyleArt !== snapshot.charStyleArt) return true;
    if (appearanceNote.trim() !== snapshot.note.trim()) return true;
    if ((makeupConfig?.style ?? '') !== (snapshot.spec.makeupStyle ?? '')) return true;
    if (JSON.stringify(visualLook) !== JSON.stringify(snapshot.spec)) return true;
    if (JSON.stringify(customAnatomy) !== JSON.stringify(snapshot.customAnatomy ?? {})) return true;
    return false;
  });
  function requestClose() {
    if (isDirty) confirmDiscard = true;
    else onClose();
  }
  $effect(() => {
    if (!isDirty && confirmDiscard) confirmDiscard = false;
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
      setPlayerVisualLook(g, { ...visualLook, makeupStyle: makeupConfig?.style || undefined }, { who: snapshot.targetId, appearanceNote: cleanNote });
      setIdentityAnatomy(g, snapshot.targetId, { bodyFrame, chestTrait, facialHair, customAnatomy: { ...customAnatomy } });
      if (bodyHairPreset !== snapshot.bodyHair.preset) setBodyHairPreset(g, snapshot.targetId, bodyHairPreset);
      if (bodyHairEnabled !== snapshot.bodyHair.enabled) setBodyHairEnabled(g, snapshot.targetId, bodyHairEnabled);
      setCharacterStature(g, snapshot.targetId, {
        scaleTradition: scaleTradition || null,
        heightScale: Math.abs(heightScale - 1) >= 0.005 ? heightScale : null,
      });
      setCharacterStyle(
        g,
        snapshot.targetId,
        charStyleFigure || charStyleArt
          ? { ...(charStyleFigure ? { figure: charStyleFigure } : {}), ...(charStyleArt ? { artStyle: charStyleArt } : {}) }
          : null,
      );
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
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]:not(.pause)')) {
      e.preventDefault();
      if (confirmDiscard) confirmDiscard = false;
      else requestClose();
    }
  }}
/>

<div class="look-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && requestClose()}>
  <div class="look-modal" role="dialog" aria-modal="true" aria-label="Body & Outfit Studio">
    <header class="look-head">
      <div>
        <h2>{snapshot.isPlayer ? 'Body & Outfit Studio' : `Customize ${snapshot.name}`}</h2>
        <p class="sub">
          {snapshot.isPlayer
            ? 'Changes update your rig, portraits, stature, and interdimensional style across all views.'
            : 'Edit this character’s species, stature, look, and interdimensional art style.'}
        </p>
      </div>
      <div class="head-btns">
        <button type="button" class="seg-btn" onclick={saveStudioPassport}>Save Passport</button>
        <button type="button" class="seg-btn" onclick={downloadStudioPassport}>Download JSON</button>
        <button
          type="button"
          class="seg-btn"
          disabled={exportBusy}
          data-testid="look-export-glb-btn"
          onclick={() => void exportStudioCharacter('glb')}
        >
          Export 3D (.glb)
        </button>
        <button
          type="button"
          class="seg-btn"
          disabled={exportBusy}
          data-testid="look-export-blender-btn"
          onclick={() => void exportStudioCharacter('blender-zip')}
        >
          Blender Bundle (.zip)
        </button>
        {#if passports.entries.length}
          <select
            class="passport-select"
            aria-label="Load OC Passport"
            onchange={(e) => {
              if (e.currentTarget.value) {
                loadStudioPassport(e.currentTarget.value);
                e.currentTarget.value = '';
              }
            }}
          >
            <option value="">Load OC…</option>
            {#each passports.entries as oc (oc.id)}
              <option value={oc.id}>{oc.card.player.name}</option>
            {/each}
          </select>
        {/if}
        <button type="button" class="close-btn" onclick={requestClose}>Close</button>
      </div>
    </header>
    {#if passportNotice}<p class="passport-note" role="status">{passportNotice}</p>{/if}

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
            bind:this={studioStageRef}
            allowSculpt={!comparing}
            onSkinPoint={marking && !comparing && markTool ? (point) => markTool?.place(point) : undefined}
            palette={comparing ? originalRigPalette : liveRigPalette}
            pose={BUILTIN_POSES[previewPose]}
            cameraMode={lookCameras[previewView] ?? 'full'}
            framings={EDITOR_FRAMINGS}
            onMatchCamera={(preset) =>
              (previewView = (Object.keys(lookCameras) as (keyof typeof lookCameras)[]).find((v) => lookCameras[v] === preset) ?? 'full')}
            playerLabel={snapshot.name}
            visualSpec={comparing ? snapshot.spec : visualLook}
            {oralState}
            makeupConfig={comparing ? undefined : makeupConfig}
          />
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
        <section class="studio-stature-bar" data-testid="studio-stature-style" aria-label="Stature and interdimensional style">
          <label>
            <span>Scale</span>
            <select bind:value={scaleTradition}>
              <option value="">Follow world / species</option>
              {#each studioTraditions as tr (tr.id)}
                <option value={tr.id}>{tr.label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>Height ({heightScale.toFixed(2)}×)</span>
            <input type="range" min="0.6" max="2.0" step="0.02" bind:value={heightScale} />
          </label>
          <label>
            <span>Figure</span>
            <select bind:value={charStyleFigure}>
              <option value="">Follow cast</option>
              <option value="regular">Regular</option>
              <option value="chibi-rounded">Chibi · Rounded</option>
              <option value="chibi-compact">Chibi · Compact</option>
              {#each studioChibiPresets as cp (cp.id)}<option value={cp.id}>{cp.label}</option>{/each}
              {#each studioDesignPresets as dp (dp.id)}<option value={dp.id}>{dp.label}</option>{/each}
            </select>
          </label>
          <label>
            <span>Art / shading</span>
            <select bind:value={charStyleArt}>
              <option value="">Follow world</option>
              {#each CHARACTER_ART_STYLE_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
            </select>
          </label>
        </section>
        <CharacterEditorTabs
          look={visualLook}
          palette={liveRigPalette}
          extensions={anatomyExts}
          {customAnatomy}
          {bodyFrame}
          bind:activeTab={lookCharTab}
          bind:measureUnit
          bind:showFineProportions
          {oralState}
          onOralStateChange={(next) => {
            oralState = next;
            previewView = 'face';
          }}
          {makeupConfig}
          onMakeupChange={(next) => (makeupConfig = next)}
          bind:bodyHairPreset
          bind:bodyHairEnabled
          onSyncFacialHair={(val) => {
            facialHair = val === 'none' ? 'none' : val === 'full-beard' ? 'full' : 'light';
            studio.edit('lifesim.look.facialHair', val);
          }}
          {topChoices}
          {appearanceNote}
          onAppearanceNoteChange={(next) => (appearanceNote = next)}
          bind:markTool
          bind:marking
          biologyProfile={snapshot.biologyProfile}
          markElapsedDays={(k) => Math.max(0, snapshot.time - markStarted(k)) / 1440}
          showSwatches={false}
        />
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
      {#if confirmDiscard}
        <div class="discard-confirm" role="alertdialog" aria-label="Discard unsaved look changes" data-testid="look-discard-confirm">
          <span>Discard unsaved changes?</span>
          <button type="button" class="close-btn" onclick={() => (confirmDiscard = false)}>Keep editing</button>
          <button type="button" class="danger-btn" onclick={onClose}>Discard changes</button>
        </div>
      {:else}
        <button type="button" class="close-btn" onclick={requestClose}>Cancel</button>
        <button type="button" class="primary" onclick={save}>Save Look</button>
      {/if}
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
    z-index: var(--z-studio);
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
    flex-wrap: wrap;
  }
  .head-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }
  .passport-select {
    font-size: var(--t-xs);
    padding: 0.25rem 0.45rem;
  }
  .passport-note {
    margin: 0;
    padding: 0.35rem 1.2rem;
    font-size: var(--t-xs);
    color: var(--sodium);
    border-bottom: 1px solid var(--line);
  }
  .studio-stature-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
    gap: 0.5rem;
    padding: 0.55rem 0.65rem;
    margin-bottom: 0.65rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
  }
  .studio-stature-bar label {
    display: grid;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .studio-stature-bar select,
  .studio-stature-bar input[type='range'] {
    width: 100%;
    min-width: 0;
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
    padding: 0.65rem 0.8rem;
    background: var(--sunken);
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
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
    color: var(--ink-on-accent);
    border: 1px solid var(--sodium);
  }
  .danger-btn {
    min-height: 2.4rem;
    padding: 0.4rem 0.95rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    background: var(--bad);
    color: var(--ink-on-accent);
    border: 1px solid var(--bad);
  }
  .discard-confirm {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: var(--t-sm);
    color: var(--warn);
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
      height: clamp(13.5rem, 35dvh, 25rem);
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

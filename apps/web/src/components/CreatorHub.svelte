<script lang="ts">
  import { onDestroy, onMount, type Component } from 'svelte';
  import { BUILTIN_POSES, CHIBI_PRESETS, chibiLook, resolveArtStyle, rigPaletteFromVisualSpec, type SpeciesModelId } from '@lifesim/bundled';
  import { exportCharacterCard } from '@lifesim/engine';
  import { CREATOR_ASSET_CATALOG, exportCatalogAsset } from '../lib/export/asset-catalog-exporter';
  import { customAssetOverrides, makeOverrideSlotKey, validateAndNormalizeGlb } from '../lib/export/asset-importer';
  import { exportScene, triggerBlobDownload } from '../lib/export/scene-exporter';
  import type { ExportRequest } from '../lib/export/export-choices.svelte';
  import ExportPanel, { type ExportedFile } from './export/ExportPanel.svelte';
  import { puppetCutout, puppetPsd } from '../lib/export/puppet-2d-exporter';
  import { chibiRig, supportsChibi } from '../lib/rig2d/chibi-rig';
  import { illustrationForFlatStyle } from '../lib/rig2d/illustration';
  import { buildProceduralAnimeRig } from '../lib/rig3d/procedural-anime-rig';
  import { resolveRenderStyleFromRender } from '../lib/rig3d/render-styles';
  import { getActiveAnatomyDetail } from '../lib/rig3d/anatomy-detail';
  import { CHIBI_SCALE, buildChibiRig } from '../lib/world/chibi-figure';
  import { createWorldMaterials } from '../lib/world/prop-mesh';
  import {
    applyProportionToPalette,
    attachProportionToPassport,
    chibiPresetIdForProportion,
    defaultProportionConfig,
    formatProportionSummary,
    isChibiProportion,
    normalizeProportionConfig,
    proportionFromPassportMeta,
    type ProportionConfig,
  } from '../lib/creator/proportion-presets';
  import { BODY_ANIMATION_CATALOG } from '../lib/rig3d/animation-catalog';
  import { creatorLibrary, type CreatorAssetKind, type CreatorAssetRecord } from '../lib/creator/creator-library';
  import { exportCreatorBundleZip, exportSingleAssetJson, importCreatorFile } from '../lib/creator/creator-bundle';
  import { offerProp } from '../lib/scene3d/scene3d-bridge';
  import { session } from '../lib/session.svelte';
  import { designOfRecord } from '../lib/creator/furniture-edit';
  import type FurnitureBuilder from './creator/FurnitureBuilder.svelte';
  import StudioPreviewStage, { type PreviewMode, type PreviewTimePreset } from './creator/StudioPreviewStage.svelte';
  import StudioTransportBar from './creator/StudioTransportBar.svelte';
  import StudioAssetShelf from './creator/StudioAssetShelf.svelte';
  import WorldContentStudio from './WorldContentStudio.svelte';

  type HubTab = 'characters' | 'scenes' | 'animations' | 'props' | 'worlds' | 'library';
  const VALID_TABS: readonly HubTab[] = ['characters', 'scenes', 'animations', 'props', 'worlds', 'library'];

  function parseTabFromHash(): HubTab {
    const h = window.location.hash.toLowerCase();
    const parts = h.split('/');
    const candidate = parts[1] as HubTab | undefined;
    return candidate && VALID_TABS.includes(candidate) ? candidate : 'characters';
  }

  let activeTab = $state<HubTab>(parseTabFromHash());
  let shelfOpen = $state(false);
  let status = $state('');
  let libRev = $state(0);

  // Lazy-mounted full editors so CreatorHub loads instantaneously.
  let SceneStudioComp = $state<Component | null>(null);
  let AnimationLabComp = $state<Component | null>(null);
  let FurnitureBuilderComp = $state<typeof FurnitureBuilder | null>(null);
  let furniture = $state<FurnitureBuilder>();
  let furnitureToOpen = $state.raw<CreatorAssetRecord | null>(null);
  $effect(() => {
    if (!furniture || !furnitureToOpen) return;
    furniture.openRecord(furnitureToOpen);
    furnitureToOpen = null;
  });

  // Shared preview & transport state (Characters tab)
  let previewMode = $state<PreviewMode>('split');
  let timePreset = $state<PreviewTimePreset>('golden');
  let wearMode = $state<'clothed' | 'basewear' | 'uncensored'>('clothed');
  let charProportion = $state<ProportionConfig>(defaultProportionConfig());
  let charArtStyleId = $state('semi-realistic-anime');
  let charCustomRigSlot = $state<string | null>(null);
  let playing = $state(false);
  let loop = $state(true);
  let frame = $state(0);
  let fps = $state(30);
  let cadence = $state<'auto' | 'smooth' | 'on-2s' | 'on-3s'>('auto');
  let easing = $state<'smooth' | 'linear' | 'cut'>('smooth');
  const totalFrames = 120;
  let rafId = 0;
  let lastTs = 0;

  // Quick Character Creator state
  let charName = $state('Nova');
  let charSpecies = $state<SpeciesModelId>('human');
  let charHair = $state('#40242c');
  let charTop = $state('#3b82f6');
  let charBottom = $state('#1e293b');
  let charSkin = $state('#f1c9a5');
  let charClip = $state(BODY_ANIMATION_CATALOG[0]?.id ?? 'idle');
  let charExpr = $state('happy');

  const charPalette = $derived.by(() => {
    const p = rigPaletteFromVisualSpec(
      { speciesModel: charSpecies, topStyle: 'long-sleeve' },
      { actorId: 'creator-char', age: 25, dressState: wearMode },
    );
    return {
      ...p,
      hair: charHair,
      top: charTop,
      bottom: charBottom,
      skin: charSkin,
      speciesModel: charSpecies,
    };
  });

  // Built-in props and vehicles, for export
  let propSearch = $state('');
  let propBaseId = $state(CREATOR_ASSET_CATALOG[0]?.id ?? '');
  let propEra = $state('modern');

  // Library manager state
  let libFilter = $state<CreatorAssetKind | 'all'>('all');
  let libQuery = $state('');
  let libDrag = $state(false);
  let libImportInput = $state<HTMLInputElement | undefined>();

  // Animation quick clip save banner
  let quickClipName = $state('');
  let quickClipLoop = $state('wave');

  const unsub = creatorLibrary.subscribe(() => (libRev += 1));

  function setTab(next: HubTab) {
    activeTab = next;
    playing = false;
    window.location.hash = next === 'characters' ? '#creator-studio' : `#creator-studio/${next}`;
  }

  $effect(() => {
    if (activeTab === 'scenes' && !SceneStudioComp) {
      void import('./SceneStudio.svelte').then((m) => (SceneStudioComp = m.default));
    }
    if (activeTab === 'props' && !FurnitureBuilderComp) {
      void import('./creator/FurnitureBuilder.svelte').then((m) => (FurnitureBuilderComp = m.default));
    }
    if (activeTab === 'animations' && !AnimationLabComp) {
      void import('./AnimationLab.svelte').then((m) => (AnimationLabComp = m.default));
    }
  });

  onMount(() => {
    void creatorLibrary.hydrate().then(() => (libRev += 1));
    const onHash = () => {
      if (window.location.hash.startsWith('#creator-studio')) activeTab = parseTabFromHash();
    };
    window.addEventListener('hashchange', onHash);

    const tick = (ts: number) => {
      if (playing) {
        const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
        const next = frame + dt * fps;
        if (next >= totalFrames) {
          if (loop) frame = next % totalFrames;
          else {
            frame = totalFrames - 1;
            playing = false;
          }
        } else {
          frame = Math.floor(next);
        }
      }
      lastTs = ts;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('hashchange', onHash);
      unsub();
    };
  });

  onDestroy(() => {
    cancelAnimationFrame(rafId);
    unsub();
  });

  const filteredCatalog = $derived(
    CREATOR_ASSET_CATALOG.filter((e) => {
      const q = propSearch.trim().toLowerCase();
      return !q || e.label.toLowerCase().includes(q) || e.category.toLowerCase().includes(q);
    }).slice(0, 32),
  );

  const libraryItems = $derived.by(() => {
    void libRev;
    const base =
      libFilter === 'character'
        ? creatorLibrary.allCharacters()
        : libFilter === 'all'
          ? [...creatorLibrary.allCharacters(), ...creatorLibrary.list().filter((r) => r.kind !== 'character')]
          : creatorLibrary.byKind(libFilter);
    const q = libQuery.trim().toLowerCase();
    return base.filter((r) => !q || r.name.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)));
  });

  function saveCharacterToLibrary() {
    const cleanName = charName.trim() || 'Traveler';
    const card = exportCharacterCard(
      {
        name: cleanName,
        age: 25,
        pronouns: 'she',
        bio: `Created in Creator Hub (${charSpecies})`,
        species: charSpecies,
        appearance: {
          hairColor: charHair,
          topColor: charTop,
          bottomColor: charBottom,
          skinColor: charSkin,
        },
      } as Parameters<typeof exportCharacterCard>[0],
      { setting: 'city' },
    );
    creatorLibrary.save({
      id: `char-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'traveler'}`,
      kind: 'character',
      name: cleanName,
      description: `${charSpecies} · ${charProportion.preset} · ${charArtStyleId}`,
      tags: ['passport', charSpecies, charProportion.preset],
      customSlotKey: charCustomRigSlot ?? undefined,
      payload: {
        ...card,
        creatorMeta: {
          proportion: $state.snapshot(charProportion),
          artStyleId: charArtStyleId,
          customRigSlotKey: charCustomRigSlot,
          hair: charHair,
          top: charTop,
          bottom: charBottom,
          skin: charSkin,
          species: charSpecies,
        },
      } as unknown as Record<string, unknown>,
    });
    status = `Saved character "${cleanName}" (${charProportion.preset}) to My Library.`;
  }

  async function attachCharacterCustomRig(file: File | undefined) {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const res = await validateAndNormalizeGlb(buf, { filename: file.name });
    if (!res.ok) {
      status = res.error;
      return;
    }
    const slug = (charName.trim() || 'character')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 24);
    const slotKey = makeOverrideSlotKey('character', slug);
    await customAssetOverrides.setOverride({ ...res.meta, slotKey, category: 'character', targetId: slug, label: charName.trim() || file.name }, buf);
    charCustomRigSlot = slotKey;
    status = `Attached custom rig "${file.name}" to ${charName}.`;
  }

  const fileName = (name: string) =>
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'character';
  function characterSetup() {
    const cleanName = charName.trim() || 'Character';
    const art = resolveArtStyle(charArtStyleId);
    const chibiPresetId = chibiPresetIdForProportion(charProportion);
    const useRealChibi = !!chibiPresetId && wearMode !== 'uncensored' && supportsChibi(charPalette);
    const pal = useRealChibi
      ? { ...charPalette, dressState: wearMode }
      : applyProportionToPalette({ ...charPalette, dressState: wearMode }, charProportion);
    return { cleanName, art, chibiPresetId, useRealChibi, pal };
  }

  async function character2D(kind: 'psd' | 'rigzip'): Promise<ExportedFile> {
    const { cleanName, art, chibiPresetId, useRealChibi, pal } = characterSetup();
    const useRealChibi2D = useRealChibi && (!wearMode || wearMode === 'clothed');
    const chibiPreset = useRealChibi2D ? (CHIBI_PRESETS.find((p) => p.id === chibiPresetId) ?? CHIBI_PRESETS[0]!) : null;
    const actorInput = {
      palette: pal,
      illustration: illustrationForFlatStyle('auto', art.render),
      ...(chibiPreset ? { chibiRig: chibiRig(chibiLook(chibiPreset.label, chibiPreset.shape)) } : {}),
      pose: BUILTIN_POSES['studio-stand']!,
      actorAge: 25,
      expressionOverride: charExpr,
    };
    const at = frame / Math.max(1, fps);
    return kind === 'psd'
      ? { blob: puppetPsd(actorInput, art, at, { scale: 1 }), filename: `${fileName(cleanName)}.psd` }
      : { blob: await puppetCutout(actorInput, art, at, { scale: 1 }), filename: `${fileName(cleanName)}-2d-rig.zip` };
  }

  async function character3D({ format, options }: ExportRequest): Promise<ExportedFile> {
    const { cleanName, art, chibiPresetId, useRealChibi, pal } = characterSetup();
    const rs = resolveRenderStyleFromRender(art.render);
    const rig = useRealChibi
      ? buildChibiRig({ ...pal, expression: charExpr }, art.render, {
          cel: rs.shading.toneBands > 0,
          ink: rs.lineArt.lineArtAmount > 0.1 ? rs.lineArt.inkColor : '#2a1622',
          lift: (m) => m,
        })
      : buildProceduralAnimeRig(pal, art.render, {
          detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
        });
    if (useRealChibi) rig.root.scale.setScalar(chibiPresetId === 'compact' ? CHIBI_SCALE * 0.92 : CHIBI_SCALE);
    try {
      return await exportScene(
        { characters: [{ name: cleanName, root: rig.root, isPlayer: true }] },
        { ...options, name: cleanName, format, rigMode: 'rigged', poseMode: 'current-pose', animationClips: ['idle', 'walk'] },
      );
    } finally {
      rig.dispose();
    }
  }

  async function catalogProp({ format, options }: ExportRequest): Promise<ExportedFile> {
    const entry = CREATOR_ASSET_CATALOG.find((e) => e.id === propBaseId);
    if (!entry) throw new Error('Choose something from the list first.');
    return exportCatalogAsset(entry, { ...options, format, era: propEra as 'modern' | 'medieval' | 'scifi' });
  }

  function handleHubTabKeydown(e: KeyboardEvent) {
    const idx = VALID_TABS.indexOf(activeTab);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % VALID_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + VALID_TABS.length) % VALID_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = VALID_TABS.length - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    const nextTab = VALID_TABS[nextIdx]!;
    setTab(nextTab);
    const bar = e.currentTarget as HTMLElement | null;
    bar?.querySelector<HTMLButtonElement>(`[data-testid="hub-tab-${nextTab}"]`)?.focus();
  }

  function characterPassport(): ExportedFile {
    const cleanName = charName.trim() || 'Traveler';
    const baseCard = exportCharacterCard(
      {
        name: cleanName,
        age: 25,
        pronouns: 'she',
        bio: `Created in Creator Hub (${charSpecies})`,
        species: charSpecies,
      } as Parameters<typeof exportCharacterCard>[0],
      { setting: 'city' },
    );
    const card = attachProportionToPassport(baseCard as unknown as Record<string, unknown>, charProportion);
    return {
      blob: new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' }),
      filename: `${fileName(cleanName)}.lifesim-character.json`,
    };
  }

  function saveQuickClip() {
    const name = quickClipName.trim();
    if (!name) return;
    creatorLibrary.save({
      kind: 'animation',
      name,
      description: `Custom clip based on ${quickClipLoop}`,
      tags: ['clip', quickClipLoop],
      payload: { mode: 'clip', baseLoop: quickClipLoop, durationSec: 2.5 },
    });
    quickClipName = '';
    status = `Saved clip "${name}" to My Library (auto-registered in Solo).`;
  }

  function exportAllBundle() {
    const all = [...creatorLibrary.allCharacters(), ...creatorLibrary.list().filter((r) => r.kind !== 'character')];
    if (!all.length) {
      status = 'Nothing in My Library yet to export.';
      return;
    }
    const res = exportCreatorBundleZip(all, 'my-lifesim-bundle');
    triggerBlobDownload(res.blob, res.filename);
    status = `Exported ${all.length} item(s) → ${res.filename} (${(res.byteLength / 1024).toFixed(1)} KB)`;
  }

  async function importLibraryFiles(files: FileList | null | undefined) {
    if (!files?.length) return;
    let total = 0;
    const msgs: string[] = [];
    for (const file of Array.from(files)) {
      const res = await importCreatorFile(file.name, await file.arrayBuffer());
      total += res.imported.length;
      msgs.push(...res.notes, ...res.errors);
    }
    libRev += 1;
    status = msgs[0] || `Imported ${total} item(s).`;
  }

  function useAssetFromShelf(rec: CreatorAssetRecord) {
    if (rec.kind === 'character') {
      charName = rec.name;
      charProportion = proportionFromPassportMeta(rec.payload);
      const meta = (rec.payload as { creatorMeta?: Record<string, unknown> }).creatorMeta;
      if (meta) {
        if (typeof meta.artStyleId === 'string') charArtStyleId = meta.artStyleId;
        if (typeof meta.customRigSlotKey === 'string' || meta.customRigSlotKey === null) {
          charCustomRigSlot = (meta.customRigSlotKey as string | null) ?? null;
        }
        if (typeof meta.hair === 'string') charHair = meta.hair;
        if (typeof meta.top === 'string') charTop = meta.top;
        if (typeof meta.bottom === 'string') charBottom = meta.bottom;
        if (typeof meta.skin === 'string') charSkin = meta.skin;
        if (typeof meta.species === 'string') charSpecies = meta.species as SpeciesModelId;
      }
      setTab('characters');
      status = `Loaded character "${rec.name}".`;
    } else if (rec.kind === 'prop' && designOfRecord(rec)) {
      furnitureToOpen = rec;
      setTab('props');
      status = `Opened "${rec.name}" in the furniture builder.`;
    } else if (rec.kind === 'prop') {
      setTab('scenes');
      status = `Open 3D Stage → Props to place "${rec.name}".`;
    } else if (rec.kind === 'animation') {
      setTab('animations');
      status = `Loaded animation "${rec.name}".`;
    } else if (rec.kind === 'room') {
      status = `“${rec.name}” is ready to use: in a life, open your home’s menu and choose “Arrange this room”, then “Rooms”.`;
    } else if (rec.kind === 'building' && rec.payload.houseDraft) {
      status = `“${rec.name}” is ready to build: open the drawing board in a life and choose it there.`;
    } else if (rec.kind === 'building' || rec.kind === 'world') {
      setTab('worlds');
      status = `Opened "${rec.name}" in Worlds & Packs.`;
    }
  }
</script>

<div class="hub" data-testid="creator-hub">
  <header class="hub-nav" data-testid="creator-hub-nav">
    <a
      class="hub-home"
      href="./"
      aria-label="Return to LifeSim"
      onclick={(e) => {
        e.preventDefault();
        window.location.hash = '';
      }}
    >
      ← LifeSim
    </a>
    <strong class="hub-brand">Creator Hub</strong>
    <div class="hub-tabs" role="tablist" tabindex="-1" aria-label="Creator workspaces" onkeydown={handleHubTabKeydown}>
      {#each [['characters', 'Characters'], ['scenes', 'Scenes (2D/3D)'], ['animations', 'Animations'], ['props', 'Props & Builds'], ['worlds', 'Worlds & Packs'], ['library', 'My Library']] as [id, label]}
        <button
          type="button"
          role="tab"
          data-testid={`hub-tab-${id}`}
          aria-selected={activeTab === id}
          class:active={activeTab === id}
          onclick={() => setTab(id as HubTab)}
        >
          {label}
        </button>
      {/each}
    </div>
    <button type="button" class="hub-btn" data-testid="creator-hub-shelf-toggle" class:amber={shelfOpen} onclick={() => (shelfOpen = !shelfOpen)}>
      Asset Shelf
    </button>
  </header>

  <div class="hub-body">
    <main class="hub-main">
      {#if activeTab === 'characters'}
        <div class="hub-pad">
          <div class="hub-char-grid">
            <div class="hub-stage-col">
              <StudioPreviewStage
                palette={charPalette}
                clip={charClip}
                expression={charExpr}
                {frame}
                {fps}
                bind:mode={previewMode}
                bind:timePreset
                bind:wear={wearMode}
                bind:proportion={charProportion}
                bind:artStyleId={charArtStyleId}
                customRigSlotKey={charCustomRigSlot}
                label={charName}
              />
              <StudioTransportBar bind:playing bind:loop bind:frame frames={totalFrames} bind:fps bind:cadence bind:easing />
            </div>

            <aside class="hub-card" aria-label="Character quick editor">
              <h2>Modular Character</h2>
              <p class="hub-proportion-pill" data-testid="hub-proportion-summary">{formatProportionSummary(charProportion)}</p>
              <label>Name<input type="text" maxlength="48" bind:value={charName} /></label>
              <label>
                Species
                <select bind:value={charSpecies}>
                  <option value="human">Human</option>
                  <option value="elf">Elf</option>
                  <option value="neko">Neko</option>
                  <option value="centaur">Centaur</option>
                  <option value="avian">Avian</option>
                </select>
              </label>
              <div class="hub-grid2">
                <label>Hair<input type="color" bind:value={charHair} /></label>
                <label>Top<input type="color" bind:value={charTop} /></label>
                <label>Bottom<input type="color" bind:value={charBottom} /></label>
                <label>Skin<input type="color" bind:value={charSkin} /></label>
              </div>
              <div class="hub-grid2">
                <label>
                  Pose / Clip
                  <select bind:value={charClip}>
                    {#each BODY_ANIMATION_CATALOG as entry (entry.id)}
                      <option value={entry.id}>{entry.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  Expression
                  <select bind:value={charExpr}>
                    {#each ['neutral', 'happy', 'sad', 'surprised', 'angry', 'shy'] as ex}
                      <option value={ex}>{ex}</option>
                    {/each}
                  </select>
                </label>
              </div>
              <div class="hub-grid2">
                <label>
                  Head · {charProportion.headScale.toFixed(2)}×
                  <input
                    type="range"
                    min="0.8"
                    max="1.65"
                    step="0.02"
                    value={charProportion.headScale}
                    oninput={(e) => (charProportion = { ...charProportion, preset: 'custom', headScale: e.currentTarget.valueAsNumber })}
                  />
                </label>
                <label>
                  Height · {charProportion.heightScale.toFixed(2)}×
                  <input
                    type="range"
                    min="0.58"
                    max="1.28"
                    step="0.02"
                    value={charProportion.heightScale}
                    oninput={(e) => (charProportion = { ...charProportion, preset: 'custom', heightScale: e.currentTarget.valueAsNumber })}
                  />
                </label>
              </div>
              <label>
                Optional Custom Rig (.vrm / .glb)
                <input type="file" accept=".vrm,.glb" onchange={(e) => void attachCharacterCustomRig(e.currentTarget.files?.[0])} />
              </label>
              <div class="hub-btn-col">
                <button type="button" class="hub-btn amber" data-testid="hub-save-character" onclick={saveCharacterToLibrary}>
                  Save to My Library
                </button>
                <button type="button" class="hub-btn" onclick={() => setTab('scenes')}>Stage in Scene Studio →</button>
              </div>
              <h3>Export</h3>
              <ExportPanel
                make={character3D}
                options={['toon']}
                testids={{ 'blender-zip': 'hub-char-export-blender', glb: 'hub-char-export-glb', stl: 'hub-char-export-stl' }}
                extras={[
                  {
                    label: 'Layered picture',
                    hint: 'A .psd for Krita, Photoshop and others',
                    testid: 'hub-char-export-psd',
                    make: () => character2D('psd'),
                  },
                  {
                    label: '2D puppet',
                    hint: 'A .zip with the cut-out parts and their joints',
                    testid: 'hub-char-export-rigzip',
                    make: () => character2D('rigzip'),
                  },
                  {
                    label: 'LifeSim passport',
                    hint: 'A .json to use the character in a game',
                    testid: 'hub-char-export-passport',
                    make: characterPassport,
                  },
                ]}
              />
            </aside>
          </div>
        </div>
      {:else if activeTab === 'scenes'}
        <div class="hub-embed">
          {#if SceneStudioComp}
            <SceneStudioComp embedded={true} />
          {:else}
            <p class="hub-loading">Loading Scene Studio…</p>
          {/if}
        </div>
      {:else if activeTab === 'animations'}
        <div class="hub-anim-wrap">
          <div class="hub-clip-bar">
            <span>Save a reusable clip straight to My Library (auto-active in Solo):</span>
            <input type="text" placeholder="Clip name (e.g. Cheerful Wave)" bind:value={quickClipName} />
            <select bind:value={quickClipLoop}>
              {#each BODY_ANIMATION_CATALOG.slice(0, 20) as entry (entry.id)}
                <option value={entry.id}>{entry.label}</option>
              {/each}
            </select>
            <button type="button" class="hub-btn amber" onclick={saveQuickClip}>Save Clip</button>
          </div>
          <div class="hub-embed flex1">
            {#if AnimationLabComp}
              <AnimationLabComp />
            {:else}
              <p class="hub-loading">Loading Animation Lab…</p>
            {/if}
          </div>
        </div>
      {:else if activeTab === 'props'}
        {#if FurnitureBuilderComp}
          <FurnitureBuilderComp bind:this={furniture} onStage={(rec) => (offerProp(rec.id), setTab('scenes'))} />
        {:else}
          <p class="hub-pad muted">Opening the builder…</p>
        {/if}
        <details class="hub-pad">
          <summary>Export a built-in prop or vehicle</summary>
          <section class="hub-card">
            <div class="hub-grid2">
              <input
                type="search"
                aria-label="Search built-in props and vehicles"
                placeholder="Search built-in props & vehicles…"
                bind:value={propSearch}
              />
              <select aria-label="Era" bind:value={propEra}>
                <option value="modern">Modern</option>
                <option value="medieval">Medieval</option>
                <option value="scifi">Sci-Fi</option>
              </select>
            </div>
            <div class="hub-chip-grid">
              {#each filteredCatalog as entry (entry.id)}
                <button type="button" class="hub-chip" class:active={propBaseId === entry.id} onclick={() => (propBaseId = entry.id)}>
                  {entry.label}
                </button>
              {/each}
            </div>
            <ExportPanel
              make={catalogProp}
              testids={{ 'blender-zip': 'hub-prop-export-blender', glb: 'hub-prop-export-glb', stl: 'hub-prop-export-stl' }}
            />
          </section>
        </details>
      {:else if activeTab === 'worlds'}
        <div class="hub-pad">
          <WorldContentStudio embedded={true} initialTab={session.game ? 'live' : 'packs'} />
        </div>
      {:else}
        <div
          class="hub-pad"
          class:drag={libDrag}
          role="region"
          aria-label="My Modular Library"
          ondragover={(e) => {
            e.preventDefault();
            libDrag = true;
          }}
          ondragleave={() => (libDrag = false)}
          ondrop={(e) => {
            e.preventDefault();
            libDrag = false;
            void importLibraryFiles(e.dataTransfer?.files);
          }}
        >
          <div class="hub-lib-bar">
            <input type="search" placeholder="Search My Library…" bind:value={libQuery} />
            <div class="hub-pills">
              {#each [['all', 'All'], ['character', 'Characters'], ['animation', 'Animations'], ['prop', 'Props'], ['room', 'Rooms'], ['building', 'Buildings'], ['world', 'Worlds']] as [k, label]}
                <button type="button" class:active={libFilter === k} onclick={() => (libFilter = k as CreatorAssetKind | 'all')}>
                  {label}
                </button>
              {/each}
            </div>
            <div class="hub-lib-actions">
              <button type="button" class="hub-btn" onclick={() => libImportInput?.click()}>Import File</button>
              <button type="button" class="hub-btn amber" data-testid="library-export-bundle-btn" onclick={exportAllBundle}>
                Export Bundle (.zip)
              </button>
              <input
                hidden
                type="file"
                multiple
                accept=".zip,.json,.glb,.vrm"
                bind:this={libImportInput}
                onchange={() => void importLibraryFiles(libImportInput?.files)}
              />
            </div>
          </div>

          <p class="muted hub-drop-hint">
            Drop any <code>.lifesim-bundle.zip</code>, OC Passport, Building Blueprint, World Pack, ActivityGraph <code>.json</code>, or
            <code>.glb</code>/<code>.vrm</code> here. Enabled items stay auto-active in Solo play.
          </p>

          {#if libraryItems.length === 0}
            <div class="hub-card">
              <p class="muted">Your Modular Library is empty. Save a character, clip, or prop from the tabs above or import a bundle.</p>
            </div>
          {:else}
            <div class="hub-lib-grid">
              {#each libraryItems as item (item.id)}
                <article class="hub-card hub-lib-card">
                  <div class="hub-lib-top">
                    <span class="hub-badge">{item.kind}</span>
                    <label class="hub-toggle">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onchange={(e) => {
                          creatorLibrary.toggleEnabled(item.id, e.currentTarget.checked);
                          status = `${e.currentTarget.checked ? 'Enabled' : 'Disabled'} ${item.name} in Solo.`;
                        }}
                      />
                      Solo
                    </label>
                  </div>
                  <h3>{item.name}</h3>
                  <small class="muted">{item.description || 'Custom asset'}</small>
                  <div class="hub-row-actions">
                    <button
                      type="button"
                      class="hub-btn"
                      onclick={() => {
                        const res = exportSingleAssetJson(item);
                        triggerBlobDownload(res.blob, res.filename);
                        status = `Exported ${res.filename}`;
                      }}
                    >
                      JSON
                    </button>
                    <button type="button" class="hub-btn" onclick={() => useAssetFromShelf(item)}>Open</button>
                    <button type="button" class="hub-btn" onclick={() => creatorLibrary.remove(item.id)}>Delete</button>
                  </div>
                </article>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </main>

    <StudioAssetShelf bind:open={shelfOpen} onUseAsset={useAssetFromShelf} onStatus={(m) => (status = m)} />
  </div>

  {#if status}
    <div class="hub-status" role="status">
      <span>{status}</span>
      <button type="button" onclick={() => (status = '')}>×</button>
    </div>
  {/if}
</div>

<style>
  .hub {
    display: flex;
    flex-direction: column;
    height: 100vh;
    min-height: 0;
    background: #0f131c;
    color: #f4f1ea;
    overflow: hidden;
  }
  .hub-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 8px 12px;
    background: #161c28;
    border-bottom: 1px solid #2b3446;
    flex: 0 0 auto;
  }
  .hub-home {
    color: #ffb64d;
    text-decoration: none;
    font-size: 13px;
    font-weight: 600;
  }
  .hub-brand {
    font-size: 15px;
    letter-spacing: -0.01em;
    margin-right: 4px;
  }
  .hub-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    flex: 1 1 auto;
    min-width: 0;
  }
  .hub-tabs button {
    background: transparent;
    color: #b7c3d8;
    border: 1px solid transparent;
    border-radius: 7px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .hub-tabs button.active {
    background: #ffb64d;
    color: #221704;
  }
  .hub-body {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
  }
  .hub-main {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }
  .hub-pad {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    box-sizing: border-box;
  }
  .hub-pad.drag {
    outline: 2px dashed #ffb64d;
    outline-offset: -8px;
  }
  .hub-embed {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    position: relative;
  }
  .hub-embed :global(.animation-lab) {
    height: 100%;
    min-height: 0;
  }
  .hub-anim-wrap {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
  }
  .flex1 {
    flex: 1 1 auto;
  }
  .hub-clip-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    background: #1a2130;
    border-bottom: 1px solid #2b3446;
    font-size: 12px;
  }
  .hub-char-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 310px;
    gap: 14px;
    align-items: start;
  }
  .hub-stage-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .hub-card {
    background: #181e2b;
    border: 1px solid #2b3446;
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .hub-card h2,
  .hub-card h3 {
    margin: 0;
    font-size: 15px;
  }
  .hub-card label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: #9aa8bf;
  }
  .hub-card input[type='text'],
  .hub-card input[type='search'],
  .hub-card select,
  .hub-clip-bar input,
  .hub-clip-bar select,
  .hub-lib-bar input {
    background: #111622;
    color: #f4f1ea;
    border: 1px solid #334057;
    border-radius: 7px;
    padding: 6px 8px;
    font-size: 12px;
    min-width: 0;
  }
  .hub-grid2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .hub-btn-col {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .hub-btn {
    background: #232c3f;
    color: #f4f1ea;
    border: 1px solid #36435e;
    border-radius: 7px;
    padding: 6px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .hub-btn.amber {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
  }
  .hub-row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .hub-chip-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    max-height: 200px;
    overflow-y: auto;
  }
  .hub-chip {
    background: #121722;
    color: #cbd5e1;
    border: 1px solid #2d384d;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11px;
    cursor: pointer;
  }
  .hub-chip.active {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
    font-weight: 700;
  }
  .hub-lib-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
  }
  .hub-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .hub-pills button {
    background: #181e2b;
    color: #b7c3d8;
    border: 1px solid #2d384d;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11px;
    cursor: pointer;
  }
  .hub-pills button.active {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
    font-weight: 700;
  }
  .hub-lib-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: auto;
  }
  .hub-drop-hint {
    font-size: 12px;
    margin: 0;
  }
  .hub-lib-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 10px;
  }
  .hub-lib-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .hub-badge {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 2px 7px;
    border-radius: 999px;
    background: #273146;
    color: #ffb64d;
    font-weight: 700;
  }
  .hub-toggle {
    display: inline-flex;
    flex-direction: row !important;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #cbd5e1;
  }
  .hub-status {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding: 7px 14px;
    background: #1f2838;
    border-top: 1px solid #354159;
    font-size: 12px;
  }
  .hub-status button {
    background: transparent;
    color: #cbd5e1;
    border: 0;
    cursor: pointer;
    font-size: 15px;
  }
  .hub-loading {
    padding: 24px;
    color: #9aa8bf;
  }
  .muted {
    color: #9aa8bf;
  }
  .hub-proportion-pill {
    margin: -4px 0 2px;
    padding: 4px 8px;
    border-radius: 999px;
    background: #121826;
    border: 1px solid #2b364d;
    color: #9ec5ff;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.3;
  }
  @media (max-width: 820px) {
    .hub-nav {
      gap: 6px 8px;
      padding: 8px 10px;
    }
    .hub-tabs {
      order: 3;
      width: 100%;
      flex: 1 0 100%;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding-bottom: 2px;
    }
    .hub-tabs::-webkit-scrollbar {
      display: none;
    }
    .hub-tabs button {
      flex: 0 0 auto;
      min-height: 36px;
      white-space: nowrap;
    }
    .hub-nav .hub-btn {
      margin-left: auto;
      min-height: 36px;
    }
    .hub-body {
      flex-direction: column;
    }
    .hub-char-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .hub-lib-actions {
      margin-left: 0;
    }
    .hub-pad {
      padding: 10px;
    }
  }
</style>

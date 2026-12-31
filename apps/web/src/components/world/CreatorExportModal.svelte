<script lang="ts">
  import {
    CREATOR_ASSET_CATALOG,
    CREATOR_PROP_CATALOG,
    exportBuildingBlueprintJson,
    exportBuildingBundle,
    exportCatalogAsset,
    exportWorldDistrictBundle,
    type BuildingBlueprintV1,
    type CreatorAssetCategory,
  } from '../../lib/export/asset-catalog-exporter';
  import {
    customAssetOverrides,
    disposeImportedGroup,
    makeOverrideSlotKey,
    parseCreatorImportFile,
    validateAndNormalizeGlb,
    type CustomMeshOverrideMeta,
    type CustomMeshSlotCategory,
    type ParsedCreatorImport,
  } from '../../lib/export/asset-importer';
  import type { CharacterCard } from '@lifesim/engine';
  import {
    buildCharacterPassportsBundle,
    exportScene,
    triggerBlobDownload,
    type CharacterPoseExportMode,
    type CharacterRigExportMode,
    type SceneExportCharacterInput,
    type SceneExportFormat,
    type SceneExportInputs,
    type SceneExportLayer,
    type SceneExportOptions,
  } from '../../lib/export/scene-exporter';
  import type { PropEra } from '../../lib/world/era-props';

  export interface CollectedExportScene {
    inputs: SceneExportInputs;
    defaults: Partial<SceneExportOptions>;
    isOutdoors: boolean;
    summary: {
      placeName: string;
      roomName: string | null;
      characterCount: number;
      artStyleId: string;
    };
    buildingInfo?: {
      placeId: string;
      placeName: string;
      roomCount: number;
      furnitureCount: number;
      era: PropEra;
    };
    worldInfo?: {
      districtId: string;
      districtName: string;
      placeCount: number;
      residentCount: number;
    };
    buildBlueprint?: () => BuildingBlueprintV1;
    buildWorldPack?: () => Record<string, unknown>;
  }

  let {
    open,
    onClose,
    collectScene,
    onImportBlueprint,
    onImportWorldPack,
    onImportPassports,
  }: {
    open: boolean;
    onClose: () => void;
    collectScene: () => CollectedExportScene | null;
    onImportBlueprint?: (bp: BuildingBlueprintV1) => string | Promise<string>;
    onImportWorldPack?: (jsonText: string) => string | Promise<string>;
    onImportPassports?: (cards: CharacterCard[]) => string | Promise<string>;
  } = $props();

  type TabId = 'scene' | 'characters' | 'buildings' | 'props' | 'world' | 'import';
  let activeTab = $state<TabId>('scene');
  let overrideCategory = $state<CustomMeshSlotCategory>('prop');
  let overrideTargetId = $state<string>(CREATOR_PROP_CATALOG[0]?.id ?? 'sofa');
  let activeOverrides = $state<CustomMeshOverrideMeta[]>(customAssetOverrides.list());

  $effect(() => {
    if (!open) return;
    void customAssetOverrides.init().then(() => {
      activeOverrides = customAssetOverrides.list();
    });
    return customAssetOverrides.subscribe(() => {
      activeOverrides = customAssetOverrides.list();
    });
  });

  async function applyParsedImport(parsed: ParsedCreatorImport): Promise<string[]> {
    const messages: string[] = [];
    if (parsed.kind === 'error') {
      throw new Error(parsed.message);
    }
    if (parsed.kind === 'building-blueprint') {
      messages.push(
        onImportBlueprint
          ? await onImportBlueprint(parsed.blueprint)
          : `Validated blueprint “${parsed.blueprint.name}” (${parsed.blueprint.rooms.length} room(s)).`,
      );
    } else if (parsed.kind === 'world-pack') {
      messages.push(
        onImportWorldPack ? await onImportWorldPack(parsed.jsonText) : `Validated world pack “${String(parsed.pack.name ?? parsed.filename)}”.`,
      );
    } else if (parsed.kind === 'character-passport') {
      messages.push(onImportPassports ? await onImportPassports([parsed.card]) : `Validated OC Passport “${parsed.card.player.name}”.`);
    } else if (parsed.kind === 'cast-passports') {
      messages.push(onImportPassports ? await onImportPassports(parsed.cards) : `Validated ${parsed.cards.length} OC Passport(s).`);
    } else if (parsed.kind === 'bundle-zip') {
      for (const item of parsed.items) {
        if (item.kind === 'glb') {
          messages.push(`Found ${item.filename} (${fmtSize(item.bytes.byteLength)}) — load it below into a Custom .glb slot.`);
        } else {
          messages.push(...(await applyParsedImport(item)));
        }
      }
    } else if (parsed.kind === 'glb') {
      messages.push(`Use the Custom .glb / .vrm Mesh Override picker below to bind ${parsed.filename}.`);
    }
    return messages;
  }

  async function handleImportPackFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;
    busy = true;
    statusTone = 'ok';
    try {
      const buf = await file.arrayBuffer();
      const parsed = await parseCreatorImportFile(file.name, buf);
      const msgs = await applyParsedImport(parsed);
      statusText = msgs.join(' ') || `Imported ${file.name}.`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Import failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  async function handleImportGlbOverride(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy) return;
    busy = true;
    statusTone = 'ok';
    try {
      const snap = collectScene();
      const propMeta = CREATOR_PROP_CATALOG.find((p) => p.id === overrideTargetId);
      const targetId =
        overrideCategory === 'prop'
          ? (propMeta?.id ?? 'sofa')
          : overrideCategory === 'building'
            ? (snap?.buildingInfo?.placeId ?? 'current-building')
            : 'player';
      const label =
        overrideCategory === 'prop'
          ? (propMeta?.label ?? targetId)
          : overrideCategory === 'building'
            ? (snap?.buildingInfo?.placeName ?? 'Current Building')
            : (snap?.inputs.characters?.[0]?.name ?? 'Player');
      const targetDims =
        overrideCategory === 'prop' && propMeta
          ? { w: propMeta.defaultW, d: propMeta.defaultD }
          : overrideCategory === 'character'
            ? { h: 1.68 }
            : undefined;
      const buf = await file.arrayBuffer();
      const validated = await validateAndNormalizeGlb(buf, { filename: file.name, targetDims });
      if (!validated.ok) {
        statusTone = 'warn';
        statusText = validated.error;
        return;
      }
      disposeImportedGroup(validated.group);
      const slotKey = makeOverrideSlotKey(overrideCategory, targetId);
      await customAssetOverrides.setOverride({ slotKey, category: overrideCategory, targetId, label, ...validated.meta }, buf);
      const warnNote = validated.meta.warnings.length ? ` · ${validated.meta.warnings.join(' ')}` : '';
      statusText = `Override saved for ${label}: ${file.name} (${validated.meta.triangleCount.toLocaleString()} tris · ${validated.meta.bounds.w}×${validated.meta.bounds.h}×${validated.meta.bounds.d}m)${warnNote}`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Override failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  async function removeOverrideSlot(slotKey: string) {
    await customAssetOverrides.removeOverride(slotKey);
    statusTone = 'ok';
    statusText = `Restored built-in procedural mesh for ${slotKey}.`;
  }
  import { rigClipChoices } from '../../lib/rig3d/rig-export';
  let animationClips = $state<string[]>([]);
  let includeInternalAnatomy = $state(false);
  let rigMode = $state<CharacterRigExportMode>('rigged');
  let poseMode = $state<CharacterPoseExportMode>('current-pose');
  let includePassports = $state(true);
  let selectedCharKeys = $state<Record<string, boolean>>({});
  let radiusM = $state<20 | 40 | 80>(40);
  let worldRadiusM = $state<40 | 80>(40);
  let propSearch = $state('');
  let propCategory = $state<'all' | CreatorAssetCategory>('all');
  let propEra = $state<PropEra>('modern');
  let selectedAssetId = $state<string>(CREATOR_ASSET_CATALOG[0]?.id ?? 'sofa');
  let recenterToOrigin = $state(true);
  let useToonShading = $state(true);
  let layers = $state<Record<SceneExportLayer, boolean>>({
    characters: true,
    furniture: true,
    architecture: true,
    vehicles: true,
    cameraAndLights: true,
  });
  let busy = $state(false);
  let statusText = $state('');
  let statusTone = $state<'ok' | 'warn'>('ok');

  const snapshot = $derived.by(() => (open ? collectScene() : null));

  function charKey(ch: SceneExportCharacterInput, idx: number): string {
    return ch.id || `${ch.name}-${idx}`;
  }

  function isCharSelected(ch: SceneExportCharacterInput, idx: number): boolean {
    const key = charKey(ch, idx);
    if (key in selectedCharKeys) return Boolean(selectedCharKeys[key]);
    return ch.isPlayer ?? idx === 0;
  }

  function toggleChar(ch: SceneExportCharacterInput, idx: number) {
    const key = charKey(ch, idx);
    selectedCharKeys = { ...selectedCharKeys, [key]: !isCharSelected(ch, idx) };
  }

  function selectAllChars(chars: readonly SceneExportCharacterInput[]) {
    const next: Record<string, boolean> = {};
    chars.forEach((ch, idx) => {
      next[charKey(ch, idx)] = true;
    });
    selectedCharKeys = next;
  }

  function selectPlayerOnly(chars: readonly SceneExportCharacterInput[]) {
    const next: Record<string, boolean> = {};
    chars.forEach((ch, idx) => {
      next[charKey(ch, idx)] = Boolean(ch.isPlayer ?? idx === 0);
    });
    selectedCharKeys = next;
  }

  const selectedCastCount = $derived.by(() => {
    const chars = snapshot?.inputs.characters ?? [];
    return chars.filter((ch, idx) => isCharSelected(ch, idx)).length;
  });

  const filteredAssets = $derived.by(() => {
    const q = propSearch.trim().toLowerCase();
    return CREATOR_ASSET_CATALOG.filter((entry) => {
      if (propCategory !== 'all' && entry.category !== propCategory) return false;
      if (q && !entry.label.toLowerCase().includes(q) && !entry.kind.toLowerCase().includes(q) && !entry.category.includes(q)) return false;
      return true;
    });
  });

  const selectedAsset = $derived(
    CREATOR_ASSET_CATALOG.find((e) => e.id === selectedAssetId) ?? filteredAssets[0] ?? CREATOR_ASSET_CATALOG[0] ?? null,
  );

  function fmtSize(bytes: number): string {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  async function runBuildingExport(mode: 'blender-zip' | 'glb' | 'blueprint-json') {
    if (busy) return;
    const snap = collectScene();
    if (!snap || !snap.buildBlueprint) {
      statusTone = 'warn';
      statusText = 'Open a building or world location to export its blueprint.';
      return;
    }
    busy = true;
    statusTone = 'ok';
    try {
      const bp = snap.buildBlueprint();
      if (mode === 'blueprint-json') {
        const res = exportBuildingBlueprintJson(bp);
        triggerBlobDownload(res.blob, res.filename);
        statusText = `Exported ${res.filename} (${fmtSize(res.byteLength)} · ${bp.rooms.length} rooms · ${bp.furniture.length} items)`;
      } else {
        const res = await exportBuildingBundle(snap.inputs, bp, {
          ...snap.defaults,
          name: bp.name || snap.summary.placeName,
          format: mode,
          useToonShading,
          recenterToOrigin,
        });
        triggerBlobDownload(res.blob, res.filename);
        statusText = `Exported ${res.filename} (${fmtSize(res.byteLength)} · ${res.manifest.stats.triangleCount.toLocaleString()} tris · ${bp.rooms.length} rooms)`;
      }
    } catch (err) {
      statusTone = 'warn';
      statusText = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  async function runCatalogExport(format: SceneExportFormat) {
    if (busy || !selectedAsset) return;
    busy = true;
    statusTone = 'ok';
    try {
      const res = await exportCatalogAsset(selectedAsset, { format, era: propEra, useToonShading });
      triggerBlobDownload(res.blob, res.filename);
      statusText = `Exported ${res.filename} (${fmtSize(res.byteLength)} · ${res.manifest.stats.triangleCount.toLocaleString()} tris · centered at 0,0,0)`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  async function runWorldExport(format: 'pack-json' | 'pack-zip') {
    if (busy) return;
    const snap = collectScene();
    if (!snap || !snap.buildWorldPack) {
      statusTone = 'warn';
      statusText = 'Open a world district to export a playable pack.';
      return;
    }
    busy = true;
    statusTone = 'ok';
    try {
      const pack = snap.buildWorldPack();
      const name = snap.worldInfo?.districtName || snap.summary.placeName;
      const res = await exportWorldDistrictBundle(snap.isOutdoors ? snap.inputs : null, pack, {
        name,
        format,
        radiusM: worldRadiusM,
        origin: snap.defaults.origin,
        useToonShading,
      });
      triggerBlobDownload(res.blob, res.filename);
      statusText = `Exported ${res.filename} (${fmtSize(res.byteLength)} · ${res.summary})`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  function onWindowKey(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  function downloadSelectedPassports() {
    const snap = collectScene();
    const chars = snap?.inputs.characters ?? [];
    const chosen = chars.filter((ch, idx) => isCharSelected(ch, idx));
    const bundle = buildCharacterPassportsBundle(chosen);
    if (!bundle) {
      statusTone = 'warn';
      statusText = 'No OC Passport data is available for the selected character(s).';
      return;
    }
    triggerBlobDownload(new Blob([bundle.json], { type: 'application/json' }), bundle.filename);
    statusTone = 'ok';
    statusText = `Downloaded ${bundle.filename} (${bundle.count} OC passport${bundle.count === 1 ? '' : 's'}).`;
  }

  async function runExport(format: SceneExportFormat, characterOnly = false) {
    if (busy) return;
    const snap = collectScene();
    if (!snap) {
      statusTone = 'warn';
      statusText = 'No 3D scene is ready yet. Open a 3D view and try again.';
      return;
    }
    const chosenChars = characterOnly ? (snap.inputs.characters ?? []).filter((ch, idx) => isCharSelected(ch, idx)) : (snap.inputs.characters ?? []);
    if (characterOnly && chosenChars.length === 0) {
      statusTone = 'warn';
      statusText = 'Select at least one character to export.';
      return;
    }
    busy = true;
    statusTone = 'ok';
    statusText = format === 'blender-zip' ? 'Packing Blender bundle…' : `Exporting .${format}…`;
    try {
      const baseName = characterOnly
        ? chosenChars.length === 1
          ? `${chosenChars[0]?.name || 'character'}-${poseMode === 'bind-pose' ? 'rig' : 'pose'}`
          : `${snap.summary.placeName}-cast-${chosenChars.length}`
        : snap.summary.roomName
          ? `${snap.summary.placeName}-${snap.summary.roomName}`
          : snap.summary.placeName;
      const inputs: SceneExportInputs = characterOnly ? { characters: chosenChars } : snap.inputs;
      const res = await exportScene(inputs, {
        ...snap.defaults,
        name: baseName,
        format,
        rigMode,
        includeInternalAnatomy,
        animationClips: characterOnly ? animationClips : [],
        poseMode: characterOnly ? poseMode : 'current-pose',
        includePassports,
        recenterToOrigin,
        useToonShading,
        ...(snap.isOutdoors && !characterOnly ? { radiusM } : {}),
        layers: characterOnly ? { characters: true, furniture: false, architecture: false, vehicles: false, cameraAndLights: false } : { ...layers },
      });
      triggerBlobDownload(res.blob, res.filename);
      const kb = (res.byteLength / 1024).toFixed(res.byteLength >= 1024 * 1024 ? 0 : 1);
      const sizeLabel = res.byteLength >= 1024 * 1024 ? `${(res.byteLength / (1024 * 1024)).toFixed(2)} MB` : `${kb} KB`;
      statusText = `Exported ${res.filename} (${sizeLabel} · ${res.manifest.stats.triangleCount.toLocaleString()} tris · ${res.manifest.stats.meshCount} meshes${characterOnly ? ` · ${res.manifest.stats.boneCount} bones` : ''})`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  function formatBytesLabel(tab: TabId): string {
    if (tab === 'scene') return 'Current Scene';
    if (tab === 'characters') return 'Characters';
    if (tab === 'buildings') return 'Buildings & Rooms';
    if (tab === 'props') return 'Props & Vehicles';
    if (tab === 'world') return 'World / Pack';
    return 'Import & Overrides';
  }
</script>

<svelte:window onkeydowncapture={onWindowKey} />

{#if open}
  <div
    class="ce-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div class="ce-modal" role="dialog" aria-modal="true" aria-label="Creator Export & Assets" data-testid="creator-export-modal">
      <header class="ce-head">
        <div>
          <h2>Creator Export &amp; Assets</h2>
          <p class="ce-sub">Export scenes, characters &amp; builds for Blender, Godot, Unity, or 3D printing.</p>
        </div>
        <button type="button" class="ce-close" aria-label="Close Creator Export" data-testid="creator-export-close" onclick={onClose}>×</button>
      </header>

      <div class="ce-tabs" role="tablist" aria-label="Export categories">
        {#each ['scene', 'characters', 'buildings', 'props', 'world', 'import'] as const as tab (tab)}
          <button
            type="button"
            role="tab"
            class="ce-tab"
            class:active={activeTab === tab}
            aria-selected={activeTab === tab}
            data-testid="export-tab-{tab}"
            onclick={() => {
              activeTab = tab;
              statusText = '';
            }}
          >
            {formatBytesLabel(tab)}
          </button>
        {/each}
      </div>

      <div class="ce-body">
        {#if activeTab === 'scene'}
          {#if snapshot}
            <div class="ce-summary">
              <span class="ce-pill">{snapshot.summary.placeName}{snapshot.summary.roomName ? ` · ${snapshot.summary.roomName}` : ''}</span>
              <span class="ce-pill">{snapshot.summary.characterCount} character(s)</span>
              <span class="ce-pill">{snapshot.isOutdoors ? 'Street Block' : 'Indoors'}</span>
            </div>

            {#if snapshot.isOutdoors}
              <div class="ce-section">
                <span class="ce-label">Nearby Block Radius</span>
                <div class="ce-pills" role="group" aria-label="Export block radius" data-testid="export-radius-group">
                  {#each [20, 40, 80] as const as r (r)}
                    <button type="button" class="ce-chip" class:active={radiusM === r} data-testid="export-radius-{r}" onclick={() => (radiusM = r)}>
                      {r}m
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="ce-section">
              <span class="ce-label">Include Layers</span>
              <div class="ce-checks">
                <label><input type="checkbox" bind:checked={layers.characters} /> Characters</label>
                <label><input type="checkbox" bind:checked={layers.furniture} /> Furniture &amp; Props</label>
                <label><input type="checkbox" bind:checked={layers.architecture} /> Architecture</label>
                <label><input type="checkbox" bind:checked={layers.vehicles} /> Vehicles</label>
                <label><input type="checkbox" bind:checked={layers.cameraAndLights} /> Camera &amp; Lights</label>
              </div>
            </div>

            <div class="ce-section">
              <span class="ce-label">Character Rig &amp; Options</span>
              <div class="ce-pills" role="group" aria-label="Character rig mode">
                <button type="button" class="ce-chip" class:active={rigMode === 'rigged'} onclick={() => (rigMode = 'rigged')}>
                  Rigged Armature
                </button>
                <button type="button" class="ce-chip" class:active={rigMode === 'baked-pose'} onclick={() => (rigMode = 'baked-pose')}>
                  Baked Static Mesh
                </button>
              </div>
              <div class="ce-checks">
                <label><input type="checkbox" bind:checked={recenterToOrigin} /> Recenter scene to (0, 0, 0)</label>
                <label><input type="checkbox" bind:checked={useToonShading} /> Toon/Cel shader in Blender script</label>
              </div>
            </div>

            <div class="ce-actions">
              <button
                type="button"
                class="ce-card-btn primary"
                disabled={busy}
                data-testid="export-blender-zip-btn"
                onclick={() => void runExport('blender-zip')}
              >
                <strong>Blender Bundle (.zip)</strong>
                <small>.glb + setup_in_blender.py + Collections + lighting</small>
              </button>
              <button type="button" class="ce-card-btn" disabled={busy} data-testid="export-scene-glb-btn" onclick={() => void runExport('glb')}>
                <strong>Universal 3D (.glb)</strong>
                <small>Godot, Unity, Unreal &amp; Blender glTF 2.0</small>
              </button>
              <button type="button" class="ce-card-btn" disabled={busy} data-testid="export-scene-stl-btn" onclick={() => void runExport('stl')}>
                <strong>3D Print Mesh (.stl)</strong>
                <small>Baked static watertight geometry</small>
              </button>
            </div>

            <p class="ce-tip">
              <strong>Blender quick start:</strong> Unzip bundle → Scripting workspace → open <code>setup_in_blender.py</code> → Run Script (or File → Import
              → glTF 2.0).
            </p>
          {:else}
            <p class="ce-empty">Open a 3D World scene to export the active room, characters, lighting, and camera.</p>
          {/if}
        {:else if activeTab === 'characters'}
          {#if snapshot && (snapshot.inputs.characters?.length ?? 0) > 0}
            {@const chars = snapshot.inputs.characters ?? []}
            <div class="ce-section">
              <div class="ce-section-head">
                <span class="ce-label">Select Cast ({selectedCastCount} / {chars.length})</span>
                <div class="ce-pills">
                  <button type="button" class="ce-chip ce-chip-sm" onclick={() => selectAllChars(chars)}>Select All</button>
                  <button type="button" class="ce-chip ce-chip-sm" onclick={() => selectPlayerOnly(chars)}>Player Only</button>
                </div>
              </div>
              <div class="ce-cast-list" role="group" aria-label="Characters to export" data-testid="export-cast-list">
                {#each chars as ch, idx (charKey(ch, idx))}
                  <label class="ce-cast-row">
                    <input type="checkbox" checked={isCharSelected(ch, idx)} onchange={() => toggleChar(ch, idx)} />
                    <span class="ce-cast-name">{ch.name}</span>
                    <span class="ce-badge">{ch.isPlayer ? 'You' : ch.roleLabel || 'NPC'}</span>
                    {#if ch.passport}
                      <span class="ce-badge ok">Passport Ready</span>
                    {/if}
                  </label>
                {/each}
              </div>
            </div>

            <div class="ce-section">
              <span class="ce-label">Rig Mode</span>
              <div class="ce-pills" role="group" aria-label="Character rig mode">
                <button type="button" class="ce-chip" class:active={rigMode === 'rigged'} onclick={() => (rigMode = 'rigged')}>
                  Rigged Armature
                </button>
                <button type="button" class="ce-chip" class:active={rigMode === 'baked-pose'} onclick={() => (rigMode = 'baked-pose')}>
                  Baked Static Mesh
                </button>
              </div>
            </div>

            <div class="ce-section">
              <span class="ce-label">Pose Mode</span>
              <div class="ce-pills" role="group" aria-label="Character pose mode">
                <button
                  type="button"
                  class="ce-chip"
                  class:active={poseMode === 'current-pose'}
                  data-testid="export-pose-current"
                  onclick={() => (poseMode = 'current-pose')}
                >
                  Current Pose
                </button>
                <button
                  type="button"
                  class="ce-chip"
                  class:active={poseMode === 'bind-pose'}
                  data-testid="export-pose-bind"
                  onclick={() => (poseMode = 'bind-pose')}
                >
                  Neutral Bind Pose (T/A)
                </button>
              </div>
            </div>

            {#if rigMode === 'rigged'}
              <div class="ce-label">Animation Clips</div>
              <div class="ce-checks">
                {#each rigClipChoices(chars.filter(isCharSelected).map((c) => c.root)) as clip (clip.id)}
                  <label><input type="checkbox" bind:group={animationClips} value={clip.id} /> {clip.label}</label>
                {/each}
              </div>
            {/if}
            <div class="ce-checks">
              <label><input type="checkbox" bind:checked={includeInternalAnatomy} /> Include Internal Anatomy</label>
              <label><input type="checkbox" bind:checked={includePassports} /> Include OC Passport JSON in bundle</label>
              <label><input type="checkbox" bind:checked={useToonShading} /> Toon/Cel shader in Blender script</label>
            </div>

            <div class="ce-actions">
              <button
                type="button"
                class="ce-card-btn primary"
                disabled={busy || selectedCastCount === 0}
                data-testid="export-char-blender-zip-btn"
                onclick={() => void runExport('blender-zip', true)}
              >
                <strong>Blender Character Bundle (.zip)</strong>
                <small>.glb + setup script + Passport JSON</small>
              </button>
              <button
                type="button"
                class="ce-card-btn"
                disabled={busy || selectedCastCount === 0}
                data-testid="export-char-glb-btn"
                onclick={() => void runExport('glb', true)}
              >
                <strong>Universal Character (.glb)</strong>
                <small>{poseMode === 'bind-pose' ? 'Neutral rest lineup' : 'Current scene pose'}</small>
              </button>
              <button
                type="button"
                class="ce-card-btn"
                disabled={busy || selectedCastCount === 0}
                data-testid="export-char-stl-btn"
                onclick={() => void runExport('stl', true)}
              >
                <strong>3D Print Figurine (.stl)</strong>
                <small>Static watertight print mesh</small>
              </button>
            </div>

            <div class="ce-secondary-row">
              <button
                type="button"
                class="ce-chip"
                disabled={busy || selectedCastCount === 0}
                data-testid="export-char-passport-btn"
                onclick={downloadSelectedPassports}
              >
                Download OC Passport (.json)
              </button>
            </div>
          {:else}
            <p class="ce-empty">Open a 3D World scene with visible characters to export individual rigs, cast lineups, or OC Passports.</p>
          {/if}
        {:else if activeTab === 'buildings'}
          {#if snapshot?.buildingInfo && snapshot.buildBlueprint}
            <div class="ce-summary">
              <span class="ce-pill">{snapshot.buildingInfo.placeName}</span>
              <span class="ce-pill">{snapshot.buildingInfo.roomCount} room(s)</span>
              <span class="ce-pill">{snapshot.buildingInfo.furnitureCount} fixture(s)</span>
              <span class="ce-pill">Era: {snapshot.buildingInfo.era}</span>
            </div>
            <div class="ce-checks">
              <label><input type="checkbox" bind:checked={recenterToOrigin} /> Recenter building to (0, 0, 0)</label>
              <label><input type="checkbox" bind:checked={useToonShading} /> Toon/Cel shader in Blender script</label>
            </div>
            <div class="ce-actions">
              <button
                type="button"
                class="ce-card-btn primary"
                disabled={busy}
                data-testid="export-building-zip-btn"
                onclick={() => void runBuildingExport('blender-zip')}
              >
                <strong>Building Blender Bundle (.zip)</strong>
                <small>.glb + setup script + .lifesim-building.json</small>
              </button>
              <button
                type="button"
                class="ce-card-btn"
                disabled={busy}
                data-testid="export-building-glb-btn"
                onclick={() => void runBuildingExport('glb')}
              >
                <strong>Building Mesh (.glb)</strong>
                <small>Architecture &amp; furniture only (no cast)</small>
              </button>
              <button
                type="button"
                class="ce-card-btn"
                disabled={busy}
                data-testid="export-building-json-btn"
                onclick={() => void runBuildingExport('blueprint-json')}
              >
                <strong>Building Blueprint (.json)</strong>
                <small>Portable rooms &amp; layout for Slice 4 import</small>
              </button>
            </div>
          {:else}
            <p class="ce-empty">Open a 3D World building or room to export its mesh and portable <code>.lifesim-building.json</code> blueprint.</p>
          {/if}
        {:else if activeTab === 'props'}
          <div class="ce-prop-controls">
            <input
              type="search"
              class="ce-search"
              placeholder="Search furniture, appliances, vehicles…"
              aria-label="Search props and vehicles"
              data-testid="export-prop-search"
              bind:value={propSearch}
            />
            <select class="ce-select" aria-label="Asset era" bind:value={propEra}>
              {#each ['modern', 'medieval', 'industrial', 'arcane', 'scifi', 'primitive'] as const as eraOpt (eraOpt)}
                <option value={eraOpt}>{eraOpt}</option>
              {/each}
            </select>
          </div>
          <div class="ce-pills" role="group" aria-label="Asset categories">
            {#each [['all', 'All'], ['furniture', 'Furniture'], ['kitchen', 'Kitchen'], ['bath', 'Bath'], ['decor', 'Decor'], ['vehicle', 'Vehicles']] as const as [catId, catLabel] (catId)}
              <button type="button" class="ce-chip ce-chip-sm" class:active={propCategory === catId} onclick={() => (propCategory = catId)}>
                {catLabel}
              </button>
            {/each}
          </div>
          <div class="ce-cast-list" role="listbox" aria-label="Exportable props and vehicles">
            {#each filteredAssets as entry (entry.id)}
              <button
                type="button"
                role="option"
                aria-selected={selectedAsset?.id === entry.id}
                class="ce-asset-row"
                class:active={selectedAsset?.id === entry.id}
                data-testid="export-prop-item-{entry.id}"
                onclick={() => (selectedAssetId = entry.id)}
              >
                <span class="ce-cast-name">{entry.label}</span>
                <span class="ce-badge">{entry.category}</span>
                <span class="ce-badge">{entry.defaultW.toFixed(1)}×{entry.defaultD.toFixed(1)}m</span>
              </button>
            {:else}
              <p class="ce-empty">No matching props or vehicles.</p>
            {/each}
          </div>
          <div class="ce-actions">
            <button
              type="button"
              class="ce-card-btn primary"
              disabled={busy || !selectedAsset}
              data-testid="export-prop-zip-btn"
              onclick={() => void runCatalogExport('blender-zip')}
            >
              <strong>Blender Asset (.zip)</strong>
              <small>Centered (0,0,0) .glb + setup script</small>
            </button>
            <button
              type="button"
              class="ce-card-btn"
              disabled={busy || !selectedAsset}
              data-testid="export-prop-glb-btn"
              onclick={() => void runCatalogExport('glb')}
            >
              <strong>Centered 3D (.glb)</strong>
              <small>Floor-grounded at origin</small>
            </button>
            <button
              type="button"
              class="ce-card-btn"
              disabled={busy || !selectedAsset}
              data-testid="export-prop-stl-btn"
              onclick={() => void runCatalogExport('stl')}
            >
              <strong>3D Print (.stl)</strong>
              <small>Printable tabletop miniature</small>
            </button>
          </div>
        {:else if activeTab === 'world'}
          {#if snapshot?.worldInfo && snapshot.buildWorldPack}
            <div class="ce-summary">
              <span class="ce-pill">{snapshot.worldInfo.districtName}</span>
              <span class="ce-pill">{snapshot.worldInfo.placeCount} place(s)</span>
              <span class="ce-pill">{snapshot.worldInfo.residentCount} adult resident(s)</span>
              <span class="ce-pill">{snapshot.isOutdoors ? '3D block ready' : 'Pack JSON only indoors'}</span>
            </div>
            <div class="ce-section">
              <span class="ce-label">Town Block Mesh Radius (Outdoors)</span>
              <div class="ce-pills" role="group" aria-label="Town block radius">
                {#each [40, 80] as const as r (r)}
                  <button type="button" class="ce-chip" class:active={worldRadiusM === r} onclick={() => (worldRadiusM = r)}>{r}m block</button>
                {/each}
              </div>
            </div>
            <div class="ce-actions ce-actions-2">
              <button
                type="button"
                class="ce-card-btn primary"
                disabled={busy}
                data-testid="export-world-zip-btn"
                onclick={() => void runWorldExport('pack-zip')}
              >
                <strong>World &amp; District Bundle (.zip)</strong>
                <small>Playable lifesim-pack.json + 3D block .glb</small>
              </button>
              <button
                type="button"
                class="ce-card-btn"
                disabled={busy}
                data-testid="export-world-json-btn"
                onclick={() => void runWorldExport('pack-json')}
              >
                <strong>Playable Pack (.lifesim-pack.json)</strong>
                <small>Shareable district, places &amp; adult cast</small>
              </button>
            </div>
          {:else}
            <p class="ce-empty">Open a 3D World district to export a portable <code>lifesim-pack</code> JSON or town block bundle.</p>
          {/if}
        {:else}
          <div class="ce-section">
            <span class="ce-label">Import Blueprint, World Pack, or OC Passport (.json / .zip)</span>
            <label class="ce-file-btn">
              <input type="file" accept=".json,.zip" disabled={busy} data-testid="import-pack-file-input" onchange={handleImportPackFile} />
              <strong>Choose .json or .zip bundle…</strong>
              <small>Auto-detects .lifesim-building.json, .lifesim-pack.json, OC Passports &amp; bundles</small>
            </label>
          </div>

          <div class="ce-section">
            <span class="ce-label">Custom .glb / .vrm Mesh Override Slot</span>
            <div class="ce-prop-controls">
              <select class="ce-select" aria-label="Override category" bind:value={overrideCategory} data-testid="override-category-select">
                <option value="prop">Prop / Furniture</option>
                <option value="building">Building</option>
                <option value="character">Character</option>
              </select>
              {#if overrideCategory === 'prop'}
                <select
                  class="ce-select"
                  style="flex: 1 1 auto"
                  aria-label="Prop override target"
                  bind:value={overrideTargetId}
                  data-testid="override-target-select"
                >
                  {#each CREATOR_PROP_CATALOG as p (p.id)}
                    <option value={p.id}>{p.label}</option>
                  {/each}
                </select>
              {:else}
                <span class="ce-pill">
                  {overrideCategory === 'building'
                    ? (snapshot?.buildingInfo?.placeName ?? 'Current Building')
                    : (snapshot?.inputs.characters?.[0]?.name ?? 'Player')}
                </span>
              {/if}
            </div>
            <label class="ce-file-btn primary-outline">
              <input type="file" accept=".glb,.vrm" disabled={busy} data-testid="import-glb-file-input" onchange={handleImportGlbOverride} />
              <strong>Upload Custom .glb / .vrm Mesh…</strong>
              <small>Max 25 MB · glTF 2.0 · auto-centered &amp; floor-grounded</small>
            </label>
          </div>

          <div class="ce-section">
            <span class="ce-label">Active Local Overrides ({activeOverrides.length})</span>
            {#if activeOverrides.length > 0}
              <div class="ce-cast-list" data-testid="override-active-list">
                {#each activeOverrides as ov (ov.slotKey)}
                  <div class="ce-cast-row ce-override" data-testid="override-row-{ov.slotKey}">
                    <span class="ce-cast-name">{ov.label} <small class="ce-muted">({ov.filename})</small></span>
                    <span class="ce-badge">{ov.triangleCount.toLocaleString()} tris</span>
                    <span class="ce-badge">{ov.bounds.w}×{ov.bounds.h}×{ov.bounds.d}m</span>
                    <button
                      type="button"
                      class="ce-chip ce-chip-sm"
                      data-testid="override-remove-{ov.slotKey}"
                      onclick={() => void removeOverrideSlot(ov.slotKey)}
                    >
                      Reset
                    </button>
                  </div>
                {/each}
              </div>
            {:else}
              <p class="ce-empty">No custom <code>.glb</code> overrides loaded yet — built-in procedural geometry is active.</p>
            {/if}
          </div>

          <p class="ce-tip">
            Custom <code>.glb</code> overrides are stored locally in your browser (IndexedDB) and automatically fall back to built-in procedural meshes
            during multiplayer.
          </p>
        {/if}

        {#if statusText}
          <div class="ce-status" class:warn={statusTone === 'warn'} role="status" aria-live="polite" data-testid="creator-export-status">
            {statusText}
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .ce-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: grid;
    place-items: center;
    padding: 0.75rem;
    background: rgb(6 9 16 / 0.72);
    backdrop-filter: blur(4px);
  }
  .ce-modal {
    width: min(46rem, 100%);
    max-height: min(88dvh, 46rem);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
  }
  .ce-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.85rem 1rem 0.65rem;
    border-bottom: 1px solid var(--glass-border);
  }
  .ce-head h2 {
    margin: 0;
    font-size: 1.02rem;
  }
  .ce-sub {
    margin: 0.16rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .ce-close {
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 1.05rem;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }
  .ce-close:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-tabs {
    display: flex;
    flex-wrap: wrap;
    flex-shrink: 0;
    gap: 0.24rem;
    padding: 0.5rem 1rem;
    overflow-x: auto;
    scrollbar-width: none;
    border-bottom: 1px solid var(--glass-border);
  }
  .ce-tabs::-webkit-scrollbar {
    display: none;
  }
  .ce-tab {
    flex: 1 1 auto;
    min-height: 32px;
    padding: 0.22rem 0.66rem;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: rgb(255 255 255 / 0.05);
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
  }
  .ce-tab:hover {
    color: var(--paper);
    background: var(--glass-bg-hover);
  }
  .ce-tab.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  .ce-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 0.85rem 1rem 1rem;
    display: grid;
    gap: 0.78rem;
    font-size: 0.78rem;
  }
  .ce-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0.36rem;
  }
  .ce-pill {
    padding: 0.2rem 0.6rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    font-size: 0.72rem;
    font-weight: 600;
  }
  .ce-section {
    display: grid;
    gap: 0.34rem;
  }
  .ce-section-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .ce-chip-sm {
    min-height: 26px;
    padding: 0.14rem 0.52rem;
    font-size: 0.7rem;
  }
  .ce-cast-list {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 0.28rem;
    max-height: 9.5rem;
    overflow-y: auto;
    padding: 0.38rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.03);
  }
  .ce-cast-row {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.24rem 0.4rem;
    border-radius: var(--r-sm);
    cursor: pointer;
  }
  .ce-cast-row:hover {
    background: rgb(255 255 255 / 0.05);
  }
  .ce-cast-name {
    font-weight: 600;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ce-badge {
    padding: 0.1rem 0.44rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    font-size: 0.66rem;
    font-weight: 650;
    color: var(--muted);
    white-space: nowrap;
  }
  .ce-badge.ok {
    border-color: color-mix(in srgb, var(--good) 48%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
    color: var(--paper);
  }
  .ce-secondary-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .ce-prop-controls {
    display: flex;
    gap: 0.45rem;
    align-items: center;
  }
  .ce-search {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 34px;
    padding: 0.28rem 0.62rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 0.78rem;
  }
  .ce-select {
    min-height: 34px;
    padding: 0.24rem 0.5rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(20 26 38 / 0.95);
    color: var(--paper);
    font-size: 0.76rem;
    text-transform: capitalize;
  }
  .ce-asset-row {
    display: flex;
    align-items: center;
    gap: 0.42rem;
    width: 100%;
    padding: 0.3rem 0.48rem;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: transparent;
    color: var(--paper);
    text-align: left;
    font-size: 0.76rem;
    cursor: pointer;
  }
  .ce-asset-row:hover {
    background: rgb(255 255 255 / 0.06);
  }
  .ce-asset-row.active {
    background: color-mix(in srgb, var(--sodium) 18%, transparent);
    border-color: color-mix(in srgb, var(--sodium) 55%, transparent);
  }
  .ce-actions-2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ce-file-btn {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.14rem;
    padding: 0.56rem 0.72rem;
    border-radius: var(--r-md);
    border: 1px dashed var(--glass-border);
    background: rgb(255 255 255 / 0.04);
    color: var(--paper);
    cursor: pointer;
    transition:
      border-color 0.14s ease,
      background 0.14s ease;
  }
  .ce-file-btn:hover {
    border-color: var(--sodium);
    background: rgb(255 255 255 / 0.08);
  }
  .ce-file-btn.primary-outline {
    border-color: color-mix(in srgb, var(--sodium) 55%, transparent);
    background: color-mix(in srgb, var(--sodium) 8%, transparent);
  }
  .ce-file-btn input[type='file'] {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .ce-file-btn strong {
    font-size: 0.78rem;
  }
  .ce-file-btn small {
    font-size: 0.68rem;
    color: var(--muted);
  }
  .ce-muted {
    color: var(--muted);
    font-weight: 400;
  }
  .ce-label {
    font-size: 0.68rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.055em;
    color: var(--muted);
  }
  .ce-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .ce-chip {
    min-height: 32px;
    padding: 0.2rem 0.66rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ce-chip:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-chip.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .ce-checks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 0.9rem;
  }
  .ce-checks label {
    display: inline-flex;
    align-items: center;
    gap: 0.36rem;
    font-size: 0.76rem;
    cursor: pointer;
  }
  .ce-actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.45rem;
  }
  .ce-card-btn {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: 0.16rem;
    min-height: 62px;
    padding: 0.56rem 0.72rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease;
  }
  .ce-card-btn:not(.primary):hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-card-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .ce-card-btn.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .ce-card-btn.primary:hover:enabled {
    background: var(--sodium);
    color: var(--ink-on-accent);
    filter: brightness(1.08);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--sodium) 40%, transparent);
  }
  .ce-card-btn strong {
    font-size: 0.8rem;
  }
  .ce-card-btn small {
    font-size: 0.68rem;
    color: var(--muted);
    line-height: 1.25;
  }
  .ce-card-btn.primary small {
    color: color-mix(in srgb, var(--ink-on-accent) 78%, transparent);
  }
  .ce-tip,
  .ce-empty {
    margin: 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.45;
  }
  .ce-tip code,
  .ce-empty code {
    color: var(--paper);
    font-size: 0.72rem;
  }
  .ce-status {
    padding: 0.48rem 0.68rem;
    border-radius: var(--r-md);
    border: 1px solid color-mix(in srgb, var(--good) 52%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
    color: var(--paper);
    font-size: 0.74rem;
  }
  .ce-status.warn {
    border-color: color-mix(in srgb, var(--bad) 56%, transparent);
    background: color-mix(in srgb, var(--bad) 14%, transparent);
  }
  @media (max-width: 640px) {
    .ce-override {
      flex-wrap: wrap;
    }
    .ce-override .ce-cast-name {
      flex-basis: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .ce-override button {
      margin-left: auto;
    }
    .ce-actions {
      grid-template-columns: 1fr;
    }
    .ce-tab,
    .ce-chip,
    .ce-close {
      min-height: var(--hud-touch-mobile);
    }
    .ce-close {
      min-width: var(--hud-touch-mobile);
    }
    .ce-card-btn {
      min-height: 54px;
    }
  }
</style>
